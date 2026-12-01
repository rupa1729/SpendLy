/**
 * Pure chart geometry and formatting helpers (no React, SVG or native imports).
 *
 * Used by the custom SVG charts in `src/components/charts/`:
 *   - percentages that always add up to exactly 100
 *   - donut (annulus) slice angles and SVG path strings
 *   - nice axis scales, stacked bar layout, label thinning
 *   - compact rupee labels for axes
 *   - colour assignment from a palette
 *
 * Amounts are integer paise. Angles are radians, measured clockwise from 12 o'clock.
 */

export const TWO_PI = Math.PI * 2;

/** Rounds to 3 decimals and avoids printing `-0`, to keep SVG path strings short. */
function n(value: number): string {
  return (Math.round(value * 1000) / 1000).toString();
}

// ---------------------------------------------------------------------------
// Percentages
// ---------------------------------------------------------------------------

/**
 * Whole-number percentages of `values` that add up to exactly 100 (largest-remainder
 * method). Negative values count as 0. All zeros return all zeros. Values are expected to
 * be integers (paise), which keeps the remainders exact.
 */
export function allocatePercentages(values: readonly number[]): number[] {
  const clean = values.map((v) => Math.max(0, v));
  const total = clean.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return clean.map(() => 0);

  const parts = clean.map((v, index) => {
    const scaled = v * 100;
    const remainder = scaled % total;
    return { index, floor: (scaled - remainder) / total, remainder };
  });
  let leftover = 100 - parts.reduce((sum, p) => sum + p.floor, 0);
  [...parts]
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
    .forEach((p) => {
      if (leftover > 0) {
        p.floor += 1;
        leftover -= 1;
      }
    });
  return parts.map((p) => p.floor);
}

// ---------------------------------------------------------------------------
// Donut / pie
// ---------------------------------------------------------------------------

export function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angle: number
): { x: number; y: number } {
  return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
}

/**
 * SVG path (filled, `fillRule="evenodd"`) for one ring segment between `startAngle` and
 * `endAngle`. A sweep of a full circle returns a closed ring made of two half-arcs per
 * edge, because a single arc cannot start and end at the same point.
 */
export function annulusSlicePath(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = endAngle - startAngle;

  if (sweep >= TWO_PI - 1e-6) {
    const ring = (r: number) =>
      `M ${n(cx + r)} ${n(cy)} A ${n(r)} ${n(r)} 0 1 1 ${n(cx - r)} ${n(cy)} ` +
      `A ${n(r)} ${n(r)} 0 1 1 ${n(cx + r)} ${n(cy)} Z`;
    return `${ring(outerRadius)} ${ring(innerRadius)}`;
  }

  const largeArc = sweep > Math.PI ? 1 : 0;
  const outerStart = polarToCartesian(cx, cy, outerRadius, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerRadius, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerRadius, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerRadius, startAngle);

  return (
    `M ${n(outerStart.x)} ${n(outerStart.y)} ` +
    `A ${n(outerRadius)} ${n(outerRadius)} 0 ${largeArc} 1 ${n(outerEnd.x)} ${n(outerEnd.y)} ` +
    `L ${n(innerEnd.x)} ${n(innerEnd.y)} ` +
    `A ${n(innerRadius)} ${n(innerRadius)} 0 ${largeArc} 0 ${n(innerStart.x)} ${n(innerStart.y)} Z`
  );
}

export interface DonutInput {
  id: string;
  /** Non-negative amount. Entries with 0 or less are skipped. */
  value: number;
}

export interface DonutOptions {
  cx: number;
  cy: number;
  outerRadius: number;
  innerRadius: number;
  /** Gap between neighbouring slices, in radians. Default 0.02. */
  padAngle?: number;
  /** Angle of the first slice's start. Default is 12 o'clock (-PI/2). */
  startAngle?: number;
}

