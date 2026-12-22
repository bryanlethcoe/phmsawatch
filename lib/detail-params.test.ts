import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailCanonicalPath, detailPath, isCfrSectionParam, isCompanySlug, isOperatorOpid, parseDetailVariant } from "@/lib/detail-params";

test("detail paths keep year and page and drop the first page", () => {
  assert.deepEqual(parseDetailVariant(undefined), { year: "", page: 1, npage: 1 });
  assert.deepEqual(parseDetailVariant(["y", "2024", "p", "2", "n", "3"]), { year: "2024", page: 2, npage: 3 });
  assert.equal(detailPath("/operators/40167", { year: "2024", page: 2, npage: 3 }), "/operators/40167/y/2024/p/2/n/3");
  assert.equal(detailPath("/operators/40167", { year: "2024", page: 1, npage: 1 }), "/operators/40167/y/2024");
  assert.equal(detailCanonicalPath("/cfr/195-452", ["p", "1"], { year: "", page: 1, npage: 1 }), "/cfr/195-452");
  assert.equal(detailCanonicalPath("/cfr/195-452", ["y", "2024"], { year: "2024", page: 1, npage: 1 }), null);
});

test("malformed detail variants and ids are rejected before a lookup", () => {
  assert.equal(parseDetailVariant(["p", "2", "y", "2024"]), null);
  assert.equal(parseDetailVariant(["y", "1899"]), null);
  assert.equal(parseDetailVariant(["y", "2024"], { year: false }), null);
  assert.equal(parseDetailVariant(["n", "2"], { npage: false }), null);
  assert.equal(parseDetailVariant(["p", "0"]), null);
  assert.deepEqual(parseDetailVariant(["p", "200000"]), { year: "", page: 100_000, npage: 1 });
  assert.equal(isOperatorOpid("40167"), true);
  assert.equal(isOperatorOpid("wp-login"), false);
  assert.equal(isCompanySlug("plains-all-american-pipeline"), true);
  assert.equal(isCompanySlug("WP-Login"), false);
  assert.equal(isCompanySlug("wp-login.php"), false);
  assert.equal(isCfrSectionParam("195-452-b-5"), true);
  assert.equal(isCfrSectionParam("195.452(b)(5)"), true);
  assert.equal(isCfrSectionParam('"195.452'), true);
  assert.equal(isCfrSectionParam("192-605-a,"), true);
  assert.equal(isCfrSectionParam("wp-login.php"), false);
  assert.equal(isCfrSectionParam(".."), false);
});

test("detail routes opt into weekly ISR and do not read searchParams", () => {
  const pages = [
    "app/records/[id]/page.tsx",
    "app/nrc/[seqnos]/page.tsx",
    "app/cfr/[section]/[[...variant]]/page.tsx",
    "app/operators/[opid]/[[...variant]]/page.tsx",
    "app/companies/[slug]/[[...variant]]/page.tsx",
    "app/timelines/[id]/page.tsx",
    "app/timelines/nrc/[seqnos]/page.tsx",
    "app/timelines/operators/[opid]/page.tsx",
  ];
  for (const file of pages) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /export const revalidate = 604800/);
    assert.match(source, /export const dynamicParams = true/);
    assert.match(source, /export async function generateStaticParams/);
    assert.equal(source.includes("searchParams"), false, file);
  }

  const record = readFileSync("app/records/[id]/page.tsx", "utf8");
  assert.match(record, /isStableRecordId/);
  assert.equal(record.includes("resolveEnforcementPdf"), false);
  assert.equal(record.includes("no-store"), false);

  const nrc = readFileSync("app/nrc/[seqnos]/page.tsx", "utf8");
  assert.match(nrc, /nrcNumberQuery/);

  const docs = readFileSync("lib/enforcement-docs.ts", "utf8");
  assert.equal(docs.includes("no-store"), false);
  assert.equal(docs.includes("UPDATE"), false);

  const cache = readFileSync("lib/public-cache.ts", "utf8");
  assert.match(cache, /revalidateTag\(PUBLIC_DATA_TAG, "max"\)/);
  assert.match(cache, /revalidatePath\("\/", "layout"\)/);

  const config = readFileSync("next.config.ts", "utf8");
  assert.match(config, /\/operators\/:opid\/y\/:year\/p\/:page\/n\/:npage/);
  assert.match(config, /\/cfr\/:section\/y\/:year/);
  assert.match(config, /\/companies\/:slug\/p\/:page\/n\/:npage/);
});
