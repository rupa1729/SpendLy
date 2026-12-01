import { ScrollView, StyleSheet, View } from 'react-native';

import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { paiseToRupees, type Group } from '@/db/types';
import { UNTAGGED_GROUP_KEY } from '@/domain/aggregate';
import { useTheme } from '@/hooks/use-theme';

export type GroupCardRow = {
  groupId: string;
  name: string;
  color: string;
  totalPaise: number;
  /** Share of total expenses, 0 to 1. */
  share: number;
};

/** Turns aggregation group totals into sorted rows with the tag's current name and color. */
export function buildGroupRows(
  groupTotals: Record<string, number>,
  groups: readonly Group[],
  untaggedColor: string
): GroupCardRow[] {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const entries = Object.entries(groupTotals);
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  return entries
    .map(([groupId, totalPaise]) => {
      const group = byId.get(groupId);
      const untagged = groupId === UNTAGGED_GROUP_KEY || !group;
      return {
        groupId,
        name: untagged ? 'Untagged' : group.name,
        color: untagged ? untaggedColor : group.color,
        totalPaise,
        share: total > 0 ? totalPaise / total : 0,
      };
    })
    .sort((a, b) => b.totalPaise - a.totalPaise);
}

/** Horizontal strip of colored per-group expense cards. */
export function GroupCards({ rows }: { rows: GroupCardRow[] }) {
  const theme = useTheme();

  if (rows.length === 0) {
    return (
      <ThemedText themeColor="textSecondary">
        No expenses yet this cycle. Add one to see your spending by tag.
      </ThemedText>
    );
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}>
      {rows.map((row) => (
        <View
          key={row.groupId}
          accessibilityLabel={`${row.name}, ${Math.round(row.share * 100)} percent of expenses`}
          style={[
            styles.card,
            { backgroundColor: theme.backgroundElement, borderColor: row.color },
          ]}>
          <View style={[styles.badge, { backgroundColor: row.color }]}>
            <ThemedText type="smallBold" style={styles.badgeText} numberOfLines={1}>
              {row.name}
            </ThemedText>
          </View>
          <Money amount={paiseToRupees(row.totalPaise)} tone="expense" type="smallBold" />
          <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
            <View
              style={[
                styles.fill,
                { width: `${Math.max(4, Math.round(row.share * 100))}%`, backgroundColor: row.color },
              ]}
            />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {Math.round(row.share * 100)}% of spend
          </ThemedText>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: {
    gap: Spacing.three,
    paddingRight: Spacing.three,
  },
  card: {
    width: 160,
    borderRadius: Radius.medium,
    borderWidth: 2,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  badge: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: Radius.pill,
    paddingVertical: Spacing.half,
    paddingHorizontal: Spacing.two,
  },
  badgeText: {
    color: '#FFFFFF',
  },
  track: {
    height: 6,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: Radius.pill,
  },
});
