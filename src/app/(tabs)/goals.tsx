import { useMemo, useState } from 'react';
import { Pressable, TextInput, View, useWindowDimensions } from 'react-native';

import { Card } from '@/components/card';
import { GoalContributeSheet, GoalFormSheet } from '@/components/goals/goal-sheets';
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
  Typography,
  type ThemePalette,
} from '@/constants/theme';
import { paiseToRupees, rupeesToPaise, type Goal } from '@/db/types';
import {
  calculateDelayImpact,
  cycleBudget,
  totalMonthlySetAside,
  type GoalPlan,
} from '@/domain/goals';
import { useDashboardData } from '@/hooks/use-dashboard-data';
import { useGoals } from '@/hooks/use-goals-data';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

const targetDateFmt = new Intl.DateTimeFormat('en-IN', {
  month: 'short',
  year: 'numeric',
});

const SIM_PRESETS = [
  { label: '₹5,000', value: '5000' },
  { label: '₹15,000', value: '15000' },
  { label: '₹35,000', value: '35000' },
  { label: '₹60,000', value: '60000' },
] as const;

export default function GoalsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const isDesktop = width >= DesktopBreakpoint;

  const goalsState = useGoals();
  const dashboard = useDashboardData();

  const [formModal, setFormModal] = useState<{ open: boolean; goal: Goal | null }>({
    open: false,
    goal: null,
  });
  const [contributeGoalId, setContributeGoalId] = useState<string | null>(null);
  const [simRupees, setSimRupees] = useState('15000');

  const goals = useMemo(
    () => (goalsState.status === 'ready' ? goalsState.goals : []),
    [goalsState]
  );
  const plans = useMemo(
    () => (goalsState.status === 'ready' ? goalsState.plans : []),
    [goalsState]
  );

  const planByGoalId = useMemo(
    () => new Map<string, GoalPlan>(plans.map((p) => [p.goalId, p])),
    [plans]
  );

  const totalSetAsidePaise = useMemo(() => totalMonthlySetAside(plans), [plans]);
  const totalSavedPaise = useMemo(
    () => goals.reduce((sum, g) => sum + g.savedAmount, 0),
    [goals]
  );
  const totalTargetPaise = useMemo(
    () => goals.reduce((sum, g) => sum + g.targetAmount, 0),
    [goals]
  );
  const overallPct =
    totalTargetPaise > 0 ? Math.min(100, Math.round((totalSavedPaise / totalTargetPaise) * 100)) : 0;

  const activeCycleId = dashboard.status === 'ready' ? dashboard.data.cycle.id : null;
  const incomePaise = dashboard.status === 'ready' ? dashboard.data.aggregation.incomePaise : 0;
  const spentPaise = dashboard.status === 'ready' ? dashboard.data.aggregation.expensePaise : 0;

  const remainingBudgetPaise = cycleBudget({
    incomePaise,
    setAsidePaise: totalSetAsidePaise,
    spentPaise,
  });

  const isOverBudget = remainingBudgetPaise < 0;
  const parsedSimRupees = Number(simRupees.replace(/,/g, '').trim());
  const simPaise =
    Number.isFinite(parsedSimRupees) && parsedSimRupees > 0
      ? rupeesToPaise(parsedSimRupees)
      : 0;

  const delayImpact = useMemo(
    () => calculateDelayImpact(remainingBudgetPaise, simPaise, plans),
    [remainingBudgetPaise, simPaise, plans]
  );

  const contributeTarget = useMemo(() => {
    if (!contributeGoalId) return null;
    const goal = goals.find((g) => g.id === contributeGoalId);
    const plan = goal ? planByGoalId.get(goal.id) : null;
    return goal && plan ? { goal, plan } : null;
  }, [contributeGoalId, goals, planByGoalId]);

  if (goalsState.status === 'loading') {
    return (
      <Screen
        title="Savings Goals"
        subtitle="Loading goals and cycle set-aside plans..."
      />
    );
  }

  return (
    <Screen
      title="Savings Goals"
      subtitle="Reserve monthly set-asides before spending and see how purchases affect your timeline."
      headerRight={
        <Pressable
          accessibilityRole="button"
          onPress={() => setFormModal({ open: true, goal: null })}
          style={styles.newGoalBtn}>
          <ThemedText type="smallBold" themeColor="onPrimaryAction">
            + New Goal
          </ThemedText>
        </Pressable>
      }>
      {/* Hero Budget & Set-Aside Card */}
      <Card tone={isOverBudget ? 'danger' : 'lavender'} style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={styles.heroMain}>
            <ThemedText
              type="caption"
              themeColor={isOverBudget ? 'danger' : 'heroTextSecondary'}>
              {isOverBudget
                ? 'Cycle Goal Budget Exceeded'
                : 'Free-to-Spend After Goal Set-Asides'}
            </ThemedText>
            <Money
              amount={paiseToRupees(Math.abs(remainingBudgetPaise))}
              tone={isOverBudget ? 'danger' : 'income'}
              type="title"
            />
            <ThemedText type="small" themeColor={isOverBudget ? 'danger' : 'heroTextSecondary'}>
              {isOverBudget
                ? 'Current spending has dipped into your monthly goal allocations.'
                : 'Available for discretionary spending this salary cycle without delaying goals.'}
            </ThemedText>
          </View>

          <View style={styles.heroMetrics}>
            <View style={styles.heroTile}>
              <ThemedText type="caption" themeColor="textSecondary">
                Monthly Set-Aside
              </ThemedText>
              <Money
                amount={paiseToRupees(totalSetAsidePaise)}
                tone="savings"
                type="sectionTitle"
              />
            </View>
            <View style={styles.heroTile}>
              <ThemedText type="caption" themeColor="textSecondary">
                Total Saved ({overallPct}%)
              </ThemedText>
              <Money
                amount={paiseToRupees(totalSavedPaise)}
                tone="income"
                type="sectionTitle"
              />
            </View>
          </View>
        </View>
      </Card>

      {/* Interactive What-If Spend Delay Calculator */}
      {goals.length > 0 ? (
        <Card tone="sky" style={styles.simCard}>
          <SectionHeader
            title="What-If Spend Impact"
            subtitle="Check if an unplanned purchase pushes back your goal deadlines"
          />

          <View style={[styles.simInputRow, isDesktop ? styles.simInputRowDesktop : null]}>
            <View style={styles.simFieldWrap}>
              <TextInput
                accessibilityLabel="Hypothetical spend amount in rupees"
                value={simRupees}
                onChangeText={setSimRupees}
                keyboardType="numeric"
                placeholder="Enter spend amount (₹)"
                placeholderTextColor={theme.textMuted}
                style={styles.simInput}
              />
            </View>
            <View style={styles.simPresetRow}>
              {SIM_PRESETS.map((p) => {
                const active = simRupees === p.value;
                return (
                  <Pressable
                    key={p.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setSimRupees(p.value)}
                    style={[styles.simPresetBtn, active ? styles.simPresetBtnActive : null]}>
                    <ThemedText
                      type="caption"
                      themeColor={active ? 'onPrimaryAction' : 'textSecondary'}
                      tabular>
                      {p.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {simPaise > 0 ? (
            delayImpact.delays.length === 0 ? (
              <View style={styles.simSafeBox}>
                <ThemedText type="smallBold" themeColor="income">
                  Safe purchase — 0 days goal delay
                </ThemedText>
                <ThemedText type="caption" themeColor="textSecondary">
                  A ₹{Math.round(paiseToRupees(simPaise)).toLocaleString('en-IN')} spend fits
                  inside your free cycle budget, leaving ₹
                  {Math.round(paiseToRupees(Math.max(0, delayImpact.budgetAfterPaise))).toLocaleString('en-IN')}{' '}
                  remaining.
                </ThemedText>
              </View>
            ) : (
              <View style={styles.simAlertBox}>
                <ThemedText type="smallBold" themeColor="danger">
                  Exceeds free budget — eats ₹
                  {Math.round(paiseToRupees(delayImpact.eatenFromSetAsidesPaise)).toLocaleString('en-IN')}{' '}
                  from goal set-asides
                </ThemedText>
                <View style={styles.delayList}>
                  {delayImpact.delays.map((d) => (
                    <View key={d.goalId} style={styles.delayRow}>
                      <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
                        {d.name}
                      </ThemedText>
                      <ThemedText type="smallBold" themeColor="danger" tabular>
                        +{d.delayDays} {d.delayDays === 1 ? 'day' : 'days'} (
                        {d.delayMonths.toFixed(1)} mo)
                      </ThemedText>
                    </View>
                  ))}
                </View>
              </View>
            )
          ) : null}
        </Card>
      ) : null}

      {/* Goals Grid */}
      <View style={styles.goalsSection}>
        <SectionHeader
          title="Your Goals"
          subtitle={`${goals.length} ${goals.length === 1 ? 'goal' : 'goals'} tracked`}
        />

        {goals.length === 0 ? (
          <Card tone="peach">
            <ThemedText type="sectionTitle">Start Your First Savings Goal</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Create a target for an emergency buffer, travel, or a big purchase. SpendLy reserves
              its monthly set-aside automatically from your salary cycle budget.
            </ThemedText>
          </Card>
        ) : (
          <View style={[styles.goalGrid, isDesktop ? styles.goalGridDesktop : null]}>
            {goals.map((goal, idx) => {
              const plan = planByGoalId.get(goal.id);
              const accent = goal.color ?? ChartPalette[idx % ChartPalette.length];
              const pct =
                goal.targetAmount > 0
                  ? Math.min(100, Math.round((goal.savedAmount / goal.targetAmount) * 100))
                  : 100;
              const status = plan?.status ?? (goal.isCompleted ? 'completed' : 'on_track');

              const cardTone =
                status === 'completed'
                  ? 'mint'
                  : status === 'overdue'
                    ? 'danger'
                    : 'default';
              const statusLabel =
                status === 'completed'
                  ? 'Completed'
                  : status === 'overdue'
                    ? 'Overdue'
                    : `${plan?.monthsLeft ?? 0} ${plan?.monthsLeft === 1 ? 'month' : 'months'} left`;
              const statusColor =
                status === 'completed'
                  ? 'income'
                  : status === 'overdue'
                    ? 'danger'
                    : 'textSecondary';

              return (
                <Card
                  key={goal.id}
                  tone={cardTone}
                  style={[styles.goalCard, isDesktop ? styles.goalCardDesktop : null]}>
                  <View style={styles.goalHeader}>
                    <View style={styles.goalTitleRow}>
                      <View style={[styles.goalDot, { backgroundColor: accent }]} />
                      <View style={styles.goalTitleCopy}>
                        <ThemedText type="sectionTitle" numberOfLines={1}>
                          {goal.name}
                        </ThemedText>
                        <ThemedText type="caption" themeColor={statusColor}>
                          Target {targetDateFmt.format(goal.targetDate)} · {statusLabel}
                        </ThemedText>
                      </View>
                    </View>
                    <ThemedText
                      type="sectionTitle"
                      themeColor={status === 'overdue' ? 'danger' : 'primary'}
                      tabular>
                      {pct}%
                    </ThemedText>
                  </View>

                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${Math.max(3, pct)}%`,
                          backgroundColor:
                            status === 'completed'
                              ? theme.income
                              : status === 'overdue'
                                ? theme.danger
                                : accent,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.goalNumbersRow}>
                    <View style={styles.goalNumCol}>
                      <ThemedText type="caption" themeColor="textSecondary">
                        Saved
                      </ThemedText>
                      <Money amount={paiseToRupees(goal.savedAmount)} tone="income" type="smallBold" />
                    </View>
                    <View style={styles.goalNumCol}>
                      <ThemedText type="caption" themeColor="textSecondary">
                        Target
                      </ThemedText>
                      <Money amount={paiseToRupees(goal.targetAmount)} type="smallBold" />
                    </View>
                    <View style={styles.goalNumCol}>
                      <ThemedText type="caption" themeColor="textSecondary">
                        Monthly Set-Aside
                      </ThemedText>
                      <Money
                        amount={paiseToRupees(plan?.monthlySetAsidePaise ?? 0)}
                        tone={status === 'overdue' ? 'danger' : 'savings'}
                        type="smallBold"
                      />
                    </View>
                  </View>

                  <View style={styles.goalActions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setContributeGoalId(goal.id)}
                      style={styles.contributeBtn}>
                      <ThemedText type="smallBold" themeColor="onPrimaryAction">
                        + Contribute
                      </ThemedText>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setFormModal({ open: true, goal })}
                      style={styles.editBtn}>
                      <ThemedText type="smallBold" themeColor="primary">
                        Edit
                      </ThemedText>
                    </Pressable>
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </View>

      {formModal.open ? (
        <GoalFormSheet
          goal={formModal.goal}
          onClose={() => setFormModal({ open: false, goal: null })}
        />
      ) : null}

      {contributeTarget ? (
        <GoalContributeSheet
          goal={contributeTarget.goal}
          plan={contributeTarget.plan}
          activeCycleId={activeCycleId}
          onClose={() => setContributeGoalId(null)}
        />
      ) : null}
    </Screen>
  );
}

const createStyles = (theme: ThemePalette) => ({
  newGoalBtn: {
    minHeight: ControlSize.buttonHeight,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.small,
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  heroCard: {
    padding: Spacing.four,
    gap: Spacing.three,
  },
  heroTop: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    gap: Spacing.three,
  },
  heroMain: {
    flex: 1,
    minWidth: 250,
    gap: Spacing.one,
  },
  heroMetrics: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.twoHalf,
  },
  heroTile: {
    backgroundColor: theme.backgroundElement,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    borderRadius: Radius.small,
    paddingVertical: Spacing.twoHalf,
    paddingHorizontal: Spacing.three,
    minWidth: 152,
    gap: Spacing.half,
  },
  simCard: {
    gap: Spacing.three,
  },
  simInputRow: {
    gap: Spacing.two,
  },
  simInputRowDesktop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  simFieldWrap: {
    flex: 1,
    minWidth: 200,
  },
  simInput: {
    minHeight: ControlSize.minTouch,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundElement,
    paddingHorizontal: Spacing.three,
    color: theme.text,
    ...Typography.body,
  },
  simPresetRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  simPresetBtn: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.twoHalf,
    borderRadius: Radius.small,
    backgroundColor: theme.backgroundElement,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  simPresetBtnActive: {
    backgroundColor: theme.primaryAction,
    borderColor: theme.primaryActionBorder,
  },
  simSafeBox: {
    backgroundColor: theme.incomeSoft,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.incomeBorder,
    borderRadius: Radius.small,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  simAlertBox: {
    backgroundColor: theme.dangerSoft,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.dangerBorder,
    borderRadius: Radius.small,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  delayList: {
    gap: Spacing.oneHalf,
  },
  delayRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    gap: Spacing.two,
  },
  goalsSection: {
    gap: Spacing.twoHalf,
  },
  goalGrid: {
    gap: Spacing.three,
  },
  goalGridDesktop: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
  },
  goalCard: {
    gap: Spacing.three,
  },
  goalCardDesktop: {
    flexGrow: 1,
    flexBasis: '48%' as const,
    minWidth: 340,
  },
  goalHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.two,
  },
  goalTitleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.twoHalf,
    flex: 1,
  },
  goalDot: {
    width: 12,
    height: 12,
    borderRadius: Radius.pill,
  },
  goalTitleCopy: {
    flex: 1,
    gap: Spacing.half,
  },
  progressTrack: {
    height: Spacing.two,
    borderRadius: Radius.pill,
    backgroundColor: theme.backgroundSubtle,
    overflow: 'hidden' as const,
  },
  progressFill: {
    height: '100%' as const,
    borderRadius: Radius.pill,
  },
  goalNumbersRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.two,
    backgroundColor: theme.backgroundSubtle,
    borderRadius: Radius.small,
    padding: Spacing.twoHalf,
  },
  goalNumCol: {
    minWidth: 96,
    gap: Spacing.half,
  },
  goalActions: {
    flexDirection: 'row' as const,
    gap: Spacing.two,
  },
  contributeBtn: {
    flex: 1,
    minHeight: ControlSize.buttonHeight,
    borderRadius: Radius.small,
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.three,
  },
  editBtn: {
    minHeight: ControlSize.buttonHeight,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    backgroundColor: theme.primarySoft,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.heroSurfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  flex: {
    flex: 1,
  },
});
