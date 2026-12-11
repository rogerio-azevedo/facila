import NextAuth from "next-auth";
import { NextResponse } from "next/server";

import { authConfig } from "@/server/auth/auth.config";

const { auth } = NextAuth(authConfig);

export const proxy = auth(() => NextResponse.next());

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/platform/:path*",
    "/clients/:path*",
    "/contracts/:path*",
    "/accounts-receivable/:path*",
    "/accounts-payable/:path*",
    "/billing/:path*",
    "/issuers/:path*",
    "/service-invoices/:path*",
    "/product-invoices/:path*",
    "/suppliers/:path*",
    "/banking/:path*",
    "/reports/:path*",
    "/finance/:path*",
    "/users/:path*",
    "/products/:path*",
    "/services/:path*",
    "/inventory/:path*",
    "/assets/:path*",
    "/sales/:path*",
    "/crm/:path*",
    "/maps/:path*",
    "/service-orders/:path*",
    "/field/:path*",
    "/account/:path*",
    "/select-company/:path*",
  ],
};
