import type { ReactNode } from "react";

/** Render cleaned **bold** and *italic* markers from the quotes catalog. */
export function InlineMarkup({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let pos = 0;
  let key = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > pos) nodes.push(text.slice(pos, start));
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    key += 1;
    pos = start + token.length;
  }
  if (pos < text.length) nodes.push(text.slice(pos));
  return <>{nodes}</>;
}
