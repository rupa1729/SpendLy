/**
 * End-to-end Bank + Salary Date Sync Orchestrator.
 *
 * Accepts the user's 2 core inputs — (1) Bank and (2) Salary Cycle Start Date —
 * scrapes/parses all matching SMS from that date forward, cleans out demo seed
 * cycles if transitioning to live data, persists the active cycle + deduplicated
 * transactions, and refreshes the in-memory cache so every screen updates live.
 */

import { clearAll, getCacheServices, hydrate } from '@/cache/cache-services';
import { getDatabase } from '@/db/index';
import { generateId } from '@/db/types';
import {
  INDIAN_BANKS,
  findBankPreset,
  getBankQueryKeywords,
  type BankCatalogEntry,
} from '@/domain/bank-catalog';
import {
  formatIsoDateLocal,
  generateSampleBankSmsForSync,
  parseIsoDateStartOfDay,
  scrapeBankMessages,
  splitBulkSmsText,
  type RawSmsMessage,
  type ScrapeStats,
} from '@/domain/sms-scraper';
import { requestSmsPermissionAndRead } from '@/services/android-sms-bridge';

const SETTING_BANK_ID = 'sync_selected_bank_id';
const SETTING_SALARY_DATE = 'sync_salary_start_date';
const SETTING_LAST_SYNC_AT = 'sync_last_synced_at';
const SETTING_MODE = 'sync_data_mode';

const DEMO_SUMMARY_IDS = [
  'demo-summary-prev',
  'demo-summary-prev-2',
  'demo-summary-prev-3',
] as const;

export interface SavedSyncConfig {
  bankId: string;
  salaryDateIso: string;
  lastSyncedAt: number | null;
  mode: 'demo' | 'live';
}

export type SyncSourceMode = 'device' | 'pasted' | 'sample';

export interface SyncBankParams {
  bankId: string;
  salaryDateIso: string;
  mode: SyncSourceMode;
  pastedText?: string;
}

export interface SyncBankResult {
  ok: boolean;
  error?: string;
  bankName: string;
  salaryDateIso: string;
  importedCount: number;
  alreadyPresentCount: number;
  stats?: ScrapeStats;
  detectedSalaryPaise?: number;
}

/** Default salary start date: 1st of current month (local). */
export function defaultSalaryDateIso(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  return formatIsoDateLocal(new Date(d.getFullYear(), d.getMonth(), 1).getTime());
}

/** Reads the user's saved Bank + Salary Date configuration from local settings. */
export async function getSavedSyncConfig(): Promise<SavedSyncConfig> {
  const { repositories } = getDatabase();
  const [savedBankId, savedSalaryDate, savedLastSync, savedMode, activeCycle] =
    await Promise.all([
      repositories.settings.get<string>(SETTING_BANK_ID),
      repositories.settings.get<string>(SETTING_SALARY_DATE),
      repositories.settings.get<number>(SETTING_LAST_SYNC_AT),
      repositories.settings.get<string>(SETTING_MODE),
      repositories.cycles.getActive(),
    ]);

  const bankId =
    savedBankId && findBankPreset(savedBankId) ? savedBankId : INDIAN_BANKS[0].id;
  const salaryDateIso =
    savedSalaryDate && parseIsoDateStartOfDay(savedSalaryDate) !== null
      ? savedSalaryDate
      : activeCycle
        ? formatIsoDateLocal(activeCycle.startDate)
        : defaultSalaryDateIso();

  return {
    bankId,
    salaryDateIso,
    lastSyncedAt: typeof savedLastSync === 'number' ? savedLastSync : null,
    mode: savedMode === 'live' ? 'live' : 'demo',
  };
}

function resolveBank(bankId: string): BankCatalogEntry | null {
  return findBankPreset(bankId) ?? null;
}

/**
 * Ensures all 13 built-in Indian banks exist in the local `banks` table and
 * activates the selected bank.
 */
