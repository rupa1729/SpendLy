import { Link } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { GroupCards, buildGroupRows } from '@/components/dashboard/group-cards';
import { AddSheet, EditSheet, QuickTagSheet } from '@/components/dashboard/sheets';
import { SummaryCards } from '@/components/dashboard/summary-cards';
import { FilterBar, TransactionRow } from '@/components/dashboard/transaction-list-parts';
import { SectionHeader } from '@/components/section-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import {
  BorderWidth,
  BottomTabInset,
  ControlSize,
  DesktopBreakpoint,
  MaxContentWidth,
  Radius,
  Spacing,
  type ThemePalette,
} from '@/constants/theme';
import type { Transaction } from '@/db/types';
import { UNTAGGED_GROUP_KEY } from '@/domain/aggregate';
import {
  countByFilter,
  cycleProgress,
  filterTransactions,
  isUntaggedTransaction,
  type TransactionFilter,
} from '@/domain/dashboard';
import { totalMonthlySetAside } from '@/domain/goals';
import { useDashboardData, type DashboardData } from '@/hooks/use-dashboard-data';
import { useGoals } from '@/hooks/use-goals-data';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

type SheetState =
  | { kind: 'none' }
  | { kind: 'edit'; txnId: string }
  | { kind: 'quickTag' }
  | { kind: 'add' };

const EMPTY_MESSAGES: Record<TransactionFilter, string> = {
  all: 'No transactions yet. Add your first transaction to start tracking.',
  credit: 'No credits recorded in this cycle.',
  debit: 'No debits recorded in this cycle.',
  untagged: 'Everything is tagged. Your ledger is tidy.',
  needs_review: 'Nothing needs review right now.',
};

