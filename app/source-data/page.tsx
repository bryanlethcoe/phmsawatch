import type { Metadata } from "next";
import Link from "next/link";
import { SiteLink } from "@/components/site-link";

export const metadata: Metadata = {
  title: "Source Data",
  description: "Public data sources PHMSA Watch reads, and how often each one is refreshed.",
  alternates: { canonical: "/source-data" },
};

const ENFORCEMENT_EXPORT =
  "https://primis.phmsa.dot.gov/enforcement-documents/PHMSA%20Pipeline%20Enforcement%20Raw%20Data.txt";
const INCIDENT_DATA =
  "https://www.phmsa.dot.gov/data-and-statistics/pipeline/distribution-transmission-gathering-lng-and-liquid-accident-and-incident-data";
const SAFETY_PROGRAMS =
  "https://www.phmsa.dot.gov/data-and-statistics/pipeline/safety-program-data-pipeline-and-lng-operators";
const DOJ_CASES = "https://primis.phmsa.dot.gov/enforcement-data/civil-penalties/doj-cases";
const READING_ROOM = "https://www.phmsa.dot.gov/foia/phmsa-electronic-reading-room";
const FAILURE_REPORTS =
  "https://www.phmsa.dot.gov/safety-reports/pipeline-failure-investigation-reports";

type SourceLink = { href: string; label: string; external?: boolean };

type Source = {
  id: string;
  short: string;
  title: string;
  official: SourceLink[];
  here: SourceLink[];
  summary: string;
  coverage?: string[];
  agency: string;
  watch: string;
};

