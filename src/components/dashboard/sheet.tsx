import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ControlSize,
  DesktopBreakpoint,
  Radius,
  Spacing,
  type ThemePalette,
} from '@/constants/theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

export type SheetProps = {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
};

/**
 * Responsive modal sheet: renders as a clean centered dialog on desktop web
 * and an ergonomic bottom sheet on mobile viewports.
 */
export function Sheet({ title, subtitle, onClose, children }: SheetProps) {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DesktopBreakpoint;

  return (
    <Modal
      visible
      transparent
      animationType={isDesktop ? 'fade' : 'slide'}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.fill, isDesktop ? styles.desktopCenter : styles.mobileBottom]}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close sheet"
        />
        <View
          style={[
            styles.sheetBase,
            isDesktop
              ? styles.desktopSheet
              : [styles.mobileSheet, { paddingBottom: insets.bottom + Spacing.three }],
          ]}>
          {!isDesktop ? <View style={styles.grabber} /> : null}
          <View style={styles.header}>
            <View style={styles.titleBlock}>
              <ThemedText type="sectionTitle" numberOfLines={1}>
                {title}
              </ThemedText>
              {subtitle ? (
                <ThemedText type="caption" themeColor="textSecondary">
                  {subtitle}
                </ThemedText>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Close ${title}`}
              onPress={onClose}
              style={styles.closeButton}>
              <ThemedText type="smallBold" themeColor="primary">
                Close
              </ThemedText>
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (theme: ThemePalette) => ({
  fill: {
    flex: 1,
  },
  mobileBottom: {
    justifyContent: 'flex-end' as const,
  },
  desktopCenter: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    padding: Spacing.four,
  },
  backdrop: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: theme.backdrop,
  },
  sheetBase: {
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
    borderWidth: BorderWidth.hairline,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
  },
  mobileSheet: {
    width: '100%' as const,
    maxHeight: '88%' as const,
    borderTopLeftRadius: Radius.large,
    borderTopRightRadius: Radius.large,
  },
  desktopSheet: {
    width: '100%' as const,
    maxWidth: 520,
    maxHeight: '86%' as const,
    borderRadius: Radius.large,
    paddingBottom: Spacing.four,
  },
  grabber: {
    alignSelf: 'center' as const,
    width: 40,
    height: Spacing.one,
    borderRadius: Radius.pill,
    backgroundColor: theme.border,
    marginBottom: Spacing.twoHalf,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: Spacing.two,
    paddingBottom: Spacing.three,
    borderBottomWidth: BorderWidth.hairline,
    borderBottomColor: theme.borderSubtle,
  },
  titleBlock: {
    flex: 1,
    gap: Spacing.half,
  },
  closeButton: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.two,
    justifyContent: 'center' as const,
  },
  body: {
    gap: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
  },
});
