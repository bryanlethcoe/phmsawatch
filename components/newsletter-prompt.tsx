import { NewsletterForm } from "@/components/newsletter-form";

export type NewsletterPromptContext = "search" | "browse" | "enforcement" | "incident" | "nrc" | "interpretation";

const COPY: Record<NewsletterPromptContext, string> = {
  search: "Get new PHMSA enforcement filings and incident reports twice a week, on Tuesday and Friday.",
  browse: "Get new PHMSA enforcement filings and incident reports twice a week, on Tuesday and Friday.",
  enforcement: "Get new PHMSA enforcement filings and incident reports twice a week, on Tuesday and Friday.",
  incident: "Get new PHMSA incident reports and enforcement filings twice a week, on Tuesday and Friday.",
  nrc: "Get new PHMSA enforcement filings, incident reports, and NRC notifications twice a week, on Tuesday and Friday.",
  interpretation: "Get new PHMSA enforcement filings and incident reports twice a week, on Tuesday and Friday.",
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
        Tuesday & Friday digest
      </h2>
      <p className="newsletter-prompt-copy">{COPY[context]}</p>
      <NewsletterForm compact inline={compact} />
    </section>
  );
}
