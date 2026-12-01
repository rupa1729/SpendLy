import { View, useWindowDimensions } from 'react-native';

import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  DesktopBreakpoint,
  Radius,
  Spacing,
  type ThemePalette,
} from '@/constants/theme';
import { paiseToRupees } from '@/db/types';
import type { CycleProgress } from '@/domain/dashboard';
import { cycleSpendStatus } from '@/domain/reports';
import { useThemedStyles } from '@/hooks/use-themed-styles';

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

export type SummaryCardsProps = {
  balancePaise: number;
  incomePaise: number;
  expensePaise: number;
  savingsPaise: number;
  setAsidePaise: number;
  progress: CycleProgress;
  cycleStart: number;
};

/**
 * Pastel-surface Hero Balance card with embedded vibrant semantic cashflow KPIs,
 * plus side-by-side Cycle Progress & Goal-Aware Spendable Budget cards.
 */
export function SummaryCards({
  balancePaise,
  incomePaise,
  expensePaise,
  savingsPaise,
  setAsidePaise,
  progress,
  cycleStart,
}: SummaryCardsProps) {
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const isDesktop = width >= DesktopBreakpoint;
  const percent = Math.round(progress.fraction * 100);

  const budget = cycleSpendStatus({
    incomePaise,
    setAsidePaise,
    spentPaise: expensePaise,
  });
  const isLowBudget = !budget.overBudget && budget.usedPercent >= 80;

  return (
    <View style={styles.wrap}>
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={styles.heroBalanceBlock}>
            <ThemedText type="smallBold" style={styles.heroLabel}>
              Total cycle balance
            </ThemedText>
            <Money
              amount={paiseToRupees(balancePaise)}
              tone={balancePaise < 0 ? 'expense' : 'neutral'}
              type="title"
              numberOfLines={1}
              adjustsFontSizeToFit
            />
            <ThemedText type="caption" style={styles.heroMeta}>
              Cycle started {dateFormat.format(cycleStart)} · Next salary expected{' '}
              {dateFormat.format(progress.expectedEnd)}
            </ThemedText>
          </View>

          <View style={styles.kpiStrip}>
            <View style={[styles.kpiTile, styles.kpiIncome]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Credits
              </ThemedText>
              <Money
                amount={paiseToRupees(incomePaise)}
                tone="income"
                showSign
                type="sectionTitle"
              />
            </View>
            <View style={[styles.kpiTile, styles.kpiExpense]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Debits
              </ThemedText>
              <Money
                amount={paiseToRupees(-expensePaise)}
                tone="expense"
                showSign
                type="sectionTitle"
              />
            </View>
            <View style={[styles.kpiTile, styles.kpiSavings]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Net saved
              </ThemedText>
              <Money
                amount={paiseToRupees(savingsPaise)}
                tone="savings"
                type="sectionTitle"
              />
            </View>
          </View>
        </View>
      </View>

      <View style={isDesktop ? styles.splitRow : styles.stackCol}>
        <View style={[styles.infoCard, styles.cycleCard]}>
          <View style={styles.cardHeaderRow}>
            <ThemedText type="smallBold">Salary cycle progress</ThemedText>
            <ThemedText type="smallBold" themeColor="primary" tabular>
              {percent}%
            </ThemedText>
          </View>
          <View
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: percent }}
            style={styles.track}>
            <View style={[styles.fillPrimary, { width: `${percent}%` }]} />
          </View>
          <ThemedText type="caption" themeColor="textSecondary">
            {progress.daysLeft === 0
              ? 'Next salary credit expected today'
              : `${progress.daysLeft} ${progress.daysLeft === 1 ? 'day' : 'days'} remaining until ${dateFormat.format(progress.expectedEnd)}`}
          </ThemedText>
        </View>

        <View
          style={[
            styles.infoCard,
            budget.overBudget
              ? styles.budgetCardDanger
              : isLowBudget
                ? styles.budgetCardWarning
                : styles.budgetCardHealthy,
          ]}>
          <View style={styles.cardHeaderRow}>
            <ThemedText type="smallBold">Spendable budget</ThemedText>
            <ThemedText
              type="caption"
              themeColor={budget.overBudget ? 'expense' : isLowBudget ? 'warning' : 'income'}
              style={styles.statusLabel}>
              {budget.overBudget
                ? `Over budget (${budget.usedPercent}%)`
                : isLowBudget
                  ? `Approaching limit (${budget.usedPercent}%)`
                  : `On budget (${budget.usedPercent}% used)`}
            </ThemedText>
          </View>

          <View style={styles.budgetValueRow}>
            <Money
              amount={paiseToRupees(Math.abs(budget.remainingPaise))}
              tone={budget.overBudget ? 'expense' : isLowBudget ? 'warning' : 'income'}
              type="sectionTitle"
            />
            <ThemedText type="caption" themeColor="textSecondary">
              {budget.overBudget ? 'exceeded' : 'left to spend'}
            </ThemedText>
          </View>

          <View
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: Math.min(100, budget.usedPercent) }}
            style={styles.track}>
            <View
              style={[
                budget.overBudget
                  ? styles.fillDanger
                  : isLowBudget
                    ? styles.fillWarning
                    : styles.fillIncome,
                { width: `${Math.min(100, Math.round(budget.usedFraction * 100))}%` },
              ]}
            />
          </View>

          <ThemedText type="caption" themeColor="textSecondary">
            After ₹
            {new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(
              paiseToRupees(setAsidePaise)
            )}{' '}
            monthly goal set-asides
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

const createStyles = (theme: ThemePalette) => ({
  wrap: {
    gap: Spacing.three,
  },
  heroCard: {
    backgroundColor: theme.heroSurface,
    borderColor: theme.heroSurfaceBorder,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.large,
    padding: Spacing.four,
  },
  heroTop: {
    gap: Spacing.four,
  },
  heroBalanceBlock: {
    gap: Spacing.one,
  },
  heroLabel: {
    color: theme.heroTextSecondary,
  },
  heroMeta: {
    color: theme.heroTextSecondary,
    marginTop: Spacing.one,
  },
  kpiStrip: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.twoHalf,
  },
  kpiTile: {
    flex: 1,
    minWidth: 132,
    borderRadius: Radius.medium,
    borderWidth: BorderWidth.hairline,
    paddingVertical: Spacing.twoHalf,
    paddingHorizontal: Spacing.three,
    gap: Spacing.one,
  },
  kpiIncome: {
    backgroundColor: theme.incomeSoft,
    borderColor: theme.incomeBorder,
  },
  kpiExpense: {
    backgroundColor: theme.expenseSoft,
    borderColor: theme.expenseBorder,
  },
  kpiSavings: {
    backgroundColor: theme.savingsSoft,
    borderColor: theme.savingsBorder,
  },
  splitRow: {
    flexDirection: 'row' as const,
    gap: Spacing.three,
  },
  stackCol: {
    gap: Spacing.three,
  },
  infoCard: {
    flex: 1,
    borderRadius: Radius.medium,
    borderWidth: BorderWidth.hairline,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  cycleCard: {
    backgroundColor: theme.pastelSky,
    borderColor: theme.pastelSkyBorder,
  },
  budgetCardHealthy: {
    backgroundColor: theme.pastelMint,
    borderColor: theme.pastelMintBorder,
  },
  budgetCardWarning: {
    backgroundColor: theme.warningSoft,
    borderColor: theme.warningBorder,
  },
  budgetCardDanger: {
    backgroundColor: theme.dangerSoft,
    borderColor: theme.dangerBorder,
  },
  cardHeaderRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.two,
  },
  statusLabel: {
    fontWeight: '700' as const,
  },
  budgetValueRow: {
    flexDirection: 'row' as const,
    alignItems: 'baseline' as const,
    gap: Spacing.two,
  },
  track: {
    height: Spacing.two,
    borderRadius: Radius.pill,
    backgroundColor: theme.backgroundElement,
    overflow: 'hidden' as const,
  },
  fillPrimary: {
    height: '100%' as const,
    borderRadius: Radius.pill,
    backgroundColor: theme.primaryProgress,
  },
  fillIncome: {
    height: '100%' as const,
    borderRadius: Radius.pill,
    backgroundColor: theme.income,
  },
  fillWarning: {
    height: '100%' as const,
    borderRadius: Radius.pill,
    backgroundColor: theme.warning,
  },
  fillDanger: {
    height: '100%' as const,
    borderRadius: Radius.pill,
    backgroundColor: theme.expense,
  },
});
