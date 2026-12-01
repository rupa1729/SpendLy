import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card } from '@/components/card';
import { FormField } from '@/components/dashboard/form-field';
import { Sheet } from '@/components/dashboard/sheet';
import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import {
  BorderWidth,
  ChartPalette,
  ControlSize,
  Radius,
  Spacing,
  type ThemePalette,
} from '@/constants/theme';
import {
  paiseToRupees,
  rupeesToPaise,
  type Goal,
  type GoalContribution,
} from '@/db/types';
import { getCacheServices } from '@/cache/cache-services';
import type { GoalPlan } from '@/domain/goals';
import { useThemedStyles } from '@/hooks/use-themed-styles';

function formatIsoDate(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoDate(raw: string): number | null {
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day, 23, 59, 59);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

function defaultTargetDate(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 6);
  return formatIsoDate(d.getTime());
}

const contribDateFmt = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

// ---------------------------------------------------------------------------
// Create / Edit Goal Sheet
// ---------------------------------------------------------------------------

export type GoalFormSheetProps = {
  goal: Goal | null;
  onClose: () => void;
};

export function GoalFormSheet({ goal, onClose }: GoalFormSheetProps) {
  const styles = useThemedStyles(createStyles);
  const isEditing = goal !== null;

  const [name, setName] = useState(goal?.name ?? '');
  const [targetRupees, setTargetRupees] = useState(
    goal ? String(paiseToRupees(goal.targetAmount)) : ''
  );
  const [savedRupees, setSavedRupees] = useState(
    goal ? String(paiseToRupees(goal.savedAmount)) : '0'
  );
  const [targetDateStr, setTargetDateStr] = useState(
    goal ? formatIsoDate(goal.targetDate) : defaultTargetDate()
  );
  const [color, setColor] = useState<string>(goal?.color ?? ChartPalette[0]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSave = async () => {
    const nextErrors: Record<string, string> = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors.name = 'Enter a goal name (e.g. Emergency Fund).';
    }

    const parsedTarget = Number(targetRupees.replace(/,/g, '').trim());
    if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
      nextErrors.target = 'Enter a target amount greater than ₹0.';
    }

    const parsedSaved = Number(savedRupees.replace(/,/g, '').trim() || '0');
    if (!Number.isFinite(parsedSaved) || parsedSaved < 0) {
      nextErrors.saved = 'Saved amount cannot be negative.';
    }

    const parsedDate = parseIsoDate(targetDateStr);
    if (!parsedDate) {
      nextErrors.date = 'Use YYYY-MM-DD format (e.g. 2027-06-30).';
    } else if (!isEditing && parsedDate <= Date.now()) {
      nextErrors.date = 'Choose a future target date.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      const targetAmount = rupeesToPaise(parsedTarget);
      const savedAmount = rupeesToPaise(parsedSaved);
      const svc = getCacheServices().goals;

      if (isEditing && goal) {
        await svc.update(goal.id, {
          name: trimmedName,
          targetAmount,
          savedAmount,
          targetDate: parsedDate!,
          color,
          isCompleted: savedAmount >= targetAmount,
        });
      } else {
        await svc.create({
          name: trimmedName,
          targetAmount,
          savedAmount,
          targetDate: parsedDate!,
          color,
          icon: null,
          isCompleted: savedAmount >= targetAmount,
        });
      }
      onClose();
    } catch {
      setErrors({ form: 'Could not save goal. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!goal) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await getCacheServices().goals.delete(goal.id);
      onClose();
    } catch {
      setErrors({ form: 'Could not delete goal. Please try again.' });
      setSaving(false);
    }
  };

  return (
    <Sheet
      title={isEditing ? 'Edit Goal' : 'New Savings Goal'}
      subtitle="SpendLy automatically computes the monthly set-aside needed to stay on schedule."
      onClose={onClose}>
      <FormField
        label="Goal Name"
        value={name}
        onChangeText={(t) => {
          setName(t);
          setErrors((e) => ({ ...e, name: '' }));
        }}
        placeholder="e.g. Emergency Fund, Japan Trip, MacBook Pro"
        error={errors.name}
      />

      <FormField
        label="Target Amount (₹)"
        value={targetRupees}
        onChangeText={(t) => {
          setTargetRupees(t);
          setErrors((e) => ({ ...e, target: '' }));
        }}
        placeholder="e.g. 250000"
        keyboardType="numeric"
        error={errors.target}
      />

      <FormField
        label="Already Saved (₹)"
        value={savedRupees}
        onChangeText={(t) => {
          setSavedRupees(t);
          setErrors((e) => ({ ...e, saved: '' }));
        }}
        placeholder="0"
        keyboardType="numeric"
        error={errors.saved}
      />

      <FormField
        label="Target Date (YYYY-MM-DD)"
        value={targetDateStr}
        onChangeText={(t) => {
          setTargetDateStr(t);
          setErrors((e) => ({ ...e, date: '' }));
        }}
        placeholder="2027-06-30"
        error={errors.date}
        hint="Used to calculate your monthly set-aside across upcoming salary cycles."
      />

      <View style={styles.swatchSection}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          Accent Color
        </ThemedText>
        <View style={styles.swatchRow}>
          {ChartPalette.map((swatch) => {
            const active = swatch === color;
            return (
              <Pressable
                key={swatch}
                accessibilityRole="button"
                accessibilityLabel={`Select accent color ${swatch}`}
                accessibilityState={{ selected: active }}
                onPress={() => setColor(swatch)}
                style={[styles.swatchRing, active ? styles.swatchRingActive : null]}>
                <View style={[styles.swatchDot, { backgroundColor: swatch }]} />
              </Pressable>
            );
          })}
        </View>
      </View>

      {errors.form ? (
        <ThemedText type="caption" themeColor="danger">
          {errors.form}
        </ThemedText>
      ) : null}

      <View style={styles.actionStack}>
        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={handleSave}
          style={[styles.primaryButton, saving ? styles.disabled : null]}>
          <ThemedText type="smallBold" themeColor="onPrimaryAction">
            {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Goal'}
          </ThemedText>
        </Pressable>

        {isEditing ? (
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={handleDelete}
            style={[
              styles.dangerButton,
              confirmDelete ? styles.dangerButtonArmed : null,
            ]}>
            <ThemedText
              type="smallBold"
              themeColor={confirmDelete ? 'onPrimary' : 'danger'}>
              {confirmDelete ? 'Tap Again to Permanently Delete Goal' : 'Delete Goal'}
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Contribute Sheet (with history & undo)
// ---------------------------------------------------------------------------

export type GoalContributeSheetProps = {
  goal: Goal;
  plan: GoalPlan;
  activeCycleId: string | null;
  onClose: () => void;
};

export function GoalContributeSheet({
  goal,
  plan,
  activeCycleId,
  onClose,
}: GoalContributeSheetProps) {
  const styles = useThemedStyles(createStyles);

  const [amountRupees, setAmountRupees] = useState(
    plan.monthlySetAsidePaise > 0 ? String(Math.ceil(paiseToRupees(plan.monthlySetAsidePaise))) : '5000'
  );
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [contributions, setContributions] = useState<GoalContribution[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getCacheServices()
      .goals.getContributions(goal.id)
      .then((rows) => {
        if (!cancelled) {
          setContributions(rows);
          setLoadingList(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingList(false);
      });
    return () => {
      cancelled = true;
    };
  }, [goal.id]);

  const presets = [
    { label: '+₹1,000', rupees: 1000 },
    { label: '+₹2,500', rupees: 2500 },
    { label: '+₹5,000', rupees: 5000 },
    ...(plan.monthlySetAsidePaise > 0
      ? [
          {
            label: 'Monthly target',
            rupees: Math.ceil(paiseToRupees(plan.monthlySetAsidePaise)),
          },
        ]
      : []),
  ];

  const handleAdd = async () => {
    const parsed = Number(amountRupees.replace(/,/g, '').trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter a contribution greater than ₹0.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await getCacheServices().goals.addContribution({
        goalId: goal.id,
        amount: rupeesToPaise(parsed),
        timestamp: Date.now(),
        cycleId: activeCycleId,
        notes: notes.trim() || null,
      });
      onClose();
    } catch {
      setError('Could not record contribution.');
      setSubmitting(false);
    }
  };

  const handleUndoContribution = async (contributionId: string) => {
    try {
      await getCacheServices().goals.deleteContribution(contributionId);
      setContributions((prev) => prev.filter((c) => c.id !== contributionId));
    } catch {
      setError('Could not remove contribution.');
    }
  };

  return (
    <Sheet
      title={`Contribute to ${goal.name}`}
      subtitle={`Remaining: ₹${paiseToRupees(plan.remainingPaise).toLocaleString('en-IN')}`}
      onClose={onClose}>
      <Card tone="mint" style={styles.goalSummaryBox}>
        <View style={styles.summaryRow}>
          <ThemedText type="caption" themeColor="textSecondary">
            Saved so far
          </ThemedText>
          <Money amount={paiseToRupees(goal.savedAmount)} tone="income" type="smallBold" />
        </View>
        <View style={styles.summaryRow}>
          <ThemedText type="caption" themeColor="textSecondary">
            Target
          </ThemedText>
          <Money amount={paiseToRupees(goal.targetAmount)} type="smallBold" />
        </View>
      </Card>

      <View style={styles.presetRow}>
        {presets.map((preset) => (
          <Pressable
            key={preset.label}
            accessibilityRole="button"
            onPress={() => {
              setAmountRupees(String(preset.rupees));
              setError('');
            }}
            style={styles.presetBtn}>
            <ThemedText type="caption" themeColor="primary">
              {preset.label}
            </ThemedText>
          </Pressable>
        ))}
      </View>

      <FormField
        label="Contribution Amount (₹)"
        value={amountRupees}
        onChangeText={(t) => {
          setAmountRupees(t);
          setError('');
        }}
        keyboardType="numeric"
        placeholder="e.g. 5000"
        error={error}
      />

      <FormField
        label="Note (optional)"
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. November salary set-aside"
      />

      <Pressable
        accessibilityRole="button"
        disabled={submitting}
        onPress={handleAdd}
        style={[styles.primaryButton, submitting ? styles.disabled : null]}>
        <ThemedText type="smallBold" themeColor="onPrimaryAction">
          {submitting ? 'Recording...' : 'Add Contribution'}
        </ThemedText>
      </Pressable>

      <View style={styles.historyBlock}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          Recent Contributions
        </ThemedText>
        {loadingList ? (
          <ThemedText type="caption" themeColor="textMuted">
            Loading contribution history...
          </ThemedText>
        ) : contributions.length === 0 ? (
          <ThemedText type="caption" themeColor="textMuted">
            No contributions logged yet for this goal.
          </ThemedText>
        ) : (
          <View style={styles.historyList}>
            {contributions.map((item, idx) => (
              <View
                key={item.id}
                style={[
                  styles.historyRow,
                  idx < contributions.length - 1 ? styles.historyRowDivider : null,
                ]}>
                <View style={styles.historyRowLeft}>
                  <Money
                    amount={paiseToRupees(item.amount)}
                    showSign
                    tone="income"
                    type="smallBold"
                  />
                  <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
                    {contribDateFmt.format(item.timestamp)}
                    {item.notes ? ` · ${item.notes}` : ''}
                  </ThemedText>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove contribution"
                  onPress={() => handleUndoContribution(item.id)}
                  style={styles.undoBtn}>
                  <ThemedText type="caption" themeColor="danger">
                    Remove
                  </ThemedText>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </View>
    </Sheet>
  );
}

const createStyles = (theme: ThemePalette) => ({
  swatchSection: {
    gap: Spacing.two,
  },
  swatchRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.two,
  },
  swatchRing: {
    width: ControlSize.compactButtonHeight,
    height: ControlSize.compactButtonHeight,
    borderRadius: Radius.pill,
    borderWidth: BorderWidth.strong,
    borderColor: 'transparent',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  swatchRingActive: {
    borderColor: theme.text,
    backgroundColor: theme.backgroundSubtle,
  },
  swatchDot: {
    width: 24,
    height: 24,
    borderRadius: Radius.pill,
  },
  actionStack: {
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  primaryButton: {
    minHeight: ControlSize.buttonHeight,
    borderRadius: Radius.small,
    backgroundColor: theme.primaryAction,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.primaryActionBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.three,
  },
  dangerButton: {
    minHeight: ControlSize.buttonHeight,
    borderRadius: Radius.small,
    backgroundColor: theme.dangerSoft,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.dangerBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: Spacing.three,
  },
  dangerButtonArmed: {
    backgroundColor: theme.danger,
    borderColor: theme.danger,
  },
  disabled: {
    opacity: 0.6,
  },
  goalSummaryBox: {
    gap: Spacing.oneHalf,
  },
  summaryRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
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
    backgroundColor: theme.primarySoft,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.heroSurfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  historyBlock: {
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  historyList: {
    borderRadius: Radius.small,
    borderWidth: BorderWidth.hairline,
    borderColor: theme.border,
    backgroundColor: theme.background,
    paddingHorizontal: Spacing.three,
  },
  historyRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: Spacing.two,
    gap: Spacing.two,
    minHeight: ControlSize.minTouch,
  },
  historyRowDivider: {
    borderBottomWidth: BorderWidth.hairline,
    borderBottomColor: theme.borderSubtle,
  },
  historyRowLeft: {
    flex: 1,
    gap: Spacing.half,
  },
  undoBtn: {
    minHeight: ControlSize.compactButtonHeight,
    paddingHorizontal: Spacing.two,
    justifyContent: 'center' as const,
  },
});