const SOURCES: Source[] = [
  {
    id: "enforcement",
    short: "Enforcement",
    title: "PHMSA Pipeline Enforcement Data",
    official: [
      { href: "https://primis.phmsa.dot.gov/enforcement-data/", label: "PHMSA PRIMIS enforcement data", external: true },
      { href: ENFORCEMENT_EXPORT, label: "Bulk export", external: true },
    ],
    here: [
      { href: "/?type=enforcement", label: "Enforcement filings" },
      { href: "/outcomes", label: "Enforcement outcomes" },
      { href: "/timelines", label: "Incident-to-enforcement timelines" },
    ],
    summary:
      "Enforcement actions from 2002 to the present, including corrective action orders (CAOs), notices of proposed safety order (NOPSOs), notices of probable violation (NOPVs), notices of amendment (NOAs), warning letters, civil penalties, and 49 CFR citations. Case pages link to the official PHMSA enforcement PDFs.",
    agency: "PHMSA updates the bulk export monthly, typically on or before the 7th, and posts major actions as they are issued.",
    watch:
      "PHMSA Watch checks for updates twice a week, on Tuesday and Friday mornings (Central Time), and imports new or changed records automatically.",
  },
  {
    id: "incidents",
    short: "Incidents",
    title: "PHMSA Pipeline & LNG Incident and Accident Reports",
    official: [{ href: INCIDENT_DATA, label: "Accident and incident data", external: true }],
    here: [
      { href: "/?type=incident", label: "Incident filings" },
      { href: "/timelines", label: "Incident-to-enforcement timelines" },
    ],
    summary:
      "Four system-type datasets, including reported costs, commodities, locations, and narratives. Personal contact fields are removed. Personal contact information and names in narratives are redacted.",
    coverage: [
      "Gas Distribution, 2010–present",
      "Gas Transmission & Gathering, 2010–present",
      "Hazardous Liquid, 2010–present",
      "Liquefied natural gas (LNG), 2011–present",
    ],
    agency: "PHMSA updates these files monthly.",
    watch:
      "PHMSA Watch checks twice a week, on Tuesday and Friday mornings (Central Time), and imports new or changed records automatically.",
  },
  {
    id: "safety-programs",
    short: "Safety programs",
    title: "PHMSA Safety Program Data (Company Families)",
    official: [{ href: SAFETY_PROGRAMS, label: "Safety program data for pipeline and LNG operators", external: true }],
    here: [{ href: "/companies", label: "Companies" }],
    summary:
      "Operators sharing PHMSA safety programs are grouped into company families. PHMSA says this data does not imply a financial or legal relationship.",
    agency: "Updated periodically by PHMSA.",
    watch:
      "PHMSA Watch checks twice a week, on Tuesday and Friday mornings (Central Time), and reloads the file when it changes.",
  },
  {
    id: "doj",
    short: "DOJ / EPA cases",
    title: "DOJ / EPA Pipeline Cases",
    official: [
      { href: DOJ_CASES, label: "PHMSA civil penalties, DOJ cases", external: true },
      { href: "https://www.epa.gov/enforcement/civil-and-cleanup-enforcement-cases-and-settlements", label: "EPA civil and cleanup enforcement cases and settlements", external: true },
    ],
    here: [{ href: "/doj-cases", label: "DOJ / EPA Cases" }],
    summary:
      "Civil-penalty enforcement actions referred to and resolved with the U.S. Department of Justice, plus verified EPA and DOJ pipeline-release settlements and cleanup orders. EPA and DOJ figures stay separate from PHMSA penalty totals.",
    agency: "Updated periodically by PHMSA.",
    watch:
      "PHMSA Watch checks twice a week, on Tuesday and Friday mornings (Central Time), and reloads the list when it changes.",
  },
  {
    id: "nrc",
    short: "NRC reports",
    title: "U.S. Coast Guard National Response Center (NRC) Incident Reports",
    official: [
      { href: "https://nrc.uscg.mil/", label: "National Response Center", external: true },
      { href: "https://nrc.uscg.mil/FOIAFiles/", label: "Yearly FOIA workbooks", external: true },
    ],
    here: [
      { href: "/?type=nrc", label: "NRC notifications" },
      { href: "/timelines", label: "Incident-to-enforcement timelines" },
    ],
    summary:
      "Oil, gas, and pipeline initial incident notifications from 2010 to the present. The set is limited to oil, gas, and pipeline-relevant reports, and those reports are cross-linked to PHMSA incident filings and enforcement cases. NRC rows are unverified initial notifications, kept separate from PHMSA filings.",
    agency: "Updated continuously by the U.S. Coast Guard.",
    watch:
      "PHMSA Watch refreshes the current calendar year automatically every weekday, Monday through Friday, at 6:00 a.m. Central Time (12:00 UTC).",
  },
  {
    id: "foia",
    short: "FOIA",
    title: "PHMSA Electronic FOIA Reading Room",
    official: [{ href: READING_ROOM, label: "PHMSA Electronic Reading Room", external: true }],
    here: [{ href: "/foia", label: "FOIA reading room" }],
    summary:
      "Publicly released pipeline safety documents from Category 4 of the reading room, including inspection and accident files and correspondence. They are listed on the FOIA page and linked to matching cases, incidents, and operators.",
    agency: "Updated periodically by PHMSA.",
    watch: "PHMSA Watch refreshes this set periodically as new documents are posted and reviewed.",
  },
  {
    id: "failure-reports",
    short: "Failure reports",
    title: "PHMSA Pipeline Failure Investigation Reports",
    official: [{ href: FAILURE_REPORTS, label: "Pipeline failure investigation reports", external: true }],
    here: [{ href: "/failure-reports", label: "Failure investigation reports" }],
    summary:
      "Investigation reports PHMSA posts for selected pipeline failures. Each report links to PHMSA's original PDF and report page. Reports with a verified match appear on the related enforcement case and incident pages. Reports already shown from the FOIA reading room stay in that section and are not repeated. Older reports without a matching filing remain on the failure-report index.",
    coverage: ["103 reports, failures from November 4, 2003 through February 12, 2023"],
    agency: "PHMSA posts these reports as investigations are completed. The listing was last updated October 25, 2024.",
    watch:
      "This catalog is a static file. It is not loaded from the database. PHMSA Watch updates it when the listing changes.",
  },
  {
    id: "bulletins",
    short: "Bulletins",
    title: "PHMSA Advisory Bulletins (Pipeline)",
    official: [
      {
        href: "https://www.phmsa.dot.gov/regulations/federal-register-documents?title=&topics=All&abstract=%22issuance%20of%20advisory%20bulletin%22",
        label: "PHMSA Federal Register documents",
        external: true,
      },
      { href: "https://www.federalregister.gov/", label: "Federal Register", external: true },
    ],
    here: [{ href: "/advisory-bulletins", label: "Advisory bulletins" }],
    summary:
      "Non-binding pipeline advisory bulletins published in the Federal Register. The catalog combines PHMSA's Advisory Bulletins (Pipeline) list with the FederalRegister.gov API, including bulletins that PHMSA's filter misses, such as ADB-2022-01. Corrections and the June 18, 2025 rescission of ADB-2021-01 are noted on the original bulletin.",
    coverage: ["113 bulletins, November 12, 1998–July 13, 2026"],
    agency:
      "PHMSA publishes advisory bulletins in the Federal Register as they are issued. Bulletins from 1998 through 2002 on this list were issued by the Research and Special Programs Administration.",
    watch: "This catalog is a static file. It is not loaded from the database. PHMSA Watch updates it when new bulletins are issued.",
  },
  {
    id: "interpretations",
    short: "Interpretations",
    title: "PHMSA Office of Pipeline Safety Letters of Interpretation",
    official: [
      { href: "https://www.phmsa.dot.gov/regulations/title49/b/2/1", label: "PHMSA Letters of Interpretation", external: true },
      {
        href: "https://www.phmsa.dot.gov/standards-rulemaking/pipeline/interpretations/pending-pipeline-interpretations",
        label: "OPS Interpretation Review",
        external: true,
      },
    ],
    here: [{ href: "/interpretations", label: "Letters of interpretation" }],
    summary:
      "Historical pipeline letters of interpretation issued by the Office of Pipeline Safety. Each letter answers a specific requestor, is not generally applicable, and does not create legally enforceable rights or obligations. Requestor names and contact details are redacted on this site. Linked PHMSA originals are unredacted. Pending requests under review are listed from PHMSA’s OPS Interpretation Review page. Two distinct 1973 letters share Ref ID PI-73-012 and are kept as separate pages.",
    coverage: ["1,166 letters, February 12, 1970–November 17, 2026"],
    agency:
      "PHMSA publishes issued pipeline interpretations as they are released, and posts incoming requests on the OPS Interpretation Review page during the comment period.",
    watch:
      "This catalog is a static file. It is not loaded from the database. PHMSA Watch updates it when new letters are issued or the pending review list changes.",
  },
  {
    id: "ecfr",
    short: "49 CFR",
    title: "49 CFR Pipeline Safety Regulations (eCFR)",
    official: [{ href: "https://www.ecfr.gov/", label: "Electronic Code of Federal Regulations", external: true }],
    here: [{ href: "/cfr", label: "49 CFR index" }],
    summary:
      "Official federal regulatory text for Title 49, Parts 190–199. The index and citation pages link directly to the live eCFR.",
    agency: "The regulatory text is the current eCFR.",
    watch: "Section reference metadata on PHMSA Watch is updated periodically as needed.",
  },
];

