import { Pressable, ScrollView, View } from 'react-native';

import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Spacing, type ThemePalette } from '@/constants/theme';
import { paiseToRupees, type Group } from '@/db/types';
import { UNTAGGED_GROUP_KEY } from '@/domain/aggregate';
import { useThemedStyles } from '@/hooks/use-themed-styles';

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

export type GroupCardsProps = {
  rows: GroupCardRow[];
  selectedGroupId?: string | null;
  onSelectGroup?: (groupId: string | null) => void;
};

/** Horizontal strip of soft-pastel category cards with interactive tag filter support. */
export function GroupCards({ rows, selectedGroupId = null, onSelectGroup }: GroupCardsProps) {
  const styles = useThemedStyles(createStyles);

  if (rows.length === 0) {
    return (
      <View style={styles.emptyCard}>
        <ThemedText type="small" themeColor="textSecondary">
          No debits recorded yet this cycle. Add an expense to see your category breakdown.
        </ThemedText>
      </View>
    );
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}>
      {rows.map((row) => {
        const selected = selectedGroupId === row.groupId;
        const pct = Math.round(row.share * 100);
        return (
          <Pressable
            key={row.groupId}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`Filter by ${row.name}, ${pct} percent of expenses`}
            onPress={() => onSelectGroup?.(selected ? null : row.groupId)}
            style={({ pressed }) => [
              styles.card,
              selected ? styles.cardSelected : styles.cardIdle,
              pressed ? styles.pressed : null,
            ]}>
            <View style={styles.cardHeader}>
              <View style={[styles.dot, { backgroundColor: row.color }]} />
              <ThemedText type="smallBold" numberOfLines={1} style={styles.flex}>
                {row.name}
              </ThemedText>
              <ThemedText type="caption" themeColor="textSecondary" tabular>
                {pct}%
              </ThemedText>
            </View>
            <Money amount={paiseToRupees(row.totalPaise)} tone="expense" type="default" />
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  { width: `${Math.max(4, pct)}%`, backgroundColor: row.color },
                ]}
              />
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const createStyles = (theme: ThemePalette) => ({
  strip: {
    gap: Spacing.twoHalf,
    paddingRight: Spacing.two,
  },
  emptyCard: {
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.medium,
    padding: Spacing.three,
  },
  card: {
    width: 176,
    borderRadius: Radius.medium,
    borderWidth: BorderWidth.hairline,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  cardIdle: {
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
  },
  cardSelected: {
    backgroundColor: theme.backgroundSelected,
    borderColor: theme.primary,
  },
  cardHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.two,
  },
  dot: {
    width: Spacing.two,
    height: Spacing.two,
    borderRadius: Radius.pill,
  },
  flex: {
    flex: 1,
  },
  track: {
    height: Spacing.oneHalf,
    borderRadius: Radius.pill,
    backgroundColor: theme.backgroundSubtle,
    overflow: 'hidden' as const,
  },
  fill: {
    height: '100%' as const,
    borderRadius: Radius.pill,
  },
  pressed: {
    opacity: 0.86,
  },
});
