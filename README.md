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
- `GET /api/admin/stats`
- `GET /api/admin/searches`
- `GET /api/admin/sponsors` and `POST /api/admin/sponsors`
- `POST /api/admin/seed`
- `POST /api/admin/import` with `{ "entries": [ ...up to 1000 records in the seed shape... ], "replaceExisting"?: boolean }`. Set `replaceExisting: true` only on the first chunk of a full reload so the old rows are deleted in the same transaction before that batch is upserted. Later chunks omit the flag. Incident ids in the full archive are prefixed (`GD-`, `GT-`, `HL-`, `LNG-`); enforcement CPF numbers stay unprefixed. `system_type` may be null. Optional `narrative` is stored on insert and updated on conflict when the new text is non-blank; a blank value leaves an existing narrative in place. Contact, preparer, and authorizer fields are not accepted.
- `GET /api/admin/digest` returns the Tuesday email (HTML and plain text) for a Resend broadcast
- `GET /api/enforcement-pdf/:cpf` returns `{ cpf, pdfUrl, documents, casePageUrl }`. Add `?redirect=1` to 302 to the primary PHMSA PDF.
