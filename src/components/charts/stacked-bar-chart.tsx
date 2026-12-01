import { Fragment, useMemo, useState } from 'react';
import { Platform, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { Spacing, type ThemePalette } from '@/constants/theme';
import { formatCompactRupees, labelStride, layoutBars } from '@/domain/chart-math';
import type { ReportBucket } from '@/domain/reports';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

export type StackedBarChartProps = {
  buckets: readonly ReportBucket[];
  colorByGroupId: ReadonlyMap<string, string>;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  height?: number;
};

/**
 * Interactive SVG stacked bar chart for Daily/Weekly/Monthly/Yearly & Cycle timelines.
 * Built directly on pure `layoutBars` and `formatCompactRupees` from `src/domain/chart-math.ts`.
 */
export function StackedBarChart({
  buckets,
  colorByGroupId,
  selectedKey,
  onSelect,
  height = 232,
}: StackedBarChartProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [chartWidth, setChartWidth] = useState(320);

  const handleLayout = (e: LayoutChangeEvent) => {
    const next = Math.floor(e.nativeEvent.layout.width);
    if (next > 120 && Math.abs(next - chartWidth) > 4) {
      setChartWidth(next);
    }
  };

  const hasData = buckets.some((b) => b.expensePaise > 0);

  const layout = useMemo(() => {
    const inputs = buckets.map((bucket) => ({
      key: bucket.key,
      segments: Object.entries(bucket.groupTotals)
        .filter(([, value]) => value > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([id, value]) => ({ id, value })),
    }));
    return layoutBars(inputs, {
      width: chartWidth,
      height,
      padding: { top: 14, right: 10, bottom: 30, left: 54 },
      tickCount: 4,
      maxBarWidth: 34,
    });
  }, [buckets, chartWidth, height]);

  const stride = labelStride(buckets.length, layout.plot.width, 32);

  if (!hasData) {
    return (
      <View style={styles.emptyBox}>
        <ThemedText type="small" themeColor="textSecondary">
          No expense timeline data for this period.
        </ThemedText>
      </View>
    );
  }

  return (
    <View style={styles.wrap} onLayout={handleLayout}>
      <Svg width={chartWidth} height={height}>
        {layout.ticks.map((tick) => (
          <Line
            key={`grid-${tick.value}`}
            x1={layout.plot.x}
            y1={tick.y}
            x2={layout.plot.x + layout.plot.width}
            y2={tick.y}
            stroke={theme.borderSubtle}
            strokeWidth={1}
          />
        ))}
        {layout.ticks.map((tick) => (
          <SvgText
            key={`label-${tick.value}`}
            x={layout.plot.x - 8}
            y={tick.y + 4}
            fontSize={11}
            fill={theme.textMuted}
            textAnchor="end">
            {formatCompactRupees(tick.value)}
          </SvgText>
        ))}

        {layout.bars.map((bar, idx) => {
          const bucket = buckets[idx];
          const isSelected = selectedKey === bar.key;
          const dimmed = selectedKey !== null && !isSelected;

          const handleSelect = () => onSelect(isSelected ? null : bar.key);
          const pressProps =
            Platform.OS === 'web'
              ? ({ onClick: handleSelect, style: { cursor: 'pointer' } } as Record<string, unknown>)
              : { onPress: handleSelect };

          return (
            <Fragment key={bar.key}>
              {isSelected ? (
                <Rect
                  x={bar.bandX}
                  y={layout.plot.y}
                  width={bar.bandWidth}
                  height={layout.plot.height}
                  rx={6}
                  fill={theme.backgroundSelected}
                  opacity={0.7}
                />
              ) : null}

              {bar.segments.map((seg, segIdx) => {
                const isTop = segIdx === bar.segments.length - 1;
                return (
                  <Rect
                    key={`${bar.key}-${seg.id}`}
                    x={bar.x}
                    y={seg.y}
                    width={Math.max(4, bar.width)}
                    height={Math.max(1.5, seg.height)}
                    rx={isTop ? 4 : 0}
                    fill={colorByGroupId.get(seg.id) ?? theme.primary}
                    opacity={dimmed ? 0.35 : 1}
                    {...pressProps}
                  />
                );
              })}

              {/* Invisible touch band covering full column height */}
              <Rect
                x={bar.bandX}
                y={layout.plot.y}
                width={bar.bandWidth}
                height={layout.plot.height}
                fill="transparent"
                {...pressProps}
              />

              {idx % stride === 0 || idx === buckets.length - 1 ? (
                <SvgText
                  x={bar.bandX + bar.bandWidth / 2}
                  y={height - 8}
                  fontSize={11}
                  fontWeight={isSelected ? '700' : '500'}
                  fill={isSelected ? theme.primary : theme.textSecondary}
                  textAnchor="middle">
                  {bucket.label}
                </SvgText>
              ) : null}
            </Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

const createStyles = (_theme: ThemePalette) => ({
  wrap: {
    width: '100%' as const,
  },
  emptyBox: {
    paddingVertical: Spacing.four,
    alignItems: 'center' as const,
  },
});
