import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';

import { DatabaseGate } from '@/components/database-gate';
import { AppErrorBoundary } from '@/components/error-boundary';
import { Colors } from '@/constants/theme';
import { ThemePreferenceProvider, useThemePreference } from '@/hooks/theme-context';

function RootNavigator() {
  const { scheme } = useThemePreference();
  const colors = Colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;

  const theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.backgroundElement,
      text: colors.text,
      border: colors.border,
    },
  };

  return (
    <ThemeProvider value={theme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <DatabaseGate>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.backgroundElement },
            headerTintColor: colors.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.background },
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="settings"
            options={{
              title: 'Settings',
              headerBackTitle: 'Dashboard',
              headerShown: Platform.OS !== 'web',
            }}
          />
        </Stack>
      </DatabaseGate>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AppErrorBoundary>
      <ThemePreferenceProvider>
        <RootNavigator />
      </ThemePreferenceProvider>
    </AppErrorBoundary>
  );
}
