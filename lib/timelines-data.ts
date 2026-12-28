import { cache } from "react";
import { canQueryDatabase, ensureSchemaOnce, logError, markDatabaseDown, query, rowToRecord, type EntryRow } from "@/lib/db";
import { listDojCases, type DojCase } from "@/lib/doj";
import { displayedRelatedReports } from "@/lib/enforcement-link-data";
import type { RelatedIncidentReport } from "@/lib/incident-links";
import { nrcMismatchNotesForIncident } from "@/lib/incident-nrc-mismatch-notes";
import { displayedNrcNumbers } from "@/lib/nrc-examples";
import {
  verifiedIncidentIdsForCase,
  verifiedMissingCaseIds,
  verifiedMissingIncidentIds,
} from "@/lib/verified-missing-incident-links";
import { allNrcMismatchNotes } from "@/lib/incident-nrc-mismatch-notes";
import { nrcStored } from "@/lib/nrc-read";
import { loadNrcSeed } from "@/lib/nrc-seed";
import { NRC_LIST_COLUMNS, rowToNrc } from "@/lib/nrc-store";
import { familySearchNames, listFamilies } from "@/lib/company-read";
import { redactNarrative } from "@/lib/redact";
import { timelineSearchDoc, type TimelineSearchDoc } from "@/lib/timeline-search";
import type { CompanyFamily } from "@/lib/company-families";
import { isUndefinedColumn } from "@/lib/pageview";
import { remember } from "@/lib/public-cache";
import { loadSeed } from "@/lib/seed";
import {
  buildCaseOnlyEvent,
  buildIncidentEvent,
  buildNrcOnlyEvent,
  coverageFromEvents,
  eventTouchesOperator,
  operatorStats,
  type OperatorTimelineStats,
  type TimelineCoverage,
  type TimelineEvent,
} from "@/lib/timelines";
import type { NrcReport, PhmsaRecord } from "@/lib/types";
import type { DojResolution } from "@/lib/penalty";

const TIMELINE_SELECT = `
  case_or_report_id,
  record_type,
  opid,
  operator_name,
  system_type,
  pipeline_type_raw,
  state,
  region,
  case_type,
  how_discovered,
  event_date::text AS event_date,
  closed_date::text AS closed_date,
  latest_order_type,
  latest_order_date::text AS latest_order_date,
  title,
  summary,
  narrative,
  violation_categories,
  cfr_sections,
  notice_actions,
  cause,
  subcause,
  commodity,
  city,
  facility_name,
  proposed_penalty,
  assessed_penalty,
  collected_penalty,
  resolution_type,
  resolution_date::text AS resolution_date,
  penalty_withdrawn_date::text AS penalty_withdrawn_date,
  penalty_reduction_basis,
  status,
  source_url,
  source_page,
  data_as_of,
  fatalities,
  injuries,
  property_damage,
  nrc_report_numbers,
  related_incident_reports
`;

const TIMELINE_SELECT_BASE = `
  case_or_report_id,
  record_type,
  opid,
  operator_name,
  system_type,
  pipeline_type_raw,
  state,
  region,
  case_type,
  how_discovered,
  event_date::text AS event_date,
  closed_date::text AS closed_date,
  latest_order_type,
  latest_order_date::text AS latest_order_date,
  title,
  summary,
  narrative,
  violation_categories,
  cfr_sections,
  notice_actions,
  cause,
  subcause,
  commodity,
  city,
  facility_name,
  proposed_penalty,
  assessed_penalty,
  collected_penalty,
  status,
  source_url,
  source_page,
  data_as_of,
  fatalities,
  injuries,
  property_damage,
  nrc_report_numbers,
  related_incident_reports
`;

export interface TimelineCatalog {
  source: "postgres" | "seed";
  events: TimelineEvent[];
  coverage: TimelineCoverage;
  operators: { opid: string; operator_name: string; linkedCases: number }[];
  searchDocs: Map<string, TimelineSearchDoc>;
  aliasesByOpid: Map<string, string[]>;
  companyNamesByOpid: Map<string, string[]>;
}

export interface OperatorTimelineLoad {
  source: "postgres" | "seed";
  opid: string;
  operator_name: string;
  events: TimelineEvent[];
  nrcOnly: TimelineEvent[];
  stats: OperatorTimelineStats;
}

