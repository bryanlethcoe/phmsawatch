import { safeDecode } from "@/lib/format";

const FILE_EXT = /\.(pdf|xlsx|zip)(?:$|\?|#)/i;

export function isDirectFoiaFile(url: string | null | undefined): boolean {
  return Boolean(url && FILE_EXT.test(url));
}

/** The file itself when we have one. A listing page is only the fallback. */
export function foiaOpenUrl(fileUrl: string | null | undefined, pageUrl: string | null | undefined): string {
  const file = (fileUrl ?? "").trim();
  if (isDirectFoiaFile(file)) return file;
  return (pageUrl ?? "").trim() || file;
}

export function foiaFileName(fileName: string | null | undefined, fileUrl: string | null | undefined): string {
  const fromColumn = (fileName ?? "").trim();
  const raw = fromColumn || nameFromUrl(fileUrl);
  return safeDecode(raw.replaceAll("+", " ")).replace(/\s+/g, " ").trim();
}

export function foiaFileNameNeeded(
  documents: Array<{ title: string; pageUrl: string }>,
  document: { title: string; pageUrl: string },
): boolean {
  const sameTitle = documents.filter((item) => item.title === document.title).length > 1;
  const samePage = Boolean(document.pageUrl) && documents.filter((item) => item.pageUrl === document.pageUrl).length > 1;
  return sameTitle || samePage;
}

function nameFromUrl(fileUrl: string | null | undefined): string {
  const path = (fileUrl ?? "").split("?")[0]?.split("#")[0] ?? "";
  const slash = path.lastIndexOf("/");
  return slash >= 0 ? path.slice(slash + 1) : path;
}
