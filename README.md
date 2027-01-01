# PHMSA Watch

Independent public tracker of PHMSA pipeline enforcement actions and operator incident / accident filings. Not affiliated with PHMSA or the U.S. Department of Transportation.

The site is a Next.js App Router application. Read pages use Postgres when `DATABASE_URL` is set and the `entries` table has rows. Otherwise they read `data/seed-data.json`, so a preview still renders before the database is provisioned.

## Scripts

```bash
npm install
npm run dev
npm run build
npm run seed   # requires DATABASE_URL; creates the schema and upserts the seed file
```

Copy `.env.example` to `.env` and fill in the values you have. Admin routes return `503` until `ADMIN_TOKEN` is set, and `401` when the bearer token does not match.

## Admin API

All admin routes expect `Authorization: Bearer $ADMIN_TOKEN`.

- `GET /api/admin/queue?status=pending`
- `POST /api/admin/approve` with `{ "id", "action": "approve" | "reject", "promote"?: boolean }`
- `GET /api/admin/stats` — existing totals stay in place. `visitor_attribution` adds 7-day and 30-day human vs suspected-bot pageviews, plus top countries, regions, and external referrers for human views. Raw IP addresses are not stored.
- `GET /api/admin/searches`
- `GET /api/admin/sponsors` and `POST /api/admin/sponsors`
- `POST /api/admin/seed`
- `POST /api/admin/import` accepts one of three bodies, not mixed. Chunks are at most 1000 records. `replaceExisting: true` on a PHMSA import deletes `entries` only. The same flag on an NRC import deletes `nrc_reports` only.
  - PHMSA: `{ "entries": [ ...seed shape... ], "replaceExisting"?: boolean }`. `violation_categories` drops outer straight double quotes, zero-width characters, and repeated spaces, then keeps one copy of each category. Incident ids in the full archive are prefixed (`GD-`, `GT-`, `HL-`, `LNG-`). Optional `narrative` is redacted for email addresses and phone numbers, stored on insert, and updated on conflict when the new text is non-blank. Optional `nrc_rpt_num` and `additional_nrc_report_numbers` (or `nrc_report_numbers`) are parsed into NRC report numbers. Placeholder text such as `NRC NOTIFICATION NOT REQUIRED` stores an empty list. A thousands-grouped run such as 14,771,001,477,264 is split into the 6- and 7-digit report numbers 1477100 and 1477264. An 8-digit token such as 14774171 is not truncated to a 7-digit NRC number. Omitting the fields leaves any numbers already stored. Contact, preparer, and authorizer fields are not accepted.
  - NRC: `{ "nrc": [ ...flattened oil-and-gas notifications... ], "replaceExisting"?: boolean }`. Upsert key is `seqnos`. Records outside the oil-and-gas subset, including drills, are rejected. Caller and reporter fields are not accepted. Structured fields decode HTML entities before `company_key` is built, collapse repeated spaces, and drop zero-width characters, trailing backticks or backslashes, and stray leading or trailing commas or semicolons. Location, platform, and material placeholders `N/A`, `NA`, and `NONE` store as null. `federal_agencies = "NONE"`, `UNKNOWN`, and CHRIS `NAN` stay. Description, additional info, and location text are redacted for emails, phone numbers, and cued personal names before the row is stored.
  - Enforcement incident links: `{ "enforcement_links": [ { "case_or_report_id": "42026025CAO", "related_incident_reports": [ { "system_label": "Hazardous Liquid", "report_number": "20260243" } ] } ] }`. This updates only that column on an existing enforcement case. A full `entries` row may include the same `related_incident_reports` array, or the raw `report_number` field (`Hazardous Liquid - 20260243`). Omitting it leaves stored links in place. An empty array clears them.
- Backfill enforcement links from the public export: `npx tsx scripts/parse-enforcement-links.ts "./PHMSA Pipeline Enforcement Raw Data.txt" --out ./enforcement-incident-links.json --chunks ./enforcement-link-chunks`
- `POST /api/admin/safety-programs` (Bearer `ADMIN_TOKEN`) loads PHMSA Safety Program rows and rebuilds company families. Operator, company, and primary names collapse repeated internal spaces. Historical spelling, including the okina backtick in `HAWAI`IGAS`, stays. Send at most 1000 wide rows. The first chunk uses `replace: true` (clears `safety_program_link` only). The last chunk uses `rebuild: true`. `data/company-overrides.json` is applied on every rebuild. `entries` and `nrc_reports` are not modified. Parse a workbook with `npx tsx scripts/parse-safety-program.ts ./Safety_Program_Data.xlsx --chunks ./safety-program-chunks`. Each chunk file is a request body. The preview reads `data/company-families.json` until that endpoint has been called.
- `POST /api/admin/cfr-sections` (Bearer `ADMIN_TOKEN`) rewrites `entries.cfr_sections` with the citation normalizer. It strips straight and curly single and double quotes, trims whitespace, drops trailing commas and semicolons, and collapses repeated spaces. The same case keeps one copy of each section. It does not delete cases. Body `{}` applies the rewrite and clears the trends cache. `{ "dry_run": true }` returns the same counts without writing. A second apply changes nothing.
- `POST /api/admin/doj` (Bearer `ADMIN_TOKEN`) replaces the DOJ case table. It does not change enforcement rows. Body: `{ "data_as_of": "2026-12-02", "cases": [ { "id": "42023011NOPV", "case_numbers": ["3:25-cv-01001"], "cpfs": ["42023011NOPV"], "civil_penalty": 1425000, "closed_date": "2025-12-31", "region": "Southwest", "operators": [{ "name": "PANHANDLE EASTERN PIPELINE CO", "opid": "15105" }], "source_url": "https://primis.phmsa.dot.gov/enforcement-data/case/42023011NOPV" } ] }`. Parse PHMSA's page-data with `npx tsx scripts/parse-doj.ts ./doj-cases-page-data.json --out ./doj.json`. The preview reads `data/doj-cases.json` until this endpoint has been called. Enforcement imports may also send `resolution_type`, `resolution_date`, `penalty_withdrawn_date` (or `Region_Withdrawn_Date`), and `basis_for_penalty_reduction`. Omitting them leaves stored values.
- `GET /api/cron/nrc` (Bearer `CRON_SECRET` or `ADMIN_TOKEN`) downloads the current-year and previous-year NRC workbooks on weekdays at 12:00 UTC (6:00 AM America/Chicago). The calendar year is computed in America/Chicago. A missing, empty, or `No Data` placeholder workbook is skipped. The run fails only when both years fail to download or parse, or when a workbook that has data cannot be parsed. Each year skips the parse when `Last-Modified` is unchanged. Qualifying reports upsert by NRC report number. Records are not deleted.
- `GET /api/admin/digest` returns the Tuesday and Friday email (HTML and plain text) for a Resend broadcast, including an unverified NRC section.
- Backfill a local workbook: `npx tsx scripts/parse-nrc.ts ./CY26.xlsx --out ./nrc-cy26.json --chunks ./nrc-chunks`
- `GET /api/enforcement-pdf/:cpf` returns `{ cpf, pdfUrl, documents, casePageUrl }`. Add `?redirect=1` to 302 to the primary PHMSA PDF.
