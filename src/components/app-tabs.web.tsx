import { Slot, usePathname, useRouter, type Href } from 'expo-router';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ControlSize,
  DesktopBreakpoint,
  Radius,
  Spacing,
  type ThemePalette,
} from '@/constants/theme';
import { useThemePreference } from '@/hooks/theme-context';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

type NavKey = 'dashboard' | 'reports' | 'history' | 'goals' | 'settings';

interface NavItem {
  key: NavKey;
  label: string;
  href: Href;
  match: (pathname: string) => boolean;
}

const PRIMARY_TABS: readonly NavItem[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    href: '/',
    match: (p) => p === '/' || p === '/index',
  },
  {
    key: 'reports',
    label: 'Reports',
    href: '/reports',
    match: (p) => p.startsWith('/reports'),
  },
  {
    key: 'history',
    label: 'History',
    href: '/history',
    match: (p) => p.startsWith('/history'),
  },
  {
    key: 'goals',
    label: 'Goals',
    href: '/goals',
    match: (p) => p.startsWith('/goals'),
  },
];

function NavIcon({
  name,
  color,
  size = ControlSize.iconMd,
}: {
  name: NavKey;
  color: string;
  size?: number;
}) {
  switch (name) {
    case 'dashboard':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x={3} y={3} width={8} height={8} rx={2} stroke={color} strokeWidth={1.9} />
          <Rect x={13} y={3} width={8} height={8} rx={2} stroke={color} strokeWidth={1.9} />
          <Rect x={3} y={13} width={8} height={8} rx={2} stroke={color} strokeWidth={1.9} />
          <Rect x={13} y={13} width={8} height={8} rx={2} stroke={color} strokeWidth={1.9} />
        </Svg>
      );
    case 'reports':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M21.21 15.89A10 10 0 1 1 8 2.83"
            stroke={color}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M22 12A10 10 0 0 0 12 2v10z"
            stroke={color}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'history':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M3 12a9 9 0 1 0 3-6.7L3 8"
            stroke={color}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M3 3v5h5M12 7v5l3 2"
            stroke={color}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'goals':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.9} />
          <Circle cx={12} cy={12} r={5} stroke={color} strokeWidth={1.9} />
          <Circle cx={12} cy={12} r={1.6} fill={color} />
        </Svg>
      );
    case 'settings':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={1.9} />
          <Path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            stroke={color}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
  }
}

