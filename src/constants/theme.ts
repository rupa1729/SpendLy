/**
 * Design tokens for SpendLy: light/dark palettes, brand and semantic colors,
 * per-group colors, chart palette, spacing and fonts.
 */

import '@/global.css';

import { Platform } from 'react-native';

/** Vibrant brand colors (identical in light and dark mode). */
export const Brand = {
  violet: '#7C3AED',
  indigo: '#4F46E5',
  pink: '#EC4899',
  orange: '#F97316',
  teal: '#14B8A6',
} as const;

export const Colors = {
  light: {
    text: '#14121F',
    background: '#F7F5FF',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#EDE9FE',
    textSecondary: '#6B6783',
    border: '#E4E0F5',
    primary: Brand.violet,
    income: '#059669',
    expense: '#E11D48',
    savings: '#2563EB',
    warning: '#D97706',
  },
  dark: {
    text: '#F5F3FF',
    background: '#0E0B1A',
    backgroundElement: '#1A1630',
    backgroundSelected: '#2A2350',
    textSecondary: '#A9A4C4',
    border: '#2E2850',
    primary: '#A78BFA',
    income: '#34D399',
    expense: '#FB7185',
    savings: '#60A5FA',
    warning: '#FBBF24',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

/**
 * One color per default group (names match the seeded groups in sub-task 2).
 * `Other` is also the fallback for user-created groups without a color.
 */
export const GroupColors = {
  Food: '#F97316',
  Travel: '#06B6D4',
  Bills: '#EAB308',
  Shopping: '#EC4899',
  Health: '#10B981',
  Entertainment: '#8B5CF6',
  Rent: '#6366F1',
  Salary: '#22C55E',
  Other: '#94A3B8',
} as const;

export type GroupName = keyof typeof GroupColors;

/** Ordered palette for charts (pie slices, bars) and for custom groups. */
export const ChartPalette = [
  '#7C3AED',
  '#EC4899',
  '#F97316',
  '#14B8A6',
  '#3B82F6',
  '#EAB308',
  '#10B981',
  '#EF4444',
] as const;

export const Radius = {
  small: 8,
  medium: 16,
  large: 24,
  pill: 999,
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
