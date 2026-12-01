import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useActiveCycleReport } from '@/hooks/use-reports-data';
import { Money } from '@/components/money';
import { Card } from '@/components/card';
import { paiseToRupees } from '@/db/types';

export default function ReportsScreen() {
  const state = useActiveCycleReport('month');

  if (state.status === 'loading') {
    return (
      <Screen title="Reports">
        <ThemedText themeColor="textSecondary">Loading…</ThemedText>
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen title="Reports">
        <ThemedText themeColor="textSecondary">Could not load reports.</ThemedText>
      </Screen>
    );
  }

  const { buckets } = state;

  return (
    <Screen title="Reports">
      {buckets.length === 0 ? (
        <ThemedText themeColor="textSecondary">No data yet. Full Reports UI coming in sub-task 6.</ThemedText>
      ) : (
        buckets.map((b) => (
          <Card key={b.key}>
            <ThemedText type="smallBold">{b.key}</ThemedText>
            <Money amount={paiseToRupees(b.expensePaise)} tone="expense" type="small" />
          </Card>
        ))
      )}
    </Screen>
  );
}