interface CatalogPayload {
  source: "postgres" | "seed";
  enforcementCases: number;
  nrcIncidentWithoutEnforcement: number;
  cases: PhmsaRecord[];
  incidents: PhmsaRecord[];
  nrc: NrcReport[];
}

export const loadTimelineCatalog = cache(async (): Promise<TimelineCatalog> => {
  const payload = await loadCatalogPayload();
  const doj = dojMap(await listDojCases().then((result) => result.cases));
  const events = sortEvents(buildLinkedEvents(payload, doj));
  const coverage = coverageFromEvents(events, {
    enforcementCases: payload.enforcementCases,
    nrcIncidentWithoutEnforcement: payload.nrcIncidentWithoutEnforcement,
  });
  const aliasesByOpid = aliasesFromRecords([...payload.cases, ...payload.incidents]);
  const companyNamesByOpid = companyNamesFromFamilies(await listFamilies());
  return {
    source: payload.source,
    events,
    coverage,
    operators: operatorChoices(events),
    searchDocs: buildSearchDocs(payload, events, aliasesByOpid, companyNamesByOpid),
    aliasesByOpid,
    companyNamesByOpid,
  };
});

export async function loadTimelineEvent(id: string): Promise<{ source: "postgres" | "seed"; event: TimelineEvent | null; related: TimelineEvent[] }> {
  const catalog = await loadTimelineCatalog();
  const linked = catalog.events.find((event) => event.id === id);
  if (linked) return { source: catalog.source, event: linked, related: [] };

  const record = await loadRecord(id);
  if (record?.record_type === "incident") {
    const event = await buildEventForIncident(record, catalog.source);
    return { source: catalog.source, event, related: [] };
  }
  if (record?.record_type === "enforcement") {
    const refs = displayedRelatedReports(record);
    const verifiedIds = verifiedIncidentIdsForCase(record.case_or_report_id);
    if (refs.length === 0 && verifiedIds.length === 0) {
      const doj = dojMap(await listDojCases().then((result) => result.cases));
      return { source: catalog.source, event: buildCaseOnlyEvent(record, doj.get(record.case_or_report_id) ?? null), related: [] };
    }
    const related = catalog.events.filter((event) => event.cases.some((item) => item.case_or_report_id === record.case_or_report_id));
    if (related.length === 1) return { source: catalog.source, event: related[0] ?? null, related: [] };
    return { source: catalog.source, event: related[0] ?? null, related };
  }

  const cited = catalog.events.find((event) => event.incident?.report_id === id);
  if (cited) return { source: catalog.source, event: cited, related: [] };
  return { source: catalog.source, event: null, related: [] };
}

export async function loadNrcTimeline(seqnos: string): Promise<{ source: "postgres" | "seed"; events: TimelineEvent[] }> {
  const catalog = await loadTimelineCatalog();
  const linked = catalog.events.filter((event) => event.nrc.some((item) => item.seqnos === seqnos) || event.incident?.nrc_report_numbers.includes(seqnos));
  if (linked.length > 0) return { source: catalog.source, events: linked };

  const incidents = await loadIncidentsForNrc(seqnos);
  if (incidents.length === 0) {
    const report = await loadNrcReports([seqnos]).then((rows) => rows[0] ?? null);
    if (!report && !(await nrcKnown(seqnos))) return { source: catalog.source, events: [] };
    return { source: catalog.source, events: [buildNrcOnlyEvent(seqnos, report)] };
  }
  const events = await Promise.all(incidents.map((incident) => buildEventForIncident(incident, catalog.source)));
  return { source: catalog.source, events };
}

export async function loadOperatorTimeline(opid: string): Promise<OperatorTimelineLoad | null> {
  const catalog = await loadTimelineCatalog();
  const events = catalog.events.filter((event) => eventTouchesOperator(event, opid));
  const nrcOnly = await loadOperatorNrcOnlyEvents(opid, catalog);
  const name =
    events.find((event) => event.opid === opid)?.operator_name ??
    events.flatMap((event) => event.cases).find((item) => item.opid === opid)?.operator_name ??
    nrcOnly[0]?.operator_name ??
    (await operatorName(opid));
  if (!name && events.length === 0 && nrcOnly.length === 0) return null;
  return {
    source: catalog.source,
    opid,
    operator_name: name ?? `OpID ${opid}`,
    events: sortEvents(events),
    nrcOnly: sortEvents(nrcOnly),
    stats: operatorStats(opid, name ?? `OpID ${opid}`, events, nrcOnly),
  };
}

