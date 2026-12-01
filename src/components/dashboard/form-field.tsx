import { TextInput, View, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ControlSize,
  Radius,
  Spacing,
  Typography,
  type ThemePalette,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

export type FormFieldProps = TextInputProps & {
  label: string;
  error?: string;
  hint?: string;
};

export function FormField({ label, error, hint, style, ...rest }: FormFieldProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.field}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {label}
      </ThemedText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.textMuted}
        style={[styles.input, error ? styles.inputError : styles.inputNormal, style]}
        {...rest}
      />
      {error ? (
        <ThemedText type="caption" themeColor="expense" style={styles.errorText}>
          {error}
        </ThemedText>
      ) : hint ? (
        <ThemedText type="caption" themeColor="textMuted">
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

const createStyles = (theme: ThemePalette) => ({
  field: {
    gap: Spacing.oneHalf,
  },
  input: {
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.twoHalf,
    ...Typography.body,
    minHeight: ControlSize.minTouch,
    color: theme.text,
    backgroundColor: theme.background,
  },
  inputNormal: {
    borderColor: theme.border,
  },
  inputError: {
    borderColor: theme.expense,
    backgroundColor: theme.expenseSoft,
  },
  errorText: {
    fontWeight: '600' as const,
  },
});
