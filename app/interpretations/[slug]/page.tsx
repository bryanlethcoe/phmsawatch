import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { InterpretationDisclaimer } from "@/components/interpretation-disclaimer";
import { NewsletterPrompt } from "@/components/newsletter-prompt";
import { interpretationBySlug, pipelineInterpretations } from "@/lib/interpretation-records";
import { citedInterpretationCfrLinks, interpretationHref, isInterpretationSlug } from "@/lib/interpretations";
import { formatDate, safeDecode } from "@/lib/format";

export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  return pipelineInterpretations.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const decoded = safeDecode(slug);
  const letter = interpretationBySlug(decoded);
  if (!letter) return { title: "Interpretation not found" };
  const who = letter.company ? ` for ${letter.company}` : "";
  return {
    title: `${letter.ref_id} interpretation`,
    description: `PHMSA Office of Pipeline Safety letter ${letter.ref_id}${who}, ${formatDate(letter.date)}. ${letter.summary}`.slice(
      0,
      180,
    ),
    alternates: { canonical: interpretationHref(letter.slug) },
  };
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  if (children == null || children === "" || children === false) return null;
  return (
    <div>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default async function InterpretationPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const decoded = safeDecode(slug);
  if (!isInterpretationSlug(decoded)) notFound();
  const letter = interpretationBySlug(decoded);
  if (!letter) notFound();
  const links = citedInterpretationCfrLinks(letter.cfr_sections);

  return (
    <div className="page">
      <div className="wrap" style={{ maxWidth: "860px" }}>
        <p className="crumbs">
          <Link href="/interpretations">Letters of interpretation</Link>
          {" / "}
          <span className="mono">{letter.ref_id}</span>
        </p>
        <p className="kicker">
          Office of Pipeline Safety
          {letter.withdrawn ? " · Withdrawn" : ""}
        </p>
        <h1 className="page-title">{letter.ref_id}</h1>
        {letter.withdrawn ? (
          <p className="bulletin-badges interpretation-status">
            <span className="bulletin-badge withdrawn">Withdrawn</span>
          </p>
        ) : null}
        {letter.supersedes_prior_letter ? (
          <p className="note">This letter supersedes and replaces an earlier interpretation.</p>
        ) : null}
        <p className="lede">{letter.summary}</p>
        <InterpretationDisclaimer />
        <dl className="facts">
          <Fact term="Ref ID">
            <span className="mono">{letter.ref_id}</span>
          </Fact>
          <Fact term="Date">
            <time dateTime={letter.date}>{formatDate(letter.date)}</time>
          </Fact>
          <Fact term="Company">{letter.company}</Fact>
          <Fact term="State">{letter.state}</Fact>
        </dl>
        {links.length > 0 ? (
          <div style={{ marginTop: "1.1rem" }}>
            <p className="kicker">Cited 49 CFR sections</p>
            <ul className="chips">
              {links.map((link) => (
                <li key={link.section}>
                  <Link href={link.href}>{link.label}</Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <section className="interpretation-letter" aria-labelledby="interpretation-letter">
          <h2 id="interpretation-letter">Response</h2>
          <p className="narrative-label">Redacted letter text. Requestor names and contact details are removed.</p>
          <div className="narrative-body">{letter.response_text}</div>
        </section>
        <p className="note interpretation-originals">
          The official PHMSA page and PDF linked below are unredacted and may include the requestor’s name and contact
          details.
        </p>
        <p className="bulletin-links">
          <a className="pdf-link" href={letter.url} target="_blank" rel="noopener noreferrer">
            Official PHMSA page
          </a>
          <a className="pdf-link" href={letter.pdf_url} target="_blank" rel="noopener noreferrer">
            Original PDF
          </a>
        </p>
        <NewsletterPrompt context="interpretation" />
      </div>
    </div>
  );
}
