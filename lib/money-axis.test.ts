import assert from "node:assert/strict";
import test from "node:test";
import { formatCompactMoney } from "@/lib/format";
import { moneyAxis, moneyTickLabelsCollide, niceMoneyStep } from "@/lib/money-axis";

function labels(maxValue: number, plotWidth = 300): string[] {
  return moneyAxis(maxValue, plotWidth).ticks.map((tick) => tick.label);
}

test("dollar axis ticks start at $0 and use compact money without a trailing .0", () => {
  const axis = moneyAxis(1_804_147);
  assert.equal(axis.ticks[0]?.value, 0);
  assert.equal(axis.ticks[0]?.label, "$0");
  assert.ok(axis.max >= 1_804_147);
  assert.deepEqual(
    axis.ticks.map((tick) => tick.label),
    ["$0", "$500K", "$1M", "$1.5M", "$2M"],
  );
  for (const tick of axis.ticks) {
    assert.equal(tick.label, formatCompactMoney(tick.value));
    assert.equal(tick.label.includes(".0"), false);
  }
});

test("small Gas Distribution ranges keep readable thousand-dollar ticks", () => {
  assert.deepEqual(labels(550_100), ["$0", "$200K", "$400K", "$600K"]);
  const axis = moneyAxis(550_100);
  assert.equal(axis.max, 600_000);
  assert.ok(axis.ticks.every((tick) => tick.label.startsWith("$")));
});

test("large all-systems ranges use million-dollar ticks", () => {
  assert.deepEqual(labels(13_792_212), ["$0", "$5M", "$10M", "$15M"]);
  const axis = moneyAxis(13_792_212);
  assert.equal(axis.max, 15_000_000);
  assert.ok(axis.max >= 13_792_212);
});

test("nice steps cover 1, 2, 2.5, and 5 scales", () => {
  assert.equal(niceMoneyStep(1), 1);
  assert.equal(niceMoneyStep(1.4), 2);
  assert.equal(niceMoneyStep(2.2), 2.5);
  assert.equal(niceMoneyStep(3), 5);
  assert.equal(niceMoneyStep(6), 10);
  assert.equal(niceMoneyStep(451_037), 500_000);
});

test("tick labels stay separated on a desktop plot and a narrow mobile plot", () => {
  for (const maxValue of [550_100, 1_804_147, 13_792_212, 2_000_000, 87_400]) {
    for (const plotWidth of [300, 180, 140]) {
      const axis = moneyAxis(maxValue, plotWidth);
      assert.equal(axis.ticks[0]?.label, "$0");
      assert.equal(moneyTickLabelsCollide(axis.ticks, plotWidth), false);
      assert.ok(axis.ticks.length >= 2);
    }
  }
});

test("an empty or invalid maximum still yields a $0 origin", () => {
  const axis = moneyAxis(0);
  assert.equal(axis.ticks[0]?.value, 0);
  assert.equal(axis.ticks[0]?.label, "$0");
  assert.ok(axis.max >= 1);
});
