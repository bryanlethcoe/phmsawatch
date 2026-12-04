/**
 * Oil and gas subset of NRC initial notifications.
 *
 * One report qualifies when it is not a drill (CALLTYPE = DRL) and any of these is true:
 * - TYPE_OF_INCIDENT is PIPELINE or PLATFORM
 * - TYPE_OF_FIXED_OBJECT is an oil and gas facility (refinery, wellhead, tank farm,
 *   oil dock, LNG, LPG, compressor station, flare stack, drilling)
 * - it names an offshore platform or rig, or an OCSG / OCSP number
 * - a material is a midstream or upstream product: crude oil, natural gas (including
 *   methane), condensate, NGLs (including ethane), LNG, LPG, propane, butane
 *   (including isobutane), or produced water
 *
 * Area and block are kept on the record and shown on the page. On the CY26 workbook
 * they are also filled in for unknown sheens and for non-lease positions such as
 * "NORTH ATLANTIC". Counting every populated area/block produces about 3,250 of
 * 20,072 reports. The expected subset is about 2,660. Bare area/block is therefore
 * not enough on its own. Set QUALIFY_ON_BARE_LEASE_BLOCK to also keep a report whose
 * only offshore signal is a BOEM-style area name (ending in " AREA") plus a block.
 * With the flag off, CY26 qualifies 2,664 reports.
 *
 * POTENTIAL_FLAG = Y is not a qualifier. Callers still flag that report as a potential release.
 */

export const QUALIFY_ON_BARE_LEASE_BLOCK = false;

export interface NrcFilterInput {
  callType: string | null;
  incidentType: string | null;
  fixedObjectTypes: string[];
  platformRigName: string | null;
  ocsgNumber: string | null;
  ocspNumber: string | null;
  locationArea: string | null;
  locationBlock: string | null;
  materialNames: string[];
}

export interface NrcFilterDecision {
  qualifies: boolean;
  reasons: string[];
}

const JUNK_IDS = new Set([
  "",
  "0",
  "N/A",
  "NA",
  "NONE",
  "UNKNOWN",
  "UNK",
  "U",
  "N",
  "NO",
  "NULL",
  "-",
  ".",
  "NONE REPORTED",
  "NOT AVAILABLE",
  "NOT PROVIDED",
  "NOT REPORTED",
]);

const REASON_LABELS: Record<string, string> = {
  "incident-type:pipeline": "pipeline incident",
  "incident-type:platform": "platform incident",
  "fixed-object:refinery": "refinery",
  "fixed-object:wellhead": "wellhead",
  "fixed-object:tank-farm": "tank farm",
  "fixed-object:oil-dock": "oil dock",
  "fixed-object:lng": "LNG facility",
  "fixed-object:lpg": "LPG facility",
  "fixed-object:compressor-station": "compressor station",
  "fixed-object:flare-stack": "flare stack",
  "fixed-object:drilling": "drilling facility",
  "offshore:platform": "platform or rig name",
  "offshore:ocsg": "OCSG number",
  "offshore:ocsp": "OCSP number",
  "offshore:lease-block": "OCS area and block",
  "material:crude": "crude oil",
  "material:natural-gas": "natural gas",
  "material:methane": "methane",
  "material:ethane": "ethane",
  "material:condensate": "condensate",
  "material:ngl": "NGLs",
  "material:lng": "LNG",
  "material:lpg": "LPG",
  "material:propane": "propane",
  "material:butane": "butane",
  "material:produced-water": "produced water",
};

export function nrcReasonLabel(reason: string): string {
  return REASON_LABELS[reason] ?? reason;
}

export function isNrcDrill(callType: string | null | undefined): boolean {
  return (callType ?? "").trim().toUpperCase() === "DRL";
}

export function meaningfulOffshoreId(value: string | null | undefined): boolean {
  if (!value) return false;
  const text = value.trim().toUpperCase();
  if (JUNK_IDS.has(text)) return false;
  if (text.length < 2 && !/^\d$/.test(text)) return false;
  return true;
}

