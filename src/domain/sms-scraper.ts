/**
 * Pure Bank + Salary Date SMS Scraping Pipeline.
 *
 * Given ONLY two user inputs — (1) a Bank profile and (2) a Salary Cycle Start Date —
 * this module filters raw SMS messages by date and bank sender/body, parses every
 * transaction, skips OTPs/promos/declines, deduplicates deterministically, auto-tags
 * via merchant rules, and infers salary amount + opening balance for the active cycle.
 */

import type { NewTransaction, Rule } from '@/db/types';
import { rupeesToPaise } from '@/db/types';
import { matchesBankSms, type BankCatalogEntry } from '@/domain/bank-catalog';
import { extractSmsDateMs, parseBankSms, type ParsedSmsResult } from '@/domain/sms-playground';

export interface RawSmsMessage {
  id?: string;
  address: string;
  body: string;
  /** Epoch milliseconds when the SMS was received. */
  date: number;
}

export interface ScrapeStats {
  scanned: number;
  matchedBank: number;
  parsed: number;
  skippedBeforeDate: number;
  skippedOtherBank: number;
  skippedNonTransaction: number;
  duplicatesInBatch: number;
}

export interface ScrapeBankMessagesInput {
  messages: readonly RawSmsMessage[];
  bank: Pick<BankCatalogEntry, 'id' | 'name' | 'senderIds' | 'bodyKeywords'>;
  sinceTimestamp: number;
  cycleId: string;
  rules: readonly Rule[];
  salaryGroupId: string | null;
  source?: 'sms' | 'pasted';
}

export interface ScrapeBankMessagesResult {
  transactions: NewTransaction[];
  stats: ScrapeStats;
  detectedSalaryPaise: number;
  estimatedOpeningBalancePaise: number;
  latestBalanceAfterPaise: number | null;
}

/**
 * Parses a `YYYY-MM-DD` date string into local start-of-day (00:00:00.000) epoch ms.
 */
