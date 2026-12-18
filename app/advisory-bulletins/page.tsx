import type { Metadata } from "next";
import { AdvisoryBulletinBrowser } from "@/components/advisory-bulletin-browser";
import { advisoryBulletins } from "@/lib/advisory-bulletin-catalog";
import { formatDate } from "@/lib/format";

const earliest = advisoryBulletins[advisoryBulletins.length - 1]?.date;
const latest = advisoryBulletins[0]?.date;

export const metadata: Metadata = {
  title: "Advisory bulletins",
  description: `PHMSA pipeline advisory bulletins published in the Federal Register${
    earliest && latest ? `, ${formatDate(earliest)} through ${formatDate(latest)}` : ""
  }.`,
  alternates: { canonical: "/advisory-bulletins" },
};

export default function AdvisoryBulletinsPage() {
  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Federal Register</p>
        <h1 className="page-title">Advisory bulletins</h1>
        <p className="lede">
          PHMSA advisory bulletins are non-binding guidance published in the Federal Register, reminding pipeline operators of regulatory requirements and safety issues. This catalog combines PHMSA&apos;s Federal Register list with FederalRegister.gov so bulletins missed by PHMSA&apos;s filter, such as ADB-2022-01, are included.
        </p>
        <p className="note lede-follow">
          Each bulletin links to its Federal Register notice and PDF. A PHMSA page is linked only when that page is available. Corrections, and the June 18, 2025 rescission of ADB-2021-01, are noted on the original bulletin.
        </p>
        <AdvisoryBulletinBrowser bulletins={advisoryBulletins} />
      </div>
    </div>
  );
}
