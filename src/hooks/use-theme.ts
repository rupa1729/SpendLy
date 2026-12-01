import { Colors, type ThemePalette } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export function useTheme(): ThemePalette {
  const scheme = useColorScheme();
  return Colors[scheme];
}
