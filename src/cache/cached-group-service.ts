/**
 * CachedGroupService — read-through cache wrapper for GroupRepository.
 * Invalidates 'groups' on every write.
 *
 * CachedRuleService — read-through cache wrapper for RuleRepository.
 * Invalidates 'rules' on every write.
 */

import type {
  Group,
  NewGroup,
  Rule,
  NewRule,
  RepositoryWriteResult,
} from '@/db/types';
import type { SpendlyCache } from './cache';
import { KEYS } from './keys';

// ---------------------------------------------------------------------------
// Group
// ---------------------------------------------------------------------------

export interface IGroupRepository {
  getAll(): Promise<Group[]>;
  getById(id: string): Promise<Group | null>;
  create(input: NewGroup): Promise<RepositoryWriteResult<Group>>;
  update(
    id: string,
    updates: Partial<Pick<Group, 'name' | 'color' | 'icon'>>
  ): Promise<RepositoryWriteResult<Group>>;
  delete(id: string): Promise<RepositoryWriteResult<{ id: string }>>;
}

export class CachedGroupService {
  constructor(
    private readonly repo: IGroupRepository,
    private readonly cache: SpendlyCache
  ) {}

  getAll(): Promise<Group[]> {
    return this.cache.store.get<Group[]>(KEYS.GROUPS, () => this.repo.getAll());
  }

  async create(input: NewGroup): Promise<RepositoryWriteResult<Group>> {
    const result = await this.repo.create(input);
    this.cache.invalidate(KEYS.GROUPS);
    return result;
  }

  async update(
    id: string,
    updates: Partial<Pick<Group, 'name' | 'color' | 'icon'>>
  ): Promise<RepositoryWriteResult<Group>> {
    const result = await this.repo.update(id, updates);
    this.cache.invalidate(KEYS.GROUPS);
    return result;
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string }>> {
    const result = await this.repo.delete(id);
    this.cache.invalidate(KEYS.GROUPS);
    return result;
  }
}

// ---------------------------------------------------------------------------
// Rule
// ---------------------------------------------------------------------------

export interface IRuleRepository {
  getAll(): Promise<Rule[]>;
  create(input: NewRule): Promise<RepositoryWriteResult<Rule>>;
  update(
    id: string,
    updates: Partial<Pick<Rule, 'pattern' | 'groupId' | 'matchType' | 'priority'>>
  ): Promise<RepositoryWriteResult<Rule>>;
  delete(id: string): Promise<RepositoryWriteResult<{ id: string; groupId: string }>>;
}

export class CachedRuleService {
  constructor(
    private readonly repo: IRuleRepository,
    private readonly cache: SpendlyCache
  ) {}

  getRules(): Promise<Rule[]> {
    return this.cache.store.get<Rule[]>(KEYS.RULES, () => this.repo.getAll());
  }

  async create(input: NewRule): Promise<RepositoryWriteResult<Rule>> {
    const result = await this.repo.create(input);
    this.cache.invalidate(KEYS.RULES);
    return result;
  }

  async update(
    id: string,
    updates: Partial<Pick<Rule, 'pattern' | 'groupId' | 'matchType' | 'priority'>>
  ): Promise<RepositoryWriteResult<Rule>> {
    const result = await this.repo.update(id, updates);
    this.cache.invalidate(KEYS.RULES);
    return result;
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string; groupId: string }>> {
    const result = await this.repo.delete(id);
    this.cache.invalidate(KEYS.RULES);
    return result;
  }
}
