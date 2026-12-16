import type { MetadataRoute } from "next";
import { CRAWL_DELAY_SECONDS, crawlerDisallow } from "@/lib/crawler-policy";
import { absoluteUrl, siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: crawlerDisallow(),
      crawlDelay: CRAWL_DELAY_SECONDS,
    },
    sitemap: absoluteUrl("/sitemap.xml"),
    host: siteUrl,
  };
}
