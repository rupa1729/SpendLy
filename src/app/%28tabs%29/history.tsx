import { useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';

import { Card } from '@/components/card';
import { CycleTrendChart } from '@/components/charts/cycle-trend-chart';
import { DonutChart } from '@/components/charts/donut-chart';
import { Sheet } from '@/components/dashboard/sheet';
import { Money } from '@/components/money';
import { Screen } from '@/components/screen';
import { SectionHeader } from '@/components/section-header';
import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ChartPalette,
  ControlSize,
  DesktopBreakpoint,
  Radius,
  Spacing,
  type ThemePalette,
} from '@/constants/theme';
import { paiseToRupees, type CycleSummary } from '@/db/types';
import { buildTagRows } from '@/domain/reports';
import { useGroups } from '@/hooks/use-dashboard-data';
import { useHistory } from '@/hooks/use-history-data';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

const rangeFmt = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dayMonthFmt = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
});

function formatCycleRange(summary: CycleSummary): string {
  const endDisplay = Math.max(summary.startDate, summary.endDate - 1);
  return `${dayMonthFmt.format(summary.startDate)} – ${rangeFmt.format(endDisplay)}`;
}

export default function HistoryScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const isDesktop = width >= DesktopBreakpoint;

  const history = useHistory();
  const groupsState = useGroups();
  const groups = useMemo(
    () => (groupsState.status === 'ready' ? groupsState.groups : []),
    [groupsState]
  );

  const [inspectedCycleId, setInspectedCycleId] = useState<string | null>(null);
  const [selectedSliceId, setSelectedSliceId] = useState<string | null>(null);

  const summariesNewest = useMemo(() => {
    if (history.status !== 'ready') return [];
    return [...history.summaries].sort((a, b) => b.startDate - a.startDate);
  }, [history]);

  const summariesChronological = useMemo(
    () => [...summariesNewest].reverse(),
    [summariesNewest]
  );

  const archiveStats = useMemo(() => {
    if (summariesNewest.length === 0) {
      return { count: 0, totalSaved: 0, avgSaved: 0, avgRate: 0 };
    }
    const totalSaved = summariesNewest.reduce((sum, s) => sum + s.savings, 0);
    const totalIncome = summariesNewest.reduce((sum, s) => sum + s.income, 0);
    const avgSaved = Math.round(totalSaved / summariesNewest.length);
    const avgRate = totalIncome > 0 ? Math.round((totalSaved / totalIncome) * 100) : 0;
    return {
      count: summariesNewest.length,
      totalSaved,
      avgSaved,
      avgRate,
    };
  }, [summariesNewest]);

  const inspectedSummary = useMemo(
    () => summariesNewest.find((s) => s.cycleId === inspectedCycleId) ?? null,
    [summariesNewest, inspectedCycleId]
  );

  const inspectedTagRows = useMemo(() => {
    if (!inspectedSummary) return [];
    return buildTagRows(inspectedSummary.groupTotals, groups, {
      untaggedColor: theme.warning,
      palette: ChartPalette,
    });
  }, [inspectedSummary, groups, theme.warning]);

  const openCycleDetail = (cycleId: string) => {
    setSelectedSliceId(null);
    setInspectedCycleId(cycleId);
  };

  if (history.status === 'loading') {
    return (
      <Screen
        title="Cycle History"
        subtitle="Loading archived salary cycles..."
      />
    );
  }

  return (
    <Screen
      title="Cycle History"
      subtitle="Closed salary cycles archived on rollup with month-over-month savings trends.">

      {summariesNewest.length === 0 ? (
        <Card tone="lavender">
          <ThemedText type="sectionTitle">No Archived Cycles Yet</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            When your next salary credit arrives, SpendLy automatically rolls up your completed
            cycle into a compact summary here so your device stays fast and lean.
          </ThemedText>
        </Card>
      ) : (
        <>
          {/* Pastel Archive KPI Strip */}
          <View style={[styles.kpiGrid, isDesktop ? styles.kpiGridDesktop : null]}>
            <Card tone="lavender" style={[styles.kpiCard, isDesktop ? styles.kpiCardDesktop : null]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Cycles Archived
              </ThemedText>
              <ThemedText type="subtitle" tabular>
                {archiveStats.count}
              </ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                Immutable summaries
              </ThemedText>
            </Card>

            <Card tone="sky" style={[styles.kpiCard, isDesktop ? styles.kpiCardDesktop : null]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Cumulative Saved
              </ThemedText>
              <Money
                amount={paiseToRupees(archiveStats.totalSaved)}
                tone={archiveStats.totalSaved >= 0 ? 'savings' : 'expense'}
                type="subtitle"
              />
              <ThemedText type="caption" themeColor="savings">
                Across archived cycles
              </ThemedText>
            </Card>

            <Card tone="mint" style={[styles.kpiCard, isDesktop ? styles.kpiCardDesktop : null]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Avg Savings / Cycle
              </ThemedText>
              <Money
                amount={paiseToRupees(archiveStats.avgSaved)}
                tone={archiveStats.avgSaved >= 0 ? 'income' : 'expense'}
                type="subtitle"
              />
              <ThemedText type="caption" themeColor="income">
                Monthly net retained
              </ThemedText>
            </Card>

            <Card tone="peach" style={[styles.kpiCard, isDesktop ? styles.kpiCardDesktop : null]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Avg Savings Rate
              </ThemedText>
              <ThemedText
                type="subtitle"
                themeColor={archiveStats.avgRate >= 20 ? 'income' : 'warning'}
                tabular>
                {archiveStats.avgRate}%
              </ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                Of cycle income
              </ThemedText>
            </Card>
          </View>

          {/* Month-over-Month Trend Chart */}
          <Card>
            <SectionHeader
              title="Cycle-over-Cycle Comparison"
              subtitle="Tap any cycle group to inspect its category breakdown"
            />
            <CycleTrendChart
              summaries={summariesChronological}
              selectedCycleId={inspectedCycleId}
              onSelectCycle={openCycleDetail}
            />
          </Card>

          {/* Closed Cycles List */}
          <View style={styles.listSection}>
            <SectionHeader
              title="Archived Salary Cycles"
              subtitle="Newest first · tap any cycle for full category rollup"
            />

            <View style={[styles.cycleGrid, isDesktop ? styles.cycleGridDesktop : null]}>
              {summariesNewest.map((summary, idx) => {
                const prev = summariesNewest[idx + 1] ?? null;
                const expenseDeltaPct =
                  prev && prev.expenses > 0
                    ? Math.round(((summary.expenses - prev.expenses) / prev.expenses) * 100)
                    : null;
                const savingsRate =
                  summary.income > 0 ? Math.round((summary.savings / summary.income) * 100) : 0;
                const topTags = buildTagRows(summary.groupTotals, groups, {
                  untaggedColor: theme.warning,
                  palette: ChartPalette,
                }).slice(0, 3);

                return (
                  <Pressable
                    key={summary.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Inspect cycle ${formatCycleRange(summary)}`}
                    onPress={() => openCycleDetail(summary.cycleId)}
                    style={({ pressed }) => [
                      styles.cycleCardPressable,
                      isDesktop ? styles.cycleCardDesktop : null,
                      pressed ? styles.pressed : null,
                    ]}>
                    <Card style={styles.cycleCard}>
                      <View style={styles.cycleHeader}>
                        <View style={styles.cycleHeaderLeft}>
                          <ThemedText type="sectionTitle">
                            {formatCycleRange(summary)}
                          </ThemedText>
                          <ThemedText type="caption" themeColor="textSecondary">
                            {summary.transactionCount} transactions · {savingsRate}% saved
                          </ThemedText>
                        </View>
                        {expenseDeltaPct !== null ? (
                          <ThemedText
                            type="caption"
                            themeColor={expenseDeltaPct > 0 ? 'expense' : 'income'}
                            tabular
                            style={styles.deltaText}>
                            {expenseDeltaPct > 0 ? `+${expenseDeltaPct}%` : `${expenseDeltaPct}%`}{' '}
                            spend vs prev
                          </ThemedText>
                        ) : (
                          <ThemedText type="caption" themeColor="textMuted">
                            Baseline cycle
                          </ThemedText>
                        )}
                      </View>

                      <View style={styles.metricsStrip}>
                        <View style={styles.metricTile}>
                          <ThemedText type="caption" themeColor="textSecondary">
                            Credits
                          </ThemedText>
                          <Money
                            amount={paiseToRupees(summary.income)}
                            tone="income"
                            type="smallBold"
                          />
                        </View>
                        <View style={styles.metricTile}>
                          <ThemedText type="caption" themeColor="textSecondary">
                            Debits
                          </ThemedText>
                          <Money
                            amount={paiseToRupees(summary.expenses)}
                            tone="expense"
                            type="smallBold"
                          />
                        </View>
                        <View style={styles.metricTile}>
                          <ThemedText type="caption" themeColor="textSecondary">
                            Net Saved
                          </ThemedText>
                          <Money
                            amount={paiseToRupees(summary.savings)}
                            showSign
                            tone={summary.savings >= 0 ? 'savings' : 'danger'}
                            type="smallBold"
                          />
                        </View>
                        <View style={styles.metricTile}>
                          <ThemedText type="caption" themeColor="textSecondary">
                            Closing Bal
                          </ThemedText>
                          <Money
                            amount={paiseToRupees(summary.closingBalance)}
                            tone="neutral"
                            type="smallBold"
                          />
                        </View>
                      </View>

                      {topTags.length > 0 ? (
                        <View style={styles.topTagsRow}>
                          {topTags.map((tag) => (
                            <View key={tag.id} style={styles.topTagItem}>
                              <View style={[styles.tagDot, { backgroundColor: tag.color }]} />
                              <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
                                {tag.name} {tag.percent}%
                              </ThemedText>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </Card>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </>
      )}

      {/* Closed Cycle Detail Sheet */}
      {inspectedSummary ? (
        <Sheet
          title={formatCycleRange(inspectedSummary)}
          subtitle={`${inspectedSummary.transactionCount} archived transactions`}
          onClose={() => setInspectedCycleId(null)}>
          <Card tone="lavender" style={styles.bridgeCard}>
            <ThemedText type="smallBold" themeColor="heroTextSecondary">
              Balance Bridge
            </ThemedText>
            <View style={styles.bridgeRow}>
              <ThemedText type="small" themeColor="textSecondary">
                Opening Balance
              </ThemedText>
              <Money amount={paiseToRupees(inspectedSummary.openingBalance)} type="smallBold" />
            </View>
            <View style={styles.bridgeRow}>
              <ThemedText type="small" themeColor="textSecondary">
                Total Credits
              </ThemedText>
              <Money
                amount={paiseToRupees(inspectedSummary.income)}
                showSign
                tone="income"
                type="smallBold"
              />
            </View>
            <View style={styles.bridgeRow}>
              <ThemedText type="small" themeColor="textSecondary">
                Total Debits
              </ThemedText>
              <Money
                amount={-paiseToRupees(inspectedSummary.expenses)}
                showSign
                tone="expense"
                type="smallBold"
              />
            </View>
            <View style={styles.bridgeDivider} />
            <View style={styles.bridgeRow}>
              <ThemedText type="smallBold">Closing Balance</ThemedText>
              <Money
                amount={paiseToRupees(inspectedSummary.closingBalance)}
                tone="savings"
                type="sectionTitle"
              />
            </View>
          </Card>

          <View style={styles.sheetDonutSection}>
            <ThemedText type="sectionTitle">Category Breakdown</ThemedText>
            <DonutChart
              rows={inspectedTagRows}
              totalPaise={inspectedSummary.expenses}
              selectedId={selectedSliceId}
              onSelect={setSelectedSliceId}
              size={200}
            />
          </View>
        </Sheet>
      ) : null}
    </Screen>
  );
}

const createStyles = (theme: ThemePalette) => ({
  headerBlock: {
    gap: Spacing.one,
  },
  kpiGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.twoHalf,
  },
  kpiGridDesktop: {
    flexWrap: 'nowrap' as const,
  },
  kpiCard: {
    flexGrow: 1,
    flexBasis: '46%' as const,
    minWidth: 152,
    gap: Spacing.one,
  },
  kpiCardDesktop: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
  },
  listSection: {
    gap: Spacing.twoHalf,
  },
  cycleGrid: {
    gap: Spacing.twoHalf,
  },
  cycleGridDesktop: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
  },
  cycleCardPressable: {
    width: '100%' as const,
  },
  cycleCardDesktop: {
    flexGrow: 1,
    flexBasis: '48%' as const,
    minWidth: 340,
  },
  pressed: {
    opacity: 0.9,
  },
  cycleCard: {
    gap: Spacing.three,
  },
  cycleHeader: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'flex-start' as const,
    gap: Spacing.two,
    flexWrap: 'wrap' as const,
  },
  cycleHeaderLeft: {
    flex: 1,
    minWidth: 180,
    gap: Spacing.half,
  },
  deltaText: {
    fontWeight: '700' as const,
  },
  metricsStrip: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    backgroundColor: theme.backgroundSubtle,
    borderRadius: Radius.small,
    padding: Spacing.twoHalf,
    gap: Spacing.two,
  },
  metricTile: {
    flexGrow: 1,
    minWidth: 96,
    gap: Spacing.half,
  },
  topTagsRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.three,
    paddingTop: Spacing.one,
    borderTopWidth: BorderWidth.hairline,
    borderTopColor: theme.borderSubtle,
  },
  topTagItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.oneHalf,
  },
  tagDot: {
    width: 8,
    height: 8,
    borderRadius: Radius.pill,
  },
  bridgeCard: {
    gap: Spacing.two,
  },
  bridgeRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    minHeight: ControlSize.compactButtonHeight - 10,
  },
  bridgeDivider: {
    height: BorderWidth.hairline,
    backgroundColor: theme.heroSurfaceBorder,
    marginVertical: Spacing.one,
  },
  sheetDonutSection: {
    gap: Spacing.twoHalf,
  },
});
