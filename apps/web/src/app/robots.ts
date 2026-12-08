import type { MetadataRoute } from "next";

import { getSiteUrl } from "@/lib/site-metadata";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl().origin;

  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/opengraph-image", "/twitter-image"],
      disallow: [
        "/api/",
        "/dashboard/",
        "/platform/",
        "/clients/",
        "/contracts/",
        "/billing/",
        "/accounts-receivable/",
        "/service-invoices/",
        "/issuers/",
        "/users/",
        "/invite/",
      ],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
