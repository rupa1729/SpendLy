import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { FormField } from '@/components/dashboard/form-field';
import { Sheet } from '@/components/dashboard/sheet';
import { TagPicker } from '@/components/dashboard/tag-picker';
import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ControlSize,
  Radius,
  Spacing,
  type ThemePalette,
} from '@/constants/theme';
import { paiseToRupees, type Group, type Transaction, type TransactionType } from '@/db/types';
import {
  MAX_MERCHANT_LENGTH,
  MAX_NOTES_LENGTH,
  paiseToInputText,
} from '@/domain/dashboard';
import { useDashboardActions } from '@/hooks/use-dashboard-actions';
import { useTheme } from '@/hooks/use-theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';

type Errors = { amount?: string; merchant?: string; notes?: string; general?: string };

function PrimaryButton({
  label,
  busy,
  onPress,
}: {
  label: string;
  busy: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={[styles.saveButton, busy ? styles.disabled : null]}>
      <ThemedText type="smallBold" style={styles.saveText}>
        {busy ? 'Saving…' : label}
      </ThemedText>
    </Pressable>
  );
}

function RuleToggle({
  value,
  onChange,
  merchant,
  disabled,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  merchant: string;
  disabled: boolean;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.toggleRow}>
      <View style={styles.flex}>
        <ThemedText type="smallBold">Apply to all from this merchant</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary">
          {disabled
            ? 'Pick a tag first.'
            : `Remember “${merchant.trim() || 'this merchant'}” and auto-tag its untagged entries.`}
        </ThemedText>
      </View>
      <Switch
        value={value && !disabled}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: theme.border, true: theme.primaryProgress }}
        accessibilityLabel="Apply to all from this merchant"
      />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Edit Transaction Sheet
// ---------------------------------------------------------------------------

export type EditSheetProps = {
  txn: Transaction;
  groups: Group[];
  onClose: () => void;
};

