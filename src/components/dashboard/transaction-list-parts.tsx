import { memo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GroupChip } from '@/components/group-chip';
import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { paiseToRupees, type Group, type Transaction } from '@/db/types';
import {
  TRANSACTION_FILTERS,
  isUntaggedTransaction,
  type TransactionFilter,
} from '@/domain/dashboard';
import { useTheme } from '@/hooks/use-theme';

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

// ---------------------------------------------------------------------------
// Filter bar
// ---------------------------------------------------------------------------

export type FilterBarProps = {
  active: TransactionFilter;
  counts: Record<TransactionFilter, number>;
  onChange: (filter: TransactionFilter) => void;
};

export function FilterBar({ active, counts, onChange }: FilterBarProps) {
  const theme = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filters}>
      {TRANSACTION_FILTERS.map(({ key, label }) => {
        const selected = key === active;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(key)}
            style={[
              styles.filter,
              selected
                ? { backgroundColor: theme.primary, borderColor: theme.primary }
                : { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            <ThemedText
              type="smallBold"
              style={selected ? styles.filterTextSelected : undefined}>
              {label} {counts[key]}
            </ThemedText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Row
// ---------------------------------------------------------------------------

export type TransactionRowProps = {
  txn: Transaction;
  group: Group | undefined;
  onPress: (txn: Transaction) => void;
};

function TransactionRowBase({ txn, group, onPress }: TransactionRowProps) {
  const theme = useTheme();
  const credit = txn.type === 'credit';
  const untagged = isUntaggedTransaction(txn) || !group;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Edit ${txn.merchant}`}
      onPress={() => onPress(txn)}
      style={[
        styles.row,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: theme.border,
          borderLeftColor: credit ? theme.income : theme.expense,
        },
      ]}>
      <View style={styles.rowTop}>
        <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
          {txn.merchant}
        </ThemedText>
        <Money
          amount={paiseToRupees(credit ? txn.amount : -txn.amount)}
          tone={credit ? 'income' : 'expense'}
          showSign
          hideDecimals={false}
          type="smallBold"
        />
      </View>
      <View style={styles.rowBottom}>
        <View style={styles.chips}>
          <GroupChip
            name={untagged ? 'Untagged' : group.name}
            color={untagged ? theme.textSecondary : group.color}
          />
          {txn.status === 'needs_review' ? (
            <View style={[styles.review, { borderColor: theme.warning }]}>
              <ThemedText type="small" themeColor="warning">
                Review
              </ThemedText>
            </View>
          ) : null}
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {dateFormat.format(txn.timestamp)}
        </ThemedText>
      </View>
      {txn.notes ? (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {txn.notes}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

export const TransactionRow = memo(TransactionRowBase);

const styles = StyleSheet.create({
  filters: {
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
  filter: {
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  filterTextSelected: {
    color: '#FFFFFF',
  },
  flex: {
    flex: 1,
  },
  row: {
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 5,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  rowBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexShrink: 1,
  },
  review: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two,
  },
});