export default function SourceDataPage() {
  return (
    <div className="page">
      <div className="wrap source-page">
        <p className="kicker">Public records</p>
        <h1 className="page-title">Source Data</h1>
        <p className="lede">
          PHMSA Watch reads public files from PHMSA, the Federal Register, the U.S. Coast Guard National Response Center, and the Electronic Code of Federal Regulations. Each entry names the official source, what this site shows from it, and how often it is refreshed.
        </p>
        <nav className="source-jump" aria-label="Sources on this page">
          {SOURCES.map((source, index) => (
            <span key={source.id}>
              {index > 0 ? " · " : null}
              <a href={`#${source.id}`}>{source.short}</a>
            </span>
          ))}
        </nav>
        <div className="source-list">
          {SOURCES.map((source) => (
            <section key={source.id} id={source.id} className="source-entry" aria-labelledby={`${source.id}-title`}>
              <h2 id={`${source.id}-title`}>{source.title}</h2>
              <p className="source-links">
                Official: <LinkList links={source.official} />
              </p>
              <p className="source-links">
                On this site: <LinkList links={source.here} />
              </p>
              <p>{source.summary}</p>
              {source.coverage ? (
                <ul>
                  {source.coverage.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
              <dl className="source-cadence">
                <div>
                  <dt>Agency</dt>
                  <dd>{source.agency}</dd>
                </div>
                <div>
                  <dt>PHMSA Watch</dt>
                  <dd>{source.watch}</dd>
                </div>
              </dl>
            </section>
          ))}
        </div>
        <p className="note" style={{ marginTop: "1.1rem" }}>
          Confirm anything material against the official source linked on each record.
        </p>
      </div>
    </div>
  );
}

function LinkList({ links }: { links: SourceLink[] }) {
  return links.map((link, index) => (
    <span key={link.href}>
      {index > 0 ? " · " : null}
      {link.external ? (
        <SiteLink href={link.href}>
          {link.label}
        </SiteLink>
      ) : (
        <Link href={link.href}>{link.label}</Link>
      )}
    </span>
  ));
}
