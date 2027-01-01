const NAME_REDACTED = "[name redacted]";

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

// Separators keep report numbers, coordinates, and dollar amounts intact.
const PHONE_SEPARATED = /(?:\+?1[\s.-])?(?:\(\d{3}\)[\s.-]?|\b\d{3}[\s.-])\d{3}[\s.-]\d{4}\b/g;

// A bare NANP number whose area code does not start with 0 or 1. NRC report
// numbers are 6–7 digits and usually start with 1, so they do not match.
const PHONE_BARE = /(?<!\d)[2-9]\d{9}(?!\d)/g;

const HONORIFIC = /\b(?:MR|MRS|MS|DR|CAPT)\.?\s+/gi;
const CONTACT_CUE = /\b(?:REPORTED BY|CALLER IDENTIFIED AS|SPOKE WITH|CONTACTED|POC)\b[:\s]*/gi;

/** Words that are not a person's name, including the cues themselves. */
const STOP = new Set([
  "A", "AN", "AND", "THE", "OR", "BUT", "OF", "WITH", "FROM", "BY", "TO", "FOR", "IN", "ON", "AT", "AS", "INTO", "OVER",
  "AFTER", "BEFORE", "WAS", "WERE", "IS", "ARE", "BEEN", "BE", "HAS", "HAD", "HAVE", "WILL", "NOT", "NO", "YES", "WHO",
  "THAT", "THIS", "THERE", "THEIR", "UNKNOWN", "UNK", "PARTY", "CALLER", "DRIVER", "THIRD", "REPORTING", "LOCAL",
  "GOVERNMENT", "COAST", "GUARD", "PARKS", "INSURANCE", "COMPANIES", "COMPANY", "SHEEN", "OIL", "GAS", "WATER",
  "GROUND", "SOIL", "TANK", "PIPE", "AREA", "SITE", "SCENE", "BANK", "DOCK", "WELL", "LEAK", "SPILL", "RELEASE",
  "MATERIAL", "PRODUCT", "CRUDE", "GASOLINE", "DIESEL", "CALLED", "STATES", "SAID", "STATED", "ARRIVED", "REPORTED",
  "CONTACTED", "SPOKE", "IDENTIFIED", "VESSEL", "POINT", "CONTACT", "POC", "SRP", "NORTH", "SOUTH", "EAST", "WEST",
  "MR", "MRS", "MS", "DR", "CAPT", "PEPPER", "DEQ", "TECH", "LIVE", "ICE", "SECTOR", "STATION", "UNIT",
  "OFFICE", "POLICE", "FIRE", "DEPT", "ALONG", "OUT", "TAKEN", "UNSPECIFIED", "NUMBER", "ANYTHING",
]);

/** A following word that means the token is a place or facility, not a person. */
const PLACE = new Set([
  "LINE", "STREET", "ST", "ROAD", "RD", "AVE", "AVENUE", "HWY", "HIGHWAY", "BLVD", "LANE", "LN", "COURT", "CT",
  "PLACE", "PL", "TRAIL", "PARKWAY", "PKWY", "PARK", "SUBDIVISION", "DEPARTMENT", "DEPT", "HOMES", "INC", "LLC", "CORP",
  "CO", "LP", "LLP", "PLC", "PIPELINE", "FOODS", "FOOD", "CENTERS", "CENTER", "CAR", "TERMINAL", "CORPS", "FARMERS",
  "AUTHORITIES", "RIVER", "CREEK", "BAY", "CANAL", "COUNTY", "DRIVE", "DR",
]);

interface Word {
  raw: string;
  word: string;
  start: number;
  end: number;
}

export function redactContacts(value: string): string {
  return value.replace(EMAIL, "[redacted]").replace(PHONE_SEPARATED, "[redacted]").replace(PHONE_BARE, "[redacted]");
}

/** Cue-based name redaction. Safe to run again on text it has already redacted. */
export function redactNames(value: string): string {
  const withHonorifics = redactAfterCue(value, HONORIFIC, true);
  const withContacts = redactAfterCue(withHonorifics, CONTACT_CUE, true);
  return redactNameBeforeCompany(withContacts);
}

export function redactNarrative(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const redacted = redactNames(redactContacts(trimmed)).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return redacted.length ? redacted : null;
}

