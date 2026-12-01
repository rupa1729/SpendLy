/**
 * Dashboard write actions. Every write goes through the cache write-through services
 * (DB first, then cache update and notify), so the UI updates without a refresh.
 * Inputs are validated before any write. Amounts are integer paise.
 *
 * Services are passed in so the logic can be unit tested with fakes.
 */

import type { Group, Transaction, TransactionType } from '@/db/types';
import { generateId } from '@/db/types';
import {
  MAX_NOTES_LENGTH,
  findRetroTagTargets,
  isHexColor,
  merchantKey,
  normalizeMerchant,
  validateTagName,
  validateTransactionDraft,
  type DraftErrors,
} from '@/domain/dashboard';

import type { CachedGroupService, CachedRuleService } from './cached-group-service';
import type { CachedTransactionService } from './cached-transaction-service';

export interface DashboardServices {
  transactions: Pick<CachedTransactionService, 'insert' | 'update' | 'getByCycle'> &
    Partial<Pick<CachedTransactionService, 'delete'>>;
  rules: Pick<CachedRuleService, 'getRules' | 'create' | 'update'>;
  groups: Pick<CachedGroupService, 'getAll' | 'create' | 'update'>;
}

export type ActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; errors: DraftErrors & { notes?: string; general?: string } };

function cleanNotes(notes: string): { value: string | null; error?: string } {
  const trimmed = notes.trim();
  if (trimmed.length > MAX_NOTES_LENGTH) {
    return { value: null, error: `Notes must be ${MAX_NOTES_LENGTH} characters or fewer.` };
  }
  return { value: trimmed.length === 0 ? null : trimmed };
}

/**
 * Creates (or re-points) an exact-match rule for a merchant, then retro-tags the
 * untagged transactions of that merchant in the cycle. Returns how many were retro-tagged.
 */
async function applyMerchantRule(
  svc: DashboardServices,
  merchant: string,
  groupId: string,
  cycleId: string | null,
  excludeId: string
): Promise<number> {
  const pattern = merchantKey(merchant);
  const rules = await svc.rules.getRules();
  const existing = rules.find((r) => r.matchType === 'exact' && r.pattern.toLowerCase() === pattern);
  if (existing) {
    if (existing.groupId !== groupId) await svc.rules.update(existing.id, { groupId });
  } else {
    await svc.rules.create({ pattern, groupId, matchType: 'exact', priority: 20 });
  }

  if (!cycleId) return 0;
  const txns = await svc.transactions.getByCycle(cycleId);
  const targets = findRetroTagTargets(txns, merchant, excludeId);
  for (const t of targets) {
    await svc.transactions.update(t.id, { groupId, cycleId: t.cycleId });
  }
  return targets.length;
}

export interface EditInput {
  amountText: string;
  merchant: string;
  groupId: string | null;
  notes: string;
  /** Create a rule for this merchant and retro-tag untagged transactions. Needs a group. */
  applyToMerchant: boolean;
}

/** Saves edits to a transaction (group, merchant, amount, notes). */
export async function saveTransactionEdit(
  svc: DashboardServices,
  txn: Transaction,
  input: EditInput
): Promise<ActionResult<{ retagged: number }>> {
  const draft = validateTransactionDraft(input);
  const notes = cleanNotes(input.notes);
  if (!draft.ok || notes.error) {
    return { ok: false, errors: { ...(draft.ok ? {} : draft.errors), notes: notes.error } };
  }
  try {
    // cycleId is passed so the cache can read the "before" row for its incremental delta.
    await svc.transactions.update(txn.id, {
      amount: draft.amountPaise,
      merchant: draft.merchant,
      groupId: input.groupId,
      notes: notes.value,
      cycleId: txn.cycleId,
      // Saving a reviewed transaction clears "needs review".
      status: 'parsed',
    });
    const retagged =
      input.applyToMerchant && input.groupId
        ? await applyMerchantRule(svc, draft.merchant, input.groupId, txn.cycleId, txn.id)
        : 0;
    return { ok: true, retagged };
  } catch {
    return { ok: false, errors: { general: 'Could not save. Please try again.' } };
  }
}

