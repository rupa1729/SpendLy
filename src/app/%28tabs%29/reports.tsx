import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';

import { Card } from '@/components/card';
import { DonutChart } from '@/components/charts/donut-chart';
import { StackedBarChart } from '@/components/charts/stacked-bar-chart';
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
import { paiseToRupees } from '@/db/types';
import { totalMonthlySetAside } from '@/domain/goals';
import {
  PERIODS,
  buildDrillDown,
  buildPeriodReport,
  buildTagRows,
  canGoNext,
  cycleSpendStatus,
  listReportCycles,
  periodStart,
  resolveRange,
  shiftPeriod,
  type PeriodGranularity,
  type ReportRange,
  type ReportSelection,
} from '@/domain/reports';
import { useDashboardData } from '@/hooks/use-dashboard-data';
import { useGoals } from '@/hooks/use-goals-data';
import { useHistory } from '@/hooks/use-history-data';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

type ScopeMode = 'cycle' | 'calendar';
type MobileChartTab = 'donut' | 'timeline';

const dateShortFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export default function ReportsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const isDesktop = width >= DesktopBreakpoint;

  const dashboard = useDashboardData();
  const history = useHistory();
  const goalsState = useGoals();

  const [scope, setScope] = useState<ScopeMode>('cycle');
  const [selectedCycleId, setSelectedCycleId] = useState<string | null>(null);
  const [granularity, setGranularity] = useState<PeriodGranularity>('month');
  const [calendarStart, setCalendarStart] = useState<number>(() =>
    periodStart(Date.now(), 'month')
  );
  const [selection, setSelection] = useState<ReportSelection | null>(null);
  const [mobileChartTab, setMobileChartTab] = useState<MobileChartTab>('donut');

  const [now] = useState<number>(() => Date.now());
  const activeCycle = dashboard.status === 'ready' ? dashboard.data.cycle : null;
  const transactions = useMemo(
    () => (dashboard.status === 'ready' ? dashboard.data.transactions : []),
    [dashboard]
  );
  const groups = useMemo(
    () => (dashboard.status === 'ready' ? dashboard.data.groups : []),
    [dashboard]
  );
  const summaries = useMemo(
    () => (history.status === 'ready' ? history.summaries : []),
    [history]
  );
  const setAsidePaise = useMemo(
    () => (goalsState.status === 'ready' ? totalMonthlySetAside(goalsState.plans) : 0),
    [goalsState]
  );

  const cycleChoices = useMemo(
    () => listReportCycles(activeCycle, summaries),
    [activeCycle, summaries]
  );

  const effectiveCycleId =
    selectedCycleId && cycleChoices.some((c) => c.cycleId === selectedCycleId)
      ? selectedCycleId
      : (cycleChoices[0]?.cycleId ?? null);

  const range: ReportRange | null = useMemo(() => {
    if (scope === 'calendar') {
      return { scope: 'calendar', granularity, start: calendarStart };
    }
    if (!effectiveCycleId) return null;
    return { scope: 'cycle', cycleId: effectiveCycleId };
  }, [scope, granularity, calendarStart, effectiveCycleId]);

  const resolvedRange = useMemo(() => {
    if (!range) return null;
    return resolveRange(range, { activeCycle, summaries, now });
  }, [range, activeCycle, summaries, now]);

  const report = useMemo(() => {
    if (!resolvedRange) return null;
    return buildPeriodReport({
      range: resolvedRange,
      transactions,
      activeCycle,
      summaries,
    });
  }, [resolvedRange, transactions, activeCycle, summaries]);

  const tagRows = useMemo(() => {
    if (!report) return [];
    return buildTagRows(report.groupTotals, groups, {
      untaggedColor: theme.warning,
      palette: ChartPalette,
    });
  }, [report, groups, theme.warning]);

  const colorByGroupId = useMemo(
    () => new Map(tagRows.map((row) => [row.id, row.color])),
    [tagRows]
  );

  const groupNameById = useMemo(
    () => new Map(groups.map((g) => [g.id, g.name])),
    [groups]
  );

  const drillDown = useMemo(() => {
    if (!report || !selection) return null;
    return buildDrillDown(report, selection);
  }, [report, selection]);

  const budgetStatus = useMemo(() => {
    if (!report || !report.range.isActiveCycle) return null;
    return cycleSpendStatus({
      incomePaise: report.incomePaise,
      setAsidePaise,
      spentPaise: report.expensePaise,
    });
  }, [report, setAsidePaise]);

  const handleGranularityChange = (next: PeriodGranularity) => {
    setGranularity(next);
    setCalendarStart(periodStart(now, next));
    setSelection(null);
  };

  const handleScopeChange = (next: ScopeMode) => {
    setScope(next);
    setSelection(null);
  };

  const handleStepPeriod = (delta: -1 | 1) => {
    setCalendarStart((prev) => shiftPeriod(prev, granularity, delta));
    setSelection(null);
  };

  const nextEnabled = canGoNext(calendarStart, granularity, now);
  const netSavingsPaise = report ? report.incomePaise - report.expensePaise : 0;
  const savingsRate =
    report && report.incomePaise > 0
      ? Math.round((netSavingsPaise / report.incomePaise) * 100)
      : 0;

  const selectionLabel = useMemo(() => {
    if (!selection || !report) return '';
    if (selection.kind === 'tag') {
      const row = tagRows.find((r) => r.id === selection.id);
      return row ? `${row.name} (${row.percent}%)` : 'Category';
    }
    const bucket = report.buckets.find((b) => b.key === selection.key);
    return bucket ? bucket.longLabel : 'Period slice';
  }, [selection, report, tagRows]);

  if (dashboard.status === 'loading' || history.status === 'loading') {
    return (
      <Screen
        title="Reports & Insights"
        subtitle="Loading cycle analytics and category breakdowns..."
      />
    );
  }

  return (
    <Screen
      title="Reports & Insights"
      subtitle="Explore spending by salary cycle or calendar period, and inspect every category."
      headerRight={
        <View style={styles.segmentedBar} accessibilityRole="tablist">
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: scope === 'cycle' }}
            onPress={() => handleScopeChange('cycle')}
            style={[styles.segmentBtn, scope === 'cycle' ? styles.segmentActive : null]}>
            <ThemedText
              type="smallBold"
              numberOfLines={1}
              themeColor={scope === 'cycle' ? 'primary' : 'textSecondary'}>
              Salary Cycle
            </ThemedText>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: scope === 'calendar' }}
            onPress={() => handleScopeChange('calendar')}
            style={[styles.segmentBtn, scope === 'calendar' ? styles.segmentActive : null]}>
            <ThemedText
              type="smallBold"
              numberOfLines={1}
              themeColor={scope === 'calendar' ? 'primary' : 'textSecondary'}>
              Calendar
            </ThemedText>
          </Pressable>
        </View>
      }>

      {/* Period / Cycle Navigator */}
      <Card tone="lavender" style={styles.filterCard}>
        {scope === 'cycle' ? (
          <View style={styles.filterStack}>
            <View style={styles.filterHeaderRow}>
              <ThemedText type="smallBold" themeColor="heroTextSecondary">
                Select Salary Cycle
              </ThemedText>
              {report ? (
                <ThemedText type="caption" themeColor="heroTextSecondary">
                  {report.range.label}
                </ThemedText>
              ) : null}
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.cycleRail}>
              {cycleChoices.map((choice) => {
                const active = choice.cycleId === effectiveCycleId;
                const label = choice.isActive
                  ? `Current (${dateShortFmt.format(choice.startDate)} – Now)`
                  : `${dateShortFmt.format(choice.startDate)} – ${dateShortFmt.format(
                      Math.max(choice.startDate, (choice.endDate ?? choice.startDate) - 1)
                    )}`;
                return (
                  <Pressable
                    key={choice.cycleId}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      setSelectedCycleId(choice.cycleId);
                      setSelection(null);
                    }}
                    style={[styles.cycleTab, active ? styles.cycleTabActive : null]}>
                    <ThemedText
                      type="smallBold"
                      themeColor={active ? 'onPrimary' : 'text'}>
                      {label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : (
          <View style={styles.filterStack}>
            <View style={styles.granularityRow}>
              {PERIODS.map((p) => {
                const active = granularity === p.key;
                return (
                  <Pressable
                    key={p.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => handleGranularityChange(p.key)}
                    style={[styles.granularityBtn, active ? styles.granularityBtnActive : null]}>
                    <ThemedText
                      type="smallBold"
                      themeColor={active ? 'onPrimary' : 'textSecondary'}>
                      {p.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.periodStepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous period"
                onPress={() => handleStepPeriod(-1)}
                style={styles.stepButton}>
                <ThemedText type="smallBold" themeColor="primary">
                  Previous
                </ThemedText>
              </Pressable>

              <ThemedText type="smallBold" style={styles.periodTitle} numberOfLines={1}>
                {report?.range.label ?? ''}
              </ThemedText>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next period"
                disabled={!nextEnabled}
                onPress={() => handleStepPeriod(1)}
                style={[styles.stepButton, !nextEnabled ? styles.stepButtonDisabled : null]}>
                <ThemedText
                  type="smallBold"
                  themeColor={nextEnabled ? 'primary' : 'textMuted'}>
                  Next
                </ThemedText>
              </Pressable>
            </View>
          </View>
        )}
      </Card>

      {report ? (
        <>
          {/* Pastel KPI Strip with Vibrant Financial Numbers */}
          <View style={[styles.kpiGrid, isDesktop ? styles.kpiGridDesktop : null]}>
            <Card tone="mint" style={[styles.kpiCard, isDesktop ? styles.kpiCardDesktop : null]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Total Credits
              </ThemedText>
              <Money amount={paiseToRupees(report.incomePaise)} tone="income" type="subtitle" />
              <ThemedText type="caption" themeColor="income">
                Salary & inflows
              </ThemedText>
            </Card>

            <Card tone="rose" style={[styles.kpiCard, isDesktop ? styles.kpiCardDesktop : null]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Total Debits
              </ThemedText>
              <Money amount={paiseToRupees(report.expensePaise)} tone="expense" type="subtitle" />
              <ThemedText type="caption" themeColor="expense">
                {tagRows.length} {tagRows.length === 1 ? 'category' : 'categories'} spent
              </ThemedText>
            </Card>

            <Card
              tone={netSavingsPaise >= 0 ? 'sky' : 'danger'}
              style={[styles.kpiCard, isDesktop ? styles.kpiCardDesktop : null]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Net Savings
              </ThemedText>
              <Money
                amount={paiseToRupees(netSavingsPaise)}
                showSign
                tone={netSavingsPaise >= 0 ? 'savings' : 'danger'}
                type="subtitle"
              />
              <ThemedText
                type="caption"
                themeColor={netSavingsPaise >= 0 ? 'savings' : 'danger'}
                tabular>
                {report.incomePaise > 0 ? `${savingsRate}% savings rate` : 'No credits recorded'}
              </ThemedText>
            </Card>

            <Card tone="peach" style={[styles.kpiCard, isDesktop ? styles.kpiCardDesktop : null]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Transactions
              </ThemedText>
              <ThemedText type="subtitle" tabular>
                {report.transactionCount}
              </ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                {report.isOpen ? 'Active cycle live' : 'Closed archive'}
              </ThemedText>
            </Card>
          </View>

          {/* Active Cycle Budget Health Banner (vibrant warning/danger when near/over budget) */}
          {budgetStatus ? (
            <Card
              tone={
                budgetStatus.overBudget
                  ? 'danger'
                  : budgetStatus.usedPercent >= 80
                    ? 'warning'
                    : 'mint'
              }
              style={styles.budgetBanner}>
              <View style={styles.budgetBannerTop}>
                <View style={styles.budgetCopy}>
                  <ThemedText
                    type="smallBold"
                    themeColor={
                      budgetStatus.overBudget
                        ? 'danger'
                        : budgetStatus.usedPercent >= 80
                          ? 'warning'
                          : 'income'
                    }>
                    {budgetStatus.overBudget
                      ? `Cycle Budget Exceeded (${budgetStatus.usedPercent}% used)`
                      : budgetStatus.usedPercent >= 80
                        ? `Approaching Cycle Limit (${budgetStatus.usedPercent}% used)`
                        : `Goal-Aware Budget On Track (${budgetStatus.usedPercent}% used)`}
                  </ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary">
                    Income minus goal set-asides (₹{Math.round(paiseToRupees(budgetStatus.setAsidePaise)).toLocaleString('en-IN')} reserved)
                  </ThemedText>
                </View>

                <View style={styles.budgetAmountRight}>
                  <ThemedText type="caption" themeColor="textSecondary">
                    {budgetStatus.overBudget ? 'Overspent by' : 'Safe to spend'}
                  </ThemedText>
                  <Money
                    amount={paiseToRupees(Math.abs(budgetStatus.remainingPaise))}
                    tone={
                      budgetStatus.overBudget
                        ? 'danger'
                        : budgetStatus.usedPercent >= 80
                          ? 'warning'
                          : 'income'
                    }
                    type="sectionTitle"
                  />
                </View>
              </View>

              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(100, Math.max(2, budgetStatus.usedFraction * 100))}%`,
                      backgroundColor: budgetStatus.overBudget
                        ? theme.danger
                        : budgetStatus.usedPercent >= 80
                          ? theme.warning
                          : theme.income,
                    },
                  ]}
                />
              </View>
            </Card>
          ) : null}

          {report.skippedCycles.length > 0 ? (
            <Card tone="butter">
              <ThemedText type="smallBold" themeColor="warning">
                Partial Archived Cycle Excluded
              </ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                {report.skippedCycles.length} closed salary{' '}
                {report.skippedCycles.length === 1 ? 'cycle overlaps' : 'cycles overlap'} this
                calendar window without fitting completely inside it. Switch to Salary Cycle scope
                above to inspect full cycle totals.
              </ThemedText>
            </Card>
          ) : null}

          {/* Mobile Chart Switcher */}
          {!isDesktop ? (
            <View style={styles.segmentedBar} accessibilityRole="tablist">
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mobileChartTab === 'donut' }}
                onPress={() => setMobileChartTab('donut')}
                style={[
                  styles.segmentBtn,
                  mobileChartTab === 'donut' ? styles.segmentActive : null,
                ]}>
                <ThemedText
                  type="smallBold"
                  themeColor={mobileChartTab === 'donut' ? 'primary' : 'textSecondary'}>
                  Categories
                </ThemedText>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mobileChartTab === 'timeline' }}
                onPress={() => setMobileChartTab('timeline')}
                style={[
                  styles.segmentBtn,
                  mobileChartTab === 'timeline' ? styles.segmentActive : null,
                ]}>
                <ThemedText
                  type="smallBold"
                  themeColor={mobileChartTab === 'timeline' ? 'primary' : 'textSecondary'}>
                  Timeline
                </ThemedText>
              </Pressable>
            </View>
          ) : null}

          {/* Charts Section */}
          <View style={[styles.chartsGrid, isDesktop ? styles.chartsGridDesktop : null]}>
            {isDesktop || mobileChartTab === 'donut' ? (
              <Card style={styles.chartCard}>
                <SectionHeader
                  title="Spending by Category"
                  subtitle="Tap a slice or row to inspect debit transactions"
                  actionLabel={selection?.kind === 'tag' ? 'Clear' : undefined}
                  onActionPress={selection?.kind === 'tag' ? () => setSelection(null) : undefined}
                />
                <DonutChart
                  rows={tagRows}
                  totalPaise={report.expensePaise}
                  selectedId={selection?.kind === 'tag' ? selection.id : null}
                  onSelect={(id) => setSelection(id ? { kind: 'tag', id } : null)}
                />
              </Card>
            ) : null}

            {isDesktop || mobileChartTab === 'timeline' ? (
              <Card style={styles.chartCard}>
                <SectionHeader
                  title="Spending Timeline"
                  subtitle={
                    report.range.scope === 'cycle' && !report.range.isActiveCycle
                      ? 'Archived cycle summary total'
                      : 'Tap any bar to drill into debits'
                  }
                  actionLabel={selection?.kind === 'bucket' ? 'Clear' : undefined}
                  onActionPress={selection?.kind === 'bucket' ? () => setSelection(null) : undefined}
                />
                <StackedBarChart
                  buckets={report.buckets}
                  colorByGroupId={colorByGroupId}
                  selectedKey={selection?.kind === 'bucket' ? selection.key : null}
                  onSelect={(key) => setSelection(key ? { kind: 'bucket', key } : null)}
                />
              </Card>
            ) : null}
          </View>

          {/* Drill-Down Panel */}
          {drillDown && selection ? (
            <Card tone="sky" style={styles.drillCard}>
              <View style={styles.drillHeader}>
                <View style={styles.drillTitleBlock}>
                  <ThemedText type="sectionTitle">{selectionLabel}</ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary">
                    {drillDown.transactions.length} listed{' '}
                    {drillDown.transactions.length === 1 ? 'debit' : 'debits'}
                  </ThemedText>
                </View>
                <View style={styles.drillHeaderRight}>
                  <Money
                    amount={paiseToRupees(drillDown.totalPaise)}
                    tone="expense"
                    type="sectionTitle"
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSelection(null)}
                    style={styles.clearLink}>
                    <ThemedText type="smallBold" themeColor="primary">
                      Close
                    </ThemedText>
                  </Pressable>
                </View>
              </View>

              {drillDown.transactions.length > 0 ? (
                <View style={styles.drillList}>
                  {drillDown.transactions.map((txn, idx) => {
                    const groupName = txn.groupId
                      ? (groupNameById.get(txn.groupId) ?? 'Unknown')
                      : 'Untagged';
                    return (
                      <View
                        key={txn.id}
                        style={[
                          styles.drillRow,
                          idx < drillDown.transactions.length - 1 ? styles.drillRowDivider : null,
                        ]}>
                        <View style={styles.drillRowLeft}>
                          <ThemedText type="smallBold" numberOfLines={1}>
                            {txn.merchant}
                          </ThemedText>
                          <ThemedText type="caption" themeColor="textSecondary">
                            {groupName} · {dateTimeFmt.format(txn.timestamp)} ·{' '}
                            {txn.source.toUpperCase()}
                          </ThemedText>
                        </View>
                        <Money
                          amount={-paiseToRupees(txn.amount)}
                          showSign
                          tone="expense"
                          type="smallBold"
                        />
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {drillDown.summaryPaise > 0 ? (
                <View style={styles.summaryNotice}>
                  <ThemedText type="caption" themeColor="textSecondary">
                    Includes{' '}
                    <ThemedText type="caption" themeColor="expense" tabular>
                      ₹{paiseToRupees(drillDown.summaryPaise).toLocaleString('en-IN')}
                    </ThemedText>{' '}
                    from closed cycle summaries. Individual transactions from past cycles are
                    archived automatically at salary rollup.
                  </ThemedText>
                </View>
              ) : null}
            </Card>
          ) : null}
        </>
      ) : (
        <Card tone="subtle">
          <ThemedText type="sectionTitle">No Report Data Yet</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Add transactions on the Dashboard to start tracking spending analytics.
          </ThemedText>
        </Card>
      )}
    </Screen>
  );
}

const createStyles = (theme: ThemePalette) => ({
  pageHeader: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.three,
  },
  headerText: {
    flex: 1,
    minWidth: 240,
    gap: Spacing.one,
  },
  segmentedBar: {
    flexDirection: 'row' as const,
    backgroundColor: theme.backgroundSubtle,
    borderRadius: Radius.small,
    padding: Spacing.one,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    gap: Spacing.one,
  },
  segmentBtn: {
    minHeight: ControlSize.compactButtonHeight,
    minWidth: 112,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.xs,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  segmentActive: {
    backgroundColor: theme.backgroundElement,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
  },
  filterCard: {
    gap: Spacing.twoHalf,
  },
  filterStack: {
    gap: Spacing.twoHalf,
  },
  filterHeaderRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    gap: Spacing.two,
    flexWrap: 'wrap' as const,
  },
  cycleRail: {
    gap: Spacing.two,
    paddingVertical: Spacing.half,
  },
  cycleTab: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    backgroundColor: theme.backgroundElement,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  cycleTabActive: {
    backgroundColor: theme.primary,
    borderColor: theme.primary,
  },
  granularityRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  granularityBtn: {
    flex: 1,
    minWidth: 74,
    minHeight: ControlSize.compactButtonHeight,
    borderRadius: Radius.small,
    backgroundColor: theme.backgroundElement,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.two,
  },
  granularityBtnActive: {
    backgroundColor: theme.primary,
    borderColor: theme.primary,
  },
  periodStepper: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.two,
    backgroundColor: theme.backgroundElement,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    paddingHorizontal: Spacing.two,
    minHeight: ControlSize.minTouch,
  },
  stepButton: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.twoHalf,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  stepButtonDisabled: {
    opacity: 0.45,
  },
  periodTitle: {
    flex: 1,
    textAlign: 'center' as const,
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
  budgetBanner: {
    gap: Spacing.twoHalf,
  },
  budgetBannerTop: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    gap: Spacing.two,
  },
  budgetCopy: {
    flex: 1,
    minWidth: 220,
    gap: Spacing.half,
  },
  budgetAmountRight: {
    alignItems: 'flex-end' as const,
    gap: Spacing.half,
  },
  progressTrack: {
    height: Spacing.two,
    borderRadius: Radius.pill,
    backgroundColor: theme.backgroundElement,
    overflow: 'hidden' as const,
  },
  progressFill: {
    height: '100%' as const,
    borderRadius: Radius.pill,
  },
  chartsGrid: {
    gap: Spacing.three,
  },
  chartsGridDesktop: {
    flexDirection: 'row' as const,
    alignItems: 'stretch' as const,
  },
  chartCard: {
    flex: 1,
    gap: Spacing.three,
  },
  drillCard: {
    gap: Spacing.twoHalf,
  },
  drillHeader: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    gap: Spacing.two,
  },
  drillTitleBlock: {
    flex: 1,
    gap: Spacing.half,
  },
  drillHeaderRight: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.three,
  },
  clearLink: {
    minHeight: ControlSize.compactButtonHeight,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.one,
  },
  drillList: {
    backgroundColor: theme.backgroundElement,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    paddingHorizontal: Spacing.three,
  },
  drillRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: Spacing.twoHalf,
    gap: Spacing.two,
    minHeight: ControlSize.minTouch,
  },
  drillRowDivider: {
    borderBottomWidth: BorderWidth.hairline,
    borderBottomColor: theme.borderSubtle,
  },
  drillRowLeft: {
    flex: 1,
    gap: Spacing.half,
  },
  summaryNotice: {
    paddingTop: Spacing.one,
  },
});
