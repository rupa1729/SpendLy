import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import {
  BorderWidth,
  ControlSize,
  Radius,
  Spacing,
  Typography,
  type ThemePalette,
} from '@/constants/theme';
import { hydrate } from '@/cache/cache-services';
import { initDatabase } from '@/db';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

/**
 * Seeds sample data when the database has no cycles/transactions yet so every
 * screen renders an actionable experience on first launch.
 */
const SEED_DEMO_DATA = true;

type GateState = { status: 'loading' } | { status: 'ready' } | { status: 'error' };

/** Opens the local database, runs migrations and seeds, hydrates the cache, then renders children. */
export function DatabaseGate({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [state, setState] = useState<GateState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    initDatabase({ withDemoData: SEED_DEMO_DATA })
      .then(() => hydrate())
      .then(() => {
        if (!cancelled) setState({ status: 'ready' });
      })
      .catch((error: unknown) => {
        // Log the error type only: messages could contain row data.
        console.error('Database init failed', error instanceof Error ? error.name : 'unknown');
        if (!cancelled) setState({ status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (state.status === 'ready') return <>{children}</>;

  return (
    <ThemedView style={styles.center}>
      {state.status === 'loading' ? (
        <View style={styles.loadingBox}>
          <View style={styles.brandBadge}>
            <ThemedText themeColor="primary" style={styles.brandLetter}>
              S
            </ThemedText>
          </View>
          <ActivityIndicator size="small" color={theme.primary} />
          <ThemedText type="small" themeColor="textSecondary">
            Preparing your ledger…
          </ThemedText>
        </View>
      ) : (
        <View style={styles.errorCard}>
          <ThemedText type="sectionTitle">Could not open local storage</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            SpendLy could not initialize your local database. Tap below to retry.
          </ThemedText>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setState({ status: 'loading' });
              setAttempt((n) => n + 1);
            }}
            style={styles.retryButton}>
            <ThemedText type="smallBold" themeColor="onPrimaryAction">
              Retry
            </ThemedText>
          </Pressable>
        </View>
      )}
    </ThemedView>
  );
}

const createStyles = (theme: ThemePalette) => ({
  center: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    padding: Spacing.four,
  },
  loadingBox: {
    alignItems: 'center' as const,
    gap: Spacing.three,
  },
  brandBadge: {
    width: ControlSize.minTouch + Spacing.two,
    height: ControlSize.minTouch + Spacing.two,
    borderRadius: Radius.medium,
    borderWidth: BorderWidth.hairline,
    backgroundColor: theme.heroSurface,
    borderColor: theme.heroSurfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  brandLetter: {
    ...Typography.subtitle,
  },
  errorCard: {
    width: '100%' as const,
    maxWidth: 380,
    borderRadius: Radius.large,
    borderWidth: BorderWidth.hairline,
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  retryButton: {
    alignSelf: 'flex-start' as const,
    borderRadius: Radius.small,
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    paddingVertical: Spacing.twoHalf,
    paddingHorizontal: Spacing.three,
    minHeight: ControlSize.buttonHeight,
    justifyContent: 'center' as const,
  },
});
