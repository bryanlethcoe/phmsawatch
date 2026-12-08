import assert from "node:assert/strict";
import test from "node:test";
import { formatCompactMoney } from "@/lib/format";

test("compact money keeps one decimal and rolls 1000 of a unit into the next unit", () => {
  assert.equal(formatCompactMoney(900_000), "$900.0K");
  assert.equal(formatCompactMoney(1_200_000), "$1.2M");
  assert.equal(formatCompactMoney(152_500_000), "$152.5M");
  assert.equal(formatCompactMoney(103_300_000), "$103.3M");
  assert.equal(formatCompactMoney(9_700_000_000), "$9.7B");
  assert.equal(formatCompactMoney(999_950), "$1.0M");
  assert.equal(formatCompactMoney(999_950_000), "$1.0B");
});
