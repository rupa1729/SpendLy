import type { Rule } from '@/db/types';
import { rupeesToPaise } from '@/db/types';
import {
  findBankPreset,
  matchesBankSms,
  normalizeSmsSender,
} from '@/domain/bank-catalog';
import {
  computeSmsRawHash,
  generateSampleBankSmsForSync,
  parseIsoDateStartOfDay,
  scrapeBankMessages,
  splitBulkSmsText,
  type RawSmsMessage,
} from '@/domain/sms-scraper';

const RULES: Rule[] = [
  {
    id: 'r-swiggy',
    pattern: 'swiggy',
    groupId: 'g-food',
    matchType: 'contains',
    priority: 10,
    createdAt: 1,
  },
  {
    id: 'r-amazon',
    pattern: 'amazon',
    groupId: 'g-shopping',
    matchType: 'contains',
    priority: 10,
    createdAt: 1,
  },
  {
    id: 'r-rent',
    pattern: 'nobroker',
    groupId: 'g-rent',
    matchType: 'contains',
    priority: 10,
    createdAt: 1,
  },
];

describe('bank-catalog sender matching', () => {
  it('strips TRAI DLT operator prefixes and service suffixes', () => {
    expect(normalizeSmsSender('JD-HDFCBK-S')).toBe('HDFCBK');
    expect(normalizeSmsSender('AX-SBIINB-T')).toBe('SBIINB');
    expect(normalizeSmsSender('VM-ICICIB')).toBe('ICICIB');
    expect(normalizeSmsSender('AD-AXISBK')).toBe('AXISBK');
  });

  it('matches SMS by DLT sender or body keywords without cross-matching other banks', () => {
    const hdfc = findBankPreset('hdfc')!;
    const sbi = findBankPreset('sbi')!;

    expect(
      matchesBankSms(hdfc, 'JD-HDFCBK-S', 'Sent Rs.500.00 from A/C *1234 to ZOMATO')
    ).toBe(true);
    expect(
      matchesBankSms(sbi, 'JD-HDFCBK-S', 'Sent Rs.500.00 from HDFC Bank A/C *1234 to ZOMATO')
    ).toBe(false);
    expect(
      matchesBankSms(sbi, 'AX-SBIINB', 'Dear UPI user debited by Rs.200.00 trf to CAFE')
    ).toBe(true);
  });
});

