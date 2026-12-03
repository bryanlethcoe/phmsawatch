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
- `GET /api/admin/digest` returns the Tuesday email (HTML and plain text) for a Resend broadcast
