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
  narrative TEXT,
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
  pdf_url TEXT,
  pdf_documents JSONB,
  pdf_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Existing databases: CREATE TABLE IF NOT EXISTS will not add new columns.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS pdf_url TEXT;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS pdf_documents JSONB;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS pdf_checked_at TIMESTAMPTZ;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS narrative TEXT;
-- NULL means the PHMSA import has not supplied NRC report numbers yet.
-- An empty array means the fields were present and held no report number.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS nrc_report_numbers TEXT[];
-- NULL means the enforcement import has not supplied Report_Number yet.
-- An empty array means the case cites no incident report.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS related_incident_reports JSONB;
-- How a proposed civil penalty was resolved. Null until an import supplies the export fields.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS resolution_type TEXT;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS resolution_date DATE;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS penalty_withdrawn_date DATE;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS penalty_reduction_basis TEXT[];
-- Current-dollar property damage from the incident filing, when the import supplies it. Not displayed.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS property_damage_current NUMERIC;

CREATE TABLE IF NOT EXISTS doj_case (
  id TEXT PRIMARY KEY,
  case_numbers TEXT[] NOT NULL DEFAULT '{}',
  civil_penalty NUMERIC,
  closed_date DATE,
  region TEXT,
  operators JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_url TEXT,
  data_as_of TEXT
);

CREATE TABLE IF NOT EXISTS doj_case_cpf (
  doj_id TEXT NOT NULL REFERENCES doj_case (id) ON DELETE CASCADE,
  cpf TEXT NOT NULL,
  PRIMARY KEY (doj_id, cpf)
);

CREATE INDEX IF NOT EXISTS doj_case_cpf_cpf_idx ON doj_case_cpf (cpf);

-- record_type is the docket "type". pipeline_type_raw is PHMSA's Pipeline_Type.
CREATE INDEX IF NOT EXISTS entries_type_idx ON entries (record_type);
CREATE INDEX IF NOT EXISTS entries_record_type_date_idx ON entries (record_type, event_date DESC);
CREATE INDEX IF NOT EXISTS entries_opid_idx ON entries (opid);
CREATE INDEX IF NOT EXISTS entries_opid_record_type_idx ON entries (opid, record_type);
CREATE INDEX IF NOT EXISTS entries_event_date_idx ON entries (event_date DESC);
CREATE INDEX IF NOT EXISTS entries_pipeline_type_idx ON entries (pipeline_type_raw);
CREATE INDEX IF NOT EXISTS entries_system_type_idx ON entries (system_type);
CREATE INDEX IF NOT EXISTS entries_status_idx ON entries (status);
CREATE INDEX IF NOT EXISTS entries_state_idx ON entries (state);
CREATE INDEX IF NOT EXISTS entries_region_idx ON entries (region);
CREATE INDEX IF NOT EXISTS entries_operator_name_idx ON entries (operator_name);
CREATE INDEX IF NOT EXISTS entries_event_year_idx ON entries (((EXTRACT(YEAR FROM event_date))::int));
CREATE INDEX IF NOT EXISTS entries_cfr_idx ON entries USING GIN (cfr_sections);

-- Contains-search indexes. Skip quietly when pg_trgm is not available.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  EXECUTE 'CREATE INDEX IF NOT EXISTS entries_operator_name_trgm_idx ON entries USING GIN (operator_name gin_trgm_ops)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS entries_title_trgm_idx ON entries USING GIN (title gin_trgm_ops)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS entries_case_id_trgm_idx ON entries USING GIN (case_or_report_id gin_trgm_ops)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS entries_city_trgm_idx ON entries USING GIN (city gin_trgm_ops)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS entries_opid_trgm_idx ON entries USING GIN (opid gin_trgm_ops)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS entries_status_trgm_idx ON entries USING GIN (status gin_trgm_ops)';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_trgm search indexes skipped: %', SQLERRM;
END $$;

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