export default function AppTabsWeb() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { scheme, setPreference } = useThemePreference();
  const pathname = usePathname();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DesktopBreakpoint;

  const toggleTheme = () => {
    setPreference(scheme === 'dark' ? 'light' : 'dark');
  };

  if (isDesktop) {
    return (
      <View style={styles.desktopRoot}>
        <View accessibilityRole="menu" style={styles.sidebar}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <ThemedText style={styles.brandMarkText}>S</ThemedText>
            </View>
            <ThemedText type="sectionTitle" style={styles.brandWordmark}>
              SpendLy
            </ThemedText>
          </View>

          <View style={styles.sidebarNav}>
            {PRIMARY_TABS.map((item) => {
              const active = item.match(pathname);
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="link"
                  accessibilityState={{ selected: active }}
                  onPress={() => router.push(item.href)}
                  style={({ hovered }) => [
                    styles.sidebarLink,
                    active
                      ? styles.sidebarLinkActive
                      : hovered
                        ? styles.sidebarLinkHover
                        : null,
                  ]}>
                  <NavIcon
                    name={item.key}
                    color={active ? theme.primary : theme.textSecondary}
                    size={ControlSize.iconSm}
                  />
                  <ThemedText
                    type={active ? 'smallBold' : 'small'}
                    themeColor={active ? 'primary' : 'text'}>
                    {item.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.sidebarFooter}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Open settings"
              onPress={() => router.push('/settings')}
              style={({ hovered }) => [
                styles.sidebarLink,
                hovered ? styles.sidebarLinkHover : null,
              ]}>
              <NavIcon
                name="settings"
                color={theme.textSecondary}
                size={ControlSize.iconSm}
              />
              <ThemedText type="small">Settings</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${scheme === 'dark' ? 'light' : 'dark'} theme`}
              onPress={toggleTheme}
              style={({ hovered }) => [
                styles.themeButton,
                hovered ? styles.themeButtonHover : null,
              ]}>
              <ThemedText type="caption" themeColor="textSecondary">
                {scheme === 'dark' ? 'Switch to light pastel' : 'Switch to dark mode'}
              </ThemedText>
            </Pressable>
          </View>
        </View>

        <View style={styles.mainContent}>
          <Slot />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.mobileRoot}>
      <View style={styles.mainContent}>
        <Slot />
      </View>

      <View style={styles.bottomBar}>
        {PRIMARY_TABS.map((item) => {
          const active = item.match(pathname);
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => router.push(item.href)}
              style={styles.bottomTab}>
              <NavIcon
                name={item.key}
                color={active ? theme.primary : theme.textSecondary}
                size={ControlSize.iconMd}
              />
              <ThemedText
                type="caption"
                themeColor={active ? 'primary' : 'textSecondary'}
                style={active ? styles.bottomLabelActive : undefined}
                numberOfLines={1}>
                {item.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (theme: ThemePalette) => ({
  desktopRoot: {
    flex: 1,
    flexDirection: 'row' as const,
    minHeight: '100%' as const,
    backgroundColor: theme.background,
  },
  sidebar: {
    width: ControlSize.sidebarWidth,
    borderRightWidth: BorderWidth.hairline,
    borderRightColor: theme.border,
    backgroundColor: theme.backgroundElement,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.four,
    justifyContent: 'space-between' as const,
    gap: Spacing.four,
  },
  brandRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.twoHalf,
    paddingHorizontal: Spacing.two,
  },
  brandMark: {
    width: Spacing.five,
    height: Spacing.five,
    borderRadius: Radius.small,
    backgroundColor: theme.heroSurface,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.heroSurfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  brandMarkText: {
    color: theme.primary,
    fontSize: 17,
    fontWeight: '800' as const,
  },
  brandWordmark: {
    letterSpacing: -0.4,
  },
  sidebarNav: {
    flex: 1,
    gap: Spacing.oneHalf,
  },
  sidebarLink: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.twoHalf,
    paddingVertical: Spacing.twoHalf,
    paddingHorizontal: Spacing.twoHalf,
    borderRadius: Radius.small,
    minHeight: ControlSize.minTouch,
  },
  sidebarLinkActive: {
    backgroundColor: theme.backgroundSelected,
  },
  sidebarLinkHover: {
    backgroundColor: theme.backgroundSubtle,
  },
  sidebarFooter: {
    borderTopWidth: BorderWidth.hairline,
    borderTopColor: theme.borderSubtle,
    paddingTop: Spacing.three,
    gap: Spacing.two,
  },
  themeButton: {
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundSubtle,
    borderRadius: Radius.small,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.twoHalf,
    alignItems: 'center' as const,
    minHeight: ControlSize.compactButtonHeight,
    justifyContent: 'center' as const,
  },
  themeButtonHover: {
    backgroundColor: theme.backgroundSelected,
  },
  mainContent: {
    flex: 1,
    minWidth: 0,
  },
  mobileRoot: {
    flex: 1,
    backgroundColor: theme.background,
  },
  bottomBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-around' as const,
    borderTopWidth: BorderWidth.hairline,
    borderTopColor: theme.border,
    backgroundColor: theme.backgroundElement,
    height: ControlSize.bottomTabHeight,
    paddingHorizontal: Spacing.two,
  },
  bottomTab: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: Spacing.one,
    minHeight: ControlSize.minTouch,
  },
  bottomLabelActive: {
    fontWeight: '700' as const,
  },
});
