/**
 * Pure bank SMS message parser for SpendLy's Android SMS scraper & Message Playground.
 * Handles common Indian bank SMS formats (SBI, HDFC, ICICI, Axis, Kotak, IDFC, PNB,
 * BoB, Canara, Yes, IndusInd, Federal, Union, UPI/IMPS/NEFT/Card alerts) without any
 * native or React dependencies. Amounts are returned in integer paise.
 */

import type { Rule, TransactionType } from '@/db/types';
import { rupeesToPaise } from '@/db/types';
import { INDIAN_BANKS, matchesBankSms } from '@/domain/bank-catalog';

export interface ParsedSmsResult {
  parsed: boolean;
  amountPaise: number | null;
  type: TransactionType | null;
  merchant: string | null;
  balanceAfterPaise: number | null;
  bankId: string | null;
  matchedRuleId: string | null;
  matchedGroupId: string | null;
  referenceNumber?: string | null;
  extractedDateMs?: number | null;
  reason?: string;
}

export const SAMPLE_BANK_MESSAGES: readonly { label: string; bank: string; body: string }[] = [
  {
    label: 'SBI UPI Debit',
    bank: 'sbi',
    body: 'Dear UPI user A/C X4821 debited by Rs.645.00 on date 01Dec26 trf to SWIGGY INSTAMART Refno 633510984211. Avl Bal Rs.1,24,177.00 -SBI',
  },
  {
    label: 'Axis Card Spend',
    bank: 'axis',
    body: 'Spent INR 2,499.00 on Axis Bank Card no. XX9014 at AMAZON PAY INDIA on 01-12-26. Avl limit Rs.1,42,501.00 -Axis Bank',
  },
  {
    label: 'SBI Salary Credit',
    bank: 'sbi',
    body: 'Your A/C X4821 is credited by Rs.1,25,000.00 on 30Nov26 by INFOSYS PAYROLL SALARY. Avl Bal Rs.1,67,500.00 -SBI',
  },
  {
    label: 'HDFC UPI Debit',
    bank: 'hdfc',
    body: 'Sent Rs.840.00 From HDFC Bank A/C *4912 To ZOMATO MEDIA PVT LTD On 01/12/26 Ref 633501229841. Avl Bal Rs.98,410.00',
  },
];

const MONTHS_SHORT: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function parseIndianNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return rupeesToPaise(num);
}

function detectBank(text: string, senderAddress = ''): string | null {
  for (const bank of INDIAN_BANKS) {
    if (matchesBankSms(bank, senderAddress, text)) {
      return bank.id;
    }
  }
  return null;
}

function detectType(text: string): TransactionType | null {
  const lower = text.toLowerCase();
  if (/\b(credited|received|deposited|refund|cashback|reversed|credit\s+of)\b/.test(lower)) {
    // Guard against "debited ... credited to merchant" (UPI debit phrasing)
    if (/\b(debited|sent\s+(?:rs|inr|₹)|paid|spent|withdrawn)\b/.test(lower)) {
      const debitIdx = lower.search(/\b(debited|sent\s+(?:rs|inr|₹)|paid|spent|withdrawn)\b/);
      const creditIdx = lower.search(/\b(credited|received|deposited|refund|cashback|reversed)\b/);
      if (debitIdx !== -1 && debitIdx < creditIdx) {
        return 'debit';
      }
    }
    return 'credit';
  }
  if (/\b(debited|spent|paid|withdrawn|purchase|sent|trf to|deducted|auto-?debit|emi\s+of)\b/.test(lower)) {
    return 'debit';
  }
  return null;
}

function extractAmountPaise(text: string): number | null {
  const currencyRegex = /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  const match = text.match(currencyRegex);
  if (match?.[1]) return parseIndianNumber(match[1]);

  // Fallback for "debited by 450.00" without currency prefix
  const bareRegex = /(?:debited|credited|spent|paid|sent)\s+(?:by|for|with|of)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  const bareMatch = text.match(bareRegex);
  if (bareMatch?.[1]) return parseIndianNumber(bareMatch[1]);

  return null;
}