/** NRC 1481390 named a manufactured-home street address and unit in Olympia, WA. */
const NRC_1481390 = "1481390";
const NRC_1481390_HOME_ADDRESS = /\b9101\s+STEILACOOM\s+RD\.?\s+SE(?:\s*,?\s*UNIT\s*#?\s*95)?\b/i;
const NRC_1481390_ADDRESS_LINE =
  /(?:\r\n|\n|\r)ADDRESS LOCATION UPDATE:\s*9101\s+STEILACOOM\s+RD\.?\s+SE(?:\s*,?\s*UNIT\s*#?\s*95)?\.?/gi;

export function redactNrcDescription(value: string | null | undefined, seqnos?: string | null): string | null {
  const narrative = redactNarrative(value);
  if (narrative == null) return null;
  const homeStreet =
    /\b(?:(?:his|her|their|caller'?s)\s+(?:home|house|residence)(?:\s+address)?|(?:private\s+)?home\s+address|private\s+residence|(?:resides|lives)\s+at)\b[:\s,-]*(?:is\s+|at\s+|of\s+)?(\d{1,6}\s+(?:[a-z0-9.'#-]+\s+){0,6}(?:street|st|road|rd|ave|avenue|hwy|highway|blvd|lane|ln|court|ct|drive|dr|place|pl|trail|parkway|pkwy|way|circle|cir)\b)/gi;
  let redacted = narrative.replace(homeStreet, (match, street: string) => `${match.slice(0, match.length - street.length)}[address redacted]`);
  if (seqnos === NRC_1481390 || NRC_1481390_HOME_ADDRESS.test(redacted)) {
    redacted = redacted.replace(NRC_1481390_ADDRESS_LINE, "").replace(new RegExp(NRC_1481390_HOME_ADDRESS.source, "gi"), "[address redacted]");
    redacted = redacted.replace(/(\r\n){3,}/g, "\r\n\r\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  return redacted.length ? redacted : null;
}

function redactAfterCue(value: string, cue: RegExp, requireGiven: boolean): string {
  cue.lastIndex = 0;
  let result = "";
  let cursor = 0;
  for (const match of value.matchAll(cue)) {
    const cueStart = match.index ?? 0;
    const nameStart = cueStart + match[0].length;
    if (nameStart < cursor) continue;
    const honorific = match[0].toUpperCase().replace(/\./g, "").trim();
    const nameEnd = parsePerson(value, nameStart, false);
    const needsGiven = requireGiven || honorific === "MS";
    result += value.slice(cursor, cueStart);
    if (nameEnd == null || (needsGiven && !givenNameAt(value, nameStart)) || placeFollows(value, nameEnd ?? nameStart)) {
      result += match[0];
      cursor = nameStart;
      continue;
    }
    result += match[0] + NAME_REDACTED;
    cursor = nameEnd;
  }
  result += value.slice(cursor);
  return result;
}

/** A boulevard, drive, or highway after the name means this is a street, not a person in the narrative. */
function placeFollows(value: string, index: number): boolean {
  let cursor = index;
  for (let count = 0; count < 6; count += 1) {
    const token = nextWord(value, cursor, true);
    if (!token) return false;
    if (wordKind(token.word) === "place") return true;
    const kind = wordKind(token.word);
    if (kind !== "name" && kind !== "initial" && !/^(JR|SR|II|III|IV|MEM|MEMORIAL)$/i.test(token.word)) return false;
    cursor = token.end;
  }
  return false;
}

function redactNameBeforeCompany(value: string): string {
  let result = "";
  let index = 0;
  while (index < value.length) {
    const boundary = index === 0 || !isLetter(value[index - 1] ?? "");
    if (boundary && isLetter(value[index] ?? "")) {
      const nameEnd = parsePerson(value, index, false);
      if (nameEnd != null && givenNameAt(value, index) && companyFollows(value, nameEnd)) {
        result += NAME_REDACTED;
        index = nameEnd;
        continue;
      }
    }
    result += value[index];
    index += 1;
  }
  return result;
}

/** First name, optional middle initial, last name, optional suffix. Returns the index after the name. */
function parsePerson(value: string, index: number, allowSingle: boolean): number | null {
  const first = nextWord(value, index, false);
  if (!first || wordKind(first.word) !== "name" || first.word.length < 2) return null;
  let end = first.end;
  let names = 1;
  const middle = nextWord(value, end, true);
  if (middle && wordKind(middle.word) === "initial") {
    end = middle.end;
  }
  const last = nextWord(value, end, true);
  if (last && wordKind(last.word) === "name" && last.word.length >= 2) {
    end = last.end;
    names = 2;
    const suffix = nextWord(value, end, true);
    if (suffix && /^(JR|SR|II|III|IV)$/i.test(suffix.word)) end = suffix.end;
  } else if (last && wordKind(last.word) === "place") {
    return null;
  }
  if (names < 2 && (!allowSingle || first.word.length < 4)) return null;
  return end;
}

function givenNameAt(value: string, index: number): boolean {
  const first = nextWord(value, index, false);
  return first != null && GIVEN_NAMES.has(first.word.toUpperCase());
}

/**
 * First names used only for "<First Last> OF/WITH/FROM <company>".
 * Without this, all-caps company names such as "Port Authority of Guam" match the same shape.
 */
const GIVEN_NAMES = new Set([
  "AARON", "ADAM", "ALAN", "ALBERT", "ALEX", "ALEXANDER", "ALICE", "AMANDA", "AMBER", "AMY", "ANDREA", "ANDREW",
  "ANGELA", "ANN", "ANNA", "ANTHONY", "ARTHUR", "ASHLEY", "AUSTIN", "BARBARA", "BEN", "BENJAMIN", "BETTY", "BILL",
  "BILLY", "BOB", "BOBBY", "BRAD", "BRADLEY", "BRANDON", "BRENDA", "BRIAN", "BRITTANY", "BRUCE", "BRYAN", "CARL",
  "CAROL", "CAROLYN", "CATHERINE", "CHARLES", "CHERYL", "CHRIS", "CHRISTIAN", "CHRISTINA", "CHRISTINE",
  "CHRISTOPHER", "CYNTHIA", "DAN", "DANIEL", "DANIELLE", "DAVID", "DEBORAH", "DEBRA", "DENISE", "DENNIS", "DIANA",
  "DIANE", "DON", "DONALD", "DONNA", "DORIS", "DOROTHY", "DOUGLAS", "DYLAN", "EDWARD", "ELIZABETH", "EMILY", "EMMA",
  "ERIC", "ETHAN", "EVELYN", "FRANCES", "FRANK", "GABRIEL", "GARY", "GEORGE", "GERALD", "GLORIA", "GRACE", "GREGORY",
  "HANNAH", "HAROLD", "HEATHER", "HELEN", "HENRY", "HOWARD", "JACK", "JACOB", "JACQUELINE", "JAMES", "JANET",
  "JANICE", "JASON", "JEAN", "JEFF", "JEFFREY", "JENNIFER", "JEREMY", "JERRY", "JESSICA", "JESSE", "JOAN", "JOE",
  "JOHN", "JOHNNY", "JONATHAN", "JOSE", "JOSEPH", "JOSHUA", "JOYCE", "JUDITH", "JUDY", "JULIE", "JUSTIN", "KAREN",
  "KATHERINE", "KATHLEEN", "KATHRYN", "KAYLA", "KEITH", "KELLY", "KENNETH", "KEVIN", "KIMBERLY", "KYLE", "LARRY",
  "LAURA", "LAUREN", "LAWRENCE", "LESTER", "LINDA", "LISA", "LOGAN", "LORI", "LOUIS", "LYNN", "MADISON", "MAKENZIE",
  "MACKENZIE", "MARGARET", "MARIA", "MARIE", "MARILYN", "MARK", "MARTHA", "MARY", "MATTHEW", "MEGAN", "MELISSA",
  "MICHAEL", "MICHELLE", "MIKE", "MORGAN", "NANCY", "NATALIE", "NATHAN", "NICHOLAS", "NICOLE", "NOAH", "OLIVIA",
  "ORLANDO", "PAMELA", "PATRICIA", "PATRICK", "PAUL", "PETER", "PHILIP", "RACHEL", "RALPH", "RANDY", "RAYMOND",
  "REBECCA", "RICHARD", "ROBERT", "ROGER", "RONALD", "ROY", "RUSSELL", "RUTH", "RYAN", "SAMANTHA", "SAMUEL",
  "SANDRA", "SARA", "SARAH", "SCOTT", "SEAN", "SHARON", "SHIRLEY", "SOPHIA", "STEPHANIE", "STEPHEN", "STEVEN",
  "SUSAN", "TERESA", "TERRY", "THERESA", "THOMAS", "TIMOTHY", "TYLER", "VICTORIA", "VINCENT", "VIRGINIA", "WALTER",
  "WAYNE", "WILLIAM", "WILLIE", "ZACHARY",
]);

function companyFollows(value: string, index: number): boolean {
  const relation = nextWord(value, index, true);
  if (!relation || !/^(OF|WITH|FROM)$/i.test(relation.word)) return false;
  const company = nextWord(value, relation.end, true);
  return company != null && wordKind(company.word) === "name" && company.word.length >= 3;
}

function nextWord(value: string, index: number, requireGap: boolean): Word | null {
  const rest = value.slice(index);
  const space = /^\s+/.exec(rest);
  if (requireGap && !space) return null;
  const start = index + (space?.[0].length ?? 0);
  const match = /^[A-Za-z][A-Za-z'’-]{0,19}\.?/.exec(value.slice(start));
  if (!match) return null;
  const raw = match[0];
  return { raw, word: raw.replace(/\.$/, ""), start, end: start + raw.length };
}

function wordKind(word: string): "name" | "initial" | "stop" | "place" {
  const upper = word.toUpperCase();
  if (PLACE.has(upper)) return "place";
  if (STOP.has(upper)) return "stop";
  if (word.length === 1) return "initial";
  return "name";
}

function isLetter(character: string): boolean {
  return /[A-Za-z]/.test(character);
}
