import { SYSTEM_TYPES } from "@/lib/types";

/** Query keys Trends understands. Anything else is ignored and never cached. */
export const TRENDS_PARAMS = ["company", "opid", "state", "system", "from", "to", "cause"] as const;

export interface TrendsFacets {
  states: string[];
  causes: string[];
  yearMin: number;
  yearMax: number;
  companySlugs: ReadonlySet<string> | readonly string[];
}

export interface TrendsRequest {
  company: string;
  opid: string;
  state: string;
  system: string;
  yearFrom: number | null;
  yearTo: number | null;
  cause: string;
}

export interface TrendOperator {
  opid: string;
  name: string | null;
}

/** Filters that actually reach SQL. `opids: []` matches nothing. `opids: null` means every operator. */
export interface TrendScope {
  opids: string[] | null;
  state: string | null;
  system: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  cause: string | null;
  operators: TrendOperator[] | null;
  companyChart: "families" | "members" | "operator";
}

type ParamSource = URLSearchParams | Record<string, string | string[] | undefined>;

function readParam(params: ParamSource, key: string): string {
  if (params instanceof URLSearchParams) return (params.get(key) ?? "").trim();
  const value = params[key];
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? "").trim();
}

export function parseTrendsRequest(params: ParamSource, facets: TrendsFacets): TrendsRequest {
  const slugs = facets.companySlugs instanceof Set ? facets.companySlugs : new Set(facets.companySlugs);
  const states = new Set(facets.states);
  const causes = new Set(facets.causes);
  const company = readParam(params, "company").toLowerCase();
  const opid = readParam(params, "opid");
  const state = readParam(params, "state");
  const system = readParam(params, "system");
  const cause = readParam(params, "cause");
  let yearFrom = parseYear(readParam(params, "from"), facets);
  let yearTo = parseYear(readParam(params, "to"), facets);
  if (yearFrom != null && yearTo != null && yearFrom > yearTo) {
    const swap = yearFrom;
    yearFrom = yearTo;
    yearTo = swap;
  }
  return {
    company: /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(company) && company.length <= 80 && slugs.has(company) ? company : "",
    opid: /^\d{1,6}$/.test(opid) ? opid : "",
    state: states.has(state) ? state : "",
    system: (SYSTEM_TYPES as readonly string[]).includes(system) ? system : "",
    yearFrom,
    yearTo,
    cause: causes.has(cause) ? cause : "",
  };
}

function parseYear(raw: string, facets: TrendsFacets): number | null {
  if (!/^\d{4}$/.test(raw)) return null;
  const year = Number(raw);
  if (!Number.isInteger(year) || year < facets.yearMin || year > facets.yearMax) return null;
  return year;
}

export function isUnfiltered(request: TrendsRequest): boolean {
  return (
    !request.company &&
    !request.opid &&
    !request.state &&
    !request.system &&
    request.yearFrom == null &&
    request.yearTo == null &&
    !request.cause
  );
}

/** One cached snapshot per company, and only when no other filter is set. */
export function isCompanyOnly(request: TrendsRequest): boolean {
  return (
    Boolean(request.company) &&
    !request.opid &&
    !request.state &&
    !request.system &&
    request.yearFrom == null &&
    request.yearTo == null &&
    !request.cause
  );
}

export function trendsSearchParams(request: TrendsRequest): URLSearchParams {
  const params = new URLSearchParams();
  if (request.company) params.set("company", request.company);
  if (request.opid) params.set("opid", request.opid);
  if (request.state) params.set("state", request.state);
  if (request.system) params.set("system", request.system);
  if (request.yearFrom != null) params.set("from", String(request.yearFrom));
  if (request.yearTo != null) params.set("to", String(request.yearTo));
  if (request.cause) params.set("cause", request.cause);
  return params;
}

function paramPresent(params: ParamSource, key: string): boolean {
  if (params instanceof URLSearchParams) return params.has(key);
  return Object.prototype.hasOwnProperty.call(params, key) && params[key] != null;
}

/**
 * Path to send the visitor to when the URL is not the normalized filter.
 * Null means the URL is already canonical. Unknown and empty values redirect
 * away so they are never stored as a cache key.
 */
export function canonicalTrendsPath(params: ParamSource, request: TrendsRequest): string | null {
  const normalized = trendsSearchParams(request).toString();
  const incoming = new URLSearchParams();
  const known = new Set<string>(TRENDS_PARAMS);
  const keys = params instanceof URLSearchParams ? [...params.keys()] : Object.keys(params);
  let dirty = false;
  for (const key of keys) {
    const value = readParam(params, key);
    if (!known.has(key)) {
      if (value) dirty = true;
      continue;
    }
    if (!value) {
      if (paramPresent(params, key)) dirty = true;
      continue;
    }
    incoming.set(key, key === "company" ? value.toLowerCase() : value);
  }
  if (!dirty && incoming.toString() === normalized) return null;
  return normalized ? `/trends?${normalized}` : "/trends";
}

export function trendScope(
  request: TrendsRequest,
  family: { members: { opid: string; name: string | null; excluded?: boolean }[] } | null,
): TrendScope {
  let opids: string[] | null = null;
  let operators: TrendOperator[] | null = null;
  let companyChart: TrendScope["companyChart"] = "families";
  if (family) {
    const members = family.members.filter((member) => !member.excluded);
    opids = members.map((member) => member.opid);
    operators = members.map((member) => ({ opid: member.opid, name: member.name }));
    companyChart = "members";
    if (request.opid) {
      const chosen = operators.filter((member) => member.opid === request.opid);
      opids = chosen.map((member) => member.opid);
      operators = chosen.length > 0 ? chosen : [{ opid: request.opid, name: null }];
      if (chosen.length === 0) opids = [];
      companyChart = "operator";
    }
  } else if (request.opid) {
    opids = [request.opid];
    operators = [{ opid: request.opid, name: null }];
    companyChart = "operator";
  }
  return {
    opids,
    state: request.state || null,
    system: request.system || null,
    yearFrom: request.yearFrom,
    yearTo: request.yearTo,
    cause: request.cause || null,
    operators,
    companyChart,
  };
}

export function trendsFilterLead(request: TrendsRequest, companyName: string | null, operatorLabel?: string | null): string | null {
  const parts: string[] = [];
  if (request.company && companyName) parts.push(companyName);
  if (request.opid) parts.push(operatorLabel || `operator ${request.opid}`);
  if (request.state) parts.push(request.state);
  if (request.system) parts.push(request.system);
  if (request.yearFrom != null || request.yearTo != null) {
    const from = request.yearFrom ?? request.yearTo;
    const to = request.yearTo ?? request.yearFrom;
    parts.push(from === to ? String(from) : `${from}–${to}`);
  }
  if (parts.length === 0 && !request.cause) return null;
  return parts.join(" · ");
}
