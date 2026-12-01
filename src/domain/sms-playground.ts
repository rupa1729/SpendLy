/**
 * Pure bank SMS message parser for the Message Playground & bank profile preview.
 * Handles common Indian bank SMS formats (SBI, Axis, HDFC, ICICI, UPI alerts) without
 * any native or React dependencies. Amounts are returned in integer paise.
 */

import type { Rule, TransactionType } from '@/db/types';
import { rupeesToPaise } from '@/db/types';

export interface ParsedSmsResult {
  parsed: boolean;
  amountPaise: number | null;
  type: TransactionType | null;
  merchant: string | null;
  balanceAfterPaise: number | null;
  bankId: string | null;
  matchedRuleId: string | null;
  matchedGroupId: string | null;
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
];

function parseIndianNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return rupeesToPaise(num);
}

function detectBank(text: string): string | null {
  const lower = text.toLowerCase();
  if (/\bsbi\b|state bank/i.test(lower)) return 'sbi';
  if (/\baxis\b/i.test(lower)) return 'axis';
  return null;
}

function detectType(text: string): TransactionType | null {
  const lower = text.toLowerCase();
  if (/\b(credited|received|deposited|refund)\b/.test(lower)) return 'credit';
  if (/\b(debited|spent|paid|withdrawn|purchase|sent|trf to)\b/.test(lower)) return 'debit';
  return null;
}

function extractAmountPaise(text: string): number | null {
  const amountRegex = /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  const match = text.match(amountRegex);
  if (!match?.[1]) return null;
  return parseIndianNumber(match[1]);
}

function extractBalancePaise(text: string): number | null {
  const balRegex =
    /(?:avl\.?\s*bal(?:ance)?|bal(?:ance)?|avl\.?\s*limit)[^0-9]{0,12}(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  const match = text.match(balRegex);
  if (!match?.[1]) return null;
  return parseIndianNumber(match[1]);
}

function extractMerchant(text: string): string | null {
  const patterns = [
    /(?:trf\s+to|transfer\s+to|paid\s+to|sent\s+to|to\s+vpa)\s+([A-Za-z0-9 &*._/-]{2,48}?)(?:\s+(?:ref|on|avl|if|via|\.)|$)/i,
    /\bat\s+([A-Za-z0-9 &*._/-]{2,48}?)(?:\s+(?:on|ref|avl|if|\.)|$)/i,
    /\bby\s+([A-Za-z0-9 &*._/-]{2,48}?)(?:\s+(?:on|ref|avl|if|\.)|$)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]) {
      const cleaned = m[1].replace(/\s+/g, ' ').trim();
      if (cleaned.length >= 2 && !/^(rs|inr|upi|ac|a\/c)/i.test(cleaned)) {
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

export function parseBankSms(rawMessage: string, rules: readonly Rule[] = []): ParsedSmsResult {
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
      reason: 'Paste a bank SMS message to parse.',
    };
  }

  if (/\b(otp|one time password|verification code)\b/i.test(text)) {
    return {
      parsed: false,
      amountPaise: null,
      type: null,
      merchant: null,
      balanceAfterPaise: null,
      bankId: detectBank(text),
      matchedRuleId: null,
      matchedGroupId: null,
      reason: 'Ignored: looks like an OTP or verification message.',
    };
  }

  const amountPaise = extractAmountPaise(text);
  const type = detectType(text);
  const merchant = extractMerchant(text);
  const balanceAfterPaise = extractBalancePaise(text);
  const bankId = detectBank(text);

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
  };
}
