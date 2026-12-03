-- PHMSA Watch schema. Idempotent: safe to run on every boot and every admin seed.
-- Requires Postgres 13+ (gen_random_uuid).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS entries (
  case_or_report_id TEXT PRIMARY KEY,
  record_type TEXT NOT NULL,
  opid TEXT NOT NULL,
  operator_name TEXT NOT NULL,
  system_type TEXT,
  pipeline_type_raw TEXT,
  state TEXT,
  region TEXT,
  case_type TEXT,
  how_discovered TEXT,
  event_date DATE,
  closed_date DATE,
  latest_order_type TEXT,
  latest_order_date DATE,
  title TEXT NOT NULL,
  summary TEXT,
  violation_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  cfr_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  notice_actions TEXT,
  cause TEXT,
  subcause TEXT,
  commodity TEXT,
  city TEXT,
  facility_name TEXT,
  proposed_penalty NUMERIC,
  assessed_penalty NUMERIC,
  collected_penalty NUMERIC,
  status TEXT,
  source_url TEXT,
  source_page TEXT,
  data_as_of TEXT,
  fatalities INTEGER,
  injuries INTEGER,
  property_damage NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS entries_record_type_date_idx ON entries (record_type, event_date DESC);
CREATE INDEX IF NOT EXISTS entries_opid_idx ON entries (opid);
CREATE INDEX IF NOT EXISTS entries_system_type_idx ON entries (system_type);
CREATE INDEX IF NOT EXISTS entries_state_idx ON entries (state);
CREATE INDEX IF NOT EXISTS entries_region_idx ON entries (region);
CREATE INDEX IF NOT EXISTS entries_cfr_idx ON entries USING GIN (cfr_sections);

CREATE TABLE IF NOT EXISTS submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('missed_filing', 'correction', 'context')),
  submitter_name TEXT,
  submitter_email TEXT,
  operator_name TEXT,
  opid TEXT,
  case_or_report_id TEXT,
  record_type TEXT,
  system_type TEXT,
  state TEXT,
  region TEXT,
  event_date DATE,
  title TEXT,
  note TEXT NOT NULL,
  source_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS submissions_status_idx ON submissions (status, created_at DESC);

CREATE TABLE IF NOT EXISTS signups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  resend_contact_id TEXT,
  resend_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS zero_result_searches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  query TEXT NOT NULL DEFAULT '',
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS zero_searches_created_idx ON zero_result_searches (created_at DESC);

CREATE TABLE IF NOT EXISTS pageviews (
  id BIGSERIAL PRIMARY KEY,
  path TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pageviews_created_idx ON pageviews (created_at DESC);

CREATE TABLE IF NOT EXISTS sponsor_weeks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sponsor_slug TEXT NOT NULL CHECK (sponsor_slug ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  sponsor_name TEXT NOT NULL,
  tagline TEXT,
  target_url TEXT NOT NULL,
  week_start DATE NOT NULL,
  week_end DATE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sponsor_weeks_range CHECK (week_end IS NULL OR week_end >= week_start)
);

CREATE INDEX IF NOT EXISTS sponsor_weeks_active_idx ON sponsor_weeks (active, week_start DESC);

CREATE TABLE IF NOT EXISTS sponsor_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  website TEXT,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sponsor_clicks (
  id BIGSERIAL PRIMARY KEY,
  sponsor_slug TEXT NOT NULL,
  target_url TEXT,
  referrer TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sponsor_clicks_slug_idx ON sponsor_clicks (sponsor_slug, created_at DESC);

CREATE TABLE IF NOT EXISTS errors (
  id BIGSERIAL PRIMARY KEY,
  source TEXT NOT NULL,
  message TEXT NOT NULL,
  detail JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS errors_created_idx ON errors (created_at DESC);