export function EditSheet({ txn, groups, onClose }: EditSheetProps) {
  const styles = useThemedStyles(createStyles);
  const actions = useDashboardActions();
  const [amountText, setAmountText] = useState(paiseToInputText(txn.amount));
  const [merchant, setMerchant] = useState(txn.merchant);
  const [notes, setNotes] = useState(txn.notes ?? '');
  const [groupId, setGroupId] = useState<string | null>(txn.groupId || null);
  const [applyToMerchant, setApplyToMerchant] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    const result = await actions.saveEdit(txn, {
      amountText,
      merchant,
      groupId,
      notes,
      applyToMerchant,
    });
    setBusy(false);
    if (result.ok) onClose();
    else setErrors(result.errors);
  };

  const handleDelete = async () => {
    if (busy) return;
    setBusy(true);
    const result = await actions.removeTxn(txn.id);
    setBusy(false);
    if (result.ok) onClose();
    else setErrors(result.errors);
  };

  return (
    <Sheet
      title="Edit transaction"
      subtitle={`${txn.type === 'credit' ? 'Credit' : 'Debit'} · Source: ${txn.source}`}
      onClose={onClose}>
      <FormField
        label="Amount (₹)"
        value={amountText}
        onChangeText={setAmountText}
        keyboardType="decimal-pad"
        error={errors.amount}
      />
      <FormField
        label="Merchant"
        value={merchant}
        onChangeText={setMerchant}
        maxLength={MAX_MERCHANT_LENGTH}
        error={errors.merchant}
      />
      <FormField
        label="Notes"
        value={notes}
        onChangeText={setNotes}
        maxLength={MAX_NOTES_LENGTH}
        multiline
        error={errors.notes}
        style={styles.notes}
      />
      <ThemedText type="smallBold" themeColor="textSecondary">
        Tag
      </ThemedText>
      <TagPicker groups={groups} selectedId={groupId} onSelect={setGroupId} allowNone />
      <RuleToggle
        value={applyToMerchant}
        onChange={setApplyToMerchant}
        merchant={merchant}
        disabled={!groupId}
      />
      {errors.general ? (
        <ThemedText type="small" themeColor="expense">
          {errors.general}
        </ThemedText>
      ) : null}
      <PrimaryButton label="Save changes" busy={busy} onPress={save} />

      {confirmDelete ? (
        <View style={styles.dangerConfirmBox}>
          <ThemedText type="caption" themeColor="danger">
            Permanently remove this transaction from the active cycle?
          </ThemedText>
          <View style={styles.dangerActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setConfirmDelete(false)}
              style={styles.cancelInline}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                Cancel
              </ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={handleDelete}
              style={styles.dangerButton}>
              <ThemedText type="smallBold" style={styles.dangerButtonText}>
                Confirm delete
              </ThemedText>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => setConfirmDelete(true)}
          style={styles.deleteLink}>
          <ThemedText type="smallBold" themeColor="expense">
            Delete transaction
          </ThemedText>
        </Pressable>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Quick Tag Sheet
// ---------------------------------------------------------------------------

export type QuickTagSheetProps = {
  queue: Transaction[];
  groups: Group[];
  onClose: () => void;
};

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

export function QuickTagSheet({ queue, groups, onClose }: QuickTagSheetProps) {
  const styles = useThemedStyles(createStyles);
  const actions = useDashboardActions();
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const current = queue.find((t) => !skipped.has(t.id));
  const remaining = queue.filter((t) => !skipped.has(t.id)).length;

  const tag = async (groupId: string | null) => {
    if (!current || !groupId || busy) return;
    setBusy(true);
    setError(null);
    const result = await actions.quickTag(current, groupId, remember);
    setBusy(false);
    if (!result.ok) setError(result.errors.general ?? 'Could not save.');
  };

  return (
    <Sheet
      title="Quick tag"
      subtitle={current ? `${remaining} untagged remaining` : 'Inbox clear'}
      onClose={onClose}>
      {current ? (
        <>
          <View style={styles.summaryBox}>
            <View style={styles.flex}>
              <ThemedText type="smallBold" numberOfLines={2}>
                {current.merchant}
              </ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                {dateFormat.format(current.timestamp)} · {current.source}
              </ThemedText>
            </View>
            <Money
              amount={paiseToRupees(current.type === 'credit' ? current.amount : -current.amount)}
              tone={current.type === 'credit' ? 'income' : 'expense'}
              showSign
              hideDecimals={false}
              type="smallBold"
            />
          </View>
          <TagPicker groups={groups} selectedId={null} onSelect={tag} />
          <RuleToggle
            value={remember}
            onChange={setRemember}
            merchant={current.merchant}
            disabled={false}
          />
          {error ? (
            <ThemedText type="small" themeColor="expense">
              {error}
            </ThemedText>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => setSkipped((s) => new Set(s).add(current.id))}
            style={styles.skipButton}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              Skip for now
            </ThemedText>
          </Pressable>
        </>
      ) : (
        <View style={styles.done}>
          <ThemedText type="sectionTitle">All caught up</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Every transaction in this cycle is categorized.
          </ThemedText>
          <PrimaryButton label="Done" busy={false} onPress={onClose} />
        </View>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Add Transaction Sheet
// ---------------------------------------------------------------------------

export type AddSheetProps = {
  cycleId: string;
  groups: Group[];
  onClose: () => void;
};

export function AddSheet({ cycleId, groups, onClose }: AddSheetProps) {
  const styles = useThemedStyles(createStyles);
  const actions = useDashboardActions();
  const [type, setType] = useState<TransactionType>('debit');
  const [amountText, setAmountText] = useState('');
  const [merchant, setMerchant] = useState('');
  const [notes, setNotes] = useState('');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    const result = await actions.addManual({
      type,
      amountText,
      merchant,
      groupId,
      notes,
      cycleId,
    });
    setBusy(false);
    if (result.ok) onClose();
    else setErrors(result.errors);
  };

  return (
    <Sheet title="Add transaction" subtitle="Recorded in the active salary cycle" onClose={onClose}>
      <View style={styles.segment}>
        {(['debit', 'credit'] as const).map((t) => {
          const active = t === type;
          return (
            <Pressable
              key={t}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setType(t)}
              style={[
                styles.segmentItem,
                active
                  ? t === 'debit'
                    ? styles.segmentDebitActive
                    : styles.segmentCreditActive
                  : styles.segmentIdle,
              ]}>
              <ThemedText
                type="smallBold"
                style={t === 'debit' ? styles.debitLabel : styles.creditLabel}>
                {t === 'debit' ? 'Expense (Debit)' : 'Income (Credit)'}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
      <FormField
        label="Amount (₹)"
        value={amountText}
        onChangeText={setAmountText}
        keyboardType="decimal-pad"
        placeholder="0.00"
        error={errors.amount}
      />
      <FormField
        label="Merchant"
        value={merchant}
        onChangeText={setMerchant}
        maxLength={MAX_MERCHANT_LENGTH}
        placeholder="e.g. Third Wave Coffee"
        error={errors.merchant}
      />
      <FormField
        label="Notes (optional)"
        value={notes}
        onChangeText={setNotes}
        maxLength={MAX_NOTES_LENGTH}
        multiline
        placeholder="Optional context"
        error={errors.notes}
        style={styles.notes}
      />
      <ThemedText type="smallBold" themeColor="textSecondary">
        Tag
      </ThemedText>
      <TagPicker groups={groups} selectedId={groupId} onSelect={setGroupId} allowNone />
      {errors.general ? (
        <ThemedText type="small" themeColor="expense">
          {errors.general}
        </ThemedText>
      ) : null}
      <PrimaryButton label="Save transaction" busy={busy} onPress={save} />
    </Sheet>
  );
}

const createStyles = (theme: ThemePalette) => ({
  flex: {
    flex: 1,
  },
  notes: {
    minHeight: 72,
    textAlignVertical: 'top' as const,
  },
  saveButton: {
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    borderRadius: Radius.small,
    minHeight: ControlSize.buttonHeight,
    paddingHorizontal: Spacing.four,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  saveText: {
    color: theme.onPrimaryAction,
  },
  dangerButtonText: {
    color: theme.onPrimary,
  },
  disabled: {
    opacity: 0.6,
  },
  toggleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.three,
    backgroundColor: theme.backgroundSubtle,
    borderRadius: Radius.medium,
    padding: Spacing.three,
  },
  summaryBox: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.three,
    backgroundColor: theme.pastelPeach,
    borderColor: theme.pastelPeachBorder,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.medium,
    padding: Spacing.three,
  },
  skipButton: {
    alignSelf: 'center' as const,
    minHeight: ControlSize.compactButtonHeight,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.three,
  },
  done: {
    gap: Spacing.three,
    paddingVertical: Spacing.three,
  },
  segment: {
    flexDirection: 'row' as const,
    gap: Spacing.two,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    minHeight: ControlSize.buttonHeight,
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
  },
  segmentIdle: {
    backgroundColor: theme.backgroundSubtle,
    borderColor: theme.border,
  },
  segmentDebitActive: {
    backgroundColor: theme.expenseSoft,
    borderColor: theme.expense,
    borderWidth: BorderWidth.strong,
  },
  segmentCreditActive: {
    backgroundColor: theme.incomeSoft,
    borderColor: theme.income,
    borderWidth: BorderWidth.strong,
  },
  debitLabel: {
    color: theme.expense,
  },
  creditLabel: {
    color: theme.income,
  },
  deleteLink: {
    alignSelf: 'center' as const,
    minHeight: ControlSize.compactButtonHeight,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.three,
  },
  dangerConfirmBox: {
    backgroundColor: theme.dangerSoft,
    borderColor: theme.dangerBorder,
    borderWidth: BorderWidth.hairline,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.twoHalf,
  },
  dangerActions: {
    flexDirection: 'row' as const,
    justifyContent: 'flex-end' as const,
    alignItems: 'center' as const,
    gap: Spacing.three,
  },
  cancelInline: {
    minHeight: ControlSize.compactButtonHeight,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.two,
  },
  dangerButton: {
    backgroundColor: theme.danger,
    borderRadius: Radius.small,
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center' as const,
  },
});
