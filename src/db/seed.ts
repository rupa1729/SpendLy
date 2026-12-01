/**
 * Seed data for SpendLy SQLite database:
 * - Default groups matching GroupColors in theme.ts
 * - Initial bank profiles (SBI, Axis)
 * - Starter keyword auto-tagging rules
 * - Default settings
 * - Optional demo data for UI development & testing
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { GroupColors } from '@/constants/theme';

import { BankRepository } from './repositories/banks';
import { CycleSummaryRepository } from './repositories/cycle-summaries';
import { CycleRepository } from './repositories/cycles';
import { GoalRepository } from './repositories/goals';
import { GroupRepository } from './repositories/groups';
import { RuleRepository } from './repositories/rules';
import { SettingRepository } from './repositories/settings';
import { TransactionRepository } from './repositories/transactions';
import { rupeesToPaise } from './types';

export const DEFAULT_GROUPS = [
  { name: 'Food', color: GroupColors.Food, icon: 'utensils' },
  { name: 'Travel', color: GroupColors.Travel, icon: 'car' },
  { name: 'Bills', color: GroupColors.Bills, icon: 'file-text' },
  { name: 'Shopping', color: GroupColors.Shopping, icon: 'shopping-bag' },
  { name: 'Health', color: GroupColors.Health, icon: 'heart' },
  { name: 'Entertainment', color: GroupColors.Entertainment, icon: 'film' },
  { name: 'Rent', color: GroupColors.Rent, icon: 'home' },
  { name: 'Salary', color: GroupColors.Salary, icon: 'briefcase' },
  { name: 'Other', color: GroupColors.Other, icon: 'tag' },
] as const;

export const DEFAULT_BANKS = [
  {
    id: 'sbi',
    name: 'State Bank of India',
    enabled: true,
    senderIds: ['SBIINB', 'SBIPSG', 'ATMSBI', 'SBISMS', 'CBSSBI', 'SBIPAY'],
    appPackages: ['com.sbi.upi', 'com.sbi.lotusintouch'],
  },
  {
    id: 'axis',
    name: 'Axis Bank',
    enabled: false,
    senderIds: ['AXISBK', 'AxisBk', 'AXISBNK', 'AXIS', 'AxisPG'],
    appPackages: ['com.axis.mobile'],
  },
] as const;

export const STARTER_RULES = [
  { pattern: 'swiggy', groupName: 'Food', matchType: 'contains' as const, priority: 10 },
  { pattern: 'zomato', groupName: 'Food', matchType: 'contains' as const, priority: 10 },
  { pattern: 'starbucks', groupName: 'Food', matchType: 'contains' as const, priority: 10 },
  { pattern: 'blinkit', groupName: 'Food', matchType: 'contains' as const, priority: 10 },
  { pattern: 'zepto', groupName: 'Food', matchType: 'contains' as const, priority: 10 },
  { pattern: 'uber', groupName: 'Travel', matchType: 'contains' as const, priority: 10 },
  { pattern: 'ola', groupName: 'Travel', matchType: 'contains' as const, priority: 10 },
  { pattern: 'rapido', groupName: 'Travel', matchType: 'contains' as const, priority: 10 },
  { pattern: 'irctc', groupName: 'Travel', matchType: 'contains' as const, priority: 10 },
  { pattern: 'petrol', groupName: 'Travel', matchType: 'contains' as const, priority: 10 },
  { pattern: 'fuel', groupName: 'Travel', matchType: 'contains' as const, priority: 10 },
  { pattern: 'bescom', groupName: 'Bills', matchType: 'contains' as const, priority: 10 },
  { pattern: 'electricity', groupName: 'Bills', matchType: 'contains' as const, priority: 10 },
  { pattern: 'airtel', groupName: 'Bills', matchType: 'contains' as const, priority: 10 },
  { pattern: 'jio', groupName: 'Bills', matchType: 'contains' as const, priority: 10 },
  { pattern: 'wifi', groupName: 'Bills', matchType: 'contains' as const, priority: 10 },
  { pattern: 'amazon', groupName: 'Shopping', matchType: 'contains' as const, priority: 10 },
  { pattern: 'flipkart', groupName: 'Shopping', matchType: 'contains' as const, priority: 10 },
  { pattern: 'myntra', groupName: 'Shopping', matchType: 'contains' as const, priority: 10 },
  { pattern: 'zara', groupName: 'Shopping', matchType: 'contains' as const, priority: 10 },
  { pattern: 'apollo', groupName: 'Health', matchType: 'contains' as const, priority: 10 },
  { pattern: 'pharmeasy', groupName: 'Health', matchType: 'contains' as const, priority: 10 },
  { pattern: '1mg', groupName: 'Health', matchType: 'contains' as const, priority: 10 },
  { pattern: 'hospital', groupName: 'Health', matchType: 'contains' as const, priority: 10 },
  { pattern: 'netflix', groupName: 'Entertainment', matchType: 'contains' as const, priority: 10 },
  { pattern: 'spotify', groupName: 'Entertainment', matchType: 'contains' as const, priority: 10 },
  { pattern: 'bookmyshow', groupName: 'Entertainment', matchType: 'contains' as const, priority: 10 },
  { pattern: 'pvr', groupName: 'Entertainment', matchType: 'contains' as const, priority: 10 },
  { pattern: 'rent', groupName: 'Rent', matchType: 'contains' as const, priority: 10 },
  { pattern: 'nobroker', groupName: 'Rent', matchType: 'contains' as const, priority: 10 },
  { pattern: 'salary', groupName: 'Salary', matchType: 'contains' as const, priority: 10 },
  { pattern: 'payroll', groupName: 'Salary', matchType: 'contains' as const, priority: 10 },
] as const;

/**
 * Seeds default groups, banks, settings, and starter rules if not already present.
 * Idempotent.
 */