/** Quick-tag: assigns a group, optionally for every untagged transaction of the merchant. */
export async function quickTagTransaction(
  svc: DashboardServices,
  txn: Transaction,
  groupId: string,
  applyToMerchant: boolean
): Promise<ActionResult<{ retagged: number }>> {
  if (!groupId) return { ok: false, errors: { general: 'Pick a tag.' } };
  try {
    await svc.transactions.update(txn.id, { groupId, cycleId: txn.cycleId });
    const retagged = applyToMerchant
      ? await applyMerchantRule(svc, txn.merchant, groupId, txn.cycleId, txn.id)
      : 0;
    return { ok: true, retagged };
  } catch {
    return { ok: false, errors: { general: 'Could not save. Please try again.' } };
  }
}

export interface ManualInput {
  type: TransactionType;
  amountText: string;
  merchant: string;
  groupId: string | null;
  notes: string;
  cycleId: string;
  /** Defaults to now. */
  timestamp?: number;
}

/** Adds a manual transaction to the given cycle. */
export async function addManualTransaction(
  svc: DashboardServices,
  input: ManualInput
): Promise<ActionResult> {
  const draft = validateTransactionDraft(input);
  const notes = cleanNotes(input.notes);
  if (!draft.ok || notes.error) {
    return { ok: false, errors: { ...(draft.ok ? {} : draft.errors), notes: notes.error } };
  }
  try {
    await svc.transactions.insert({
      amount: draft.amountPaise,
      type: input.type,
      merchant: draft.merchant,
      groupId: input.groupId,
      source: 'manual',
      sourceRef: null,
      bankId: null,
      timestamp: input.timestamp ?? Date.now(),
      cycleId: input.cycleId,
      rawHash: `manual-${generateId()}`,
      balanceAfter: null,
      status: 'parsed',
      notes: notes.value,
    });
    return { ok: true };
  } catch {
    return { ok: false, errors: { general: 'Could not save. Please try again.' } };
  }
}

// ---------------------------------------------------------------------------
// Editable tags (groups)
// ---------------------------------------------------------------------------

export type TagResult = { ok: true; group: Group } | { ok: false; error: string };

/** Creates a user tag. */
export async function createTag(
  svc: DashboardServices,
  name: string,
  color: string
): Promise<TagResult> {
  if (!isHexColor(color)) return { ok: false, error: 'Pick a valid color.' };
  try {
    const nameError = validateTagName(name, await svc.groups.getAll());
    if (nameError) return { ok: false, error: nameError };
    const { data } = await svc.groups.create({
      name: normalizeMerchant(name),
      color,
      icon: null,
      isDefault: false,
    });
    return { ok: true, group: data };
  } catch {
    return { ok: false, error: 'Could not save the tag. Please try again.' };
  }
}

/** Renames and/or recolors a tag. Transactions keep pointing at the same group id. */
export async function updateTag(
  svc: DashboardServices,
  id: string,
  name: string,
  color: string
): Promise<TagResult> {
  if (!isHexColor(color)) return { ok: false, error: 'Pick a valid color.' };
  try {
    const nameError = validateTagName(name, await svc.groups.getAll(), id);
    if (nameError) return { ok: false, error: nameError };
    const { data } = await svc.groups.update(id, { name: normalizeMerchant(name), color });
    return { ok: true, group: data };
  } catch {
    return { ok: false, error: 'Could not save the tag. Please try again.' };
  }
}

/** Deletes a transaction from SQLite and updates the cache delta. */
export async function deleteTransaction(
  svc: DashboardServices,
  txnId: string
): Promise<ActionResult> {
  if (!svc.transactions.delete) {
    return { ok: false, errors: { general: 'Delete is unavailable.' } };
  }
  try {
    await svc.transactions.delete(txnId);
    return { ok: true };
  } catch {
    return { ok: false, errors: { general: 'Could not delete transaction. Please try again.' } };
  }
}