describe('sms-scraper pipeline', () => {
  const sinceMs = parseIsoDateStartOfDay('2026-11-01')!;
  const oneDay = 24 * 60 * 60 * 1000;

  it('parses YYYY-MM-DD strictly and rejects invalid calendar dates', () => {
    expect(parseIsoDateStartOfDay('2026-11-01')).not.toBeNull();
    expect(parseIsoDateStartOfDay('2026-02-30')).toBeNull();
    expect(parseIsoDateStartOfDay('01-11-2026')).toBeNull();
  });

  it('filters by salary date and bank, skips OTP/declines/other banks, deduplicates, and computes salary + opening balance', () => {
    const hdfc = findBankPreset('hdfc')!;
    const messages: RawSmsMessage[] = [
      // Before salary start date -> skippedBeforeDate
      {
        id: '1',
        address: 'JD-HDFCBK-S',
        date: sinceMs - oneDay,
        body: 'Sent Rs.1,500.00 From HDFC Bank A/C *4912 To OLD SPEND Ref 1000001. Avl Bal Rs.20,000.00',
      },
      // Different bank -> skippedOtherBank
      {
        id: '2',
        address: 'AX-SBIINB-S',
        date: sinceMs + oneDay,
        body: 'Dear UPI user A/C X4821 debited by Rs.500.00 trf to SWIGGY Refno 2000001. -SBI',
      },
      // OTP -> skippedNonTransaction
      {
        id: '3',
        address: 'JD-HDFCBK-S',
        date: sinceMs + oneDay,
        body: '991234 is your OTP for HDFC Bank transaction. Do not share.',
      },
      // Failed transaction -> skippedNonTransaction
      {
        id: '4',
        address: 'JD-HDFCBK-S',
        date: sinceMs + oneDay,
        body: 'Your HDFC Bank card transaction of Rs.999.00 at AMAZON was declined due to insufficient funds.',
      },
      // Salary credit on start date (opening balance should be 1,35,000 - 1,15,000 = 20,000)
      {
        id: '5',
        address: 'JD-HDFCBK-S',
        date: sinceMs + 3600_000,
        body: 'Your HDFC Bank A/C *4912 is credited by Rs.1,15,000.00 on 01Nov26 by ACME PAYROLL SALARY Ref 77001122. Avl Bal Rs.1,35,000.00',
      },
      // Debit matched by rule (Swiggy -> g-food)
      {
        id: '6',
        address: 'JD-HDFCBK-S',
        date: sinceMs + 2 * oneDay,
        body: 'Sent Rs.850.00 From HDFC Bank A/C *4912 To SWIGGY INSTAMART On 03/11/26 Ref 77001133. Avl Bal Rs.1,34,150.00',
      },
      // Exact duplicate delivery of #6 with same Ref -> duplicatesInBatch
      {
        id: '7',
        address: 'JD-HDFCBK-S',
        date: sinceMs + 2 * oneDay + 5000,
        body: 'Sent Rs.850.00 From HDFC Bank A/C *4912 To SWIGGY INSTAMART On 03/11/26 Ref 77001133. Avl Bal Rs.1,34,150.00',
      },
    ];

    const res = scrapeBankMessages({
      messages,
      bank: hdfc,
      sinceTimestamp: sinceMs,
      cycleId: 'cycle-live-1',
      rules: RULES,
      salaryGroupId: 'g-salary',
    });

    expect(res.stats.scanned).toBe(7);
    expect(res.stats.skippedBeforeDate).toBe(1);
    expect(res.stats.skippedOtherBank).toBe(1);
    expect(res.stats.skippedNonTransaction).toBe(2);
    expect(res.stats.duplicatesInBatch).toBe(1);
    expect(res.stats.parsed).toBe(2);

    expect(res.detectedSalaryPaise).toBe(rupeesToPaise(115000));
    expect(res.estimatedOpeningBalancePaise).toBe(rupeesToPaise(20000));
    expect(res.latestBalanceAfterPaise).toBe(rupeesToPaise(134150));

    expect(res.transactions[0].groupId).toBe('g-salary');
    expect(res.transactions[0].type).toBe('credit');
    expect(res.transactions[1].groupId).toBe('g-food');
    expect(res.transactions[1].merchant).toContain('SWIGGY');
    expect(res.transactions[1].amount).toBe(rupeesToPaise(850));
  });

  it('produces identical deterministic rawHash across repeated sync runs', () => {
    const msg: RawSmsMessage = {
      address: 'VM-ICICIB',
      date: sinceMs + 10_000,
      body: 'ICICI Bank Acct XX112 debited for Rs 1,299.00 on 02-Nov-26; AMAZON SELLER credited. UPI:630112233445.',
    };
    const h1 = computeSmsRawHash('icici', msg, {
      parsed: true,
      amountPaise: 129900,
      type: 'debit',
      merchant: 'AMAZON SELLER',
      balanceAfterPaise: null,
      bankId: 'icici',
      matchedRuleId: null,
      matchedGroupId: null,
      referenceNumber: '630112233445',
    });
    const h2 = computeSmsRawHash('icici', { ...msg, date: msg.date + 45_000 }, {
      parsed: true,
      amountPaise: 129900,
      type: 'debit',
      merchant: 'AMAZON SELLER',
      balanceAfterPaise: null,
      bankId: 'icici',
      matchedRuleId: null,
      matchedGroupId: null,
      referenceNumber: '630112233445',
    });
    expect(h1).toBe(h2);
  });

  it('splits pasted multi-SMS blocks and extracts dates from each SMS', () => {
    const raw = `
[JD-HDFCBK] Your HDFC Bank A/C *4912 is credited by Rs.95,000.00 on 01Nov26 by TECHCORP SALARY Ref 88001122. Avl Bal Rs.1,10,000.00

Sent Rs.640.00 From HDFC Bank A/C *4912 To SWIGGY FOOD On 05/11/26 Ref 88001123. Avl Bal Rs.1,09,360.00
`;
    const list = splitBulkSmsText(raw, 'HDFCBK', sinceMs);
    expect(list).toHaveLength(2);
    expect(list[0].address).toBe('JD-HDFCBK');
    expect(list[1].address).toBe('HDFCBK');
    expect(list[0].date).toBeGreaterThanOrEqual(sinceMs);
    expect(list[1].date).toBeGreaterThan(list[0].date);
  });

  it('generates bank-specific sample SMS that scrape cleanly and skip pre-date & OTP entries', () => {
    const kotak = findBankPreset('kotak')!;
    const nowMs = sinceMs + 15 * oneDay;
    const samples = generateSampleBankSmsForSync(kotak, sinceMs, nowMs);
    const res = scrapeBankMessages({
      messages: samples,
      bank: kotak,
      sinceTimestamp: sinceMs,
      cycleId: 'cycle-kotak',
      rules: RULES,
      salaryGroupId: 'g-salary',
    });

    expect(res.stats.skippedBeforeDate).toBe(1);
    expect(res.stats.skippedNonTransaction).toBe(1);
    expect(res.stats.parsed).toBe(7);
    expect(res.detectedSalaryPaise).toBe(rupeesToPaise(118000));
    expect(res.estimatedOpeningBalancePaise).toBe(rupeesToPaise(31500));
  });
});
