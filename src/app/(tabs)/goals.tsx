import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useGoals } from '@/hooks/use-goals-data';

export default function GoalsScreen() {
  const state = useGoals();

  if (state.status === 'loading') {
    return (
      <Screen title="Goals">
        <ThemedText themeColor="textSecondary">Loading…</ThemedText>
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen title="Goals">
        <ThemedText themeColor="textSecondary">Could not load goals.</ThemedText>
      </Screen>
    );
  }

  const { goals } = state;

  return (
    <Screen title="Goals">
      {goals.length === 0 ? (
        <ThemedText themeColor="textSecondary">No goals yet. Full Goals UI coming in sub-task 8.</ThemedText>
      ) : (
        goals.map((g) => (
          <ThemedText key={g.id}>{g.name}</ThemedText>
        ))
      )}
    </Screen>
  );
}