async function loadCatalogPayload(): Promise<CatalogPayload> {
  if (!canQueryDatabase()) return seedCatalogPayload();
  try {
    const live = await remember(["incident-enforcement-timelines-v2"], loadPostgresCatalog);
    if (live) return live;
  } catch (error) {
    markDatabaseDown();
    await logError("loadTimelineCatalog", error);
  }
  return seedCatalogPayload();
}

async function loadPostgresCatalog(): Promise<CatalogPayload | null> {
  await ensureSchemaOnce();
  const counts = await query<{ enforcement: number; incidents: number }>(
    `SELECT
       count(*) FILTER (WHERE record_type = 'enforcement')::int AS enforcement,
       count(*) FILTER (WHERE record_type = 'incident')::int AS incidents
     FROM entries`,
  );
  if ((counts[0]?.enforcement ?? 0) === 0 && (counts[0]?.incidents ?? 0) === 0) return null;
  const cases = await queryTimelineRows(
    `SELECT ${TIMELINE_SELECT}
     FROM entries
     WHERE record_type = 'enforcement'
       AND related_incident_reports IS NOT NULL
       AND jsonb_array_length(related_incident_reports) > 0`,
    `SELECT ${TIMELINE_SELECT_BASE}
     FROM entries
     WHERE record_type = 'enforcement'
       AND related_incident_reports IS NOT NULL
       AND jsonb_array_length(related_incident_reports) > 0`,
  );
  const verifiedCases = verifiedMissingCaseIds().length
    ? await queryTimelineRows(
        `SELECT ${TIMELINE_SELECT} FROM entries WHERE record_type = 'enforcement' AND case_or_report_id = ANY($1::text[])`,
        `SELECT ${TIMELINE_SELECT_BASE} FROM entries WHERE record_type = 'enforcement' AND case_or_report_id = ANY($1::text[])`,
        [verifiedMissingCaseIds()],
      )
    : [];
  const allCases = uniqueCases([...cases, ...verifiedCases]);
  const citedIds = [
    ...new Set([
      ...allCases.flatMap((record) => displayedRelatedReports(record).map((ref) => ref.report_id)),
      ...verifiedMissingIncidentIds(),
    ]),
  ];
  const incidents = citedIds.length
    ? await queryTimelineRows(
        `SELECT ${TIMELINE_SELECT} FROM entries WHERE record_type = 'incident' AND case_or_report_id = ANY($1::text[])`,
        `SELECT ${TIMELINE_SELECT_BASE} FROM entries WHERE record_type = 'incident' AND case_or_report_id = ANY($1::text[])`,
        [citedIds],
      )
    : [];
  const nrcNumbers = [
    ...new Set([
      ...incidents.flatMap((record) => displayedNrcNumbers(record)),
      ...incidents.flatMap((record) => nrcMismatchNotesForIncident(record.case_or_report_id).map((note) => note.verified_nrc)),
    ]),
  ];
  const nrc = await loadNrcReports(nrcNumbers);
  const missingEnforcement = await query<{ n: number }>(
    `SELECT count(*)::int AS n
     FROM entries i
     WHERE i.record_type = 'incident'
       AND i.nrc_report_numbers IS NOT NULL
       AND cardinality(i.nrc_report_numbers) > 0
       AND NOT EXISTS (
         SELECT 1
         FROM entries e
         CROSS JOIN LATERAL jsonb_array_elements(COALESCE(e.related_incident_reports, '[]'::jsonb)) AS ref(item)
         WHERE e.record_type = 'enforcement'
           AND ref.item->>'report_id' = i.case_or_report_id
       )`,
  );
  return {
    source: "postgres",
    enforcementCases: counts[0]?.enforcement ?? 0,
    nrcIncidentWithoutEnforcement: missingEnforcement[0]?.n ?? 0,
    cases: allCases,
    incidents,
    nrc,
  };
}