function extractBalancePaise(text: string): number | null {
  const balRegex =
    /(?:avl\.?\s*bal(?:ance)?|available\s+bal(?:ance)?|clear\s+bal(?:ance)?|bal(?:ance)?|avl\.?\s*limit)[^0-9]{0,14}(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  const match = text.match(balRegex);
  if (!match?.[1]) return null;
  return parseIndianNumber(match[1]);
}

function extractReferenceNumber(text: string): string | null {
  const refRegex =
    /(?:ref(?:no|erence)?\.?|utr|upi\s*ref|txn\s*(?:id|no)|rrn)\s*[:#-]?\s*([A-Za-z0-9]{6,24})/i;
  const match = text.match(refRegex);
  return match?.[1] ? match[1].trim() : null;
}

/**
 * Extracts a date embedded in Indian bank SMS text (e.g. `01Dec26`, `01-12-26`,
 * `01/12/2026`, `2026-12-01`) as local noon epoch ms, or null if none found.
 */
export function extractSmsDateMs(text: string): number | null {
  // 1. DDMonYY or DD-Mon-YYYY (e.g., 01Dec26, 30-Nov-2026, 5 Nov 26)
  const monMatch = text.match(/\b(\d{1,2})[\s/-]?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[\s/-]?(\d{2,4})\b/i);
  if (monMatch) {
    const day = Number(monMatch[1]);
    const month = MONTHS_SHORT[monMatch[2].toLowerCase()];
    const rawYear = Number(monMatch[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (month !== undefined && day >= 1 && day <= 31 && year >= 2000 && year <= 2100) {
      const d = new Date(year, month, day, 12, 0, 0, 0);
      if (d.getDate() === day && d.getMonth() === month) return d.getTime();
    }
  }

  // 2. YYYY-MM-DD
  const isoMatch = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const d = new Date(year, month, day, 12, 0, 0, 0);
    if (d.getDate() === day && d.getMonth() === month) return d.getTime();
  }

  // 3. DD-MM-YY or DD/MM/YYYY
  const dmyMatch = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]) - 1;
    const rawYear = Number(dmyMatch[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (day >= 1 && day <= 31 && month >= 0 && month <= 11 && year >= 2000 && year <= 2100) {
      const d = new Date(year, month, day, 12, 0, 0, 0);
      if (d.getDate() === day && d.getMonth() === month) return d.getTime();
    }
  }

  return null;
}

function extractMerchant(text: string): string | null {
  const patterns = [
    /(?:trf\s+to|transfer\s+to|paid\s+to|sent\s+to|to\s+vpa|info\s*:\s*(?:upi\/[^/]+\/)?)\s*([A-Za-z0-9 &*._/@-]{2,48}?)(?:\s+(?:ref|utr|on|avl|if|via|not|\.)|$)/i,
    /\bto\s+([A-Za-z0-9 &*._/@-]{2,44}?)(?:\s+(?:on|ref|utr|avl|if|via|\.)|$)/i,
    /\bat\s+([A-Za-z0-9 &*._/-]{2,48}?)(?:\s+(?:on|ref|utr|avl|if|\.)|$)/i,
    /\bby\s+([A-Za-z0-9 &*._/-]{2,48}?)(?:\s+(?:on|ref|utr|avl|if|\.)|$)/i,
    /\bfrom\s+(?!hdfc|sbi|icici|axis|kotak|your|a\/c|acct)([A-Za-z0-9 &*._/-]{2,44}?)(?:\s+(?:on|ref|utr|avl|if|\.)|$)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]) {
      const cleaned = m[1].replace(/\s+/g, ' ').replace(/[.,;:-]+$/, '').trim();
      if (
        cleaned.length >= 2 &&
        !/^(rs|inr|upi|ac|a\/c|acct|account|your|bank|card|date|no)$/i.test(cleaned)
      ) {
        return cleaned;
      }
    }
  }
  return null;
}

