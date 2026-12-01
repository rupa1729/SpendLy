import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { initDatabase } from '@/db';
import { hydrate } from '@/cache/cache-services';

/**
 * Temporary: seed demo data on startup so screens have something to show before the sync
 * pipeline exists (sub-task 11). Set to false once real data flows in, otherwise demo rows
 * will be mixed with real transactions.
 */
const SEED_DEMO_DATA = true;

type GateState = { status: 'loading' } | { status: 'ready' } | { status: 'error' };

/** Opens the database, runs migrations and seeds, then renders children. */
export function DatabaseGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>({ status: 'loading' });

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
  }, []);

  if (state.status === 'ready') return <>{children}</>;

  return (
    <ThemedView style={styles.center}>
      {state.status === 'loading' ? (
        <ActivityIndicator />
      ) : (
        <ThemedText themeColor="textSecondary">
          Could not open the local database. Restart the app and try again.
        </ThemedText>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
});