function seedCatalogPayload(): CatalogPayload {
  const records = loadSeed().records;
  const cases = records.filter(
    (record) =>
      record.record_type === "enforcement" &&
      (displayedRelatedReports(record).length > 0 || verifiedIncidentIdsForCase(record.case_or_report_id).length > 0),
  );
  const cited = new Set([
    ...cases.flatMap((record) => displayedRelatedReports(record).map((ref) => ref.report_id)),
    ...cases.flatMap((record) => verifiedIncidentIdsForCase(record.case_or_report_id)),
  ]);
  const incidents = records.filter((record) => record.record_type === "incident" && cited.has(record.case_or_report_id));
  const nrcNumbers = new Set([
    ...incidents.flatMap((record) => displayedNrcNumbers(record)),
    ...incidents.flatMap((record) => nrcMismatchNotesForIncident(record.case_or_report_id).map((note) => note.verified_nrc)),
  ]);
  const nrc = loadNrcSeed().records.filter((record) => nrcNumbers.has(record.seqnos));
  const nrcIncidentWithoutEnforcement = records.filter(
    (record) => record.record_type === "incident" && displayedNrcNumbers(record).length > 0 && !cited.has(record.case_or_report_id),
  ).length;
  return {
    source: "seed",
    enforcementCases: records.filter((record) => record.record_type === "enforcement").length,
    nrcIncidentWithoutEnforcement,
    cases,
    incidents,
    nrc,
  };
}

function buildLinkedEvents(payload: CatalogPayload, doj: Map<string, DojResolution>): TimelineEvent[] {
  const incidents = new Map(payload.incidents.map((record) => [record.case_or_report_id, record]));
  const nrcReports = new Map(payload.nrc.map((record) => [record.seqnos, record]));
  const casesByIncident = new Map<string, PhmsaRecord[]>();
  const citedById = new Map<string, RelatedIncidentReport>();
  const verifiedByIncident = new Map<string, Set<string>>();
  for (const record of payload.cases) {
    for (const ref of displayedRelatedReports(record)) {
      const list = casesByIncident.get(ref.report_id) ?? [];
      list.push(record);
      casesByIncident.set(ref.report_id, list);
      if (!citedById.has(ref.report_id)) citedById.set(ref.report_id, ref);
    }
    for (const reportId of verifiedIncidentIdsForCase(record.case_or_report_id)) {
      const alreadyCited = displayedRelatedReports(record).some((ref) => ref.report_id === reportId);
      if (alreadyCited) continue;
      const list = casesByIncident.get(reportId) ?? [];
      list.push(record);
      casesByIncident.set(reportId, list);
      const verified = verifiedByIncident.get(reportId) ?? new Set<string>();
      verified.add(record.case_or_report_id);
      verifiedByIncident.set(reportId, verified);
    }
  }
  return [...casesByIncident.entries()].map(([reportId, cases]) => {
    const incident = incidents.get(reportId) ?? null;
    const nrcNumbers = incident ? displayedNrcNumbers(incident) : [];
    return buildIncidentEvent({
      reportId,
      incident,
      cited: citedById.get(reportId) ?? null,
      nrcNumbers,
      nrcReports,
      cases: uniqueCases(cases),
      verifiedCaseIds: [...(verifiedByIncident.get(reportId) ?? [])],
      mismatchNotes: nrcMismatchNotesForIncident(reportId),
      dojByCpf: doj,
    });
  });
}

async function buildEventForIncident(incident: PhmsaRecord, source: "postgres" | "seed"): Promise<TimelineEvent> {
  const catalog = await loadTimelineCatalog();
  const existing = catalog.events.find((event) => event.id === incident.case_or_report_id);
  if (existing) return existing;
  const mismatchNotes = nrcMismatchNotesForIncident(incident.case_or_report_id);
  const nrcNumbers = displayedNrcNumbers(incident);
  const nrc = await loadNrcReports([...nrcNumbers, ...mismatchNotes.map((note) => note.verified_nrc)]);
  void source;
  const doj = dojMap(await listDojCases().then((result) => result.cases));
  const citing = await loadCasesCiting(incident.case_or_report_id);
  const reportNumberIds = new Set(
    citing.filter((record) => displayedRelatedReports(record).some((ref) => ref.report_id === incident.case_or_report_id)).map((record) => record.case_or_report_id),
  );
  return buildIncidentEvent({
    reportId: incident.case_or_report_id,
    incident,
    nrcNumbers,
    nrcReports: new Map(nrc.map((record) => [record.seqnos, record])),
    cases: citing,
    verifiedCaseIds: citing.filter((record) => !reportNumberIds.has(record.case_or_report_id)).map((record) => record.case_or_report_id),
    mismatchNotes,
    dojByCpf: doj,
  });
}

