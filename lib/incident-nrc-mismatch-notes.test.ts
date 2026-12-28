import assert from "node:assert/strict";
import test from "node:test";
import { allNrcMismatchNotes, nrcMismatchNotesForIncident } from "@/lib/incident-nrc-mismatch-notes";

test("bundled NRC mismatch notes cover the 45 verified mismatches", () => {
  const notes = allNrcMismatchNotes();
  assert.equal(notes.length, 45);
  assert.equal(new Set(notes.map((note) => note.incident_id)).size, 43);
  assert.equal(nrcMismatchNotesForIncident("HL-20250042").length, 3);
  assert.deepEqual(
    nrcMismatchNotesForIncident("HL-20250042").map((note) => note.listed_nrc),
    ["142615", "142618", "142621"],
  );
});

test("GD-20260071 notes the truncated 8-digit additional NRC number", () => {
  const notes = nrcMismatchNotesForIncident("GD-20260071");
  assert.equal(notes.length, 1);
  assert.equal(notes[0]?.listed_nrc, "1477417");
  assert.equal(notes[0]?.verified_nrc, "1473950");
  assert.match(notes[0]?.note ?? "", /14774171/);
  assert.match(notes[0]?.note ?? "", /1477417/);
});

test("incidents without a verified mismatch have no note", () => {
  assert.deepEqual(nrcMismatchNotesForIncident("HL-20260243"), []);
});