function SettingsGlyph({ color }: { color: string }) {
  if (Platform.OS !== 'web') {
    return (
      <SymbolView
        name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
        tintColor={color}
        size={22}
      />
    );
  }
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={1.9} />
      <Path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export default function DashboardScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const isDesktop = width >= DesktopBreakpoint;
  const state = useDashboardData();
  const goalsState = useGoals();

  const setAsidePaise = useMemo(
    () => (goalsState.status === 'ready' ? totalMonthlySetAside(goalsState.plans) : 0),
    [goalsState]
  );

  const [sheet, setSheet] = useState<SheetState>({ kind: 'none' });

  return (
    <ThemedView style={styles.root}>
      <SafeAreaView
        style={[styles.safeArea, isDesktop ? styles.desktopPadding : styles.mobilePadding]}
        edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <View style={styles.titleBlock}>
            <ThemedText type="subtitle">Dashboard</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Salary-cycle cashflow and daily ledger
            </ThemedText>
          </View>
          <View style={styles.headerActions}>
            {state.status === 'ready' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add transaction"
                onPress={() => setSheet({ kind: 'add' })}
                style={styles.primaryAction}>
                <ThemedText type="smallBold" style={styles.primaryActionText}>
                  {isDesktop ? '+ Add transaction' : '+ Add'}
                </ThemedText>
              </Pressable>
            ) : null}
            {!isDesktop || Platform.OS !== 'web' ? (
              <Link href="/settings" asChild>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open settings"
                  style={styles.iconButton}>
                  <SettingsGlyph color={theme.text} />
                </Pressable>
              </Link>
            ) : null}
          </View>
        </View>

        {state.status === 'ready' ? (
          <ReadyDashboard
            data={state.data}
            setAsidePaise={setAsidePaise}
            isDesktop={isDesktop}
            sheet={sheet}
            setSheet={setSheet}
          />
        ) : (
          <StatusMessage status={state.status} />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function StatusMessage({ status }: { status: 'loading' | 'empty' | 'error' }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  if (status === 'loading') {
    return (
      <View style={styles.center} accessibilityLabel="Loading dashboard">
        <ActivityIndicator size="large" color={theme.primary} />
        <ThemedText themeColor="textSecondary">Loading your salary cycle…</ThemedText>
      </View>
    );
  }
  return (
    <View style={styles.center}>
      <View style={styles.statusCard}>
        <ThemedText type="sectionTitle">
          {status === 'empty' ? 'No active salary cycle' : 'Could not load dashboard'}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {status === 'empty'
            ? 'Your cycle starts when a salary credit is recorded. Open Settings or add a credit to begin.'
            : 'SpendLy hit an error reading local data. Close and reopen the app to retry.'}
        </ThemedText>
      </View>
    </View>
  );
}

function ReadyDashboard({
  data,
  setAsidePaise,
  isDesktop,
  sheet,
  setSheet,
}: {
  data: DashboardData;
  setAsidePaise: number;
  isDesktop: boolean;
  sheet: SheetState;
  setSheet: (next: SheetState) => void;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { cycle, aggregation, balancePaise, groups, transactions } = data;
  const [filter, setFilter] = useState<TransactionFilter>('all');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const counts = useMemo(() => countByFilter(transactions), [transactions]);

  const visible = useMemo(() => {
    let list = filterTransactions(transactions, filter);
    if (selectedGroupId !== null) {
      list = list.filter((t) =>
        selectedGroupId === UNTAGGED_GROUP_KEY
          ? isUntaggedTransaction(t)
          : t.groupId === selectedGroupId
      );
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          t.merchant.toLowerCase().includes(q) ||
          (t.notes?.toLowerCase().includes(q) ?? false) ||
          (t.groupId ? groupById.get(t.groupId)?.name.toLowerCase().includes(q) ?? false : false)
      );
    }
    return list;
  }, [transactions, filter, selectedGroupId, searchQuery, groupById]);

  const untagged = useMemo(
    () => filterTransactions(transactions.filter(isUntaggedTransaction), 'all'),
    [transactions]
  );
  const groupRows = useMemo(
    () => buildGroupRows(aggregation.groupTotals, groups, theme.textSecondary),
    [aggregation.groupTotals, groups, theme.textSecondary]
  );

  const activeGroupName = useMemo(() => {
    if (selectedGroupId === null) return null;
    if (selectedGroupId === UNTAGGED_GROUP_KEY) return 'Untagged';
    return groupById.get(selectedGroupId)?.name ?? null;
  }, [selectedGroupId, groupById]);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const progress = useMemo(() => cycleProgress(cycle.startDate, now), [cycle.startDate, now]);

  const openEdit = useCallback(
    (txn: Transaction) => setSheet({ kind: 'edit', txnId: txn.id }),
    [setSheet]
  );
  const close = useCallback(() => setSheet({ kind: 'none' }), [setSheet]);

  const editing = sheet.kind === 'edit' ? transactions.find((t) => t.id === sheet.txnId) : undefined;

  const listHeader = (
    <View style={styles.listHeader}>
      <SummaryCards
        balancePaise={balancePaise}
        incomePaise={aggregation.incomePaise}
        expensePaise={aggregation.expensePaise}
        savingsPaise={aggregation.savingsPaise}
        setAsidePaise={setAsidePaise}
        progress={progress}
        cycleStart={cycle.startDate}
      />

      {untagged.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${untagged.length} untagged transactions. Open quick tag`}
          onPress={() => setSheet({ kind: 'quickTag' })}
          style={styles.alertBanner}>
          <View style={styles.alertCount}>
            <ThemedText type="smallBold" style={styles.primaryActionText}>
              {untagged.length}
            </ThemedText>
          </View>
          <View style={styles.flex}>
            <ThemedText type="smallBold" themeColor="warning">
              {untagged.length} untagged {untagged.length === 1 ? 'transaction' : 'transactions'}
            </ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">
              Categorize now and optionally save an auto-tag rule for the merchant
            </ThemedText>
          </View>
          <ThemedText type="smallBold" themeColor="warning">
            Quick tag →
          </ThemedText>
        </Pressable>
      ) : null}

      <SectionHeader
        title="Spending by category"
        subtitle={
          selectedGroupId
            ? 'Showing filtered transactions below · Tap again to clear'
            : 'Tap any category to filter the ledger'
        }
      />
      <GroupCards
        rows={groupRows}
        selectedGroupId={selectedGroupId}
        onSelectGroup={setSelectedGroupId}
      />

      <SectionHeader
        title="Transactions"
        subtitle={`Showing ${visible.length} of ${counts.all} entries this cycle`}
      />
      <FilterBar
        active={filter}
        counts={counts}
        onChange={setFilter}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        activeGroupName={activeGroupName}
        onClearGroup={() => setSelectedGroupId(null)}
      />
    </View>
  );

  return (
    <>
      <FlatList
        data={visible}
        keyExtractor={(t) => t.id}
        renderItem={({ item }) => (
          <TransactionRow
            txn={item}
            group={item.groupId ? groupById.get(item.groupId) : undefined}
            onPress={openEdit}
          />
        )}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <ThemedText type="smallBold">No matching transactions</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
              {searchQuery.trim()
                ? `Nothing matched “${searchQuery.trim()}”.`
                : EMPTY_MESSAGES[filter]}
            </ThemedText>
            {filter === 'all' && !searchQuery.trim() && !selectedGroupId ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setSheet({ kind: 'add' })}
                style={styles.primaryAction}>
                <ThemedText type="smallBold" style={styles.primaryActionText}>
                  Add transaction
                </ThemedText>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setFilter('all');
                  setSelectedGroupId(null);
                  setSearchQuery('');
                }}
                style={styles.secondaryAction}>
                <ThemedText type="smallBold" themeColor="primary">
                  Reset filters
                </ThemedText>
              </Pressable>
            )}
          </View>
        }
        ItemSeparatorComponent={Separator}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: isDesktop ? Spacing.five : BottomTabInset + Spacing.four },
        ]}
        initialNumToRender={12}
        windowSize={7}
        removeClippedSubviews={Platform.OS !== 'web'}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      />

      {editing ? <EditSheet key={editing.id} txn={editing} groups={groups} onClose={close} /> : null}
      {sheet.kind === 'quickTag' ? (
        <QuickTagSheet queue={untagged} groups={groups} onClose={close} />
      ) : null}
      {sheet.kind === 'add' ? <AddSheet cycleId={cycle.id} groups={groups} onClose={close} /> : null}
    </>
  );
}

function Separator() {
  const styles = useThemedStyles(createStyles);
  return <View style={styles.separator} />;
}

const createStyles = (theme: ThemePalette) => ({
  root: {
    flex: 1,
    alignItems: 'center' as const,
  },
  safeArea: {
    flex: 1,
    width: '100%' as const,
    maxWidth: MaxContentWidth,
  },
  mobilePadding: {
    paddingHorizontal: Spacing.three,
  },
  desktopPadding: {
    paddingHorizontal: Spacing.five,
    paddingTop: Spacing.three,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  titleBlock: {
    flex: 1,
    gap: Spacing.half,
  },
  headerActions: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.two,
  },
  primaryAction: {
    backgroundColor: theme.primary,
    borderRadius: Radius.small,
    minHeight: ControlSize.buttonHeight,
    paddingHorizontal: Spacing.three,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  primaryActionText: {
    color: theme.onPrimary,
  },
  secondaryAction: {
    backgroundColor: theme.primarySoft,
    borderColor: theme.heroSurfaceBorder,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.small,
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.three,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  iconButton: {
    width: ControlSize.minTouch,
    height: ControlSize.minTouch,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundElement,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  listHeader: {
    gap: Spacing.three,
    paddingBottom: Spacing.three,
  },
  listContent: {
    paddingTop: Spacing.one,
  },
  separator: {
    height: Spacing.two,
  },
  center: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: Spacing.three,
    padding: Spacing.four,
  },
  statusCard: {
    width: '100%' as const,
    maxWidth: 420,
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.large,
    padding: Spacing.four,
    gap: Spacing.two,
  },
  centerText: {
    textAlign: 'center' as const,
  },
  emptyCard: {
    alignItems: 'center' as const,
    gap: Spacing.three,
    paddingVertical: Spacing.five,
    paddingHorizontal: Spacing.four,
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.medium,
  },
  alertBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.three,
    backgroundColor: theme.warningSoft,
    borderColor: theme.warningBorder,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.medium,
    padding: Spacing.three,
  },
  alertCount: {
    minWidth: 32,
    height: 32,
    borderRadius: Radius.pill,
    backgroundColor: theme.warning,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.one,
  },
  flex: {
    flex: 1,
    gap: Spacing.half,
  },
});