async function ensureAndActivateBank(bank: BankCatalogEntry): Promise<void> {
  const { repositories } = getDatabase();
  const existingBanks = await repositories.banks.getAll();
  const byId = new Map(existingBanks.map((b) => [b.id, b]));

  for (const preset of INDIAN_BANKS) {
    const existing = byId.get(preset.id);
    if (!existing) {
      await repositories.banks.upsert({
        id: preset.id,
        name: preset.name,
        enabled: preset.id === bank.id,
        senderIds: [...preset.senderIds],
        appPackages: [...preset.appPackages],
        updatedAt: Date.now(),
      });
    } else if (preset.id === bank.id && !existing.enabled) {
      await repositories.banks.setEnabled(preset.id, true);
    }
  }
}

/**
 * Removes seeded demo cycle & demo summaries when transitioning to real scraped data,
 * and returns the active cycle for `sinceTimestamp` (reusing if same salary start date).
 */
async function prepareTargetCycle(params: {
  sinceTimestamp: number;
  salaryPaise: number;
  openingBalancePaise: number;
  resetCycleForNewStartDate: boolean;
}): Promise<string> {
  const { repositories } = getDatabase();
  const existingActive = await repositories.cycles.getActive();
  const oneDayMs = 24 * 60 * 60 * 1000;

  // Clean out seeded demo summaries so History & Reports reflect real synced data
  for (const summaryId of DEMO_SUMMARY_IDS) {
    const existingSummary = await repositories.cycleSummaries.getById(summaryId);
    if (existingSummary) {
      await repositories.cycleSummaries.delete(summaryId);
    }
  }

  // If the current active cycle is the seeded demo cycle, wipe its demo transactions and close it
  if (existingActive && existingActive.id.startsWith('demo-')) {
    await repositories.transactions.deleteByCycle(existingActive.id);
    await repositories.cycles.closeCycle(existingActive.id, Math.max(existingActive.startDate, params.sinceTimestamp - 1000));
  } else if (existingActive) {
    const sameStartDay =
      Math.abs(existingActive.startDate - params.sinceTimestamp) < oneDayMs;
    if (sameStartDay && !params.resetCycleForNewStartDate) {
      // Same salary cycle start date: keep user edits/tags & update salary if newly detected
      if (params.salaryPaise > 0 && existingActive.salaryAmount === 0) {
        await repositories.cycles.updateSalary(existingActive.id, params.salaryPaise);
      }
      return existingActive.id;
    }
    // User chose a different salary start date: close previous active cycle cleanly
    await repositories.cycles.closeCycle(
      existingActive.id,
      Math.max(existingActive.startDate, Date.now())
    );
  }

  const created = await repositories.cycles.create({
    id: `cycle-${generateId()}`,
    startDate: params.sinceTimestamp,
    endDate: null,
    salaryAmount: params.salaryPaise,
    openingBalance: params.openingBalancePaise,
    status: 'active',
  });
  return created.data.id;
}

/**
 * Runs the 2-input Bank + Salary Date sync pipeline end-to-end.
 */