export function parseIsoDateStartOfDay(raw: string): number | null {
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day, 0, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

/**
 * Formats an epoch timestamp into local `YYYY-MM-DD`.
 */
export function formatIsoDateLocal(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Deterministic deduplication hash so repeated SMS syncs never insert duplicates.
 */
export function computeSmsRawHash(
  bankId: string,
  msg: RawSmsMessage,
  parsed: ParsedSmsResult
): string {
  const normalizedMerchant = (parsed.merchant ?? 'unknown')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 24);
  if (parsed.referenceNumber) {
    return `sms:${bankId}:ref:${parsed.referenceNumber.toLowerCase()}:${parsed.type}:${parsed.amountPaise}`;
  }
  // Bucket timestamp to 1-minute window to deduplicate SMS + duplicate carrier delivery
  const minuteBucket = Math.floor(msg.date / 60_000);
  return `sms:${bankId}:ts:${minuteBucket}:${parsed.type}:${parsed.amountPaise}:${normalizedMerchant}`;
}

/**
 * Core pure scraper: takes raw SMS messages, keeps only those from `bank` on or after
 * `sinceTimestamp`, parses & deduplicates them, and estimates salary + opening balance.
 */
export function scrapeBankMessages(input: ScrapeBankMessagesInput): ScrapeBankMessagesResult {
  const {
    messages,
    bank,
    sinceTimestamp,
    cycleId,
    rules,
    salaryGroupId,
    source = 'sms',
  } = input;

  const stats: ScrapeStats = {
    scanned: messages.length,
    matchedBank: 0,
    parsed: 0,
    skippedBeforeDate: 0,
    skippedOtherBank: 0,
    skippedNonTransaction: 0,
    duplicatesInBatch: 0,
  };

  const seenHashes = new Set<string>();
  const transactions: NewTransaction[] = [];

  for (const msg of messages) {
    if (msg.date < sinceTimestamp) {
      stats.skippedBeforeDate++;
      continue;
    }

    if (!matchesBankSms(bank, msg.address, msg.body)) {
      stats.skippedOtherBank++;
      continue;
    }
    stats.matchedBank++;

    const parsed = parseBankSms(msg.body, rules, msg.address);
    if (!parsed.parsed || !parsed.amountPaise || !parsed.type) {
      stats.skippedNonTransaction++;
      continue;
    }

    const rawHash = computeSmsRawHash(bank.id, msg, parsed);
    if (seenHashes.has(rawHash)) {
      stats.duplicatesInBatch++;
      continue;
    }
    seenHashes.add(rawHash);

    // Auto-assign Salary category for salary-like credits if no custom rule matched
    let groupId = parsed.matchedGroupId;
    if (
      !groupId &&
      parsed.type === 'credit' &&
      salaryGroupId &&
      /\b(salary|payroll|sal\s+credit|monthly\s+sal)\b/i.test(msg.body)
    ) {
      groupId = salaryGroupId;
    }

    const sourceRef = parsed.referenceNumber
      ? `${bank.id.toUpperCase()}-${parsed.referenceNumber}`
      : msg.address.trim() || `${bank.id.toUpperCase()}-SMS`;

    transactions.push({
      amount: parsed.amountPaise,
      type: parsed.type,
      merchant: parsed.merchant ?? (parsed.type === 'credit' ? 'Bank Credit' : 'Bank Spend'),
      groupId,
      source,
      sourceRef,
      bankId: bank.id,
      timestamp: msg.date,
      cycleId,
      rawHash,
      balanceAfter: parsed.balanceAfterPaise,
      status: 'parsed',
      notes: null,
    });
    stats.parsed++;
  }

  // Sort chronologically (oldest first) to derive opening balance and latest balance accurately
  const chronological = [...transactions].sort((a, b) => a.timestamp - b.timestamp);

  // Detect salary amount: prefer explicit Salary-tagged credit, else largest credit in cycle
  const credits = chronological.filter((t) => t.type === 'credit');
  const salaryTaggedCredit = salaryGroupId
    ? credits.find((t) => t.groupId === salaryGroupId)
    : undefined;
  const largestCredit = credits.reduce<NewTransaction | null>(
    (best, cur) => (!best || cur.amount > best.amount ? cur : best),
    null
  );
  const detectedSalaryPaise = salaryTaggedCredit?.amount ?? largestCredit?.amount ?? 0;

  // Estimate opening balance from earliest transaction carrying a balanceAfter reading
  let estimatedOpeningBalancePaise = 0;
  const firstWithBalance = chronological.find((t) => t.balanceAfter !== null);
  if (firstWithBalance && firstWithBalance.balanceAfter !== null) {
    const beforeFirst =
      firstWithBalance.type === 'credit'
        ? firstWithBalance.balanceAfter - firstWithBalance.amount
        : firstWithBalance.balanceAfter + firstWithBalance.amount;
    estimatedOpeningBalancePaise = Math.max(0, beforeFirst);
  }

  const latestWithBalance = [...chronological]
    .reverse()
    .find((t) => t.balanceAfter !== null);

  return {
    transactions: chronological,
    stats,
    detectedSalaryPaise,
    estimatedOpeningBalancePaise,
    latestBalanceAfterPaise: latestWithBalance?.balanceAfter ?? null,
  };
}

/**
 * Splits a multi-SMS pasted block (separated by blank lines or `---`) into RawSmsMessage[].
 * Supports optional `[SENDER]` prefix on the first line of each block and extracts embedded
 * dates from the SMS body when present.
 */
export function splitBulkSmsText(
  rawText: string,
  defaultBankSender: string,
  fallbackTimestampMs: number
): RawSmsMessage[] {
  const blocks = rawText
    .split(/\n\s*\n|\n-{3,}\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks.map((block, index) => {
    let address = defaultBankSender;
    let body = block;

    const headerMatch = block.match(/^\[([A-Za-z0-9_-]{3,20})\]\s*([\s\S]+)$/);
    if (headerMatch) {
      address = headerMatch[1];
      body = headerMatch[2].trim();
    }

    const extracted = extractSmsDateMs(body);
    const date = extracted ?? fallbackTimestampMs + index * 60_000;

    return {
      id: `pasted-${index}-${date}`,
      address,
      body,
      date,
    };
  });
}

/**
 * Generates realistic bank-formatted SMS messages for the chosen bank & salary date
 * so web/iOS users can verify the complete 2-input Bank + Salary Date sync end-to-end.
 */
export function generateSampleBankSmsForSync(
  bank: Pick<BankCatalogEntry, 'id' | 'name' | 'shortName' | 'senderIds'>,
  sinceTimestamp: number,
  nowMs: number = Date.now()
): RawSmsMessage[] {
  const sender = `AD-${bank.senderIds[0] ?? bank.id.toUpperCase()}-S`;
  const oneDay = 24 * 60 * 60 * 1000;
  const spanDays = Math.max(1, Math.min(28, Math.floor((nowMs - sinceTimestamp) / oneDay)));
  const dayOffset = (fraction: number) =>
    Math.min(nowMs - 60_000, Math.round(sinceTimestamp + spanDays * fraction * oneDay));

  const formatShortDate = (ts: number) => {
    const d = new Date(ts);
    const dd = String(d.getDate()).padStart(2, '0');
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
      d.getMonth()
    ];
    const yy = String(d.getFullYear()).slice(-2);
    return `${dd}${mon}${yy}`;
  };

  const t0 = sinceTimestamp + 9 * 60 * 60 * 1000;
  const t1 = dayOffset(0.12);
  const t2 = dayOffset(0.25);
  const t3 = dayOffset(0.4);
  const t4 = dayOffset(0.55);
  const t5 = dayOffset(0.72);
  const t6 = dayOffset(0.88);
  const tBefore = sinceTimestamp - 2 * oneDay;

  const bankLabel = bank.shortName;
  const acct = 'XX4821';

  return [
    // One message BEFORE salary date (should be skipped by date filter)
    {
      id: 'sample-before-cycle',
      address: sender,
      date: tBefore,
      body: `Dear customer, your ${bankLabel} A/C ${acct} debited by Rs.1,200.00 on ${formatShortDate(tBefore)} trf to OLD CYCLE SPEND Refno 900112233441. Avl Bal Rs.31,500.00 -${bankLabel}`,
    },
    // One OTP message (should be skipped as non-transaction)
    {
      id: 'sample-otp',
      address: sender,
      date: t1 + 1000,
      body: `482910 is your OTP for ${bankLabel} NetBanking login. Do not share this one time password with anyone.`,
    },
    // Salary credit on salary start date
    {
      id: 'sample-salary',
      address: sender,
      date: t0,
      body: `Your ${bankLabel} A/C ${acct} is credited by Rs.1,18,000.00 on ${formatShortDate(t0)} by ACME TECH PAYROLL SALARY Refno 710001001001. Avl Bal Rs.1,49,500.00 -${bankLabel}`,
    },
    {
      id: 'sample-rent',
      address: sender,
      date: t1,
      body: `Dear UPI user ${bankLabel} A/C ${acct} debited by Rs.26,000.00 on ${formatShortDate(t1)} trf to NOBROKER RENT PAY Refno 710001001002. Avl Bal Rs.1,23,500.00 -${bankLabel}`,
    },
    {
      id: 'sample-bills',
      address: sender,
      date: t2,
      body: `Spent INR 2,850.00 on ${bankLabel} Card ${acct} at BESCOM ELECTRICITY BILL on ${formatShortDate(t2)} Ref 710001001003. Avl Bal Rs.1,20,650.00 -${bankLabel}`,
    },
    {
      id: 'sample-food',
      address: sender,
      date: t3,
      body: `Dear UPI user ${bankLabel} A/C ${acct} debited by Rs.940.00 on ${formatShortDate(t3)} trf to SWIGGY INSTAMART Refno 710001001004. Avl Bal Rs.1,19,710.00 -${bankLabel}`,
    },
    {
      id: 'sample-travel',
      address: sender,
      date: t4,
      body: `Dear UPI user ${bankLabel} A/C ${acct} debited by Rs.620.00 on ${formatShortDate(t4)} trf to UBER TRIP INDIA Refno 710001001005. Avl Bal Rs.1,19,090.00 -${bankLabel}`,
    },
    {
      id: 'sample-shopping',
      address: sender,
      date: t5,
      body: `Spent INR 3,499.00 on ${bankLabel} Card ${acct} at AMAZON PAY INDIA on ${formatShortDate(t5)} Ref 710001001006. Avl Bal Rs.1,15,591.00 -${bankLabel}`,
    },
    {
      id: 'sample-untagged',
      address: sender,
      date: t6,
      body: `Dear UPI user ${bankLabel} A/C ${acct} debited by Rs.1,450.00 on ${formatShortDate(t6)} trf to FRESH MART GROCERY Refno 710001001007. Avl Bal Rs.1,14,141.00 -${bankLabel}`,
    },
  ];
}

export { rupeesToPaise };