export function evaluateNrcReport(input: NrcFilterInput): NrcFilterDecision {
  if (isNrcDrill(input.callType)) return { qualifies: false, reasons: [] };
  const reasons = new Set<string>();
  const incidentType = (input.incidentType ?? "").trim().toUpperCase();
  if (incidentType === "PIPELINE") reasons.add("incident-type:pipeline");
  if (incidentType === "PLATFORM") reasons.add("incident-type:platform");
  for (const fixed of input.fixedObjectTypes) {
    const reason = fixedObjectReason(fixed);
    if (reason) reasons.add(reason);
  }
  if (meaningfulOffshoreId(input.platformRigName)) reasons.add("offshore:platform");
  if (meaningfulOffshoreId(input.ocsgNumber)) reasons.add("offshore:ocsg");
  if (meaningfulOffshoreId(input.ocspNumber)) reasons.add("offshore:ocsp");
  if (
    QUALIFY_ON_BARE_LEASE_BLOCK &&
    meaningfulOffshoreId(input.locationArea) &&
    meaningfulOffshoreId(input.locationBlock) &&
    (input.locationArea ?? "").trim().toUpperCase().endsWith(" AREA")
  ) {
    reasons.add("offshore:lease-block");
  }
  for (const name of input.materialNames) {
    for (const reason of materialReasons(name)) reasons.add(reason);
  }
  return { qualifies: reasons.size > 0, reasons: [...reasons] };
}

function fixedObjectReason(value: string): string | null {
  const text = value.trim().toUpperCase();
  if (!text) return null;
  if (text.includes("REFINERY")) return "fixed-object:refinery";
  if (text.includes("WELLHEAD") || text.includes("WELL HEAD")) return "fixed-object:wellhead";
  if (text.includes("TANK FARM")) return "fixed-object:tank-farm";
  if (text.includes("OIL DOCK")) return "fixed-object:oil-dock";
  if (/\bLNG\b/.test(text) || text.includes("LIQUEFIED NATURAL GAS") || text.includes("LIQUIFIED NATURAL GAS")) {
    return "fixed-object:lng";
  }
  if (/\bLPG\b/.test(text) || text.includes("LIQUEFIED PETROLEUM") || text.includes("LIQUIFIED PETROLEUM")) {
    return "fixed-object:lpg";
  }
  if (text.includes("COMPRESSOR STATION") || text === "COMPRESSOR") return "fixed-object:compressor-station";
  if (text.includes("FLARE STACK") || text === "FLARE") return "fixed-object:flare-stack";
  if (text.includes("DRILLING")) return "fixed-object:drilling";
  return null;
}

function materialReasons(name: string): string[] {
  const text = name.trim().toUpperCase();
  if (!text) return [];
  const reasons: string[] = [];
  if (/\bCRUDE\b/.test(text) && !text.includes("ZINC") && !text.includes("VINYL")) reasons.push("material:crude");
  if (/NATURAL GAS/.test(text) && !text.includes("GASOLINE") && !text.includes("LIQUID")) reasons.push("material:natural-gas");
  if (/NATURAL GAS LIQUID/.test(text) || /\bNGLS?\b/.test(text)) reasons.push("material:ngl");
  if (/\bCONDENSATE\b/.test(text) && !text.includes("STEAM")) reasons.push("material:condensate");
  if (/LIQUEFIED NATURAL GAS|LIQUIFIED NATURAL GAS/.test(text) || /\bLNG\b/.test(text)) reasons.push("material:lng");
  if (/LIQUEFIED PETROLEUM|LIQUIFIED PETROLEUM|LIQUID PETROLEUM GAS/.test(text) || /\bLPG\b/.test(text)) {
    reasons.push("material:lpg");
  }
  if (/\bPROPANE\b/.test(text) && !text.includes("FLUORO") && !text.includes("PROPANOL")) reasons.push("material:propane");
  if (
    (/\bBUTANE\b/.test(text) || /\bISOBUTANE\b/.test(text)) &&
    !text.includes("BUTADIENE") &&
    !text.includes("BUTANOL") &&
    !text.includes("ISOBUTYL")
  ) {
    reasons.push("material:butane");
  }
  if (/PRODUCED WATER|PRODUCED SALTWATER|PRODUCED SALT WATER/.test(text)) reasons.push("material:produced-water");
  if (/\bMETHANE\b/.test(text) && !text.includes("CHLORO")) reasons.push("material:methane");
  if (/\bETHANE\b/.test(text) && !text.includes("ETHANOL") && !text.includes("CHLORO")) reasons.push("material:ethane");
  return reasons;
}
