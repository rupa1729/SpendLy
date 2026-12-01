import type { Rule } from '@/db/types';
import {
  SAMPLE_BANK_MESSAGES,
  matchRuleForMerchant,
  parseBankSms,
} from '@/domain/sms-playground';

const MOCK_RULES: Rule[] = [
  {
    id: 'r-swiggy',
    pattern: 'swiggy',
    groupId: 'grp-food',
    matchType: 'contains',
    priority: 10,
    createdAt: 1000,
  },
  {
    id: 'r-amazon-exact',
    pattern: 'AMAZON PAY INDIA',
    groupId: 'grp-shopping',
    matchType: 'exact',
    priority: 20,
    createdAt: 1000,
  },
  {
    id: 'r-salary',
    pattern: 'salary',
    groupId: 'grp-salary',
    matchType: 'contains',
    priority: 15,
    createdAt: 1000,
  },
];

describe('sms-playground parser', () => {
  it('parses all built-in sample Indian bank SMS messages accurately', () => {
    const sbiDebit = parseBankSms(SAMPLE_BANK_MESSAGES[0].body, MOCK_RULES);
    expect(sbiDebit.parsed).toBe(true);
    expect(sbiDebit.type).toBe('debit');
    expect(sbiDebit.amountPaise).toBe(64500);
    expect(sbiDebit.balanceAfterPaise).toBe(12417700);
    expect(sbiDebit.bankId).toBe('sbi');
    expect(sbiDebit.merchant).toBe('SWIGGY INSTAMART');
    expect(sbiDebit.matchedGroupId).toBe('grp-food');

    const axisSpend = parseBankSms(SAMPLE_BANK_MESSAGES[1].body, MOCK_RULES);
    expect(axisSpend.parsed).toBe(true);
    expect(axisSpend.type).toBe('debit');
    expect(axisSpend.amountPaise).toBe(249900);
    expect(axisSpend.bankId).toBe('axis');
    expect(axisSpend.merchant).toBe('AMAZON PAY INDIA');
    expect(axisSpend.matchedGroupId).toBe('grp-shopping');

    const salaryCredit = parseBankSms(SAMPLE_BANK_MESSAGES[2].body, MOCK_RULES);
    expect(salaryCredit.parsed).toBe(true);
    expect(salaryCredit.type).toBe('credit');
    expect(salaryCredit.amountPaise).toBe(12500000);
    expect(salaryCredit.balanceAfterPaise).toBe(16750000);
    expect(salaryCredit.matchedGroupId).toBe('grp-salary');
  });

  it('rejects OTP and verification messages safely', () => {
    const otp = parseBankSms(
      'Your OTP for Rs. 5,000 transaction is 482910. Do not share this One Time Password. -SBI',
      MOCK_RULES
    );
    expect(otp.parsed).toBe(false);
    expect(otp.reason).toMatch(/OTP/i);
  });

  it('returns helpful error reasons for empty or incomplete text', () => {
    expect(parseBankSms('   ').parsed).toBe(false);
    const noType = parseBankSms('Your A/C balance is Rs. 12,000.00');
    expect(noType.parsed).toBe(false);
    expect(noType.reason).toMatch(/debit or credit/i);
  });

  it('matches rules by priority and supports exact, contains, and regex matching', () => {
    const regexRule: Rule = {
      id: 'r-uber',
      pattern: '^uber\\s+(india|trip)',
      groupId: 'grp-travel',
      matchType: 'regex',
      priority: 5,
      createdAt: 1000,
    };
    const matched = matchRuleForMerchant('Uber India Systems', [...MOCK_RULES, regexRule]);
    expect(matched?.groupId).toBe('grp-travel');
  });
});
