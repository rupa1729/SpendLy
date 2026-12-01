import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ControlSize,
  GroupColors,
  Radius,
  Spacing,
  type ThemePalette,
} from '@/constants/theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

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

/**
 * Interactive tag selector button (for TagPicker / forms).
 * Static read-only metadata in list rows renders as clean unboxed text.
 */
export function GroupChip({ name, color, selected = false, onPress }: GroupChipProps) {
  const styles = useThemedStyles(createStyles);
  const tint = color ?? groupColor(name);

  if (!onPress) {
    return (
      <View style={styles.inlineMeta}>
        <View style={[styles.inlineDot, { backgroundColor: tint }]} />
        <ThemedText type="caption" themeColor="textSecondary">
          {name}
        </ThemedText>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        selected
          ? [styles.buttonSelected, { borderColor: tint }]
          : styles.buttonIdle,
        pressed ? styles.pressed : null,
      ]}>
      <View style={[styles.dot, { backgroundColor: tint }]} />
      <ThemedText
        type="smallBold"
        style={selected ? styles.selectedText : styles.idleText}>
        {name}
      </ThemedText>
    </Pressable>
  );
}

const createStyles = (theme: ThemePalette) => ({
  inlineMeta: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.oneHalf,
  },
  inlineDot: {
    width: Spacing.two,
    height: Spacing.two,
    borderRadius: Radius.pill,
  },
  button: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    alignSelf: 'flex-start' as const,
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    minHeight: ControlSize.compactButtonHeight,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
  },
  buttonIdle: {
    backgroundColor: theme.backgroundSubtle,
    borderColor: theme.border,
  },
  buttonSelected: {
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.strong,
  },
  dot: {
    width: Spacing.two,
    height: Spacing.two,
    borderRadius: Radius.pill,
  },
  selectedText: {
    color: theme.onPrimaryAction,
  },
  idleText: {
    color: theme.text,
  },
  pressed: {
    opacity: 0.85,
  },
});
