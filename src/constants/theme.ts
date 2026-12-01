/**
 * Design tokens for SpendLy:
 * - Soft pastel UI surfaces and light airy containers across all screens.
 * - Rich, dark/vibrant semantic colors reserved for debit, credit, savings, alerts,
 *   and over-budget warnings so financial signals stand out clearly.
 * - Strict token governance: no hardcoded hex values, magic spacing, or raw type sizes
 *   in feature components.
 */

import '@/global.css';

import { Platform } from 'react-native';

/** Vibrant brand & semantic accents (used for primary actions, debit/credit, and alerts). */
export const Brand = {
  violet: '#6D4AFF',
  violetDark: '#4F2EE5',
  indigo: '#4338CA',
  pink: '#DB2777',
  orange: '#EA580C',
  teal: '#0F766E',
} as const;

export const Colors = {
  light: {
    text: '#16142A',
    background: '#F8F7FC',
    backgroundElement: '#FFFFFF',
    backgroundSubtle: '#F2EFFB',
    backgroundSelected: '#E9E2FF',
    textSecondary: '#5B5878',
    textMuted: '#7E7B99',
    border: '#E6E2F3',
    borderSubtle: '#F0EDF8',
    primary: '#5B3DF5',
    primarySoft: '#EFEAFF',
    primaryAction: '#E3D9FF',
    primaryActionBorder: '#C4B3FC',
    onPrimaryAction: '#3B2499',
    primaryProgress: '#A78BFA',
    onPrimary: '#FFFFFF',
    // Vibrant / dark semantic colors for debit, credit, savings, and alerts
    income: '#047857',
    incomeSoft: '#E6F9F1',
    incomeBorder: '#A7E8CD',
    expense: '#BE123C',
    expenseSoft: '#FEEBEF',
    expenseBorder: '#FBC2CF',
    savings: '#1D4ED8',
    savingsSoft: '#EAF2FF',
    savingsBorder: '#BBD6FE',
    warning: '#B45309',
    warningSoft: '#FEF3D6',
    warningBorder: '#F7D27A',
    danger: '#991B1B',
    dangerSoft: '#FEE2E2',
    dangerBorder: '#FCA5A5',
    // Soft pastel hero & secondary tile surfaces
    heroSurface: '#EFEAFF',
    heroSurfaceBorder: '#D8CEFD',
    heroSurfaceAccent: '#E4DCFF',
    heroText: '#16142A',
    heroTextSecondary: '#514A78',
    pastelSky: '#EEF6FF',
    pastelSkyBorder: '#CFE4FE',
    pastelMint: '#ECFBF4',
    pastelMintBorder: '#C6F0DC',
    pastelPeach: '#FFF4EC',
    pastelPeachBorder: '#FCDDC4',
    pastelRose: '#FFF0F3',
    pastelRoseBorder: '#FECDD7',
    pastelButter: '#FEF9E7',
    pastelButterBorder: '#F9E6A2',
    backdrop: 'rgba(22, 20, 42, 0.45)',
  },
  dark: {
    text: '#F4F3FC',
    background: '#0F0E1A',
    backgroundElement: '#181629',
    backgroundSubtle: '#221F38',
    backgroundSelected: '#2E2754',
    textSecondary: '#A8A4C6',
    textMuted: '#7E799E',
    border: '#2B2746',
    borderSubtle: '#211E36',
    primary: '#A28BFF',
    primarySoft: '#261F4C',
    primaryAction: '#2F265C',
    primaryActionBorder: '#534596',
    onPrimaryAction: '#EFEBFF',
    primaryProgress: '#A78BFA',
    onPrimary: '#FFFFFF',
    // Vibrant semantic signals in dark mode
    income: '#10B981',
    incomeSoft: '#0E2E24',
    incomeBorder: '#165540',
    expense: '#F43F5E',
    expenseSoft: '#3A1522',
    expenseBorder: '#69213A',
    savings: '#3B82F6',
    savingsSoft: '#142646',
    savingsBorder: '#1E3F73',
    warning: '#F59E0B',
    warningSoft: '#35260C',
    warningBorder: '#664815',
    danger: '#EF4444',
    dangerSoft: '#3B1418',
    dangerBorder: '#7A242B',
    heroSurface: '#221C44',
    heroSurfaceBorder: '#352C68',
    heroSurfaceAccent: '#2E265B',
    heroText: '#F6F5FF',
    heroTextSecondary: '#C2BCE6',
    pastelSky: '#162238',
    pastelSkyBorder: '#24385C',
    pastelMint: '#122923',
    pastelMintBorder: '#1D473C',
    pastelPeach: '#302017',
    pastelPeachBorder: '#523626',
    pastelRose: '#321722',
    pastelRoseBorder: '#57263A',
    pastelButter: '#2E2614',
    pastelButterBorder: '#544522',
    backdrop: 'rgba(8, 7, 16, 0.72)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type ThemePalette = (typeof Colors)['light'] | (typeof Colors)['dark'];

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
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

export const Typography = {
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
  small: { fontSize: 14, lineHeight: 20, fontWeight: '500' as const },
  smallBold: { fontSize: 14, lineHeight: 20, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '500' as const },
  sectionTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' as const, letterSpacing: -0.2 },
  subtitle: { fontSize: 26, lineHeight: 32, fontWeight: '700' as const, letterSpacing: -0.5 },
  title: { fontSize: 38, lineHeight: 44, fontWeight: '700' as const, letterSpacing: -0.9 },
} as const;

/** Category accent colors (used for chart segments & active category indicators). */
export const GroupColors = {
  Food: '#EA580C',
  Travel: '#0284C7',
  Bills: '#CA8A04',
  Shopping: '#DB2777',
  Health: '#059669',
  Entertainment: '#7C3AED',
  Rent: '#4F46E5',
  Salary: '#047857',
  Other: '#64748B',
} as const;

export type GroupName = keyof typeof GroupColors;

/** Ordered palette for charts (donut slices, bars) and custom tags. */
export const ChartPalette = [
  '#6D4AFF',
  '#0284C7',
  '#EA580C',
  '#DB2777',
  '#059669',
  '#CA8A04',
  '#4F46E5',
  '#E11D48',
] as const;

export const Radius = {
  xs: 6,
  small: 10,
  medium: 16,
  large: 22,
  pill: 999,
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  oneHalf: 6,
  two: 8,
  twoHalf: 12,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BorderWidth = {
  hairline: 1,
  strong: 1.5,
} as const;

export const ControlSize = {
  minTouch: 44,
  buttonHeight: 44,
  compactButtonHeight: 38,
  avatarMd: 38,
  iconSm: 18,
  iconMd: 20,
  sidebarWidth: 240,
  bottomTabHeight: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80, web: 76 }) ?? 76;
export const MaxContentWidth = 1160;
export const DesktopBreakpoint = 960;
