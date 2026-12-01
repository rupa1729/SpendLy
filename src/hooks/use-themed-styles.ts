import { useMemo } from 'react';
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * Memoizes a StyleSheet factory against the active ThemePalette so components
 * never inline hardcoded colors or re-create style objects on every render.
 */
export function useThemedStyles<T extends NamedStyles<T>>(
  factory: (theme: ThemePalette) => T
): T {
  const theme = useTheme();
  return useMemo(() => StyleSheet.create(factory(theme)), [factory, theme]);
}
