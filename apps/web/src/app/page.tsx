import type { Metadata } from "next";

import { BatchStory } from "@/components/marketing/batch-story";
import { Faq } from "@/components/marketing/faq";
import { FAQ_ITEMS } from "@/components/marketing/faq-data";
import { FeaturesBento } from "@/components/marketing/features-bento";
import { FinalCta } from "@/components/marketing/final-cta";
import { instrumentSerif } from "@/components/marketing/fonts";
import { GetStarted } from "@/components/marketing/get-started";
import { Hero } from "@/components/marketing/hero";
import { LandingMotion } from "@/components/marketing/landing-motion";
import { NoErpBand } from "@/components/marketing/no-erp-band";
import { PainStory } from "@/components/marketing/pain-story";
import { SegmentsMarquee } from "@/components/marketing/segments-marquee";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { Versus } from "@/components/marketing/versus";
import { LANDING_DESCRIPTION, LANDING_TITLE, SITE_NAME } from "@/lib/site-metadata";

export const metadata: Metadata = {
  title: {
    absolute: LANDING_TITLE,
  },
  description: LANDING_DESCRIPTION,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "/",
    siteName: SITE_NAME,
    title: LANDING_TITLE,
    description: LANDING_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: LANDING_TITLE,
    description: LANDING_DESCRIPTION,
  },
};

const FAQ_JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_ITEMS.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: { "@type": "Answer", text: item.answer },
  })),
}).replace(/</g, "\\u003c");

export default function HomePage() {
  return (
    <div className={`${instrumentSerif.variable} flex min-h-screen flex-col bg-background text-foreground`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: FAQ_JSON_LD }} />
      <LandingMotion>
        <SiteHeader />
        <main className="flex-1">
          <Hero />
          <SegmentsMarquee />
          <PainStory />
          <Versus />
          <BatchStory />
          <FeaturesBento />
          <NoErpBand />
          <div className="h-28 bg-background sm:h-40" aria-hidden />
          <GetStarted />
          <Faq />
          <FinalCta />
        </main>
        <SiteFooter />
      </LandingMotion>
    </div>
  );
}
