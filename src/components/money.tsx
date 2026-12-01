import { StyleSheet, type TextProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Fonts, type ThemeColor } from '@/constants/theme';

export type MoneyTone = 'income' | 'expense' | 'savings' | 'warning' | 'danger' | 'neutral';

export type MoneyProps = Omit<TextProps, 'children'> & {
  /** Amount in rupees (not paise). */
  amount: number;
  /** Colors the amount using the semantic palette. Defaults to `neutral`. */
  tone?: MoneyTone;
  /** Prefix `+` for positive and `-` for negative amounts. */
  showSign?: boolean;
  /** Drop the paise part (e.g. `₹1,25,000`). Defaults to true. */
  hideDecimals?: boolean;
  type?: 'default' | 'small' | 'smallBold' | 'sectionTitle' | 'subtitle' | 'title' | 'caption';
};

const toneColor: Record<MoneyTone, ThemeColor> = {
  income: 'income',
  expense: 'expense',
  savings: 'savings',
  warning: 'warning',
  danger: 'danger',
  neutral: 'text',
};

const formatters = {
  whole: new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }),
  precise: new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }),
};

/** Formats a rupee amount using Indian digit grouping, e.g. `₹1,25,000`. */
export function formatINR(amount: number, hideDecimals = true): string {
  const formatter = hideDecimals ? formatters.whole : formatters.precise;
  return formatter.format(Math.abs(amount));
}

export function Money({
  amount,
  tone = 'neutral',
  showSign = false,
  hideDecimals = true,
  type = 'default',
  style,
  ...rest
}: MoneyProps) {
  const sign = amount < 0 ? '-' : showSign && amount > 0 ? '+' : '';

  return (
    <ThemedText
      type={type}
      themeColor={toneColor[tone]}
      tabular
      style={[styles.money, style]}
      {...rest}>
      {sign}
      {formatINR(amount, hideDecimals)}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  money: {
    fontFamily: Fonts?.mono,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
  },
});
