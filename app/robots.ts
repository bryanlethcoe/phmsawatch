import type { MetadataRoute } from "next";
import { crawlerDisallow } from "@/lib/crawler-policy";
import { absoluteUrl, siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: crawlerDisallow(),
    },
    sitemap: absoluteUrl("/sitemap.xml"),
    host: siteUrl,
  };
}
