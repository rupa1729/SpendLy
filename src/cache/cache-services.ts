/**
 * CacheServices — wires all cached services together and exposes startup
 * hydrate / clearAll.
 *
 * Usage:
 *   const svc = getCacheServices();
 *   await svc.transactions.getByCycle(cycleId);
 *   await svc.goals.getGoals();
 *   // ...
 *
 * Startup:
 *   await hydrate();         // warm active cycle, groups, rules, aggregates
 *   clearAll();              // on restore / rebuild
 */

import { getDatabase } from '@/db/index';
import { getCache, type SpendlyCache } from './cache';
import { CachedTransactionService } from './cached-transaction-service';
import { CachedGroupService, CachedRuleService } from './cached-group-service';
import { CachedGoalService } from './cached-goal-service';
import { CachedCycleService, CachedCycleSummaryService } from './cached-cycle-service';
import { CachedReportService } from './cached-report-service';

export interface CacheServices {
  transactions: CachedTransactionService;
  groups: CachedGroupService;
  rules: CachedRuleService;
  goals: CachedGoalService;
  cycles: CachedCycleService;
  summaries: CachedCycleSummaryService;
  reports: CachedReportService;
  cache: SpendlyCache;
}

let _services: CacheServices | null = null;

function buildServices(): CacheServices {
  const { repositories } = getDatabase();
  const cache = getCache();

  const transactions = new CachedTransactionService(repositories.transactions, cache);
  const groups = new CachedGroupService(repositories.groups, cache);
  const rules = new CachedRuleService(repositories.rules, cache);
  const goals = new CachedGoalService(repositories.goals, cache);
  const cycles = new CachedCycleService(repositories.cycles, cache);
  const summaries = new CachedCycleSummaryService(repositories.cycleSummaries, cache);
  const reports = new CachedReportService(transactions, cache);

  return { transactions, groups, rules, goals, cycles, summaries, reports, cache };
}

/** Returns (or creates) the singleton CacheServices. */
export function getCacheServices(): CacheServices {
  if (!_services) {
    _services = buildServices();
  }
  return _services;
}

/** Replace the singleton — used only in tests. */
export function _setCacheServices(svc: CacheServices): void {
  _services = svc;
}

/**
 * Warm the cache with the data the first screen needs.
 * Called by DatabaseGate after initDatabase resolves.
 *
 * Loads in parallel: active cycle + its transactions, groups, rules.
 * Aggregation is computed synchronously from the loaded transactions.
 */
export async function hydrate(): Promise<void> {
  const { transactions, groups, rules, goals, cycles } = getCacheServices();

  // Active cycle first (needed to know cycleId)
  const cycle = await cycles.getActive();

  await Promise.all([
    groups.getAll(),
    rules.getRules(),
    goals.getGoals(),
    cycle ? transactions.getByCycle(cycle.id) : Promise.resolve([]),
  ]);

  // Ensure aggregation is primed from cached transactions
  if (cycle) {
    await transactions.getAggregation(cycle.id);
  }
}

/**
 * Drop all cached data.  Call after restore or SMS rebuild then re-hydrate.
 */
export function clearAll(): void {
  getCache().clearAll();
}
