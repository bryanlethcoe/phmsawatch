import type { NextConfig } from "next";

const YEAR = "(?<year>(?:19|20)\\d{2})";
const PAGE = "(?<page>(?:[2-9]|[1-9]\\d{1,5}))";
const NPAGE = "(?<npage>(?:[2-9]|[1-9]\\d{1,5}))";

type QueryRedirect = {
  source: string;
  has: Array<{ type: "query"; key: string; value: string }>;
  destination: string;
  permanent: false;
};

/** Old filter query strings become path segments so the detail page can stay static. Most specific rule wins. */
function queryRedirect(source: string, has: Array<[string, string]>, destination: string): QueryRedirect {
  return {
    source,
    has: has.map(([key, value]) => ({ type: "query", key, value })),
    destination,
    permanent: false,
  };
}

const detailRedirects: QueryRedirect[] = [
  queryRedirect(
    "/operators/:opid",
    [
      ["year", YEAR],
      ["page", PAGE],
      ["npage", NPAGE],
    ],
    "/operators/:opid/y/:year/p/:page/n/:npage",
  ),
  queryRedirect("/operators/:opid", [["year", YEAR], ["page", PAGE]], "/operators/:opid/y/:year/p/:page"),
  queryRedirect("/operators/:opid", [["year", YEAR], ["npage", NPAGE]], "/operators/:opid/y/:year/n/:npage"),
  queryRedirect("/operators/:opid", [["page", PAGE], ["npage", NPAGE]], "/operators/:opid/p/:page/n/:npage"),
  queryRedirect("/operators/:opid", [["year", YEAR]], "/operators/:opid/y/:year"),
  queryRedirect("/operators/:opid", [["page", PAGE]], "/operators/:opid/p/:page"),
  queryRedirect("/operators/:opid", [["npage", NPAGE]], "/operators/:opid/n/:npage"),
  queryRedirect("/cfr/:section", [["year", YEAR], ["page", PAGE]], "/cfr/:section/y/:year/p/:page"),
  queryRedirect("/cfr/:section", [["year", YEAR]], "/cfr/:section/y/:year"),
  queryRedirect("/cfr/:section", [["page", PAGE]], "/cfr/:section/p/:page"),
  queryRedirect("/companies/:slug", [["page", PAGE], ["npage", NPAGE]], "/companies/:slug/p/:page/n/:npage"),
  queryRedirect("/companies/:slug", [["page", PAGE]], "/companies/:slug/p/:page"),
  queryRedirect("/companies/:slug", [["npage", NPAGE]], "/companies/:slug/n/:npage"),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pg"],
  outputFileTracingIncludes: {
    "/api/research-search": ["./data/rosap-pages.json.gz"],
  },
  async redirects() {
    return detailRedirects;
  },
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icon" }];
  },
};

export default nextConfig;