async function loadOperatorNrcOnlyEvents(opid: string, catalog: TimelineCatalog): Promise<TimelineEvent[]> {
  const linkedIds = new Set(catalog.events.map((event) => event.id));
  const incidents = await loadOperatorNrcIncidents(opid);
  const pending = incidents.filter((record) => !linkedIds.has(record.case_or_report_id) && displayedNrcNumbers(record).length > 0);
  if (pending.length === 0) return [];
  const nrc = await loadNrcReports([
    ...new Set([
      ...pending.flatMap((record) => displayedNrcNumbers(record)),
      ...pending.flatMap((record) => nrcMismatchNotesForIncident(record.case_or_report_id).map((note) => note.verified_nrc)),
    ]),
  ]);
  const nrcReports = new Map(nrc.map((record) => [record.seqnos, record]));
  const doj = dojMap(await listDojCases().then((result) => result.cases));
  return pending.map((incident) =>
    buildIncidentEvent({
      reportId: incident.case_or_report_id,
      incident,
      nrcNumbers: displayedNrcNumbers(incident),
      nrcReports,
      cases: [],
      mismatchNotes: nrcMismatchNotesForIncident(incident.case_or_report_id),
      dojByCpf: doj,
    }),
  );
}

async function loadOperatorNrcIncidents(opid: string): Promise<PhmsaRecord[]> {
  if (canQueryDatabase()) {
    try {
      return await remember(["operator-nrc-incidents-v1", opid], async () => {
        await ensureSchemaOnce();
        return queryTimelineRows(
          `SELECT ${TIMELINE_SELECT}
           FROM entries
           WHERE record_type = 'incident'
             AND opid = $1
             AND nrc_report_numbers IS NOT NULL
             AND cardinality(nrc_report_numbers) > 0`,
          `SELECT ${TIMELINE_SELECT_BASE}
           FROM entries
           WHERE record_type = 'incident'
             AND opid = $1
             AND nrc_report_numbers IS NOT NULL
             AND cardinality(nrc_report_numbers) > 0`,
          [opid],
        );
      });
    } catch (error) {
      markDatabaseDown();
      await logError("loadOperatorNrcIncidents", error, { opid });
    }
  }
  return loadSeed().records.filter(
    (record) => record.record_type === "incident" && record.opid === opid && displayedNrcNumbers(record).length > 0,
  );
}

async function loadRecord(id: string): Promise<PhmsaRecord | null> {
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const rows = await queryTimelineRows(
        `SELECT ${TIMELINE_SELECT} FROM entries WHERE case_or_report_id = $1`,
        `SELECT ${TIMELINE_SELECT_BASE} FROM entries WHERE case_or_report_id = $1`,
        [id],
      );
      if (rows[0]) return rows[0];
    } catch (error) {
      markDatabaseDown();
      await logError("loadTimelineRecord", error, { id });
    }
  }
  return loadSeed().records.find((record) => record.case_or_report_id === id) ?? null;
}

async function loadCasesCiting(reportId: string): Promise<PhmsaRecord[]> {
  const catalog = await loadTimelineCatalog();
  const fromCatalog = catalog.events.find((event) => event.id === reportId);
  if (fromCatalog) {
    const ids = fromCatalog.cases.map((item) => item.case_or_report_id);
    const loaded = await Promise.all(ids.map((id) => loadRecord(id)));
    return loaded.filter((record): record is PhmsaRecord => record != null);
  }
  const verifiedIds = verifiedMissingCaseIds().filter((cpf) => verifiedIncidentIdsForCase(cpf).includes(reportId));
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const cited = await queryTimelineRows(
        `SELECT ${TIMELINE_SELECT}
         FROM entries
         WHERE record_type = 'enforcement'
           AND related_incident_reports @> $1::jsonb`,
        `SELECT ${TIMELINE_SELECT_BASE}
         FROM entries
         WHERE record_type = 'enforcement'
           AND related_incident_reports @> $1::jsonb`,
        [JSON.stringify([{ report_id: reportId }])],
      );
      const verified = verifiedIds.length
        ? await queryTimelineRows(
            `SELECT ${TIMELINE_SELECT} FROM entries WHERE record_type = 'enforcement' AND case_or_report_id = ANY($1::text[])`,
            `SELECT ${TIMELINE_SELECT_BASE} FROM entries WHERE record_type = 'enforcement' AND case_or_report_id = ANY($1::text[])`,
            [verifiedIds],
          )
        : [];
      return uniqueCases([...cited, ...verified]);
    } catch (error) {
      markDatabaseDown();
      await logError("loadCasesCiting", error, { reportId });
    }
  }
  return loadSeed().records.filter(
    (record) =>
      record.record_type === "enforcement" &&
      (displayedRelatedReports(record).some((ref) => ref.report_id === reportId) || verifiedIncidentIdsForCase(record.case_or_report_id).includes(reportId)),
  );
}

