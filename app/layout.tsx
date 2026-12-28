import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Newsreader, Public_Sans } from "next/font/google";
import { Suspense, type ReactNode } from "react";
import { PageviewBeacon } from "@/components/pageview-beacon";
import { TimedSignupPopupGate } from "@/components/timed-signup-popup";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SiteQuote } from "@/components/site-quote";
import { SponsorBar } from "@/components/sponsor-bar";
import { getActiveSponsor } from "@/lib/data";
import { siteName, siteUrl } from "@/lib/site";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-newsreader",
  style: ["normal", "italic"],
  weight: ["400", "500", "600", "700"],
});

const publicSans = Public_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-public-sans",
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-plex-mono",
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "PHMSA Watch — Enforcement & Incident Filings",
    template: "%s · PHMSA Watch",
  },
  description:
    "Independent tracker of PHMSA pipeline enforcement actions and gas distribution, gas transmission, hazardous liquid, and LNG incident filings.",
  applicationName: siteName,
  openGraph: {
    title: "PHMSA Watch — Enforcement & Incident Filings",
    description:
      "Latest PHMSA enforcement orders, proposed penalties, cited 49 CFR sections, and operator incident filings.",
    url: siteUrl,
    siteName,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "PHMSA Watch",
    description: "Pipeline enforcement actions and incident filings, in one place.",
  },
  alternates: { canonical: "/" },
};

export const viewport: Viewport = {
  themeColor: "#13241c",
  width: "device-width",
  initialScale: 1,
};

export const revalidate = 604800;

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const sponsor = await getActiveSponsor();

  return (
    <html lang="en" className={`${newsreader.variable} ${publicSans.variable} ${plexMono.variable}`}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Suspense fallback={null}>
          <PageviewBeacon />
        </Suspense>
        <Suspense fallback={null}>
          <TimedSignupPopupGate />
        </Suspense>
        <SiteQuote />
        <SponsorBar sponsor={sponsor} />
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
        <Analytics />
      </body>
    </html>
  );
}
