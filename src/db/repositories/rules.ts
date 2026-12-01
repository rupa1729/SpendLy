/**
 * Rule Repository for SpendLy.
 * Handles merchant/keyword auto-tagging rules.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import {
  generateId,
  type NewRule,
  type RepositoryWriteResult,
  type Rule,
  type RuleMatchType,
} from '../types';

interface RawRuleRow {
  id: string;
  pattern: string;
  group_id: string;
  match_type: string;
  priority: number;
  created_at: number;
}

function mapRowToRule(row: RawRuleRow): Rule {
  return {
    id: row.id,
    pattern: row.pattern,
    groupId: row.group_id,
    matchType: row.match_type as RuleMatchType,
    priority: row.priority,
    createdAt: row.created_at,
  };
}

export class RuleRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async getAll(): Promise<Rule[]> {
    const rows = await this.db.getAllAsync<RawRuleRow>(
      'SELECT * FROM rules ORDER BY priority DESC, created_at DESC'
    );
    return rows.map(mapRowToRule);
  }

  async getById(id: string): Promise<Rule | null> {
    const row = await this.db.getFirstAsync<RawRuleRow>(
      'SELECT * FROM rules WHERE id = ?',
      [id]
    );
    return row ? mapRowToRule(row) : null;
  }

  async getByGroupId(groupId: string): Promise<Rule[]> {
    const rows = await this.db.getAllAsync<RawRuleRow>(
      'SELECT * FROM rules WHERE group_id = ? ORDER BY priority DESC',
      [groupId]
    );
    return rows.map(mapRowToRule);
  }

  async create(input: NewRule): Promise<RepositoryWriteResult<Rule>> {
    const id = input.id ?? generateId();
    const createdAt = input.createdAt ?? Date.now();
    const priority = input.priority ?? 0;

    await this.db.runAsync(
      `INSERT INTO rules (id, pattern, group_id, match_type, priority, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, input.pattern, input.groupId, input.matchType, priority, createdAt]
    );

    const created: Rule = {
      id,
      pattern: input.pattern,
      groupId: input.groupId,
      matchType: input.matchType,
      priority,
      createdAt,
    };

    return {
      data: created,
      invalidation: {
        entity: 'rule',
        action: 'insert',
        affectedIds: [id],
        groupId: input.groupId,
      },
    };
  }

  async update(
    id: string,
    updates: Partial<Pick<Rule, 'pattern' | 'groupId' | 'matchType' | 'priority'>>
  ): Promise<RepositoryWriteResult<Rule>> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new Error(`Rule with id "${id}" not found.`);
    }

    const pattern = updates.pattern ?? existing.pattern;
    const groupId = updates.groupId ?? existing.groupId;
    const matchType = updates.matchType ?? existing.matchType;
    const priority = updates.priority !== undefined ? updates.priority : existing.priority;

    await this.db.runAsync(
      'UPDATE rules SET pattern = ?, group_id = ?, match_type = ?, priority = ? WHERE id = ?',
      [pattern, groupId, matchType, priority, id]
    );

    const updated: Rule = {
      ...existing,
      pattern,
      groupId,
      matchType,
      priority,
    };

    return {
      data: updated,
      invalidation: {
        entity: 'rule',
        action: 'update',
        affectedIds: [id],
        groupId,
      },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string; groupId: string }>> {
    const existing = await this.getById(id);
    await this.db.runAsync('DELETE FROM rules WHERE id = ?', [id]);

    return {
      data: { id, groupId: existing?.groupId ?? '' },
      invalidation: {
        entity: 'rule',
        action: 'delete',
        affectedIds: [id],
        groupId: existing?.groupId ?? null,
      },
    };
  }

  /**
   * Matches a merchant or description text against all rules in priority order.
   * Returns matching rule or null.
   */
  async findMatchingRule(merchantText: string): Promise<Rule | null> {
    const rules = await this.getAll();
    const cleanMerchant = merchantText.trim().toLowerCase();

    for (const rule of rules) {
      const cleanPattern = rule.pattern.trim().toLowerCase();
      if (rule.matchType === 'exact') {
        if (cleanMerchant === cleanPattern) {
          return rule;
        }
      } else if (rule.matchType === 'contains') {
        if (cleanMerchant.includes(cleanPattern)) {
          return rule;
        }
      } else if (rule.matchType === 'regex') {
        try {
          const re = new RegExp(rule.pattern, 'i');
          if (re.test(merchantText)) {
            return rule;
          }
        } catch {
          // Ignore invalid regex patterns
        }
      }
    }

    return null;
  }
}
