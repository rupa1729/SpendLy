import { useEffect, useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { FormField } from '@/components/dashboard/form-field';
import { Sheet } from '@/components/dashboard/sheet';
import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ControlSize,
  Radius,
  Spacing,
  Typography,
  type ThemePalette,
} from '@/constants/theme';
import { paiseToRupees } from '@/db/types';
import { INDIAN_BANKS, findBankPreset } from '@/domain/bank-catalog';
import { formatIsoDateLocal } from '@/domain/sms-scraper';
import { lastWorkingDayOfMonth } from '@/domain/working-day';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { isNativeSmsReaderAvailable } from '@/services/android-sms-bridge';
import {
  defaultSalaryDateIso,
  getSavedSyncConfig,
  syncBankFromSalaryDate,
  type SyncBankResult,
} from '@/services/bank-sync-service';

export interface BankSyncSheetProps {
  onClose: () => void;
  onSynced?: (result: SyncBankResult) => void;
}

function buildDatePresets(nowMs = Date.now()): readonly { label: string; iso: string }[] {
  const now = new Date(nowMs);
  const oneDay = 24 * 60 * 60 * 1000;

  const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  // Previous month's last working day (common Indian IT/corporate salary date)
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthLwd = lastWorkingDayOfMonth(
    prevMonthDate.getFullYear(),
    prevMonthDate.getMonth()
  ).getTime();

  return [
    { label: '1st of month', iso: formatIsoDateLocal(firstOfMonth) },
    { label: 'Last working day', iso: formatIsoDateLocal(prevMonthLwd) },
    { label: '15 days ago', iso: formatIsoDateLocal(nowMs - 15 * oneDay) },
    { label: '30 days ago', iso: formatIsoDateLocal(nowMs - 30 * oneDay) },
  ];
}

/**
 * Focused 2-input Bank + Salary Date SMS Sync modal.
 * - Input 1: Select Bank (13 built-in Indian banks with DLT sender profiles)
 * - Input 2: Salary Cycle Start Date (YYYY-MM-DD + 1-tap presets)
 *
 * On an installed Android APK, scrapes `content://sms/inbox` directly from that date.
 * On Web / iOS / Expo Go, supports bulk pasted bank SMS or a bank-specific sample inbox run.
 */
