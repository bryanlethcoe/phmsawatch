import { NewsletterForm } from "@/components/newsletter-form";

export type NewsletterPromptContext = "search" | "browse" | "enforcement" | "incident" | "nrc";

const COPY: Record<NewsletterPromptContext, string> = {
  search: "Get new PHMSA enforcement filings and incident reports in the Tuesday digest.",
  browse: "Get new PHMSA enforcement filings and incident reports in the Tuesday digest.",
  enforcement: "Get new PHMSA enforcement filings and incident reports in the Tuesday digest.",
  incident: "Get new PHMSA incident reports and enforcement filings in the Tuesday digest.",
  nrc: "Get new PHMSA enforcement filings, incident reports, and NRC notifications in the Tuesday digest.",
};

export function NewsletterPrompt({
  context,
  compact = false,
}: {
  context: NewsletterPromptContext;
  compact?: boolean;
}) {
  const headingId = `newsletter-prompt-${context}`;

  return (
    <section
      className={compact ? "newsletter-prompt newsletter-prompt-compact" : "newsletter-prompt"}
      aria-labelledby={headingId}
    >
      <h2 id={headingId} className="newsletter-prompt-title">
        Tuesday digest
      </h2>
      <p className="newsletter-prompt-copy">{COPY[context]}</p>
      <NewsletterForm compact inline={compact} />
    </section>
  );
}
