import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { GroupColors, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type GroupChipProps = {
  name: string;
  /** Overrides the default color for this group name. */
  color?: string;
  selected?: boolean;
  onPress?: () => void;
};

/** Returns the seeded color for a default group, or the `Other` color for unknown names. */
export function groupColor(name: string): string {
  return name in GroupColors ? GroupColors[name as keyof typeof GroupColors] : GroupColors.Other;
}

export function GroupChip({ name, color, selected = false, onPress }: GroupChipProps) {
  const theme = useTheme();
  const tint = color ?? groupColor(name);

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ selected }}
      disabled={!onPress}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: tint },
        selected ? { backgroundColor: tint } : { backgroundColor: theme.backgroundElement },
      ]}>
      <View style={[styles.dot, { backgroundColor: selected ? theme.backgroundElement : tint }]} />
      <ThemedText type="smallBold" style={selected ? styles.selectedText : undefined}>
        {name}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: Radius.pill,
  },
  selectedText: {
    color: '#FFFFFF',
  },
});