export function matchRuleForMerchant(merchant: string, rules: readonly Rule[]): Rule | null {
  const sorted = [...rules].sort((a, b) => b.priority - a.priority || b.createdAt - a.createdAt);
  const clean = merchant.trim().toLowerCase();
  for (const rule of sorted) {
    const pattern = rule.pattern.trim().toLowerCase();
    if (!pattern) continue;
    if (rule.matchType === 'exact' && clean === pattern) return rule;
    if (rule.matchType === 'contains' && clean.includes(pattern)) return rule;
    if (rule.matchType === 'regex') {
      try {
        if (new RegExp(rule.pattern, 'i').test(merchant)) return rule;
      } catch {
        // Ignore malformed user regex.
      }
    }
  }
  return null;
}

export function parseBankSms(
  rawMessage: string,
  rules: readonly Rule[] = [],
  senderAddress = ''
): ParsedSmsResult {
  const text = rawMessage.trim();
  if (!text) {
    return {
      parsed: false,
      amountPaise: null,
      type: null,
      merchant: null,
      balanceAfterPaise: null,
      bankId: null,
      matchedRuleId: null,
      matchedGroupId: null,
      referenceNumber: null,
      extractedDateMs: null,
      reason: 'Paste a bank SMS message to parse.',
    };
  }

  if (/\b(otp|one time password|verification code|cvv|mpin|login code)\b/i.test(text)) {
    return {
      parsed: false,
      amountPaise: null,
      type: null,
      merchant: null,
      balanceAfterPaise: null,
      bankId: detectBank(text, senderAddress),
      matchedRuleId: null,
      matchedGroupId: null,
      referenceNumber: null,
      extractedDateMs: null,
      reason: 'Ignored: looks like an OTP or verification message.',
    };
  }

  if (/\b(failed|declined|unsuccessful|rejected|could not be processed|insufficient funds)\b/i.test(text)) {
    return {
      parsed: false,
      amountPaise: null,
      type: null,
      merchant: null,
      balanceAfterPaise: null,
      bankId: detectBank(text, senderAddress),
      matchedRuleId: null,
      matchedGroupId: null,
      referenceNumber: null,
      extractedDateMs: null,
      reason: 'Ignored: declined or failed transaction alert.',
    };
  }

  if (/\b(minimum\s+due|total\s+due|bill\s+is\s+due|statement\s+generated|pre-?approved\s+loan|apply\s+now)\b/i.test(text)) {
    return {
      parsed: false,
      amountPaise: null,
      type: null,
      merchant: null,
      balanceAfterPaise: null,
      bankId: detectBank(text, senderAddress),
      matchedRuleId: null,
      matchedGroupId: null,
      referenceNumber: null,
      extractedDateMs: null,
      reason: 'Ignored: reminder or promotional offer message.',
    };
  }

  const amountPaise = extractAmountPaise(text);
  const type = detectType(text);
  const merchant = extractMerchant(text);
  const balanceAfterPaise = extractBalancePaise(text);
  const bankId = detectBank(text, senderAddress);
  const referenceNumber = extractReferenceNumber(text);
  const extractedDateMs = extractSmsDateMs(text);

  if (!amountPaise || !type) {
    return {
      parsed: false,
      amountPaise,
      type,
      merchant,
      balanceAfterPaise,
      bankId,
      matchedRuleId: null,
      matchedGroupId: null,
      referenceNumber,
      extractedDateMs,
      reason: !amountPaise
        ? 'Could not detect an INR amount (e.g. Rs. 450 or INR 1,200).'
        : 'Could not determine whether this message is a debit or credit.',
    };
  }

  const resolvedMerchant = merchant ?? (type === 'credit' ? 'Bank Credit' : 'Bank Spend');
  const rule = matchRuleForMerchant(resolvedMerchant, rules);

  return {
    parsed: true,
    amountPaise,
    type,
    merchant: resolvedMerchant,
    balanceAfterPaise,
    bankId,
    matchedRuleId: rule?.id ?? null,
    matchedGroupId: rule?.groupId ?? null,
    referenceNumber,
    extractedDateMs,
  };
}
