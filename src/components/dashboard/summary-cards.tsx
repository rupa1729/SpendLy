import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import { Brand, Radius, Spacing } from '@/constants/theme';
import { paiseToRupees } from '@/db/types';
import type { CycleProgress } from '@/domain/dashboard';
import { useTheme } from '@/hooks/use-theme';

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

export type SummaryCardsProps = {
  balancePaise: number;
  incomePaise: number;
  expensePaise: number;
  savingsPaise: number;
  progress: CycleProgress;
  cycleStart: number;
};

/** Total balance hero card, expenses/savings tiles and cycle progress. */
export function SummaryCards({
  balancePaise,
  incomePaise,
  expensePaise,
  savingsPaise,
  progress,
  cycleStart,
}: SummaryCardsProps) {
  const theme = useTheme();
  const percent = Math.round(progress.fraction * 100);

  return (
    <View style={styles.wrap}>
      <View style={[styles.hero, { backgroundColor: Brand.violet }]}>
        <ThemedText type="smallBold" style={styles.heroMuted}>
          Total balance
        </ThemedText>
        <ThemedText type="title" style={styles.heroValue} numberOfLines={1} adjustsFontSizeToFit>
          {balancePaise < 0 ? '-' : ''}₹
          {new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(
            Math.abs(paiseToRupees(balancePaise))
          )}
        </ThemedText>
        <ThemedText type="small" style={styles.heroMuted}>
          Income this cycle · ₹
          {new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(
            paiseToRupees(incomePaise)
          )}
        </ThemedText>
      </View>

      <View style={styles.row}>
        <Card accentColor={theme.expense} style={styles.flex}>
          <ThemedText type="small" themeColor="textSecondary">
            Expenses
          </ThemedText>
          <Money amount={paiseToRupees(expensePaise)} tone="expense" type="subtitle" />
        </Card>
        <Card accentColor={theme.savings} style={styles.flex}>
          <ThemedText type="small" themeColor="textSecondary">
            Savings
          </ThemedText>
          <Money amount={paiseToRupees(savingsPaise)} tone="savings" type="subtitle" />
        </Card>
      </View>

      <Card accentColor={Brand.teal}>
        <View style={styles.progressHead}>
          <ThemedText type="smallBold">Cycle progress</ThemedText>
          <ThemedText type="smallBold" themeColor="primary">
            {percent}%
          </ThemedText>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
          style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
          <View
            style={[
              styles.fill,
              { width: `${percent}%`, backgroundColor: Brand.teal },
            ]}
          />
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          Started {dateFormat.format(cycleStart)} ·{' '}
          {progress.daysLeft === 0
            ? 'next salary due'
            : `${progress.daysLeft} ${progress.daysLeft === 1 ? 'day' : 'days'} to next salary (${dateFormat.format(progress.expectedEnd)})`}
        </ThemedText>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.three,
  },
  hero: {
    borderRadius: Radius.large,
    padding: Spacing.four,
    gap: Spacing.one,
  },
  heroValue: {
    color: '#FFFFFF',
  },
  heroMuted: {
    color: 'rgba(255, 255, 255, 0.8)',
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  flex: {
    flex: 1,
  },
  progressHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  track: {
    height: 10,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: Radius.pill,
  },
});