export async function syncBankFromSalaryDate(
  params: SyncBankParams
): Promise<SyncBankResult> {
  const bank = resolveBank(params.bankId);
  if (!bank) {
    return {
      ok: false,
      error: 'Please select a bank.',
      bankName: '',
      salaryDateIso: params.salaryDateIso,
      importedCount: 0,
      alreadyPresentCount: 0,
    };
  }

  const sinceTimestamp = parseIsoDateStartOfDay(params.salaryDateIso);
  if (sinceTimestamp === null) {
    return {
      ok: false,
      error: 'Enter a valid salary date in YYYY-MM-DD format (e.g. 2026-11-01).',
      bankName: bank.name,
      salaryDateIso: params.salaryDateIso,
      importedCount: 0,
      alreadyPresentCount: 0,
    };
  }

  if (sinceTimestamp > Date.now() + 24 * 60 * 60 * 1000) {
    return {
      ok: false,
      error: 'Salary date cannot be in the future.',
      bankName: bank.name,
      salaryDateIso: params.salaryDateIso,
      importedCount: 0,
      alreadyPresentCount: 0,
    };
  }

  // 1. Acquire raw SMS messages based on sync mode
  let rawMessages: RawSmsMessage[] = [];
  let source: 'sms' | 'pasted' = 'sms';

  if (params.mode === 'device') {
    const readRes = await requestSmsPermissionAndRead({
      sinceTimestamp,
      senderKeywords: getBankQueryKeywords(bank),
      maxCount: 1500,
    });
    if (readRes.status !== 'ok') {
      return {
        ok: false,
        error: readRes.reason,
        bankName: bank.name,
        salaryDateIso: params.salaryDateIso,
        importedCount: 0,
        alreadyPresentCount: 0,
      };
    }
    rawMessages = readRes.messages;
    source = 'sms';
  } else if (params.mode === 'pasted') {
    const text = (params.pastedText ?? '').trim();
    if (!text) {
      return {
        ok: false,
        error: 'Paste one or more bank SMS messages to scrape.',
        bankName: bank.name,
        salaryDateIso: params.salaryDateIso,
        importedCount: 0,
        alreadyPresentCount: 0,
      };
    }
    rawMessages = splitBulkSmsText(
      text,
      bank.senderIds[0] ?? bank.shortName,
      Math.max(sinceTimestamp + 3600_000, Date.now() - 3600_000)
    );
    source = 'pasted';
  } else {
    rawMessages = generateSampleBankSmsForSync(bank, sinceTimestamp, Date.now());
    source = 'sms';
  }

  // 2. Load rules & groups for auto-tagging
  const { repositories } = getDatabase();
  const [rules, groups] = await Promise.all([
    repositories.rules.getAll(),
    repositories.groups.getAll(),
  ]);
  const salaryGroup = groups.find((g) => g.name.toLowerCase() === 'salary') ?? null;

  // 3. Parse, filter, and deduplicate with pure domain scraper
  const tempScrape = scrapeBankMessages({
    messages: rawMessages,
    bank,
    sinceTimestamp,
    cycleId: '__pending__',
    rules,
    salaryGroupId: salaryGroup?.id ?? null,
    source,
  });

  // 4. Activate bank, persist 2 inputs, and prepare active cycle starting on salary date
  await ensureAndActivateBank(bank);

  const cycleId = await prepareTargetCycle({
    sinceTimestamp,
    salaryPaise: tempScrape.detectedSalaryPaise,
    openingBalancePaise: tempScrape.estimatedOpeningBalancePaise,
    resetCycleForNewStartDate: false,
  });

  // 5. Attach final cycleId and batch-insert (DB enforces rawHash deduplication)
  const readyTxns = tempScrape.transactions.map((t) => ({
    ...t,
    cycleId,
  }));

  const insertRes =
    readyTxns.length > 0
      ? await repositories.transactions.batchInsert(readyTxns)
      : { data: [] };

  const importedCount = insertRes.data.length;
  const alreadyPresentCount = Math.max(0, readyTxns.length - importedCount);

  const now = Date.now();
  await Promise.all([
    repositories.settings.set(SETTING_BANK_ID, bank.id),
    repositories.settings.set(SETTING_SALARY_DATE, params.salaryDateIso),
    repositories.settings.set(SETTING_LAST_SYNC_AT, now),
    repositories.settings.set(SETTING_MODE, 'live'),
  ]);

  // 6. Refresh cache so Dashboard, Reports, History, and Goals reflect scraped data immediately
  clearAll();
  await hydrate();
  await getCacheServices().summaries.getSummaries();

  return {
    ok: true,
    bankName: bank.name,
    salaryDateIso: params.salaryDateIso,
    importedCount,
    alreadyPresentCount,
    stats: tempScrape.stats,
    detectedSalaryPaise: tempScrape.detectedSalaryPaise,
  };
}
