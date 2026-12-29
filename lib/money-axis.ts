import { formatCompactMoney } from "@/lib/format";

/** Approximate advance of 11px Public Sans axis labels, in SVG units. */
const LABEL_CHAR_WIDTH = 6.4;
const LABEL_GAP = 8;

export interface MoneyAxisTick {
  value: number;
  label: string;
  /** Position from 0 at $0 to 1 at the axis maximum. */
  fraction: number;
}

export interface MoneyAxis {
  max: number;
  ticks: MoneyAxisTick[];
}

/**
 * Nice-number dollar ticks from $0 through a ceiling at or above `maxValue`.
 * Tick labels use PHMSA Watch compact money (`$0`, `$500K`, `$1.5M`, `$2M`).
 * When `plotWidth` is set, interior ticks are dropped if labels would collide.
 */
export function moneyAxis(maxValue: number, plotWidth = 300, targetTicks = 5): MoneyAxis {
  const dataMax = Number.isFinite(maxValue) && maxValue > 0 ? maxValue : 1;
  const intervals = Math.max(1, targetTicks - 1);
  let step = niceMoneyStep(dataMax / intervals);
  let max = snapMoney(Math.ceil(dataMax / step - 1e-12) * step);
  while (max / step + 1 > targetTicks + 1) {
    step = niceMoneyStep(step * 2);
    max = snapMoney(Math.ceil(dataMax / step - 1e-12) * step);
  }
  if (max < dataMax) max = snapMoney(max + step);

  const ticks: MoneyAxisTick[] = [];
  const count = Math.round(max / step);
  for (let index = 0; index <= count; index += 1) {
    const value = snapMoney(index * step);
    ticks.push({
      value,
      label: formatCompactMoney(value),
      fraction: max === 0 ? 0 : value / max,
    });
  }

  return { max, ticks: thinTicks(ticks, plotWidth) };
}

export function moneyTickLabelWidth(label: string): number {
  return Math.max(LABEL_CHAR_WIDTH, label.length * LABEL_CHAR_WIDTH);
}

/** True when any neighboring tick labels would overlap on a plot of `plotWidth`. */
export function moneyTickLabelsCollide(ticks: MoneyAxisTick[], plotWidth: number): boolean {
  const boxes = ticks.map((tick, index) => labelBox(tick, index, ticks.length, plotWidth));
  for (let index = 1; index < boxes.length; index += 1) {
    const prev = boxes[index - 1];
    const next = boxes[index];
    if (prev && next && prev.right + LABEL_GAP > next.left) return true;
  }
  return false;
}

function thinTicks(ticks: MoneyAxisTick[], plotWidth: number): MoneyAxisTick[] {
  if (ticks.length <= 2 || plotWidth <= 0) return ticks;
  let kept = ticks;
  while (kept.length > 2 && moneyTickLabelsCollide(kept, plotWidth)) {
    const next: MoneyAxisTick[] = [kept[0]!];
    for (let index = 1; index < kept.length - 1; index += 1) {
      if (index % 2 === 1) continue;
      next.push(kept[index]!);
    }
    next.push(kept[kept.length - 1]!);
    if (next.length === kept.length) break;
    kept = next;
  }
  return kept;
}

function labelBox(
  tick: MoneyAxisTick,
  index: number,
  count: number,
  plotWidth: number,
): { left: number; right: number } {
  const x = tick.fraction * plotWidth;
  const width = moneyTickLabelWidth(tick.label);
  if (index === 0) return { left: x, right: x + width };
  if (index === count - 1) return { left: x - width, right: x };
  return { left: x - width / 2, right: x + width / 2 };
}

/** 1 / 2 / 2.5 / 5 × 10^n step that is at least as large as `raw`. */
export function niceMoneyStep(raw: number): number {
  const value = Number.isFinite(raw) && raw > 0 ? raw : 1;
  const exponent = Math.floor(Math.log10(value));
  const magnitude = 10 ** exponent;
  const residual = value / magnitude;
  let nice = 10;
  if (residual <= 1) nice = 1;
  else if (residual <= 2) nice = 2;
  else if (residual <= 2.5) nice = 2.5;
  else if (residual <= 5) nice = 5;
  return snapMoney(nice * magnitude);
}

function snapMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const nearest = Math.round(value);
  if (Math.abs(value - nearest) < 1e-9) return nearest;
  return Math.round(value * 10) / 10;
}
