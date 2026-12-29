"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SiteLink } from "@/components/site-link";
import { regulatorySafetyMomentsNavLabel, regulatorySafetyMomentsUrl } from "@/lib/site";

const LINKS = [
  { href: "/", label: "Filings" },
  { href: "/trends", label: "Trends" },
  { href: "/outcomes", label: "Outcomes" },
  { href: "/timelines", label: "Timelines" },
  { href: "/operators", label: "Operators" },
  { href: "/companies", label: "Companies" },
  { href: "/doj-cases", label: "DOJ / EPA" },
  { href: "/cfr", label: "49 CFR" },
  { href: "/advisory-bulletins", label: "Bulletins" },
  { href: "/interpretations", label: "Interpretations" },
  { href: "/foia", label: "FOIA" },
  { href: "/failure-reports", label: "Failure Reports" },
  { href: "/research-and-development", label: "R&D" },
  { href: "/source-data", label: "Source Data" },
  { href: "/corcoran-quotes", label: "Corcoran Quotes" },
  { href: "/newsletter", label: "Newsletter" },
  { href: "/submit", label: "Submit" },
  { href: "/sponsor", label: "Sponsor" },
];

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="masthead">
      <div className="masthead-rule" />
      <div className="wrap" style={{ paddingBlock: "0.85rem 0.95rem" }}>
        <p className="kicker">Public data · 49 CFR Parts 190–195</p>
        <div className="brand">
          <Link href="/">PHMSA Watch</Link>
        </div>
        <p className="tagline">Enforcement actions, incident filings, and NRC initial notifications</p>
        <nav aria-label="Primary">
          <ul className="nav-list">
            {LINKS.map((link) => {
              const current = link.href === "/" ? pathname === "/" : pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <li key={link.href}>
                  <Link href={link.href} aria-current={current ? "page" : undefined}>
                    {link.label}
                  </Link>
                </li>
              );
            })}
            <li>
              <SiteLink href={regulatorySafetyMomentsUrl}>{regulatorySafetyMomentsNavLabel}</SiteLink>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
