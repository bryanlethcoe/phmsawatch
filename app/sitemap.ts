import type { MetadataRoute } from "next";
import { companySlugs } from "@/lib/company-read";
import { getSitemapSlice } from "@/lib/data";
import { interpretationIndex } from "@/lib/interpretation-index";
import { interpretationHref } from "@/lib/interpretations";
import { nrcHref } from "@/lib/nrc-display";
import { listNrcForBrowse } from "@/lib/nrc-read";
import { remember } from "@/lib/public-cache";
import { cfrHref, emptyFilters, operatorHref } from "@/lib/records";
import { absoluteUrl } from "@/lib/site";

export const revalidate = 604800;

const SITEMAP_URL_CAP = 4_000;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticRoutes = ["/", "/trends", "/outcomes", "/timelines", "/operators", "/companies", "/doj-cases", "/cfr", "/advisory-bulletins", "/interpretations", "/foia", "/failure-reports", "/research-and-development", "/source-data", "/corcoran-quotes", "/submit", "/sponsor", "/newsletter"].map((path) => ({
    url: absoluteUrl(path),
    lastModified: now,
    changeFrequency: "daily" as const,
    priority: path === "/" ? 1 : 0.7,
  }));

  const [slice, nrcRecords, slugs] = await Promise.all([
    getSitemapSlice(),
    remember(["sitemap-nrc-v1"], () => listNrcForBrowse({ ...emptyFilters(), recordType: "nrc" }, 300)),
    companySlugs(),
  ]);
  const companies = slugs.map((slug) => ({
    url: absoluteUrl(`/companies/${slug}`),
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));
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

  const nrcUrls = nrcRecords.map((record) => ({
    url: absoluteUrl(nrcHref(record.seqnos)),
    lastModified: record.received_on ? new Date(record.received_on) : now,
    changeFrequency: "weekly" as const,
    priority: 0.4,
  }));
  const interpretations = interpretationIndex.map((letter) => ({
    url: absoluteUrl(interpretationHref(letter.slug)),
    lastModified: letter.date ? new Date(letter.date) : now,
    changeFrequency: "monthly" as const,
    priority: 0.4,
  }));
  const room = Math.max(
    0,
    SITEMAP_URL_CAP -
      staticRoutes.length -
      operators.length -
      sections.length -
      nrcUrls.length -
      companies.length -
      interpretations.length,
  );
  const records = slice.records.slice(0, room).map((record) => ({
    url: absoluteUrl(`/records/${encodeURIComponent(record.id)}`),
    lastModified: record.date ? new Date(record.date) : now,
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  return [...staticRoutes, ...interpretations, ...companies, ...operators, ...sections, ...nrcUrls, ...records].slice(
    0,
    SITEMAP_URL_CAP,
  );
}