async function loadIncidentsForNrc(seqnos: string): Promise<PhmsaRecord[]> {
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const listed = await queryTimelineRows(
        `SELECT ${TIMELINE_SELECT}
         FROM entries
         WHERE record_type = 'incident' AND nrc_report_numbers @> ARRAY[$1]::text[]`,
        `SELECT ${TIMELINE_SELECT_BASE}
         FROM entries
         WHERE record_type = 'incident' AND nrc_report_numbers @> ARRAY[$1]::text[]`,
        [seqnos],
      );
      const verifiedIds = allNrcMismatchNotes()
        .filter((note) => note.verified_nrc === seqnos)
        .map((note) => note.incident_id);
      const verified = verifiedIds.length
        ? await queryTimelineRows(
            `SELECT ${TIMELINE_SELECT} FROM entries WHERE record_type = 'incident' AND case_or_report_id = ANY($1::text[])`,
            `SELECT ${TIMELINE_SELECT_BASE} FROM entries WHERE record_type = 'incident' AND case_or_report_id = ANY($1::text[])`,
            [verifiedIds],
          )
        : [];
      const seen = new Set<string>();
      return [...listed, ...verified].filter((record) => {
        if (seen.has(record.case_or_report_id)) return false;
        seen.add(record.case_or_report_id);
        return true;
      });
    } catch (error) {
      markDatabaseDown();
      await logError("loadIncidentsForNrc", error, { seqnos });
    }
  }
  return loadSeed().records.filter(
    (record) =>
      record.record_type === "incident" &&
      (displayedNrcNumbers(record).includes(seqnos) || nrcMismatchNotesForIncident(record.case_or_report_id).some((note) => note.verified_nrc === seqnos)),
  );
}

async function loadNrcReports(seqnos: string[]): Promise<NrcReport[]> {
  const wanted = [...new Set(seqnos.filter(Boolean))];
  if (wanted.length === 0) return [];
  const stored = await nrcStored();
  if (stored) {
    const rows = await query<Record<string, unknown>>(
      `SELECT ${NRC_LIST_COLUMNS}, description FROM nrc_reports WHERE seqnos = ANY($1::text[])`,
      [wanted],
    );
    return rows.map((row) => rowToNrc(row, true)).filter((record): record is NrcReport => record != null);
  }
  const known = new Map(loadNrcSeed().records.map((record) => [record.seqnos, record]));
  return wanted.map((id) => known.get(id)).filter((record): record is NrcReport => record != null);
}

async function nrcKnown(seqnos: string): Promise<boolean> {
  const reports = await loadNrcReports([seqnos]);
  return reports.length > 0;
}

async function operatorName(opid: string): Promise<string | null> {
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const rows = await query<{ operator_name: string }>(
        `SELECT MODE() WITHIN GROUP (ORDER BY operator_name) AS operator_name FROM entries WHERE opid = $1`,
        [opid],
      );
      return rows[0]?.operator_name ?? null;
    } catch (error) {
      markDatabaseDown();
      await logError("timelineOperatorName", error, { opid });
    }
  }
  return loadSeed().records.find((record) => record.opid === opid)?.operator_name ?? null;
}

async function queryTimelineRows(fullSql: string, baseSql: string, params: unknown[] = []): Promise<PhmsaRecord[]> {
  try {
    const rows = await query<EntryRow>(fullSql, params);
    return rows.map(rowToRecord).filter((record): record is PhmsaRecord => record != null);
  } catch (error) {
    if (!isUndefinedColumn(error)) throw error;
    const rows = await query<EntryRow>(baseSql, params);
    return rows.map((row) =>
      rowToRecord({
        ...row,
        resolution_type: undefined,
        resolution_date: undefined,
        penalty_withdrawn_date: undefined,
        penalty_reduction_basis: undefined,
      }),
    ).filter((record): record is PhmsaRecord => record != null);
  }
}

