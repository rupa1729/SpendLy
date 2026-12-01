import { useThemePreference } from '@/hooks/theme-context';

export function useColorScheme(): 'light' | 'dark' {
  return useThemePreference().scheme;
}