-- Privacy-friendly attribution. No IP addresses. Existing databases keep the original table.
ALTER TABLE pageviews ADD COLUMN IF NOT EXISTS country TEXT;
ALTER TABLE pageviews ADD COLUMN IF NOT EXISTS region TEXT;
ALTER TABLE pageviews ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE pageviews ADD COLUMN IF NOT EXISTS referrer TEXT;
ALTER TABLE pageviews ADD COLUMN IF NOT EXISTS user_agent TEXT;
ALTER TABLE pageviews ADD COLUMN IF NOT EXISTS is_bot BOOLEAN;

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
CREATE INDEX IF NOT EXISTS entries_nrc_numbers_idx ON entries USING GIN (nrc_report_numbers);
CREATE INDEX IF NOT EXISTS entries_related_reports_idx ON entries USING GIN (related_incident_reports);

-- NRC initial notifications. Separate from PHMSA entries so a PHMSA replaceExisting
-- reload does not delete them, and so reports without an OpID stay out of the operator id.
CREATE TABLE IF NOT EXISTS nrc_reports (
  seqnos TEXT PRIMARY KEY,
  received_at TEXT,
  received_on DATE,
  call_type TEXT,
  responsible_company TEXT,
  responsible_org_type TEXT,
  company_key TEXT,
  incident_type TEXT,
  incident_cause TEXT,
  incident_datetime TEXT,
  incident_dtg TEXT,
  description TEXT,
  city TEXT,
  state TEXT,
  county TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  potential BOOLEAN NOT NULL DEFAULT false,
  offshore TEXT,
  fire_involved TEXT,
  any_evacuations TEXT,
  number_evacuated INTEGER,
  any_injuries TEXT,
  number_injured INTEGER,
  any_fatalities TEXT,
  number_fatalities INTEGER,
  federal_agencies TEXT,
  pipeline_type TEXT,
  dot_regulated TEXT,
  fixed_object_types JSONB NOT NULL DEFAULT '[]'::jsonb,
  platform_rig_name TEXT,
  platform_letter TEXT,
  location_area TEXT,
  location_block TEXT,
  ocsg_number TEXT,
  ocsp_number TEXT,
  materials JSONB NOT NULL DEFAULT '[]'::jsonb,
  match_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_year INTEGER,
  source_url TEXT,
  data_as_of TEXT,
  content_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS nrc_reports_received_idx ON nrc_reports (received_on DESC, seqnos);
CREATE INDEX IF NOT EXISTS nrc_reports_state_idx ON nrc_reports (state);
CREATE INDEX IF NOT EXISTS nrc_reports_company_key_idx ON nrc_reports (company_key);
CREATE INDEX IF NOT EXISTS nrc_reports_year_idx ON nrc_reports (((EXTRACT(YEAR FROM received_on))::int));

-- Safety-program families. Additive: entries and nrc_reports are not altered.
-- Operators sharing a current primary OpID on at least 3 of 8 programs.
CREATE TABLE IF NOT EXISTS operator (
  opid TEXT PRIMARY KEY,
  current_name TEXT NOT NULL,
  company_key TEXT,
  status TEXT,
  system_types TEXT[],
  first_seen DATE
);

CREATE TABLE IF NOT EXISTS operator_name_alias (
  opid TEXT NOT NULL REFERENCES operator (opid),
  name TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (opid, name)
);

CREATE TABLE IF NOT EXISTS safety_program_link (
  id BIGSERIAL PRIMARY KEY,
  submitting_opid TEXT NOT NULL,
  system_type TEXT NOT NULL,
  program TEXT NOT NULL,
  primary_opid TEXT NOT NULL,
  primary_label TEXT,
  status TEXT NOT NULL,
  enter_date DATE,
  exit_date DATE,
  record_source TEXT,
  sp_data_as_of TIMESTAMPTZ NOT NULL,
  snapshot_id TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS safety_program_link_submitter_idx ON safety_program_link (submitting_opid);
CREATE INDEX IF NOT EXISTS safety_program_link_primary_current_idx ON safety_program_link (primary_opid) WHERE status = 'Current';
CREATE INDEX IF NOT EXISTS safety_program_link_snapshot_idx ON safety_program_link (snapshot_id);

CREATE TABLE IF NOT EXISTS company (
  company_id BIGSERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'derived',
  opid_count INT
);

CREATE TABLE IF NOT EXISTS company_alias (
  company_id BIGINT NOT NULL REFERENCES company (company_id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  PRIMARY KEY (company_id, alias)
);

CREATE TABLE IF NOT EXISTS company_operator (
  company_id BIGINT NOT NULL REFERENCES company (company_id) ON DELETE CASCADE,
  opid TEXT NOT NULL REFERENCES operator (opid),
  link_strength INT,
  anchor_primary_opid TEXT,
  source TEXT NOT NULL DEFAULT 'phmsa_safety_program',
  as_of TIMESTAMPTZ,
  excluded BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (company_id, opid)
);

CREATE UNIQUE INDEX IF NOT EXISTS company_operator_active_opid_idx ON company_operator (opid) WHERE NOT excluded;

CREATE TABLE IF NOT EXISTS nrc_source_state (
  source_year INTEGER PRIMARY KEY,
  source_url TEXT NOT NULL,
  last_modified TEXT,
  etag TEXT,
  content_sha256 TEXT,
  qualified_count INTEGER,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- WMS activity id from the PHMSA enforcement export. Join key for FOIA packages. Not a display field.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS wms_activity_id TEXT;

-- PHMSA FOIA Electronic Reading Room, Category 4. Separate from entries.pdf_documents,
-- which a primis refetch overwrites.
CREATE TABLE IF NOT EXISTS foia_page (
  url TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  operator_heading TEXT,
  section TEXT,
  parent_url TEXT,
  http_status INTEGER,
  listed_on_main BOOLEAN NOT NULL DEFAULT true,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  hidden_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS foia_document (
  id TEXT PRIMARY KEY,
  page_url TEXT NOT NULL REFERENCES foia_page (url),
  file_url TEXT NOT NULL UNIQUE,
  file_name TEXT,
  file_type TEXT,
  title TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'PHMSA FOIA Electronic Reading Room',
  document_date TEXT,
  size_bytes BIGINT,
  page_count INTEGER,
  sha256 TEXT,
  is_scanned BOOLEAN NOT NULL DEFAULT false,
  is_compilation BOOLEAN NOT NULL DEFAULT false,
  operator_redacted BOOLEAN NOT NULL DEFAULT false,
  duplicate_of TEXT,
  classification TEXT NOT NULL,
  match_method TEXT,
  match_confidence TEXT CHECK (match_confidence IS NULL OR match_confidence IN ('high', 'medium', 'low')),
  wms_activity_id TEXT,
  notes TEXT,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  hidden_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS foia_document_page_idx ON foia_document (page_url);

CREATE TABLE IF NOT EXISTS foia_document_link (
  document_id TEXT NOT NULL REFERENCES foia_document (id) ON DELETE CASCADE,
  link_type TEXT NOT NULL CHECK (link_type IN ('case', 'incident', 'operator', 'nrc')),
  target_id TEXT NOT NULL,
  match_method TEXT,
  match_confidence TEXT NOT NULL CHECK (match_confidence IN ('high', 'medium', 'low')),
  reviewed BOOLEAN NOT NULL DEFAULT false,
  origin TEXT NOT NULL DEFAULT 'seed' CHECK (origin IN ('seed', 'crawler', 'review')),
  PRIMARY KEY (document_id, link_type, target_id)
);

CREATE INDEX IF NOT EXISTS foia_document_link_target_idx ON foia_document_link (link_type, target_id);

ALTER TABLE foia_document_link ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'seed';
ALTER TABLE foia_document_link DROP CONSTRAINT IF EXISTS foia_document_link_origin_check;
ALTER TABLE foia_document_link ADD CONSTRAINT foia_document_link_origin_check CHECK (origin IN ('seed', 'crawler', 'review'));

-- Medium, low, and unmatched files waiting for a person. High-confidence links are not queued.
CREATE TABLE IF NOT EXISTS foia_review (
  document_id TEXT PRIMARY KEY REFERENCES foia_document (id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS foia_crawl_state (
  id TEXT PRIMARY KEY,
  main_html_sha256 TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- First time a crawl confirmed this page or file was gone. Hidden only after 30 days of repeated 404s.
ALTER TABLE foia_page ADD COLUMN IF NOT EXISTS missing_since TIMESTAMPTZ;
ALTER TABLE foia_document ADD COLUMN IF NOT EXISTS missing_since TIMESTAMPTZ;

-- Hash of this file. A matching row means reads must not run the DDL above.
CREATE TABLE IF NOT EXISTS schema_revision (
  id INTEGER PRIMARY KEY,
  sql_hash TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
