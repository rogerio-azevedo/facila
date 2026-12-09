import "server-only";

import type { CompanyRole } from "@facila/shared";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

import { loginSchema } from "@/schemas/auth";
import { listActiveMembershipsByUserId } from "@/server/dal/company-members";
import { resolveSessionCompanyContext } from "@/server/dal/session";
import { db } from "@/server/db";
import { accounts, users } from "@/server/db/schema";

import { authConfig } from "./auth.config";

export const {
  handlers,
  auth,
  signIn,
  signOut,
  unstable_update: updateSession,
} = NextAuth({
  ...authConfig,
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
  }),
  providers: [
    Google({
      allowDangerousEmailAccountLinking: true,
    }),
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }

        const user = await db.query.users.findFirst({
          where: eq(users.email, parsed.data.email),
        });

        if (!user?.passwordHash) {
          return null;
        }

        const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!valid) {
          return null;
        }

        const companyContext = await resolveSessionCompanyContext(user);

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          platformRole: user.platformRole,
          tokenVersion: user.tokenVersion,
          ...companyContext,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ user, account }) {
      if (!user.email) {
        return false;
      }

      const normalizedEmail = user.email.trim().toLowerCase();
      const superAdminEmail = process.env.SUPER_ADMIN_EMAIL?.toLowerCase();
      if (superAdminEmail && normalizedEmail === superAdminEmail) {
        await db
          .update(users)
          .set({ platformRole: "super_admin" })
          .where(eq(users.email, normalizedEmail));
      }

      if (account?.provider === "google") {
        const existing = await db.query.users.findFirst({
          where: eq(users.email, normalizedEmail),
        });

        if (!existing) {
          return "/register?error=google-new-user";
        }

        if (existing.platformRole !== "super_admin") {
          const activeMemberships = await listActiveMembershipsByUserId(existing.id);

          if (activeMemberships.length === 0) {
            return "/login?error=no-active-company";
          }
        }
      }

      return true;
    },
    async jwt({ token, user, trigger, session }) {
      if (user?.id) {
        const dbUser = await db.query.users.findFirst({
          where: eq(users.id, user.id),
        });

        if (!dbUser) {
          token.accessInvalidated = true;
          token.userId = undefined;
          token.activeCompanyId = null;
          token.companyRole = null;
          token.isActingAs = false;
          token.suspendedCompanyId = null;
          return token;
        }

        const companyContext = await resolveSessionCompanyContext(dbUser, {
          activeCompanyId: user.activeCompanyId,
          isActingAs: user.isActingAs,
        });

        token.userId = dbUser.id;
        token.name = dbUser.name;
        token.email = dbUser.email;
        token.platformRole = dbUser.platformRole;
        token.tokenVersion = dbUser.tokenVersion;
        token.activeCompanyId = companyContext.activeCompanyId;
        token.companyRole = companyContext.companyRole;
        token.isActingAs = companyContext.isActingAs;
        token.suspendedCompanyId = companyContext.suspendedCompanyId;
        token.accessInvalidated = false;
        return token;
      }

      if (!token.userId) {
        return token;
      }

      const dbUser = await db.query.users.findFirst({
        where: eq(users.id, token.userId as string),
      });

      if (
        !dbUser ||
        (typeof token.tokenVersion === "number" && token.tokenVersion !== dbUser.tokenVersion)
      ) {
        token.accessInvalidated = true;
        token.userId = undefined;
        token.activeCompanyId = null;
        token.companyRole = null;
        token.isActingAs = false;
        token.suspendedCompanyId = null;
        return token;
      }

      // Em trigger === "update", NUNCA confia em `companyRole` vindo do payload;
      // aceita apenas intenção de empresa/act-as e rederiva tudo estritamente do PostgreSQL.
      let requestedCompanyId = (token.activeCompanyId as string | null | undefined) ?? null;
      let requestedActingAs = Boolean(token.isActingAs);

      if (trigger === "update" && session?.user) {
        if ("activeCompanyId" in session.user) {
          requestedCompanyId =
            typeof session.user.activeCompanyId === "string"
              ? session.user.activeCompanyId
              : null;
        }
        if ("isActingAs" in session.user) {
          requestedActingAs =
            dbUser.platformRole === "super_admin" && Boolean(session.user.isActingAs);
        }
      }

      const companyContext = await resolveSessionCompanyContext(dbUser, {
        activeCompanyId: requestedCompanyId,
        isActingAs: dbUser.platformRole === "super_admin" ? requestedActingAs : false,
      });

      token.name = dbUser.name;
      token.email = dbUser.email;
      token.platformRole = dbUser.platformRole;
      token.tokenVersion = dbUser.tokenVersion;
      token.activeCompanyId = companyContext.activeCompanyId;
      token.companyRole = companyContext.companyRole;
      token.isActingAs = companyContext.isActingAs;
      token.suspendedCompanyId = companyContext.suspendedCompanyId;
      token.accessInvalidated = false;

      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = (token.userId as string) ?? "";
        session.user.name = (token.name as string | null | undefined) ?? session.user.name;
        session.user.email = (token.email as string | null | undefined) ?? session.user.email;
        session.user.platformRole = (token.platformRole as "user" | "super_admin") ?? "user";
        session.user.activeCompanyId = (token.activeCompanyId as string | null) ?? null;
        session.user.companyRole = (token.companyRole as CompanyRole | null) ?? null;
        session.user.isActingAs = Boolean(token.isActingAs);
        session.user.suspendedCompanyId = (token.suspendedCompanyId as string | null) ?? null;
        session.user.accessInvalidated = Boolean(token.accessInvalidated);
      }

      return session;
    },
  },
});

export type AppSession = Awaited<ReturnType<typeof auth>>;