export async function seedDefaults(db: SQLiteDatabase): Promise<void> {
  const groupRepo = new GroupRepository(db);
  const bankRepo = new BankRepository(db);
  const ruleRepo = new RuleRepository(db);
  const settingRepo = new SettingRepository(db);

  // 1. Seed Groups
  const groupMap = new Map<string, string>(); // name -> id
  const existingGroups = await groupRepo.getAll();
  for (const g of existingGroups) {
    groupMap.set(g.name.toLowerCase(), g.id);
  }

  for (const item of DEFAULT_GROUPS) {
    if (!groupMap.has(item.name.toLowerCase())) {
      const res = await groupRepo.create({
        name: item.name,
        color: item.color,
        icon: item.icon,
        isDefault: true,
      });
      groupMap.set(item.name.toLowerCase(), res.data.id);
    }
  }

  // 2. Seed Banks
  for (const bank of DEFAULT_BANKS) {
    const existing = await bankRepo.getById(bank.id);
    if (!existing) {
      await bankRepo.upsert({
        id: bank.id,
        name: bank.name,
        enabled: bank.enabled,
        senderIds: [...bank.senderIds],
        appPackages: [...bank.appPackages],
        updatedAt: Date.now(),
      });
    }
  }

  // 3. Seed Starter Rules
  const existingRules = await ruleRepo.getAll();
  const rulePatterns = new Set(existingRules.map((r) => r.pattern.toLowerCase()));

  for (const rule of STARTER_RULES) {
    if (!rulePatterns.has(rule.pattern.toLowerCase())) {
      const groupId = groupMap.get(rule.groupName.toLowerCase());
      if (groupId) {
        await ruleRepo.create({
          pattern: rule.pattern,
          groupId,
          matchType: rule.matchType,
          priority: rule.priority,
        });
      }
    }
  }

  // 4. Seed Default Settings
  const existingSettings = await settingRepo.getAll();
  if (!existingSettings.nudge_threshold) {
    await settingRepo.set('nudge_threshold', rupeesToPaise(5000));
  }
  if (!existingSettings.nudges_enabled) {
    await settingRepo.set('nudges_enabled', true);
  }
  if (!existingSettings.sync_interval_hours) {
    await settingRepo.set('sync_interval_hours', 6);
  }
}

