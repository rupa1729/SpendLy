import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { FormField } from '@/components/dashboard/form-field';
import { Sheet } from '@/components/dashboard/sheet';
import { TagPicker } from '@/components/dashboard/tag-picker';
import { ThemedText } from '@/components/themed-text';
import { Brand, Radius, Spacing } from '@/constants/theme';
import type { Group, Transaction, TransactionType } from '@/db/types';
import {
  MAX_MERCHANT_LENGTH,
  MAX_NOTES_LENGTH,
  paiseToInputText,
} from '@/domain/dashboard';
import { useDashboardActions } from '@/hooks/use-dashboard-actions';
import { useTheme } from '@/hooks/use-theme';

type Errors = { amount?: string; merchant?: string; notes?: string; general?: string };

function SaveButton({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={[styles.save, { opacity: busy ? 0.6 : 1 }]}>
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
  return (
    <View style={styles.toggleRow}>
      <View style={styles.flex}>
        <ThemedText type="smallBold">Apply to all from this merchant</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {disabled
            ? 'Pick a tag first.'
            : `Remember “${merchant.trim() || 'this merchant'}” and tag its untagged transactions.`}
        </ThemedText>
      </View>
      <Switch
        value={value && !disabled}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: Brand.violet }}
        accessibilityLabel="Apply to all from this merchant"
      />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Edit
// ---------------------------------------------------------------------------

export type EditSheetProps = {
  txn: Transaction;
  groups: Group[];
  onClose: () => void;
};

/** Edit a transaction's tag, merchant, amount and notes. */
export function EditSheet({ txn, groups, onClose }: EditSheetProps) {
  const actions = useDashboardActions();
  const [amountText, setAmountText] = useState(paiseToInputText(txn.amount));
  const [merchant, setMerchant] = useState(txn.merchant);
  const [notes, setNotes] = useState(txn.notes ?? '');
  const [groupId, setGroupId] = useState<string | null>(txn.groupId || null);
  const [applyToMerchant, setApplyToMerchant] = useState(false);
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

  return (
    <Sheet title="Edit transaction" onClose={onClose}>
      <ThemedText type="small" themeColor="textSecondary">
        {txn.type === 'credit' ? 'Credit' : 'Debit'} · {txn.source}
      </ThemedText>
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
      <SaveButton label="Save changes" busy={busy} onPress={save} />
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Quick tag
// ---------------------------------------------------------------------------

export type QuickTagSheetProps = {
  /** Untagged transactions, newest first. The sheet works through them one by one. */
  queue: Transaction[];
  groups: Group[];
  onClose: () => void;
};

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

/** Walks through untagged transactions: pick a tag, optionally remember the merchant. */
export function QuickTagSheet({ queue, groups, onClose }: QuickTagSheetProps) {
  const actions = useDashboardActions();
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The queue shrinks as the cache updates after each tag, so the current item is the
  // first one that is not skipped.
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
    <Sheet title="Quick tag" onClose={onClose}>
      {current ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {remaining} left to tag
          </ThemedText>
          <View style={styles.summary}>
            <View style={styles.flex}>
              <ThemedText type="smallBold" numberOfLines={2}>
                {current.merchant}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {dateFormat.format(current.timestamp)}
              </ThemedText>
            </View>
            <ThemedText
              type="smallBold"
              themeColor={current.type === 'credit' ? 'income' : 'expense'}>
              {current.type === 'credit' ? '+' : '-'}₹{paiseToInputText(current.amount)}
            </ThemedText>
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
            onPress={() => setSkipped((s) => new Set(s).add(current.id))}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              Skip this one
            </ThemedText>
          </Pressable>
        </>
      ) : (
        <View style={styles.done}>
          <ThemedText type="subtitle">All caught up</ThemedText>
          <ThemedText themeColor="textSecondary">No untagged transactions left.</ThemedText>
          <SaveButton label="Done" busy={false} onPress={onClose} />
        </View>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Add
// ---------------------------------------------------------------------------

export type AddSheetProps = {
  cycleId: string;
  groups: Group[];
  onClose: () => void;
};

/** Manual add transaction. */
export function AddSheet({ cycleId, groups, onClose }: AddSheetProps) {
  const theme = useTheme();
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
    <Sheet title="Add transaction" onClose={onClose}>
      <View style={styles.segment}>
        {(['debit', 'credit'] as const).map((t) => {
          const active = t === type;
          const tint = t === 'debit' ? theme.expense : theme.income;
          return (
            <Pressable
              key={t}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setType(t)}
              style={[
                styles.segmentItem,
                { borderColor: tint, backgroundColor: active ? tint : 'transparent' },
              ]}>
              <ThemedText type="smallBold" style={active ? styles.saveText : { color: tint }}>
                {t === 'debit' ? 'Expense' : 'Income'}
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
        placeholder="0"
        error={errors.amount}
      />
      <FormField
        label="Merchant"
        value={merchant}
        onChangeText={setMerchant}
        maxLength={MAX_MERCHANT_LENGTH}
        placeholder="Where or who"
        error={errors.merchant}
      />
      <FormField
        label="Notes (optional)"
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
      {errors.general ? (
        <ThemedText type="small" themeColor="expense">
          {errors.general}
        </ThemedText>
      ) : null}
      <SaveButton label="Add transaction" busy={busy} onPress={save} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  notes: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  save: {
    backgroundColor: Brand.violet,
    borderRadius: Radius.pill,
    paddingVertical: Spacing.three,
    alignItems: 'center',
  },
  saveText: {
    color: '#FFFFFF',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  done: {
    gap: Spacing.three,
    paddingVertical: Spacing.three,
  },
  segment: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.two,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
  },
});
