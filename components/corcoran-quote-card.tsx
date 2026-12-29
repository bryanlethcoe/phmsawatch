import { InlineMarkup } from "@/components/inline-markup";
import type { CorcoranQuoteEntry } from "@/lib/corcoran-quotes-parse";

export function CorcoranQuoteCard({
  entry,
  variant = "corcoran",
}: {
  entry: CorcoranQuoteEntry;
  variant?: "corcoran" | "cited";
}) {
  return (
    <figure className={`corcoran-quote-card${variant === "cited" ? " is-cited" : ""}`}>
      <blockquote>
        <p>
          <InlineMarkup text={entry.quote} />
        </p>
      </blockquote>
      <figcaption>
        <InlineMarkup text={entry.attribution} />
      </figcaption>
      <p className="corcoran-quote-cue">
        <strong>
          <em>{entry.cueLabel}</em>
        </strong>{" "}
        <em>
          <InlineMarkup text={entry.cueText} />
        </em>
      </p>
    </figure>
  );
}
