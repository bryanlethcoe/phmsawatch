import type { Metadata } from "next";
import { SubmitForm } from "@/components/submit-form";
import { contactEmail } from "@/lib/site";

export const metadata: Metadata = {
  title: "Submit a filing",
  description: "Send a missed PHMSA filing, a correction, or a public context note for review.",
  alternates: { canonical: "/submit" },
};

export default function SubmitPage() {
  return (
    <div className="page">
      <div className="wrap" style={{ maxWidth: "760px" }}>
        <p className="kicker">Review queue</p>
        <h1 className="page-title">Submit a missed filing or correction</h1>
        <p className="lede">
          Compliance staff and operators can flag a record this tracker missed, correct a public field, or add context. Submissions stay pending until an editor approves them. Do not include personal contact details of private individuals.
        </p>
        <p className="note">
          For a correction or a data question, email <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
        </p>
        <div className="panel" style={{ marginTop: "1.2rem" }}>
          <SubmitForm />
        </div>
      </div>
    </div>
  );
}
