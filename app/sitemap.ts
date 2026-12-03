import type { MetadataRoute } from "next";
import { getSitemapSlice } from "@/lib/data";
import { cfrHref, operatorHref } from "@/lib/records";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

const SITEMAP_URL_CAP = 2_000;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticRoutes = ["/", "/operators", "/cfr", "/submit", "/sponsor", "/newsletter"].map((path) => ({
    url: absoluteUrl(path),
    lastModified: now,
    changeFrequency: "daily" as const,
    priority: path === "/" ? 1 : 0.7,
  }));

  const slice = await getSitemapSlice();
  const operators = slice.operators.map((operator) => ({
    url: absoluteUrl(operatorHref(operator.opid)),
    lastModified: operator.latest ? new Date(operator.latest) : now,
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  const sections = slice.sections.map((section) => ({
    url: absoluteUrl(cfrHref(section)),
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: 0.5,
  }));

  const room = Math.max(0, SITEMAP_URL_CAP - staticRoutes.length - operators.length - sections.length);
  const records = slice.records.slice(0, room).map((record) => ({
    url: absoluteUrl(`/records/${encodeURIComponent(record.id)}`),
    lastModified: record.date ? new Date(record.date) : now,
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  return [...staticRoutes, ...operators, ...sections, ...records].slice(0, SITEMAP_URL_CAP);
}
