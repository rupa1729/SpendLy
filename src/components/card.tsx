import { View, type ViewProps } from 'react-native';

import { BorderWidth, Radius, Spacing, type ThemePalette } from '@/constants/theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

export type CardTone =
  | 'default'
  | 'subtle'
  | 'lavender'
  | 'sky'
  | 'mint'
  | 'peach'
  | 'rose'
  | 'butter'
  | 'warning'
  | 'danger';

export type CardProps = ViewProps & {
  /** Backwards-compatible subtle surface shorthand. */
  subtle?: boolean;
  /** Semantic / pastel surface tone driven exclusively by theme tokens. */
  tone?: CardTone;
};

/**
 * Single-elevation structural surface with crisp hairline border, soft pastel tone
 * options, and token-governed spacing.
 */
export function Card({ style, subtle = false, tone, ...rest }: CardProps) {
  const styles = useThemedStyles(createStyles);
  const resolvedTone: CardTone = tone ?? (subtle ? 'subtle' : 'default');

  return <View style={[styles.card, styles[resolvedTone], style]} {...rest} />;
}

const createStyles = (theme: ThemePalette) => ({
  card: {
    borderRadius: Radius.medium,
    borderWidth: BorderWidth.hairline,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  default: {
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
  },
  subtle: {
    backgroundColor: theme.backgroundSubtle,
    borderColor: theme.border,
  },
  lavender: {
    backgroundColor: theme.heroSurface,
    borderColor: theme.heroSurfaceBorder,
  },
  sky: {
    backgroundColor: theme.pastelSky,
    borderColor: theme.pastelSkyBorder,
  },
  mint: {
    backgroundColor: theme.pastelMint,
    borderColor: theme.pastelMintBorder,
  },
  peach: {
    backgroundColor: theme.pastelPeach,
    borderColor: theme.pastelPeachBorder,
  },
  rose: {
    backgroundColor: theme.pastelRose,
    borderColor: theme.pastelRoseBorder,
  },
  butter: {
    backgroundColor: theme.pastelButter,
    borderColor: theme.pastelButterBorder,
  },
  warning: {
    backgroundColor: theme.warningSoft,
    borderColor: theme.warningBorder,
  },
  danger: {
    backgroundColor: theme.dangerSoft,
    borderColor: theme.dangerBorder,
  },
});
