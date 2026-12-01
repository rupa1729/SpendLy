import { Link } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddSheet, EditSheet, QuickTagSheet } from '@/components/dashboard/sheets';
import { GroupCards, buildGroupRows } from '@/components/dashboard/group-cards';
import { SummaryCards } from '@/components/dashboard/summary-cards';
import { FilterBar, TransactionRow } from '@/components/dashboard/transaction-list-parts';
import { SectionHeader } from '@/components/section-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Brand, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import type { Transaction } from '@/db/types';
import {
  countByFilter,
  cycleProgress,
  filterTransactions,
  isUntaggedTransaction,
  type TransactionFilter,
} from '@/domain/dashboard';
import { useDashboardData, type DashboardData } from '@/hooks/use-dashboard-data';
import { useTheme } from '@/hooks/use-theme';

type SheetState =
  | { kind: 'none' }
  | { kind: 'edit'; txnId: string }
  | { kind: 'quickTag' }
  | { kind: 'add' };

const EMPTY_MESSAGES: Record<TransactionFilter, string> = {
  all: 'No transactions yet. Tap Add to record one.',
  credit: 'No credits this cycle.',
  debit: 'No debits this cycle.',
  untagged: 'Nothing untagged. Nice and tidy.',
  needs_review: 'Nothing needs review.',
};

export default function DashboardScreen() {
  const theme = useTheme();
  const state = useDashboardData();

  const header = (
    <View style={styles.header}>
      <ThemedText type="subtitle">Dashboard</ThemedText>
      <Link href="/settings" asChild>
        <Pressable accessibilityRole="button" accessibilityLabel="Open settings" hitSlop={8}>
          <SymbolView
            name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
            tintColor={theme.text}
            size={24}
          />
        </Pressable>
      </Link>
    </View>
  );

  return (
    <ThemedView style={styles.root}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        {header}
        {state.status === 'ready' ? (
          <ReadyDashboard data={state.data} />
        ) : (
          <StatusMessage status={state.status} />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function StatusMessage({ status }: { status: 'loading' | 'empty' | 'error' }) {
  if (status === 'loading') {
    return (
      <View style={styles.center} accessibilityLabel="Loading dashboard">
        <ActivityIndicator size="large" color={Brand.violet} />
        <ThemedText themeColor="textSecondary">Loading your cycle…</ThemedText>
      </View>
    );
  }
  return (
    <View style={styles.center}>
      <ThemedText type="subtitle">{status === 'empty' ? 'No active cycle' : 'Something went wrong'}</ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.centerText}>
        {status === 'empty'
          ? 'Your cycle starts when a salary credit is confirmed. Sync or add one to begin.'
          : 'Could not load your data. Close and reopen the app to try again.'}
      </ThemedText>
    </View>
  );
}

function ReadyDashboard({ data }: { data: DashboardData }) {
  const theme = useTheme();
  const { cycle, aggregation, balancePaise, groups, transactions } = data;
  const [filter, setFilter] = useState<TransactionFilter>('all');
  const [sheet, setSheet] = useState<SheetState>({ kind: 'none' });

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const counts = useMemo(() => countByFilter(transactions), [transactions]);
  const visible = useMemo(() => filterTransactions(transactions, filter), [transactions, filter]);
  const untagged = useMemo(
    () => filterTransactions(transactions.filter(isUntaggedTransaction), 'all'),
    [transactions]
  );
  const groupRows = useMemo(
    () => buildGroupRows(aggregation.groupTotals, groups, theme.textSecondary),
    [aggregation.groupTotals, groups, theme.textSecondary]
  );
  // The clock lives in state (render must stay pure) and ticks once a minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const progress = useMemo(() => cycleProgress(cycle.startDate, now), [cycle.startDate, now]);

  const openEdit = useCallback((txn: Transaction) => setSheet({ kind: 'edit', txnId: txn.id }), []);
  const close = useCallback(() => setSheet({ kind: 'none' }), []);

  // Look the transaction up from the live list so the sheet closes if it disappears.
  const editing = sheet.kind === 'edit' ? transactions.find((t) => t.id === sheet.txnId) : undefined;

  const listHeader = (
    <View style={styles.listHeader}>
      <SummaryCards
        balancePaise={balancePaise}
        incomePaise={aggregation.incomePaise}
        expensePaise={aggregation.expensePaise}
        savingsPaise={aggregation.savingsPaise}
        progress={progress}
        cycleStart={cycle.startDate}
      />

      {untagged.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${untagged.length} untagged transactions. Open quick tag`}
          onPress={() => setSheet({ kind: 'quickTag' })}
          style={[styles.badge, { backgroundColor: theme.backgroundSelected, borderColor: Brand.orange }]}>
          <View style={[styles.badgeCount, { backgroundColor: Brand.orange }]}>
            <ThemedText type="smallBold" style={styles.white}>
              {untagged.length}
            </ThemedText>
          </View>
          <ThemedText type="smallBold" style={styles.flex}>
            Untagged {untagged.length === 1 ? 'transaction' : 'transactions'}
          </ThemedText>
          <ThemedText type="smallBold" themeColor="primary">
            Quick tag
          </ThemedText>
        </Pressable>
      ) : null}

      <SectionHeader title="Spent by tag" />
      <GroupCards rows={groupRows} />

      <SectionHeader
        title={`Transactions (${counts.all})`}
        actionLabel="+ Add"
        onActionPress={() => setSheet({ kind: 'add' })}
      />
      <FilterBar active={filter} counts={counts} onChange={setFilter} />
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
          <View style={styles.empty}>
            <ThemedText themeColor="textSecondary" style={styles.centerText}>
              {EMPTY_MESSAGES[filter]}
            </ThemedText>
            {filter === 'all' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setSheet({ kind: 'add' })}
                style={styles.addButton}>
                <ThemedText type="smallBold" style={styles.white}>
                  Add transaction
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={Separator}
        contentContainerStyle={styles.listContent}
        initialNumToRender={12}
        windowSize={7}
        removeClippedSubviews
        keyboardShouldPersistTaps="handled"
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
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
  },
  safeArea: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.two,
  },
  listHeader: {
    gap: Spacing.three,
    paddingBottom: Spacing.two,
  },
  listContent: {
    paddingBottom: BottomTabInset + Spacing.four,
  },
  separator: {
    height: Spacing.two,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  centerText: {
    textAlign: 'center',
  },
  empty: {
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.five,
  },
  addButton: {
    backgroundColor: Brand.violet,
    borderRadius: Radius.pill,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.medium,
    borderWidth: 1.5,
    padding: Spacing.three,
  },
  badgeCount: {
    minWidth: 28,
    height: 28,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
  },
  white: {
    color: '#FFFFFF',
  },
  flex: {
    flex: 1,
  },
});