export function BankSyncSheet({ onClose, onSynced }: BankSyncSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const nativeAvailable = isNativeSmsReaderAvailable();

  const [bankId, setBankId] = useState<string>(INDIAN_BANKS[0].id);
  const [salaryDateIso, setSalaryDateIso] = useState<string>(() => defaultSalaryDateIso());
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SyncBankResult | null>(null);

  const datePresets = useMemo(() => buildDatePresets(), []);
  const selectedBank = useMemo(() => findBankPreset(bankId) ?? INDIAN_BANKS[0], [bankId]);

  useEffect(() => {
    let cancelled = false;
    getSavedSyncConfig()
      .then((cfg) => {
        if (cancelled) return;
        setBankId(cfg.bankId);
        setSalaryDateIso(cfg.salaryDateIso);
      })
      .catch(() => {
        // Keep defaults if settings read fails.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const runSync = async (mode: 'device' | 'pasted' | 'sample') => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await syncBankFromSalaryDate({
        bankId: selectedBank.id,
        salaryDateIso,
        mode,
        pastedText,
      });
      setResult(res);
      if (res.ok) {
        onSynced?.(res);
      }
    } catch {
      setResult({
        ok: false,
        error: 'Something went wrong while syncing bank SMS. Please try again.',
        bankName: selectedBank.name,
        salaryDateIso,
        importedCount: 0,
        alreadyPresentCount: 0,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Sync Bank SMS"
      subtitle="Provide your bank and salary date — SpendLy scrapes and organizes all transactions from that date forward."
      onClose={onClose}>
      {/* Input 1: Bank */}
      <View style={styles.section}>
        <ThemedText type="smallBold">1. Select your bank</ThemedText>
        <View style={styles.bankGrid}>
          {INDIAN_BANKS.map((bank) => {
            const active = bank.id === selectedBank.id;
            return (
              <Pressable
                key={bank.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setBankId(bank.id);
                  setResult(null);
                }}
                style={[styles.bankChip, active ? styles.bankChipActive : null]}>
                <ThemedText
                  type="smallBold"
                  themeColor={active ? 'onPrimaryAction' : 'text'}>
                  {bank.shortName}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
        <ThemedText type="caption" themeColor="textSecondary">
          {selectedBank.name} · Senders: {selectedBank.senderIds.slice(0, 5).join(', ')}
        </ThemedText>
      </View>

      {/* Input 2: Salary Date */}
      <View style={styles.section}>
        <FormField
          label="2. Salary cycle start date (YYYY-MM-DD)"
          value={salaryDateIso}
          onChangeText={(text) => {
            setSalaryDateIso(text);
            setResult(null);
          }}
          placeholder="2026-11-01"
          hint="All SMS from this bank dated on or after this date will be scraped."
        />
        <View style={styles.presetRow}>
          {datePresets.map((preset) => {
            const active = salaryDateIso.trim() === preset.iso;
            return (
              <Pressable
                key={preset.label}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setSalaryDateIso(preset.iso);
                  setResult(null);
                }}
                style={[styles.presetBtn, active ? styles.presetBtnActive : null]}>
                <ThemedText
                  type="caption"
                  themeColor={active ? 'onPrimaryAction' : 'textSecondary'}>
                  {preset.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Primary Action */}
      {nativeAvailable ? (
        <View style={styles.actionStack}>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void runSync('device')}
            style={[styles.primaryButton, busy ? styles.disabled : null]}>
            <ThemedText type="smallBold" themeColor="onPrimaryAction">
              {busy
                ? 'Scraping SMS inbox…'
                : `Scrape ${selectedBank.shortName} SMS from ${salaryDateIso || 'date'}`}
            </ThemedText>
          </Pressable>
          <ThemedText type="caption" themeColor="textSecondary">
            Reads only {selectedBank.shortName} alerts locally on your Android device. Nothing is uploaded.
          </ThemedText>
        </View>
      ) : (
        <View style={styles.actionStack}>
          <View style={styles.infoBox}>
            <ThemedText type="smallBold" themeColor="savings">
              Android APK required for live inbox access
            </ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">
              Install SpendLy via EAS Android APK to auto-read your SMS inbox on-device. Right here, you can test the exact {selectedBank.shortName} scraper with sample alerts or paste real bank SMS below.
            </ThemedText>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void runSync('sample')}
            style={[styles.primaryButton, busy ? styles.disabled : null]}>
            <ThemedText type="smallBold" themeColor="onPrimaryAction">
              {busy
                ? 'Syncing…'
                : `Sync ${selectedBank.shortName} from ${salaryDateIso || 'date'} (Sample Inbox)`}
            </ThemedText>
          </Pressable>
        </View>
      )}

      {/* Sync Feedback */}
      {result ? (
        result.ok ? (
          <View style={styles.successBox}>
            <ThemedText type="smallBold" themeColor="income">
              {result.importedCount > 0
                ? `Imported ${result.importedCount} ${result.importedCount === 1 ? 'transaction' : 'transactions'} from ${result.bankName}`
                : result.alreadyPresentCount > 0
                  ? `Already up to date (${result.alreadyPresentCount} matched transactions already synced)`
                  : `Cycle updated for ${result.bankName} from ${result.salaryDateIso} (0 new bank SMS found)`}
            </ThemedText>
            {result.stats ? (
              <ThemedText type="caption" themeColor="textSecondary">
                Scanned {result.stats.scanned} SMS · Matched {result.stats.matchedBank} bank alerts ·
                Skipped {result.stats.skippedBeforeDate} before date &amp;{' '}
                {result.stats.skippedNonTransaction} OTP/non-transaction
              </ThemedText>
            ) : null}
            {result.detectedSalaryPaise && result.detectedSalaryPaise > 0 ? (
              <ThemedText type="caption" themeColor="savings" tabular>
                Detected salary credit: ₹
                {Math.round(paiseToRupees(result.detectedSalaryPaise)).toLocaleString('en-IN')}
              </ThemedText>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={styles.doneBtn}>
              <ThemedText type="smallBold" themeColor="income">
                View updated Dashboard →
              </ThemedText>
            </Pressable>
          </View>
        ) : (
          <View style={styles.errorBox}>
            <ThemedText type="smallBold" themeColor="danger">
              Sync could not complete
            </ThemedText>
            <ThemedText type="caption" themeColor="danger">
              {result.error}
            </ThemedText>
          </View>
        )
      ) : null}

      {/* Optional Bulk SMS Paste (works on every platform: Android, iOS, Web) */}
      <View style={styles.section}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowPasteBox((v) => !v)}
          style={styles.togglePasteBtn}>
          <ThemedText type="smallBold" themeColor="primary">
            {showPasteBox ? 'Hide bulk SMS paste' : 'Or paste bank SMS messages manually'}
          </ThemedText>
        </Pressable>

        {showPasteBox ? (
          <View style={styles.pasteBox}>
            <TextInput
              accessibilityLabel="Paste one or more bank SMS messages"
              value={pastedText}
              onChangeText={(t) => {
                setPastedText(t);
                setResult(null);
              }}
              multiline
              numberOfLines={4}
              placeholder={`Paste ${selectedBank.shortName} SMS alerts separated by a blank line…`}
              placeholderTextColor={theme.textMuted}
              style={styles.pasteInput}
            />
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void runSync('pasted')}
              style={[styles.secondaryButton, busy ? styles.disabled : null]}>
              <ThemedText type="smallBold" themeColor="onPrimaryAction">
                {busy ? 'Parsing…' : `Parse & Sync Pasted ${selectedBank.shortName} SMS`}
              </ThemedText>
            </Pressable>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const createStyles = (theme: ThemePalette) => ({
  section: {
    gap: Spacing.two,
  },
  bankGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  bankChip: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundSubtle,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  bankChipActive: {
    backgroundColor: theme.primaryAction,
    borderColor: theme.primaryActionBorder,
    borderWidth: BorderWidth.strong,
  },
  presetRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  presetBtn: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.twoHalf,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundElement,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  presetBtnActive: {
    backgroundColor: theme.primaryAction,
    borderColor: theme.primaryActionBorder,
  },
  actionStack: {
    gap: Spacing.two,
  },
  infoBox: {
    backgroundColor: theme.pastelSky,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.pastelSkyBorder,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  primaryButton: {
    minHeight: ControlSize.buttonHeight,
    borderRadius: Radius.small,
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    paddingHorizontal: Spacing.four,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  secondaryButton: {
    minHeight: ControlSize.buttonHeight,
    borderRadius: Radius.small,
    backgroundColor: theme.primarySoft,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    paddingHorizontal: Spacing.three,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  disabled: {
    opacity: 0.6,
  },
  togglePasteBtn: {
    alignSelf: 'flex-start' as const,
    minHeight: ControlSize.compactButtonHeight,
    justifyContent: 'center' as const,
  },
  pasteBox: {
    gap: Spacing.two,
  },
  pasteInput: {
    minHeight: 100,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.backgroundSubtle,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    color: theme.text,
    textAlignVertical: 'top' as const,
    ...Typography.small,
  },
  successBox: {
    backgroundColor: theme.incomeSoft,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.incomeBorder,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.oneHalf,
  },
  doneBtn: {
    alignSelf: 'flex-start' as const,
    paddingTop: Spacing.one,
  },
  errorBox: {
    backgroundColor: theme.dangerSoft,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.dangerBorder,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.one,
  },
});