function dojMap(cases: DojCase[]): Map<string, DojResolution> {
  const map = new Map<string, DojResolution>();
  for (const item of cases) {
    const resolution = { civil_penalty: item.civil_penalty, case_numbers: item.case_numbers, cpfs: item.cpfs };
    for (const cpf of item.cpfs) map.set(cpf, resolution);
  }
  return map;
}

function uniqueCases(cases: PhmsaRecord[]): PhmsaRecord[] {
  const seen = new Set<string>();
  const unique: PhmsaRecord[] = [];
  for (const record of cases) {
    if (seen.has(record.case_or_report_id)) continue;
    seen.add(record.case_or_report_id);
    unique.push(record);
  }
  return unique.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.case_or_report_id.localeCompare(b.case_or_report_id));
}

function sortEvents(events: TimelineEvent[]): TimelineEvent[] {
  return [...events].sort((a, b) => (b.latest_date ?? "").localeCompare(a.latest_date ?? "") || a.id.localeCompare(b.id));
}

function operatorChoices(events: TimelineEvent[]): { opid: string; operator_name: string; linkedCases: number }[] {
  const map = new Map<string, { opid: string; operator_name: string; cases: Set<string> }>();
  for (const event of events) {
    for (const item of event.cases) {
      const current = map.get(item.opid) ?? { opid: item.opid, operator_name: item.operator_name, cases: new Set<string>() };
      current.cases.add(item.case_or_report_id);
      map.set(item.opid, current);
    }
  }
  return [...map.values()]
    .map((item) => ({ opid: item.opid, operator_name: item.operator_name, linkedCases: item.cases.size }))
    .sort((a, b) => b.linkedCases - a.linkedCases || a.operator_name.localeCompare(b.operator_name));
}

function aliasesFromRecords(records: PhmsaRecord[]): Map<string, string[]> {
  const names = new Map<string, Set<string>>();
  for (const record of records) {
    const current = names.get(record.opid) ?? new Set<string>();
    if (record.operator_name.trim()) current.add(record.operator_name.trim());
    names.set(record.opid, current);
  }
  return new Map([...names.entries()].map(([opid, values]) => [opid, [...values].sort((a, b) => a.localeCompare(b))]));
}

function companyNamesFromFamilies(families: CompanyFamily[]): Map<string, string[]> {
  const names = new Map<string, string[]>();
  for (const family of families) {
    const searchNames = familySearchNames(family).filter((name): name is string => Boolean(name && name.trim()));
    for (const member of family.members) {
      if (member.excluded) continue;
      names.set(member.opid, searchNames);
    }
  }
  return names;
}

function buildSearchDocs(
  payload: CatalogPayload,
  events: TimelineEvent[],
  aliasesByOpid: Map<string, string[]>,
  companyNamesByOpid: Map<string, string[]>,
): Map<string, TimelineSearchDoc> {
  const incidents = new Map(payload.incidents.map((record) => [record.case_or_report_id, record]));
  const cases = new Map(payload.cases.map((record) => [record.case_or_report_id, record]));
  const nrcReports = new Map(payload.nrc.map((record) => [record.seqnos, record]));
  const docs = new Map<string, TimelineSearchDoc>();
  for (const event of events) {
    const opids = new Set<string>();
    if (event.opid) opids.add(event.opid);
    for (const item of event.cases) opids.add(item.opid);
    const aliases = [...opids].flatMap((opid) => aliasesByOpid.get(opid) ?? []);
    const companyNames = [...opids].flatMap((opid) => companyNamesByOpid.get(opid) ?? []);
    const incident = incidents.get(event.id) ?? null;
    docs.set(
      event.id,
      timelineSearchDoc({
        event,
        incident: incident
          ? { ...incident, narrative: redactNarrative(incident.narrative) }
          : null,
        cases: event.cases
          .map((item) => cases.get(item.case_or_report_id))
          .filter((record): record is PhmsaRecord => record != null),
        nrcReports: event.nrc
          .map((item) => nrcReports.get(item.seqnos))
          .filter((record): record is NrcReport => record != null),
        aliases,
        companyNames,
      }),
    );
  }
  return docs;
}