export interface DonutSlice {
  id: string;
  value: number;
  /** 0 to 1. */
  fraction: number;
  /** Whole percent; all slices add up to exactly 100. */
  percent: number;
  /** Angles of the full (unpadded) wedge. */
  startAngle: number;
  endAngle: number;
  midAngle: number;
  /** SVG path for the drawn (padded) slice. */
  path: string;
}

/** Slice angles, percentages and SVG paths for a donut. Slices keep their input order. */
export function buildDonutSlices(
  inputs: readonly DonutInput[],
  options: DonutOptions
): DonutSlice[] {
  const { cx, cy, outerRadius, innerRadius, padAngle = 0.02, startAngle = -Math.PI / 2 } = options;
  const items = inputs.filter((item) => item.value > 0);
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) return [];

  const percents = allocatePercentages(items.map((item) => item.value));
  const pad = items.length > 1 ? padAngle : 0;
  let cursor = startAngle;

  return items.map((item, index) => {
    const fraction = item.value / total;
    const sweep = fraction * TWO_PI;
    const start = cursor;
    const end = cursor + sweep;
    cursor = end;

    // Only pad slices wide enough to survive it.
    const effectivePad = sweep > pad * 2 ? pad : 0;
    const drawStart = start + effectivePad / 2;
    const drawEnd = items.length === 1 ? start + TWO_PI : end - effectivePad / 2;

    return {
      id: item.id,
      value: item.value,
      fraction,
      percent: percents[index],
      startAngle: start,
      endAngle: end,
      midAngle: start + sweep / 2,
      path: annulusSlicePath(cx, cy, outerRadius, innerRadius, drawStart, drawEnd),
    };
  });
}

/** Text alternative for a donut, e.g. "Food 42 percent, Travel 30 percent". */
export function describeShares(items: readonly { label: string; percent: number }[]): string {
  return items.map((item) => `${item.label} ${item.percent} percent`).join(', ');
}

// ---------------------------------------------------------------------------
// Bars
// ---------------------------------------------------------------------------

export interface NiceScale {
  /** Top of the axis (a multiple of `step`, at least the data maximum). */
  max: number;
  step: number;
  /** 0, step, 2*step ... max. */
  ticks: number[];
}

/** Axis scale with "nice" steps (1, 2, 2.5, 5 x 10^k) and about `tickCount` intervals. */
export function niceScale(maxValue: number, tickCount = 4): NiceScale {
  if (!(maxValue > 0)) return { max: 1, step: 1, ticks: [0, 1] };

  const rawStep = maxValue / Math.max(1, tickCount);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const residual = rawStep / magnitude;
  const factor =
    residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 2.5 ? 2.5 : residual <= 5 ? 5 : 10;
  const step = factor * magnitude;
  const intervals = Math.max(1, Math.ceil(maxValue / step - 1e-9));
  const ticks = Array.from({ length: intervals + 1 }, (_, i) => i * step);
  return { max: intervals * step, step, ticks };
}

export interface BarInput {
  key: string;
  /** Stack segments from the bottom up. */
  segments: readonly { id: string; value: number }[];
}

export interface BarPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface BarLayoutOptions {
  width: number;
  height: number;
  padding?: Partial<BarPadding>;
  /** Approximate number of y-axis intervals. Default 4. */
  tickCount?: number;
  /** Bars never get wider than this. Default 36. */
  maxBarWidth?: number;
  /** Bar width as a share of its band. Default 0.64. */
  barRatio?: number;
}

export interface BarSegmentGeometry {
  id: string;
  value: number;
  y: number;
  height: number;
}

export interface BarGeometry {
  key: string;
  index: number;
  total: number;
  /** Drawn bar rectangle. A zero total gives a zero height. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Full-height touch band of this bar's slot. */
  bandX: number;
  bandWidth: number;
  segments: BarSegmentGeometry[];
}

export interface BarLayout {
  plot: { x: number; y: number; width: number; height: number };
  bars: BarGeometry[];
  ticks: { value: number; y: number }[];
  scale: NiceScale;
}

