/**
 * Dashboard write actions bound to the cache write-through services.
 * UI code calls these; it never touches repositories.
 */

import { getCacheServices } from '@/cache/cache-services';
import {
  addManualTransaction,
  createTag,
  deleteTransaction,
  quickTagTransaction,
  saveTransactionEdit,
  updateTag,
  type DashboardServices,
} from '@/cache/dashboard-actions';

type Rest<F> = F extends (first: DashboardServices, ...rest: infer R) => unknown ? R : never;

function services(): DashboardServices {
  const { transactions, rules, groups } = getCacheServices();
  return { transactions, rules, groups };
}

const actions = {
  saveEdit: (...a: Rest<typeof saveTransactionEdit>) => saveTransactionEdit(services(), ...a),
  quickTag: (...a: Rest<typeof quickTagTransaction>) => quickTagTransaction(services(), ...a),
  addManual: (...a: Rest<typeof addManualTransaction>) => addManualTransaction(services(), ...a),
  removeTxn: (...a: Rest<typeof deleteTransaction>) => deleteTransaction(services(), ...a),
  createTag: (...a: Rest<typeof createTag>) => createTag(services(), ...a),
  updateTag: (...a: Rest<typeof updateTag>) => updateTag(services(), ...a),
};

/** Stable object of write actions (module-level, so it is safe in effect deps). */
export function useDashboardActions() {
  return actions;
}
