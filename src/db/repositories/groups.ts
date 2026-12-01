/**
 * Group Repository for SpendLy.
 * Handles spending categories/tags (Food, Travel, Bills, etc.).
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import {
  generateId,
  type Group,
  type NewGroup,
  type RepositoryWriteResult,
} from '../types';

interface RawGroupRow {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  is_default: number;
  created_at: number;
}

function mapRowToGroup(row: RawGroupRow): Group {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    icon: row.icon,
    isDefault: row.is_default === 1,
    createdAt: row.created_at,
  };
}

export class GroupRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async getAll(): Promise<Group[]> {
    const rows = await this.db.getAllAsync<RawGroupRow>(
      'SELECT * FROM groups ORDER BY is_default DESC, name ASC'
    );
    return rows.map(mapRowToGroup);
  }

  async getById(id: string): Promise<Group | null> {
    const row = await this.db.getFirstAsync<RawGroupRow>(
      'SELECT * FROM groups WHERE id = ?',
      [id]
    );
    return row ? mapRowToGroup(row) : null;
  }

  async getByName(name: string): Promise<Group | null> {
    const row = await this.db.getFirstAsync<RawGroupRow>(
      'SELECT * FROM groups WHERE LOWER(name) = LOWER(?)',
      [name]
    );
    return row ? mapRowToGroup(row) : null;
  }

  async create(input: NewGroup): Promise<RepositoryWriteResult<Group>> {
    const id = input.id ?? generateId();
    const createdAt = input.createdAt ?? Date.now();
    const isDefault = input.isDefault ? 1 : 0;

    await this.db.runAsync(
      `INSERT INTO groups (id, name, color, icon, is_default, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, input.name, input.color, input.icon ?? null, isDefault, createdAt]
    );

    const created: Group = {
      id,
      name: input.name,
      color: input.color,
      icon: input.icon ?? null,
      isDefault: input.isDefault,
      createdAt,
    };

    return {
      data: created,
      invalidation: {
        entity: 'group',
        action: 'insert',
        affectedIds: [id],
        groupId: id,
      },
    };
  }

  async update(
    id: string,
    updates: Partial<Pick<Group, 'name' | 'color' | 'icon'>>
  ): Promise<RepositoryWriteResult<Group>> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new Error(`Group with id "${id}" not found.`);
    }

    const name = updates.name ?? existing.name;
    const color = updates.color ?? existing.color;
    const icon = updates.icon !== undefined ? updates.icon : existing.icon;

    await this.db.runAsync(
      'UPDATE groups SET name = ?, color = ?, icon = ? WHERE id = ?',
      [name, color, icon, id]
    );

    const updated: Group = {
      ...existing,
      name,
      color,
      icon,
    };

    return {
      data: updated,
      invalidation: {
        entity: 'group',
        action: 'update',
        affectedIds: [id],
        groupId: id,
      },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string }>> {
    await this.db.runAsync('DELETE FROM groups WHERE id = ?', [id]);

    return {
      data: { id },
      invalidation: {
        entity: 'group',
        action: 'delete',
        affectedIds: [id],
        groupId: id,
      },
    };
  }
}
