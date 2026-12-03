import type { MetadataRoute } from "next";
import { getDataset } from "@/lib/data";
import { buildCfrIndex, buildOperators, cfrHref, operatorHref, recordHref } from "@/lib/records";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const dataset = await getDataset();
  const now = new Date();
  const staticRoutes = ["/", "/operators", "/cfr", "/submit", "/sponsor", "/newsletter"].map((path) => ({
    url: absoluteUrl(path),
    lastModified: now,
    changeFrequency: "daily" as const,
    priority: path === "/" ? 1 : 0.7,
  }));

  const operators = buildOperators(dataset.records).map((operator) => ({
    url: absoluteUrl(operatorHref(operator.opid)),
    lastModified: operator.latest_date ? new Date(operator.latest_date) : now,
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  const sections = buildCfrIndex(dataset.records).map((section) => ({
    url: absoluteUrl(cfrHref(section.section)),
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: 0.5,
  }));

  const records = dataset.records.map((record) => ({
    url: absoluteUrl(recordHref(record)),
    lastModified: record.date ? new Date(record.date) : now,
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  return [...staticRoutes, ...operators, ...sections, ...records];
}
