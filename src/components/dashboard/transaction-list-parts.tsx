import { memo } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ControlSize,
  Radius,
  Spacing,
  Typography,
  type ThemePalette,
} from '@/constants/theme';
import { paiseToRupees, type Group, type Transaction } from '@/db/types';
import {
  TRANSACTION_FILTERS,
  isUntaggedTransaction,
  type TransactionFilter,
} from '@/domain/dashboard';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

const SOURCE_LABELS: Record<Transaction['source'], string> = {
  sms: 'SMS',
  notification: 'Alert',
  manual: 'Manual',
  pasted: 'Pasted',
};

// ---------------------------------------------------------------------------
// Search + Filter bar
// ---------------------------------------------------------------------------

export type FilterBarProps = {
  active: TransactionFilter;
  counts: Record<TransactionFilter, number>;
  onChange: (filter: TransactionFilter) => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  activeGroupName?: string | null;
  onClearGroup?: () => void;
};

export function FilterBar({
  active,
  counts,
  onChange,
  searchQuery = '',
  onSearchChange,
  activeGroupName,
  onClearGroup,
}: FilterBarProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.controlsWrap}>
      {onSearchChange ? (
        <View style={styles.searchRow}>
          <TextInput
            accessibilityLabel="Search transactions"
            placeholder="Search merchant or notes…"
            placeholderTextColor={theme.textMuted}
            value={searchQuery}
            onChangeText={onSearchChange}
            style={styles.searchInput}
            clearButtonMode="while-editing"
          />
          {searchQuery.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => onSearchChange('')}
              style={styles.clearButton}>
              <ThemedText type="caption" themeColor="primary">
                Clear
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={styles.filterLine}>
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
                  selected ? styles.filterSelected : styles.filterIdle,
                ]}>
                <ThemedText
                  type="smallBold"
                  style={selected ? styles.filterTextSelected : styles.filterTextIdle}>
                  {label} ({counts[key]})
                </ThemedText>
              </Pressable>
            );
          })}
        </ScrollView>

        {activeGroupName && onClearGroup ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Clear ${activeGroupName} tag filter`}
            onPress={onClearGroup}
            style={styles.activeTagClear}>
            <ThemedText type="caption" themeColor="primary" style={styles.bold}>
              Tag: {activeGroupName} ×
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Row (Clean full-width ledger row — NO thick left accent stripe, NO pill sandwiches)
// ---------------------------------------------------------------------------

export type TransactionRowProps = {
  txn: Transaction;
  group: Group | undefined;
  onPress: (txn: Transaction) => void;
};

function TransactionRowBase({ txn, group, onPress }: TransactionRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const credit = txn.type === 'credit';
  const untagged = isUntaggedTransaction(txn) || !group;
  const tagName = untagged ? 'Untagged' : group.name;
  const avatarLetter = (untagged ? '?' : group.name.charAt(0)).toUpperCase();
  const accentColor = credit
    ? theme.income
    : untagged
      ? theme.warning
      : group.color;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Edit ${txn.merchant}`}
      onPress={() => onPress(txn)}
      style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}>
      <View
        style={[
          styles.avatar,
          credit
            ? styles.avatarCredit
            : untagged
              ? styles.avatarUntagged
              : styles.avatarDebit,
        ]}>
        <ThemedText type="smallBold" style={{ color: accentColor }}>
          {avatarLetter}
        </ThemedText>
      </View>

      <View style={styles.middle}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {txn.merchant}
        </ThemedText>
        <View style={styles.metaRow}>
          <ThemedText
            type="caption"
            themeColor={untagged ? 'warning' : 'textSecondary'}
            style={untagged ? styles.bold : undefined}>
            {tagName}
          </ThemedText>
          <ThemedText type="caption" themeColor="textMuted">
            ·
          </ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            {dateFormat.format(txn.timestamp)}
          </ThemedText>
          <ThemedText type="caption" themeColor="textMuted">
            ·
          </ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            {SOURCE_LABELS[txn.source]}
          </ThemedText>
          {txn.status === 'needs_review' ? (
            <>
              <ThemedText type="caption" themeColor="textMuted">
                ·
              </ThemedText>
              <ThemedText type="caption" themeColor="warning" style={styles.bold}>
                Needs review
              </ThemedText>
            </>
          ) : null}
        </View>
        {txn.notes ? (
          <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
            {txn.notes}
          </ThemedText>
        ) : null}
      </View>

      <View style={styles.amountCol}>
        <Money
          amount={paiseToRupees(credit ? txn.amount : -txn.amount)}
          tone={credit ? 'income' : 'expense'}
          showSign
          hideDecimals={false}
          type="smallBold"
        />
        <ThemedText type="caption" themeColor="textMuted">
          {credit ? 'Credit' : 'Debit'}
        </ThemedText>
      </View>
    </Pressable>
  );
}

export const TransactionRow = memo(TransactionRowBase);

const createStyles = (theme: ThemePalette) => ({
  controlsWrap: {
    gap: Spacing.two,
  },
  searchRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.three,
    minHeight: ControlSize.minTouch,
    gap: Spacing.two,
  },
  searchInput: {
    flex: 1,
    color: theme.text,
    ...Typography.small,
    minHeight: ControlSize.compactButtonHeight,
  },
  clearButton: {
    minHeight: ControlSize.compactButtonHeight,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.one,
  },
  filterLine: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  filters: {
    gap: Spacing.two,
    paddingVertical: Spacing.half,
  },
  filter: {
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    minHeight: ControlSize.compactButtonHeight,
    justifyContent: 'center' as const,
  },
  filterSelected: {
    backgroundColor: theme.primaryAction,
    borderColor: theme.primaryActionBorder,
  },
  filterIdle: {
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
  },
  filterTextSelected: {
    color: theme.onPrimaryAction,
  },
  filterTextIdle: {
    color: theme.textSecondary,
  },
  activeTagClear: {
    backgroundColor: theme.primarySoft,
    borderColor: theme.heroSurfaceBorder,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.twoHalf,
    paddingVertical: Spacing.two,
    minHeight: ControlSize.compactButtonHeight,
    justifyContent: 'center' as const,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.three,
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.medium,
    paddingVertical: Spacing.twoHalf,
    paddingHorizontal: Spacing.three,
    minHeight: 64,
  },
  rowPressed: {
    backgroundColor: theme.backgroundSubtle,
  },
  avatar: {
    width: ControlSize.avatarMd,
    height: ControlSize.avatarMd,
    borderRadius: Radius.pill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: BorderWidth.hairline,
  },
  avatarCredit: {
    backgroundColor: theme.incomeSoft,
    borderColor: theme.incomeBorder,
  },
  avatarDebit: {
    backgroundColor: theme.backgroundSubtle,
    borderColor: theme.border,
  },
  avatarUntagged: {
    backgroundColor: theme.warningSoft,
    borderColor: theme.warningBorder,
  },
  middle: {
    flex: 1,
    gap: Spacing.half,
    minWidth: 0,
  },
  metaRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.oneHalf,
  },
  amountCol: {
    alignItems: 'flex-end' as const,
    gap: Spacing.half,
    flexShrink: 0,
  },
  bold: {
    fontWeight: '700' as const,
  },
});
