import { useMemo } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ControlSize,
  Radius,
  Spacing,
  type ThemePalette,
} from '@/constants/theme';
import { paiseToRupees } from '@/db/types';
import { buildDonutSlices, describeShares } from '@/domain/chart-math';
import type { TagRow } from '@/domain/reports';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

export type DonutChartProps = {
  rows: readonly TagRow[];
  totalPaise: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  size?: number;
};

/**
 * Interactive SVG Donut chart + ranked category breakdown list.
 * Uses pure `buildDonutSlices` geometry from `src/domain/chart-math.ts`.
 */
export function DonutChart({
  rows,
  totalPaise,
  selectedId,
  onSelect,
  size = 220,
}: DonutChartProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = size * 0.44;
  const innerRadius = size * 0.28;

  const slices = useMemo(
    () =>
      buildDonutSlices(
        rows.map((r) => ({ id: r.id, value: r.totalPaise })),
        { cx, cy, outerRadius, innerRadius, padAngle: 0.025 }
      ),
    [rows, cx, cy, outerRadius, innerRadius]
  );

  const colorById = useMemo(() => new Map(rows.map((r) => [r.id, r.color])), [rows]);
  const selectedRow = selectedId ? rows.find((r) => r.id === selectedId) : null;

  if (rows.length === 0 || totalPaise <= 0) {
    return (
      <View style={styles.emptyBox}>
        <ThemedText type="small" themeColor="textSecondary">
          No expense categories to chart for this period.
        </ThemedText>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.chartCol}>
        <View
          accessibilityRole="image"
          accessibilityLabel={`Category spending chart: ${describeShares(
            rows.map((r) => ({ label: r.name, percent: r.percent }))
          )}`}
          style={[styles.donutBox, { width: size, height: size }]}>
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            {slices.map((slice) => {
              const fill = colorById.get(slice.id) ?? theme.textSecondary;
              const isSelected = selectedId === slice.id;
              const dimmed = selectedId !== null && !isSelected;
              const handleSelect = () => onSelect(isSelected ? null : slice.id);
              const pressProps =
                Platform.OS === 'web'
                  ? ({ onClick: handleSelect, style: { cursor: 'pointer' } } as Record<string, unknown>)
                  : { onPress: handleSelect };
              return (
                <Path
                  key={slice.id}
                  d={slice.path}
                  fill={fill}
                  fillRule="evenodd"
                  opacity={dimmed ? 0.35 : 1}
                  {...pressProps}
                />
              );
            })}
          </Svg>
          <View pointerEvents="none" style={styles.centerOverlay}>
            <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
              {selectedRow ? selectedRow.name : 'Total spent'}
            </ThemedText>
            <Money
              amount={paiseToRupees(selectedRow ? selectedRow.totalPaise : totalPaise)}
              tone="expense"
              type="sectionTitle"
              numberOfLines={1}
              adjustsFontSizeToFit
            />
            {selectedRow ? (
              <ThemedText type="caption" themeColor="primary" tabular>
                {selectedRow.percent}% of spend
              </ThemedText>
            ) : (
              <ThemedText type="caption" themeColor="textMuted">
                {rows.length} {rows.length === 1 ? 'category' : 'categories'}
              </ThemedText>
            )}
          </View>
        </View>
      </View>

      <View style={styles.legendCol}>
        {rows.map((row) => {
          const isSelected = selectedId === row.id;
          return (
            <Pressable
              key={row.id}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${row.name}, ${row.percent} percent`}
              onPress={() => onSelect(isSelected ? null : row.id)}
              style={[styles.legendRow, isSelected ? styles.legendRowSelected : null]}>
              <View style={[styles.dot, { backgroundColor: row.color }]} />
              <View style={styles.legendMiddle}>
                <View style={styles.legendTitleLine}>
                  <ThemedText type="smallBold" numberOfLines={1} style={styles.flex}>
                    {row.name}
                  </ThemedText>
                  <Money amount={paiseToRupees(row.totalPaise)} tone="expense" type="smallBold" />
                </View>
                <View style={styles.barRow}>
                  <View style={styles.miniTrack}>
                    <View
                      style={[
                        styles.miniFill,
                        { width: `${Math.max(3, row.percent)}%`, backgroundColor: row.color },
                      ]}
                    />
                  </View>
                  <ThemedText type="caption" themeColor="textSecondary" tabular style={styles.pct}>
                    {row.percent}%
                  </ThemedText>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (theme: ThemePalette) => ({
  wrap: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    alignItems: 'center' as const,
    gap: Spacing.four,
  },
  chartCol: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    minWidth: 220,
    flexGrow: 1,
  },
  donutBox: {
    position: 'relative' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  centerOverlay: {
    position: 'absolute' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    maxWidth: 112,
    gap: Spacing.half,
  },
  legendCol: {
    flex: 1,
    minWidth: 250,
    gap: Spacing.oneHalf,
  },
  legendRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.twoHalf,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.twoHalf,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: 'transparent',
    minHeight: ControlSize.minTouch,
  },
  legendRowSelected: {
    backgroundColor: theme.backgroundSelected,
    borderColor: theme.primary,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: Radius.pill,
  },
  legendMiddle: {
    flex: 1,
    gap: Spacing.one,
  },
  legendTitleLine: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.two,
  },
  barRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.two,
  },
  miniTrack: {
    flex: 1,
    height: Spacing.oneHalf,
    borderRadius: Radius.pill,
    backgroundColor: theme.backgroundSubtle,
    overflow: 'hidden' as const,
  },
  miniFill: {
    height: '100%' as const,
    borderRadius: Radius.pill,
  },
  pct: {
    minWidth: 34,
    textAlign: 'right' as const,
  },
  flex: {
    flex: 1,
  },
  emptyBox: {
    paddingVertical: Spacing.four,
    alignItems: 'center' as const,
  },
});
