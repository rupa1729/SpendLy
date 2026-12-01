import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BorderWidth, Colors, ControlSize, Radius, Spacing, Typography } from '@/constants/theme';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

const fallbackTheme = Colors.light;

/**
 * Production React Error Boundary — catches unhandled render errors and offers
 * a clean recovery action instead of crashing to a blank screen.
 */
export class AppErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Log error name and component stack only — never log transaction or balance values.
    console.error('SpendLy UI error:', error.name, info.componentStack);
  }

  handleReset = (): void => {
    this.setState({ hasError: false });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View style={styles.root}>
        <View style={styles.card}>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.message}>
            SpendLy hit an unexpected display error. Your local data is safe. Tap below to reload
            this view.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={this.handleReset}
            style={styles.button}>
            <Text style={styles.buttonText}>Try again</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    backgroundColor: fallbackTheme.background,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: fallbackTheme.backgroundElement,
    borderRadius: Radius.large,
    borderWidth: BorderWidth.hairline,
    borderColor: fallbackTheme.border,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  title: {
    ...Typography.sectionTitle,
    color: fallbackTheme.text,
  },
  message: {
    ...Typography.body,
    color: fallbackTheme.textSecondary,
  },
  button: {
    alignSelf: 'flex-start',
    backgroundColor: fallbackTheme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: fallbackTheme.primaryActionBorder,
    borderRadius: Radius.small,
    paddingVertical: Spacing.twoHalf,
    paddingHorizontal: Spacing.four,
    minHeight: ControlSize.buttonHeight,
    justifyContent: 'center',
  },
  buttonText: {
    ...Typography.smallBold,
    color: fallbackTheme.onPrimaryAction,
  },
});
