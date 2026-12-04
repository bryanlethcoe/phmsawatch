import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  deriveCompanyFamilies,
  rowsFromStoredLinks,
  unpivotSafetyProgramRow,
  type CompanyOverrides,
  type SafetyProgramRow,
} from "@/lib/company-families";

const workbook = path.join(process.cwd(), "data", "Safety_Program_Data.xlsx");

test("a superseded cell does not replace a current one, in either order", () => {
  const current = link("100", "GT", "IM", "1", "Current");
  const old = link("100", "GT", "IM", "9", "Superseded");
  for (const order of [
    [current, old],
    [old, current],
  ]) {
    const [row] = rowsFromStoredLinks(order);
    assert.equal(row?.programs.IM?.status, "Current");
    assert.equal(row?.programs.IM?.primary_opid, "1");
  }
});

test("shuffled full-file chunks always rebuild to 165 families and 764 OpIDs", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "safety-program-"));
  execFileSync("npx", ["tsx", "scripts/parse-safety-program.ts", workbook, "--chunks", dir], {
    cwd: process.cwd(),
    stdio: "pipe",
  });
  const rows = readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .flatMap((name) => {
      const body = JSON.parse(readFileSync(path.join(dir, name), "utf8")) as { rows: SafetyProgramRow[] };
      return body.rows;
    });
  const links = rows.flatMap(unpivotSafetyProgramRow);
  assert.ok(links.length > 40_000, `expected the full unpivoted file, got ${links.length} links`);
  const overrides = JSON.parse(readFileSync(path.join(process.cwd(), "data", "company-overrides.json"), "utf8")) as CompanyOverrides;
  for (const seed of [1, 2, 7, 99]) {
    const families = deriveCompanyFamilies(rowsFromStoredLinks(shuffle(links, seed)), overrides);
    const opids = families.reduce((sum, family) => sum + family.opid_count, 0);
    assert.equal(families.length, 165, `seed ${seed}`);
    assert.equal(opids, 764, `seed ${seed}`);
    assert.equal(families.find((family) => family.slug === "kinder-morgan")?.opid_count, 48);
    assert.equal(families.find((family) => family.slug === "energy-transfer")?.opid_count, 31);
    assert.equal(families.find((family) => family.slug === "enbridge")?.opid_count, 34);
  }
});

function link(opid: string, system: string, program: string, primary: string, status: string) {
  return {
    submitting_opid: opid,
    system_type: system,
    program,
    primary_opid: primary,
    primary_label: primary,
    status,
    enter_date: null,
    exit_date: null,
    record_source: null,
    sp_data_as_of: "2026-11-16T09:41:19.000Z",
  };
}

function shuffle<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  let state = seed >>> 0;
  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const swap = state % (index + 1);
    const item = copy[index];
    copy[index] = copy[swap] as T;
    copy[swap] = item as T;
  }
  return copy;
}
