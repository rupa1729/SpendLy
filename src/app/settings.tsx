import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

export default function SettingsScreen() {
  return (
    <ThemedView style={{ flex: 1, padding: Spacing.three }}>
      <ThemedText themeColor="textSecondary">
        Settings (banks, sync, thresholds, backup) arrive in sub-tasks 10 to 16.
      </ThemedText>
    </ThemedView>
  );
}