/** Stacked bar geometry inside `width` x `height`, with a nice y scale. */
export function layoutBars(inputs: readonly BarInput[], options: BarLayoutOptions): BarLayout {
  const { width, height, tickCount = 4, maxBarWidth = 36, barRatio = 0.64 } = options;
  const padding: BarPadding = { top: 8, right: 4, bottom: 28, left: 44, ...options.padding };

  const plot = {
    x: padding.left,
    y: padding.top,
    width: Math.max(0, width - padding.left - padding.right),
    height: Math.max(0, height - padding.top - padding.bottom),
  };

  const totals = inputs.map((bar) =>
    bar.segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0)
  );
  const scale = niceScale(Math.max(0, ...totals), tickCount);
  const bottom = plot.y + plot.height;

  const bandWidth = inputs.length > 0 ? plot.width / inputs.length : 0;
  const barWidth = Math.min(maxBarWidth, bandWidth * barRatio);

  const bars = inputs.map((input, index): BarGeometry => {
    const bandX = plot.x + index * bandWidth;
    let cursor = bottom;
    const segments = input.segments
      .filter((segment) => segment.value > 0)
      .map((segment): BarSegmentGeometry => {
        const segmentHeight = (segment.value / scale.max) * plot.height;
        cursor -= segmentHeight;
        return { id: segment.id, value: segment.value, y: cursor, height: segmentHeight };
      });
    return {
      key: input.key,
      index,
      total: totals[index],
      x: bandX + (bandWidth - barWidth) / 2,
      y: cursor,
      width: barWidth,
      height: bottom - cursor,
      bandX,
      bandWidth,
      segments,
    };
  });

  const ticks = scale.ticks.map((value) => ({
    value,
    y: bottom - (value / scale.max) * plot.height,
  }));

  return { plot, bars, ticks, scale };
}

/** Show every Nth x-axis label so labels of `minLabelWidth` never overlap. */
export function labelStride(count: number, availableWidth: number, minLabelWidth: number): number {
  if (count <= 0 || availableWidth <= 0) return 1;
  return Math.max(1, Math.ceil((count * minLabelWidth) / availableWidth));
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const round1 = (value: number) => Math.round(value * 10) / 10;

/**
 * Short rupee label for axes: 950 paise-free rupees as "₹950", then "₹12.5k", "₹1.2L"
 * (lakh) and "₹3Cr" (crore). Input is paise.
 */
export function formatCompactRupees(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const rupees = Math.abs(paise) / 100;
  if (rupees < 1000) return `${sign}₹${Math.round(rupees)}`;

  const sizes = [1e3, 1e5, 1e7];
  const suffixes = ['k', 'L', 'Cr'];
  let unit = rupees >= 1e7 ? 2 : rupees >= 1e5 ? 1 : 0;
  let value = round1(rupees / sizes[unit]);
  if (value >= 100 && unit < 2) {
    unit += 1;
    value = round1(rupees / sizes[unit]);
  }
  return `${sign}₹${value}${suffixes[unit]}`;
}

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Picks one distinct colour per item. An item keeps its `preferred` colour (for example the
 * tag's own colour) when it is a valid `#RRGGBB` value and not already taken by an earlier
 * item. Everything else gets the first unused palette colour, then wraps around the palette.
 * Pass items largest first so the biggest slices keep their preferred colours.
 */
export function assignChartColors(
  items: readonly { id: string; preferred?: string | null }[],
  palette: readonly string[]
): Record<string, string> {
  const result: Record<string, string> = {};
  const used = new Set<string>();

  for (const item of items) {
    const preferred = item.preferred;
    if (preferred && HEX.test(preferred) && !used.has(preferred.toLowerCase())) {
      result[item.id] = preferred;
      used.add(preferred.toLowerCase());
    }
  }

  let wrap = 0;
  for (const item of items) {
    if (result[item.id] !== undefined) continue;
    const free = palette.find((color) => !used.has(color.toLowerCase()));
    if (free) {
      result[item.id] = free;
      used.add(free.toLowerCase());
    } else {
      result[item.id] = palette[wrap % palette.length];
      wrap += 1;
    }
  }
  return result;
}