/**
 * Seeds demo data (active cycle, past cycle summary, goals, realistic transactions)
 * for testing and UI building.
 */
export async function seedDemoData(db: SQLiteDatabase): Promise<void> {
  await seedDefaults(db);

  const cycleRepo = new CycleRepository(db);
  const cycleSummaryRepo = new CycleSummaryRepository(db);
  const txnRepo = new TransactionRepository(db);
  const goalRepo = new GoalRepository(db);
  const groupRepo = new GroupRepository(db);

  const groups = await groupRepo.getAll();
  const groupByName = new Map(groups.map((g) => [g.name, g.id]));

  const now = Date.now();
  const oneDay = 24 * 60 * 60 * 1000;
  const currentCycleStart = now - 14 * oneDay; // 14 days ago
  const prevCycleStart = now - 44 * oneDay; // 44 days ago
  const prevCycleEnd = currentCycleStart - 1000;

  // 1. Check or create active cycle
  let activeCycle = await cycleRepo.getActive();
  if (!activeCycle) {
    const cycleRes = await cycleRepo.create({
      id: 'demo-cycle-current',
      startDate: currentCycleStart,
      endDate: null,
      salaryAmount: rupeesToPaise(125000), // ₹1,25,000
      openingBalance: rupeesToPaise(42500), // ₹42,500
      status: 'active',
    });
    activeCycle = cycleRes.data;
  }

  // 2. Check or create previous closed cycle summaries (3 months for MoM trends).
  const foodId = groupByName.get('Food') ?? 'food';
  const travelId = groupByName.get('Travel') ?? 'travel';
  const rentId = groupByName.get('Rent') ?? 'rent';
  const billsId = groupByName.get('Bills') ?? 'bills';
  const shoppingId = groupByName.get('Shopping') ?? 'shopping';
  const healthId = groupByName.get('Health') ?? 'health';
  const entertainmentId = groupByName.get('Entertainment') ?? 'entertainment';

  const historicalCycles = [
    {
      id: 'demo-cycle-prev',
      summaryId: 'demo-summary-prev',
      startDate: prevCycleStart,
      endDate: prevCycleEnd,
      salary: 125000,
      opening: 28000,
      income: 125000,
      expenses: 78500,
      savings: 46500,
      closing: 74500,
      count: 42,
      totals: {
        [rentId]: rupeesToPaise(28000),
        [foodId]: rupeesToPaise(18500),
        [shoppingId]: rupeesToPaise(12000),
        [billsId]: rupeesToPaise(8500),
        [travelId]: rupeesToPaise(5500),
        [entertainmentId]: rupeesToPaise(4000),
        [healthId]: rupeesToPaise(2000),
      },
    },
    {
      id: 'demo-cycle-prev-2',
      summaryId: 'demo-summary-prev-2',
      startDate: now - 74 * oneDay,
      endDate: prevCycleStart - 1000,
      salary: 125000,
      opening: 19500,
      income: 125000,
      expenses: 84200,
      savings: 40800,
      closing: 60300,
      count: 47,
      totals: {
        [rentId]: rupeesToPaise(28000),
        [foodId]: rupeesToPaise(21400),
        [shoppingId]: rupeesToPaise(14800),
        [billsId]: rupeesToPaise(7900),
        [travelId]: rupeesToPaise(6200),
        [entertainmentId]: rupeesToPaise(3800),
        [healthId]: rupeesToPaise(2100),
      },
    },
    {
      id: 'demo-cycle-prev-3',
      summaryId: 'demo-summary-prev-3',
      startDate: now - 105 * oneDay,
      endDate: now - 74 * oneDay - 1000,
      salary: 120000,
      opening: 14000,
      income: 120000,
      expenses: 71800,
      savings: 48200,
      closing: 62200,
      count: 38,
      totals: {
        [rentId]: rupeesToPaise(28000),
        [foodId]: rupeesToPaise(16200),
        [shoppingId]: rupeesToPaise(9500),
        [billsId]: rupeesToPaise(7600),
        [travelId]: rupeesToPaise(4800),
        [entertainmentId]: rupeesToPaise(3200),
        [healthId]: rupeesToPaise(2500),
      },
    },
  ];

  for (const h of historicalCycles) {
    const existingSummary = await cycleSummaryRepo.getByCycleId(h.id);
    if (!existingSummary) {
      if (!(await cycleRepo.getById(h.id))) {
        await cycleRepo.create({
          id: h.id,
          startDate: h.startDate,
          endDate: h.endDate,
          salaryAmount: rupeesToPaise(h.salary),
          openingBalance: rupeesToPaise(h.opening),
          status: 'closed',
        });
      }

      await cycleSummaryRepo.create({
        id: h.summaryId,
        cycleId: h.id,
        startDate: h.startDate,
        endDate: h.endDate,
        salaryAmount: rupeesToPaise(h.salary),
        openingBalance: rupeesToPaise(h.opening),
        income: rupeesToPaise(h.income),
        expenses: rupeesToPaise(h.expenses),
        savings: rupeesToPaise(h.savings),
        closingBalance: rupeesToPaise(h.closing),
        groupTotals: h.totals,
        transactionCount: h.count,
      });
    }
  }

  // 3. Seed demo goals
  const goals = await goalRepo.getAll();
  if (goals.length === 0) {
    const g1 = await goalRepo.create({
      name: 'Wayanad Monsoon Trip',
      targetAmount: rupeesToPaise(35000),
      targetDate: now + 60 * oneDay,
      savedAmount: rupeesToPaise(18000),
      color: '#0891B2',
      icon: 'map-pin',
    });

    await goalRepo.addContribution({
      goalId: g1.data.id,
      amount: rupeesToPaise(4000),
      timestamp: now - 10 * oneDay,
      cycleId: activeCycle.id,
      notes: 'Monthly set-aside transfer',
    });

    await goalRepo.create({
      name: 'Emergency Fund',
      targetAmount: rupeesToPaise(300000),
      targetDate: now + 300 * oneDay,
      savedAmount: rupeesToPaise(120000),
      color: '#059669',
      icon: 'shield',
    });

    await goalRepo.create({
      name: 'MacBook Pro Upgrade',
      targetAmount: rupeesToPaise(165000),
      targetDate: now + 180 * oneDay,
      savedAmount: rupeesToPaise(55000),
      color: '#5B3DF5',
      icon: 'laptop',
    });
  }

  // 4. Seed demo transactions in current cycle
  const existingTxns = await txnRepo.getByCycle(activeCycle.id, 10);
  if (existingTxns.length === 0) {
    const demoTxns = [
      {
        amount: rupeesToPaise(125000),
        type: 'credit' as const,
        merchant: 'INFOSYS PAYROLL / SALARY',
        groupId: groupByName.get('Salary') ?? null,
        source: 'sms' as const,
        sourceRef: 'SBI-SAL-001',
        bankId: 'sbi',
        timestamp: currentCycleStart,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-salary-1',
        balanceAfter: rupeesToPaise(167500),
        status: 'parsed' as const,
        notes: 'Monthly Salary Credit',
      },
      {
        amount: rupeesToPaise(28000),
        type: 'debit' as const,
        merchant: 'NOBROKER RENT PAY / RAJESH',
        groupId: groupByName.get('Rent') ?? null,
        source: 'sms' as const,
        sourceRef: 'SBI-TXN-002',
        bankId: 'sbi',
        timestamp: currentCycleStart + 1 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-rent-1',
        balanceAfter: rupeesToPaise(139500),
        status: 'parsed' as const,
        notes: null,
      },
      {
        amount: rupeesToPaise(3450),
        type: 'debit' as const,
        merchant: 'BESCOM ELECTRICITY BILL',
        groupId: groupByName.get('Bills') ?? null,
        source: 'sms' as const,
        sourceRef: 'SBI-TXN-003',
        bankId: 'sbi',
        timestamp: currentCycleStart + 2 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-bescom-1',
        balanceAfter: rupeesToPaise(136050),
        status: 'parsed' as const,
        notes: null,
      },
      {
        amount: rupeesToPaise(1199),
        type: 'debit' as const,
        merchant: 'AIRTEL FIBER BROADBAND',
        groupId: groupByName.get('Bills') ?? null,
        source: 'sms' as const,
        sourceRef: 'SBI-TXN-004',
        bankId: 'sbi',
        timestamp: currentCycleStart + 3 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-airtel-1',
        balanceAfter: rupeesToPaise(134851),
        status: 'parsed' as const,
        notes: null,
      },
      {
        amount: rupeesToPaise(840),
        type: 'debit' as const,
        merchant: 'SWIGGY *MEGHANA FOODS',
        groupId: groupByName.get('Food') ?? null,
        source: 'sms' as const,
        sourceRef: 'SBI-TXN-005',
        bankId: 'sbi',
        timestamp: currentCycleStart + 4 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-swiggy-1',
        balanceAfter: rupeesToPaise(134011),
        status: 'parsed' as const,
        notes: 'Biryani with friends',
      },
      {
        amount: rupeesToPaise(520),
        type: 'debit' as const,
        merchant: 'UBER TRIP BANGALORE',
        groupId: groupByName.get('Travel') ?? null,
        source: 'sms' as const,
        sourceRef: 'SBI-TXN-006',
        bankId: 'sbi',
        timestamp: currentCycleStart + 5 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-uber-1',
        balanceAfter: rupeesToPaise(133491),
        status: 'parsed' as const,
        notes: null,
      },
      {
        amount: rupeesToPaise(4299),
        type: 'debit' as const,
        merchant: 'AMAZON SELLER SERVICES',
        groupId: groupByName.get('Shopping') ?? null,
        source: 'sms' as const,
        sourceRef: 'SBI-TXN-007',
        bankId: 'sbi',
        timestamp: currentCycleStart + 6 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-amazon-1',
        balanceAfter: rupeesToPaise(129192),
        status: 'parsed' as const,
        notes: 'Noise Cancelling Headphones',
      },
      {
        amount: rupeesToPaise(1250),
        type: 'debit' as const,
        merchant: 'APOLLO PHARMACY INDIRANAGAR',
        groupId: groupByName.get('Health') ?? null,
        source: 'sms' as const,
        sourceRef: 'SBI-TXN-008',
        bankId: 'sbi',
        timestamp: currentCycleStart + 8 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-apollo-1',
        balanceAfter: rupeesToPaise(127942),
        status: 'parsed' as const,
        notes: null,
      },
      {
        amount: rupeesToPaise(950),
        type: 'debit' as const,
        merchant: 'BOOKMYSHOW *PVR FORUM',
        groupId: groupByName.get('Entertainment') ?? null,
        source: 'sms' as const,
        sourceRef: 'SBI-TXN-009',
        bankId: 'sbi',
        timestamp: currentCycleStart + 10 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-bms-1',
        balanceAfter: rupeesToPaise(126992),
        status: 'parsed' as const,
        notes: 'Movie tickets',
      },
      {
        amount: rupeesToPaise(320),
        type: 'debit' as const,
        merchant: 'CHAI POINT KORAMANGALA',
        groupId: groupByName.get('Food') ?? null,
        source: 'sms' as const,
        sourceRef: 'SBI-TXN-010',
        bankId: 'sbi',
        timestamp: currentCycleStart + 12 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-chaipoint-1',
        balanceAfter: rupeesToPaise(126672),
        status: 'parsed' as const,
        notes: null,
      },
      {
        amount: rupeesToPaise(1850),
        type: 'debit' as const,
        merchant: 'LOCAL KIRANA STORE UPI',
        groupId: null, // Untagged for quick-tag demo
        source: 'sms' as const,
        sourceRef: 'SBI-TXN-011',
        bankId: 'sbi',
        timestamp: now - 4 * 60 * 60 * 1000, // 4 hours ago
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-kirana-1',
        balanceAfter: rupeesToPaise(124822),
        status: 'parsed' as const,
        notes: null,
      },
    ];

    await txnRepo.batchInsert(demoTxns);
  }
}
