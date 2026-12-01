import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useHistory } from '@/hooks/use-history-data';
import { Card } from '@/components/card';
import { Money } from '@/components/money';
import { paiseToRupees } from '@/db/types';

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export default function HistoryScreen() {
  const state = useHistory();

  if (state.status === 'loading') {
    return (
      <Screen title="History">
        <ThemedText themeColor="textSecondary">Loading…</ThemedText>
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen title="History">
        <ThemedText themeColor="textSecondary">Could not load history.</ThemedText>
      </Screen>
    );
  }

  const { summaries } = state;

  return (
    <Screen title="History">
      {summaries.length === 0 ? (
        <ThemedText themeColor="textSecondary">No closed cycles yet. Full History UI coming in sub-task 7.</ThemedText>
      ) : (
        summaries.map((s) => (
          <Card key={s.id}>
            <ThemedText type="smallBold">
              {dateFormat.format(s.startDate)} – {dateFormat.format(s.endDate)}
            </ThemedText>
            <Money amount={paiseToRupees(s.closingBalance)} type="subtitle" />
          </Card>
        ))
      )}
    </Screen>
  );
}
