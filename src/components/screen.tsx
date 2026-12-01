import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, DesktopBreakpoint, MaxContentWidth, Spacing } from '@/constants/theme';

export type ScreenProps = {
  title: string;
  subtitle?: string;
  /** Rendered on the right side of the header, e.g. a primary CTA or Settings button. */
  headerRight?: ReactNode;
  children?: ReactNode;
};

/** Common responsive tab-screen shell: safe area, scrolling content, clean header. */
export function Screen({ title, subtitle, headerRight, children }: ScreenProps) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DesktopBreakpoint;

  return (
    <ThemedView style={styles.root}>
      <SafeAreaView
        style={[
          styles.safeArea,
          isDesktop ? styles.desktopPadding : styles.mobilePadding,
        ]}
        edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <View style={styles.titleBlock}>
            <ThemedText type="subtitle">{title}</ThemedText>
            {subtitle ? (
              <ThemedText type="small" themeColor="textSecondary">
                {subtitle}
              </ThemedText>
            ) : null}
          </View>
          {headerRight ? <View style={styles.headerRight}>{headerRight}</View> : null}
        </View>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: isDesktop ? Spacing.five : BottomTabInset + Spacing.four },
          ]}>
          {children}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
  },
  safeArea: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  mobilePadding: {
    paddingHorizontal: Spacing.three,
  },
  desktopPadding: {
    paddingHorizontal: Spacing.five,
    paddingTop: Platform.OS === 'web' ? Spacing.three : Spacing.two,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.twoHalf,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  titleBlock: {
    flex: 1,
    minWidth: 200,
    gap: 2,
  },
  headerRight: {
    flexShrink: 0,
  },
  content: {
    gap: Spacing.four,
  },
});
