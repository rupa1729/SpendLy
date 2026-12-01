import { Fragment, useMemo, useState } from 'react';
import { Platform, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, type ThemePalette } from '@/constants/theme';
import type { CycleSummary } from '@/db/types';
import { formatCompactRupees, niceScale } from '@/domain/chart-math';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

export type CycleTrendChartProps = {
  /** Closed summaries sorted chronologically (oldest to newest). */
  summaries: readonly CycleSummary[];
  selectedCycleId: string | null;
  onSelectCycle: (cycleId: string) => void;
  height?: number;
};

const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'short' });

/**
 * Grouped SVG bar chart comparing Credits, Debits, and Net Savings across closed cycles.
 * Uses vibrant semantic tokens for financial series against a soft pastel container.
 */
export function CycleTrendChart({
  summaries,
  selectedCycleId,
  onSelectCycle,
  height = 220,
}: CycleTrendChartProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [width, setWidth] = useState(320);

  const handleLayout = (e: LayoutChangeEvent) => {
    const next = Math.floor(e.nativeEvent.layout.width);
    if (next > 140 && Math.abs(next - width) > 4) {
      setWidth(next);
    }
  };

  const chartData = useMemo(() => {
    const pad = { top: 14, right: 12, bottom: 30, left: 54 };
    const plotW = Math.max(80, width - pad.left - pad.right);
    const plotH = Math.max(80, height - pad.top - pad.bottom);
    const maxVal = summaries.reduce(
      (max, s) => Math.max(max, s.income, s.expenses, Math.max(0, s.savings)),
      0
    );
    const scale = niceScale(maxVal || 100_000, 4);
    const ticks = scale.ticks;
    const domainMax = scale.max || 1;
    const bandW = summaries.length > 0 ? plotW / summaries.length : plotW;
    const barGap = 4;
    const barW = Math.min(20, Math.max(6, (bandW * 0.68 - barGap * 2) / 3));

    const groups = summaries.map((s, idx) => {
      const bandX = pad.left + idx * bandW;
      const groupW = barW * 3 + barGap * 2;
      const startX = bandX + (bandW - groupW) / 2;
      const toH = (v: number) => Math.max(2, (Math.max(0, v) / domainMax) * plotH);
      const incomeH = toH(s.income);
      const expenseH = toH(s.expenses);
      const savingsH = toH(Math.max(0, s.savings));

      return {
        cycleId: s.cycleId,
        label: monthFmt.format(s.startDate),
        bandX,
        bandW,
        centerX: bandX + bandW / 2,
        income: { x: startX, y: pad.top + plotH - incomeH, h: incomeH },
        expense: { x: startX + barW + barGap, y: pad.top + plotH - expenseH, h: expenseH },
        savings: {
          x: startX + (barW + barGap) * 2,
          y: pad.top + plotH - savingsH,
          h: savingsH,
        },
      };
    });

    const tickPositions = ticks.map((value) => ({
      value,
      y: pad.top + plotH - (value / domainMax) * plotH,
    }));

    return { pad, plotW, plotH, barW, groups, tickPositions };
  }, [summaries, width, height]);

  if (summaries.length === 0) {
    return null;
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: theme.income }]} />
          <ThemedText type="caption" themeColor="textSecondary">
            Credits
          </ThemedText>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: theme.expense }]} />
          <ThemedText type="caption" themeColor="textSecondary">
            Debits
          </ThemedText>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: theme.savings }]} />
          <ThemedText type="caption" themeColor="textSecondary">
            Net Saved
          </ThemedText>
        </View>
      </View>

      <View onLayout={handleLayout}>
        <Svg width={width} height={height}>
          {chartData.tickPositions.map((t) => (
            <Fragment key={`t-${t.value}`}>
              <Line
                x1={chartData.pad.left}
                y1={t.y}
                x2={chartData.pad.left + chartData.plotW}
                y2={t.y}
                stroke={theme.borderSubtle}
                strokeWidth={1}
              />
              <SvgText
                x={chartData.pad.left - 8}
                y={t.y + 4}
                fontSize={11}
                fill={theme.textMuted}
                textAnchor="end">
                {formatCompactRupees(t.value)}
              </SvgText>
            </Fragment>
          ))}

          {chartData.groups.map((g) => {
            const isSelected = selectedCycleId === g.cycleId;
            const handleSelect = () => onSelectCycle(g.cycleId);
            const pressProps =
              Platform.OS === 'web'
                ? ({ onClick: handleSelect, style: { cursor: 'pointer' } } as Record<string, unknown>)
                : { onPress: handleSelect };
            return (
              <Fragment key={g.cycleId}>
                {isSelected ? (
                  <Rect
                    x={g.bandX + 4}
                    y={chartData.pad.top}
                    width={Math.max(12, g.bandW - 8)}
                    height={chartData.plotH}
                    rx={8}
                    fill={theme.backgroundSelected}
                    opacity={0.75}
                  />
                ) : null}
                <Rect
                  x={g.income.x}
                  y={g.income.y}
                  width={chartData.barW}
                  height={g.income.h}
                  rx={3}
                  fill={theme.income}
                  {...pressProps}
                />
                <Rect
                  x={g.expense.x}
                  y={g.expense.y}
                  width={chartData.barW}
                  height={g.expense.h}
                  rx={3}
                  fill={theme.expense}
                  {...pressProps}
                />
                <Rect
                  x={g.savings.x}
                  y={g.savings.y}
                  width={chartData.barW}
                  height={g.savings.h}
                  rx={3}
                  fill={theme.savings}
                  {...pressProps}
                />
                <Rect
                  x={g.bandX}
                  y={chartData.pad.top}
                  width={g.bandW}
                  height={chartData.plotH}
                  fill="transparent"
                  {...pressProps}
                />
                <SvgText
                  x={g.centerX}
                  y={height - 8}
                  fontSize={12}
                  fontWeight={isSelected ? '700' : '500'}
                  fill={isSelected ? theme.primary : theme.textSecondary}
                  textAnchor="middle">
                  {g.label}
                </SvgText>
              </Fragment>
            );
          })}
        </Svg>
      </View>
    </View>
  );
}

const createStyles = (_theme: ThemePalette) => ({
  wrap: {
    gap: Spacing.two,
  },
  legend: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.three,
  },
  legendItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.oneHalf,
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: Radius.pill,
  },
});
