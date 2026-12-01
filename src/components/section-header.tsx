import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BorderWidth, ControlSize, Radius, Spacing, type ThemePalette } from '@/constants/theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

export type SectionHeaderProps = {
  title: string;
  subtitle?: string;
  /** Optional trailing action, e.g. "+ Add" or "See all". */
  actionLabel?: string;
  onActionPress?: () => void;
  actionVariant?: 'link' | 'primary';
};

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onActionPress,
  actionVariant = 'link',
}: SectionHeaderProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.row}>
      <View style={styles.titleBlock}>
        <ThemedText type="sectionTitle">{title}</ThemedText>
        {subtitle ? (
          <ThemedText type="caption" themeColor="textSecondary">
            {subtitle}
          </ThemedText>
        ) : null}
      </View>
      {actionLabel && onActionPress ? (
        <Pressable
          accessibilityRole="button"
          onPress={onActionPress}
          hitSlop={Spacing.oneHalf}
          style={({ pressed }) => [
            styles.actionBase,
            actionVariant === 'primary' ? styles.actionPrimary : styles.actionLink,
            pressed ? styles.pressed : null,
          ]}>
          <ThemedText
            type="smallBold"
            style={actionVariant === 'primary' ? styles.primaryText : styles.linkText}>
            {actionLabel}
          </ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (theme: ThemePalette) => ({
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  titleBlock: {
    flex: 1,
    gap: Spacing.half,
  },
  actionBase: {
    minHeight: ControlSize.compactButtonHeight,
    borderRadius: Radius.small,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  actionPrimary: {
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    paddingHorizontal: Spacing.three,
  },
  actionLink: {
    paddingHorizontal: Spacing.two,
  },
  primaryText: {
    color: theme.onPrimaryAction,
  },
  linkText: {
    color: theme.primary,
  },
  pressed: {
    opacity: 0.82,
  },
});
