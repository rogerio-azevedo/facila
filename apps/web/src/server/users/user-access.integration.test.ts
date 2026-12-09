import crypto from "node:crypto";
import http from "node:http";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth", () => ({ auth: vi.fn() }));

const isolatedDbUrl = process.env.FACILA_ISOLATED_TEST_DB_URL;

describe.skipIf(!isolatedDbUrl)(
  "Entrega 1 — Gestão de Usuários, Multiempresa, Piloto RF de Azevedo e Regressão CRM → OS",
  () => {
    let rfCompanyId: string;
    let empresaBId: string;
    let rfAdmin1Id: string;
    let rfAdmin2Id: string;
    let rfLegacyMemberId: string;
    let empresaBAdminId: string;
    let empresaBMemberId: string;
    let webhookServer: http.Server;
    const capturedEmails: Array<{ to: string; subject: string; text: string }> = [];

    beforeAll(async () => {
      process.env.DATABASE_URL = isolatedDbUrl!;

      // Servidor local de captura de e-mail (canal verificado via MAIL_WEBHOOK_URL)
      webhookServer = http.createServer((req, res) => {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk;
        });
        req.on("end", () => {
          try {
            const parsed = JSON.parse(body) as { to: string; subject: string; text: string };
            capturedEmails.push(parsed);
          } catch {
            // ignore
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
        });
      });
      await new Promise<void>((resolve) => webhookServer.listen(0, "127.0.0.1", resolve));
      const addr = webhookServer.address();
      if (addr && typeof addr === "object") {
        process.env.MAIL_WEBHOOK_URL = `http://127.0.0.1:${addr.port}/mail`;
      }
      delete process.env.SMTP_HOST;

      const [{ db }, schema] = await Promise.all([
        import("@/server/db"),
        import("@/server/db/schema"),
      ]);

      const suffix = crypto.randomBytes(4).toString("hex");
      const hash = await bcrypt.hash("SenhaForte123", 10);

      const [rfCompany, empresaB] = await db
        .insert(schema.companies)
        .values([
          { name: `RF de Azevedo Piloto ${suffix}`, slug: `rf-piloto-${suffix}` },
          { name: `Empresa Parceira B ${suffix}`, slug: `empresa-b-${suffix}` },
        ])
        .returning();

      rfCompanyId = rfCompany!.id;
      empresaBId = empresaB!.id;

      const insertedUsers = await db
        .insert(schema.users)
        .values([
          {
            name: "Rogério Admin RF",
            email: `admin1-rf-${suffix}@piloto.test`,
            passwordHash: hash,
            lastActiveCompanyId: rfCompanyId,
          },
          {
            name: "Segundo Admin RF",
            email: `admin2-rf-${suffix}@piloto.test`,
            passwordHash: hash,
            lastActiveCompanyId: rfCompanyId,
          },
          {
            name: "Membro Legado RF",
            email: `member-rf-${suffix}@piloto.test`,
            passwordHash: hash,
            lastActiveCompanyId: rfCompanyId,
          },
          {
            name: "Admin Empresa B",
            email: `admin-b-${suffix}@piloto.test`,
            passwordHash: hash,
            lastActiveCompanyId: empresaBId,
          },
        ])
        .returning();

      rfAdmin1Id = insertedUsers[0]!.id;
      rfAdmin2Id = insertedUsers[1]!.id;
      rfLegacyMemberId = insertedUsers[2]!.id;
      empresaBAdminId = insertedUsers[3]!.id;

      const insertedMembers = await db
        .insert(schema.companyMembers)
        .values([
          { companyId: rfCompanyId, userId: rfAdmin1Id, role: "admin", status: "active" },
          { companyId: rfCompanyId, userId: rfAdmin2Id, role: "admin", status: "active" },
          {
            companyId: rfCompanyId,
            userId: rfLegacyMemberId,
            role: "member",
            status: "active",
            hourlyCost: "145.50",
          },
          { companyId: empresaBId, userId: empresaBAdminId, role: "admin", status: "active" },
        ])
        .returning();

      empresaBMemberId = insertedMembers[3]!.id;
    });

    afterAll(async () => {
      webhookServer?.close();
      if (!isolatedDbUrl) return;
      const [{ db }, schema] = await Promise.all([
        import("@/server/db"),
        import("@/server/db/schema"),
      ]);
      if (rfCompanyId) {
        await db.delete(schema.companies).where(eq(schema.companies.id, rfCompanyId));
      }
      if (empresaBId) {
        await db.delete(schema.companies).where(eq(schema.companies.id, empresaBId));
      }
    });

    it("executes full multi-company invite, concurrency, last-admin, suspend/reactivate, reset, isolation, and CRM->Client->OS regression", async () => {
      const [
        { db },
        schema,
        invSvc,
        memberSvc,
        pwdSvc,
        { listInvitationSummariesByCompanyIdInternal },
        { getMembership, listActiveMembershipsByUserId },
        { resolveSessionCompanyContext },
        { createMobileSessionRecord, findActiveMobileSessionById },
        { ensureCrmInitializedForCompany },
        { winOpportunityService },
        { createServiceOrderFromCrmService },
        { ForbiddenError },
      ] = await Promise.all([
        import("@/server/db"),
        import("@/server/db/schema"),
        import("@/server/users/invitation-service"),
        import("@/server/users/member-access-service"),
        import("@/server/users/password-service"),
        import("@/server/dal/company-invitations"),
        import("@/server/dal/company-members"),
        import("@/server/dal/session"),
        import("@/server/dal/mobile-sessions"),
        import("@/server/crm/bootstrap"),
        import("@/server/crm/win-opportunity-service"),
        import("@/server/crm/erp-handoff-service"),
        import("@/server/dal/context"),
      ]);

      const rfAdminCtx = {
        kind: "company" as const,
        userId: rfAdmin1Id,
        companyId: rfCompanyId,
        role: "admin" as const,
        isActingAs: false,
      };
      const rfLegacyMemberCtx = {
        kind: "company" as const,
        userId: rfLegacyMemberId,
        companyId: rfCompanyId,
        role: "member" as const,
        isActingAs: false,
      };
      const suffix = crypto.randomBytes(3).toString("hex");

      // 1. Convite exige perfil explícito (sem default Membro) e bloqueia Membro legado
      const missingRole = await invSvc.createCompanyInvitationService(rfAdminCtx, {
        email: `sem-perfil-${suffix}@piloto.test`,
      });
      expect(missingRole.success).toBe(false);

      await expect(
        invSvc.createCompanyInvitationService(rfLegacyMemberCtx, {
          email: `bloqueado-${suffix}@piloto.test`,
          role: "sales",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      // 2. Convite explícito para conta NOVA (Vendedor RF) — token hashed, link 1x, email enviado, listagem SEM token
      const newSellerEmail = `vendedor-novo-${suffix}@rf.test`;
      const createdNewInvite = await invSvc.createCompanyInvitationService(
        rfAdminCtx,
        { email: newSellerEmail, role: "sales" },
        "Rogério Admin RF",
      );
      expect(createdNewInvite.success).toBe(true);
      if (!createdNewInvite.success) throw new Error("Expected invite success");
      expect(createdNewInvite.inviteUrl.startsWith("/invite/")).toBe(true);
      expect(createdNewInvite.emailDelivery.sent).toBe(true);

      const rawToken1 = createdNewInvite.inviteUrl.replace("/invite/", "");
      const [dbInvite1] = await db
        .select()
        .from(schema.companyInvitations)
        .where(eq(schema.companyInvitations.id, createdNewInvite.invitationId));
      expect(dbInvite1?.token).toBeNull();
      expect(dbInvite1?.tokenHash).toBeTruthy();

      const summaryList = await listInvitationSummariesByCompanyIdInternal(rfCompanyId);
      const summaryEntry = summaryList.find((i) => i.id === createdNewInvite.invitationId);
      expect(summaryEntry).toBeDefined();
      expect("token" in (summaryEntry as Record<string, unknown>)).toBe(false);
      expect("tokenHash" in (summaryEntry as Record<string, unknown>)).toBe(false);

      // Reenvio rotaciona token e invalida o anterior
      const resent = await invSvc.resendCompanyInvitationService(
        rfAdminCtx,
        { invitationId: createdNewInvite.invitationId, role: "sales" },
        "Rogério Admin RF",
      );
      expect(resent.success).toBe(true);
      if (!resent.success) throw new Error("Expected resend success");
      const rawToken2 = resent.inviteUrl.replace("/invite/", "");
      expect(rawToken2).not.toBe(rawToken1);

      const oldTokenAttempt = await invSvc.acceptCompanyInvitationService({
        token: rawToken1,
        name: "Carlos Vendedor RF",
        password: "VendaForte123",
      });
      expect(oldTokenAttempt).toMatchObject({ success: false, code: "revoked" });

      // Aceite concorrente duplo: exatamente 1 vence!
      const [acceptA, acceptB] = await Promise.all([
        invSvc.acceptCompanyInvitationService({
          token: rawToken2,
          name: "Carlos Vendedor RF",
          password: "VendaForte123",
        }),
        invSvc.acceptCompanyInvitationService({
          token: rawToken2,
          name: "Carlos Vendedor RF",
          password: "VendaForte123",
        }),
      ]);
      const acceptSuccesses = [acceptA, acceptB].filter((r) => r.success);
      expect(acceptSuccesses).toHaveLength(1);
      const acceptedSeller = acceptSuccesses[0]!;
      if (!acceptedSeller.success) throw new Error("Expected acceptedSeller");
      expect(acceptedSeller.companyId).toBe(rfCompanyId);
      expect(acceptedSeller.role).toBe("sales");

      // 3. Aceite de CONTA EXISTENTE multiempresa (Admin da Empresa B convidado como Vendedor na RF)
      //    -> deve definir RF de Azevedo como `lastActiveCompanyId` e contexto ativo!
      const [empresaBAdminUser] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, empresaBAdminId));

      const multiInvite = await invSvc.createCompanyInvitationService(
        rfAdminCtx,
        { email: empresaBAdminUser!.email, role: "sales" },
        "Rogério Admin RF",
      );
      expect(multiInvite.success).toBe(true);
      if (!multiInvite.success) throw new Error("Expected multiInvite");

      const multiAccept = await invSvc.acceptCompanyInvitationService({
        token: multiInvite.inviteUrl.replace("/invite/", ""),
        password: "SenhaForte123",
      });
      expect(multiAccept).toMatchObject({
        success: true,
        userId: empresaBAdminId,
        companyId: rfCompanyId,
        role: "sales",
        isNewUser: false,
      });

      const [reloadedMultiUser] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, empresaBAdminId));
      expect(reloadedMultiUser?.lastActiveCompanyId).toBe(rfCompanyId);

      // Resolução de sessão após aceite cai NA RF DE AZEVEDO como sales (não na Empresa B!)
      const resolvedAfterAccept = await resolveSessionCompanyContext(reloadedMultiUser!);
      expect(resolvedAfterAccept).toEqual({
        activeCompanyId: rfCompanyId,
        companyRole: "sales",
        isActingAs: false,
        suspendedCompanyId: null,
      });

      // 4. Corrida aceite × revogação em convite: exatamente 1 vence!
      const raceInvite = await invSvc.createCompanyInvitationService(
        rfAdminCtx,
        { email: `corrida-${suffix}@rf.test`, role: "technician" },
        "Rogério Admin RF",
      );
      expect(raceInvite.success).toBe(true);
      if (!raceInvite.success) throw new Error("Expected raceInvite");

      const [raceAccept, raceRevoke] = await Promise.all([
        invSvc.acceptCompanyInvitationService({
          token: raceInvite.inviteUrl.replace("/invite/", ""),
          name: "Técnico Corrida",
          password: "TechForte123",
        }),
        invSvc.revokeCompanyInvitationService(
          rfAdminCtx,
          { invitationId: raceInvite.invitationId },
          "Rogério Admin RF",
        ),
      ]);
      expect(Number(raceAccept.success) + Number(raceRevoke.success)).toBe(1);

      // 5. Regressão Vendedor → Lead → Venda Ganha → Cliente ERP → OS na fila da operação (RF de Azevedo)
      const sellerCtx = {
        kind: "company" as const,
        userId: acceptedSeller.userId,
        companyId: rfCompanyId,
        role: "sales" as const,
        isActingAs: false,
      };
      const crmBundle = await ensureCrmInitializedForCompany(rfCompanyId);
      const firstOpenStage = crmBundle.stages.find((s) => s.kind === "open")!;

      const [crmAccount] = await db
        .insert(schema.crmAccounts)
        .values({
          companyId: rfCompanyId,
          ownerUserId: acceptedSeller.userId,
          name: "Condomínio Piloto RF",
          personType: "organization",
          normalizedDocument: "11222333000181",
        })
        .returning();

      const [crmOpp] = await db
        .insert(schema.crmOpportunities)
        .values({
          companyId: rfCompanyId,
          pipelineId: crmBundle.pipelines[0]!.id,
          stageId: firstOpenStage.id,
          accountId: crmAccount!.id,
          ownerUserId: acceptedSeller.userId,
          title: "Implantação Portaria Remota Piloto",
          status: "open",
        })
        .returning();

      const winRes = await winOpportunityService(
        sellerCtx,
        {
          opportunityId: crmOpp!.id,
          version: crmOpp!.version,
          idempotencyKey: crypto.randomUUID(),
          document: "11222333000181",
          personType: "organization",
          tradeName: "Condomínio Piloto RF",
        },
        "Carlos Vendedor RF",
      );
      expect(winRes.success).toBe(true);
      if (!winRes.success) throw new Error("Expected winRes success");
      expect(winRes.conversionStatus).toBe("linked");
      expect(winRes.clientId).toBeTruthy();

      const osRes = await createServiceOrderFromCrmService(
        sellerCtx,
        { opportunityId: crmOpp!.id, title: "Instalação Piloto RF" },
        "Carlos Vendedor RF",
      );
      expect(osRes.success).toBe(true);
      if (!osRes.success) throw new Error("Expected osRes success");
      expect(osRes.orderNumber).toBe(1);

      // 6. Proteção transacional do último administrador sob concorrência real!
      const [rfAdmin1Membership, rfAdmin2Membership] = await Promise.all([
        getMembership(rfAdmin1Id, rfCompanyId),
        getMembership(rfAdmin2Id, rfCompanyId),
      ]);

      const [demote1, demote2] = await Promise.all([
        memberSvc.updateCompanyMemberRoleService(
          rfAdminCtx,
          { memberId: rfAdmin1Membership!.id, role: "sales" },
          "Rogério Admin RF",
        ),
        memberSvc.updateCompanyMemberRoleService(
          rfAdminCtx,
          { memberId: rfAdmin2Membership!.id, role: "sales" },
          "Rogério Admin RF",
        ),
      ]);
      expect(Number(demote1.success) + Number(demote2.success)).toBe(1);
      const protectedDemote = demote1.success ? demote2 : demote1;
      expect(protectedDemote).toMatchObject({ success: false, code: "last_admin_protected" });

      // Tentar suspender o único admin restante também é bloqueado
      const survivingAdminMemberId = demote1.success
        ? rfAdmin2Membership!.id
        : rfAdmin1Membership!.id;
      const suspendLastAdmin = await memberSvc.suspendCompanyMemberService(
        rfAdminCtx,
        { memberId: survivingAdminMemberId, reason: "Teste último admin" },
        "Rogério Admin RF",
      );
      expect(suspendLastAdmin).toMatchObject({ success: false, code: "last_admin_protected" });

      // 7. Suspensão de usuário multiempresa na RF:
      //    - Revoga sessão mobile DA RF imediatamente
      //    - Mantém sessão mobile da Empresa B ativa
      //    - Resolução de sessão Web sinaliza `suspendedCompanyId = rfCompanyId` (sem saltar silenciosamente!)
      //    - Histórico de CRM/OS permanece 100% preservado após suspender e reativar
      const multiRfMembership = await getMembership(empresaBAdminId, rfCompanyId);
      const mobileRfSession = await createMobileSessionRecord({
        userId: empresaBAdminId,
        companyId: rfCompanyId,
        platform: "android",
        refreshTokenHash: crypto.randomBytes(16).toString("hex"),
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      const mobileBSession = await createMobileSessionRecord({
        userId: empresaBAdminId,
        companyId: empresaBId,
        platform: "android",
        refreshTokenHash: crypto.randomBytes(16).toString("hex"),
        expiresAt: new Date(Date.now() + 86_400_000),
      });

      const suspendMulti = await memberSvc.suspendCompanyMemberService(
        rfAdminCtx,
        { memberId: multiRfMembership!.id, reason: "Afastamento temporário" },
        "Rogério Admin RF",
      );
      expect(suspendMulti.success).toBe(true);

      // Mobile RF revogada; Mobile Empresa B preservada!
      expect(await findActiveMobileSessionById(mobileRfSession.id)).toBeUndefined();
      expect(await findActiveMobileSessionById(mobileBSession.id)).toBeDefined();

      // Web sinaliza suspensão explícita na RF (não troca silenciosamente para Empresa B!)
      const suspendedSessionCtx = await resolveSessionCompanyContext(reloadedMultiUser!, {
        activeCompanyId: rfCompanyId,
      });
      expect(suspendedSessionCtx).toEqual({
        activeCompanyId: null,
        companyRole: null,
        isActingAs: false,
        suspendedCompanyId: rfCompanyId,
      });
      // Mas Empresa B continua ativa na lista de empresas disponíveis!
      const remainingActive = await listActiveMembershipsByUserId(empresaBAdminId);
      expect(remainingActive.map((m) => m.companyId)).toEqual([empresaBId]);

      // Suspender também o vendedor RF e verificar que histórico CRM + OS continua intacto
      const sellerMembership = await getMembership(acceptedSeller.userId, rfCompanyId);
      await memberSvc.suspendCompanyMemberService(
        rfAdminCtx,
        { memberId: sellerMembership!.id, reason: "Férias" },
        "Rogério Admin RF",
      );
      const [oppAfterSuspend] = await db
        .select()
        .from(schema.crmOpportunities)
        .where(eq(schema.crmOpportunities.id, crmOpp!.id));
      const [osAfterSuspend] = await db
        .select()
        .from(schema.serviceOrders)
        .where(eq(schema.serviceOrders.id, osRes.serviceOrderId));
      expect(oppAfterSuspend?.ownerUserId).toBe(acceptedSeller.userId);
      expect(osAfterSuspend?.createdByUserId).toBe(acceptedSeller.userId);

      // Reativar vendedor RF
      const reactivateRes = await memberSvc.reactivateCompanyMemberService(
        rfAdminCtx,
        { memberId: sellerMembership!.id },
        "Rogério Admin RF",
      );
      expect(reactivateRes.success).toBe(true);
      const reactivatedMembership = await getMembership(acceptedSeller.userId, rfCompanyId);
      expect(reactivatedMembership?.status).toBe("active");

      // 8. Isolamento entre empresas: Admin da RF NÃO pode mexer em membro da Empresa B!
      await expect(
        memberSvc.suspendCompanyMemberService(rfAdminCtx, { memberId: empresaBMemberId }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        pwdSvc.requestMemberPasswordResetService(rfAdminCtx, { memberId: empresaBMemberId }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      // 9. Recuperação de senha pelo titular via canal verificado (incrementa token_version e revoga mobile)
      const resetDispatch = await pwdSvc.requestMemberPasswordResetService(
        rfAdminCtx,
        { memberId: multiRfMembership!.id },
        "Rogério Admin RF",
      );
      expect(resetDispatch.success).toBe(true);
      // Nunca retorna token ao administrador
      expect("token" in resetDispatch).toBe(false);

      const resetMail = capturedEmails.find(
        (m) => m.to === empresaBAdminUser!.email && m.text.includes("/reset-password/"),
      );
      expect(resetMail).toBeDefined();
      const resetTokenMatch = resetMail!.text.match(/\/reset-password\/([A-Za-z0-9_-]+)/);
      expect(resetTokenMatch?.[1]).toBeTruthy();

      const versionBefore = reloadedMultiUser!.tokenVersion;
      const consumeReset = await pwdSvc.resetPasswordWithTokenService({
        token: resetTokenMatch![1]!,
        newPassword: "NovaSenhaSegura99",
        confirmPassword: "NovaSenhaSegura99",
      });
      expect(consumeReset.success).toBe(true);

      // Token de uso único não pode ser reutilizado
      const replayReset = await pwdSvc.resetPasswordWithTokenService({
        token: resetTokenMatch![1]!,
        newPassword: "OutraSenha99",
        confirmPassword: "OutraSenha99",
      });
      expect(replayReset.success).toBe(false);

      // `token_version` incrementou e sessão mobile da Empresa B também foi revogada na troca de senha global
      const [userAfterReset] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, empresaBAdminId));
      expect(userAfterReset?.tokenVersion).toBe(versionBefore + 1);
      expect(await findActiveMobileSessionById(mobileBSession.id)).toBeUndefined();

      // 10. Trilha de auditoria contém todos os marcos gravados na RF de Azevedo
      const auditRows = await db
        .select()
        .from(schema.companyAccessEvents)
        .where(and(eq(schema.companyAccessEvents.companyId, rfCompanyId)));
      const eventTypes = new Set(auditRows.map((r) => r.eventType));
      expect(eventTypes.has("invitation_created")).toBe(true);
      expect(eventTypes.has("invitation_resent")).toBe(true);
      expect(eventTypes.has("invitation_accepted")).toBe(true);
      expect(eventTypes.has("member_role_changed")).toBe(true);
      expect(eventTypes.has("member_suspended")).toBe(true);
      expect(eventTypes.has("member_reactivated")).toBe(true);
      expect(eventTypes.has("password_reset_requested")).toBe(true);
      expect(eventTypes.has("password_changed")).toBe(true);
    });
  },
);
