/**
 * Cache-backed hooks for the Goals screen (sub-task 8).
 *
 * useGoals()      → Goal[]  (cached, re-renders on any goal write)
 * useGoalPlans()  → GoalPlan[]  (derived from cached goals)
 */

import { useState, useEffect } from 'react';

import type { Goal } from '@/db/types';
import type { GoalPlan } from '@/domain/goals';
import { KEYS } from '@/cache/keys';
import { getCacheServices } from '@/cache/cache-services';
import { useCacheSubscription } from '@/cache/hooks';

export type GoalsState =
  | { status: 'loading' }
  | { status: 'ready'; goals: Goal[]; plans: GoalPlan[] }
  | { status: 'error' };

const GOALS_KEYS = [KEYS.GOALS, KEYS.GOAL_PLANS, '*'];

export function useGoals(): GoalsState {
  const [state, setState] = useState<GoalsState>({ status: 'loading' });
  const tick = useCacheSubscription(GOALS_KEYS);

  useEffect(() => {
    let cancelled = false;
    const svc = getCacheServices();
    svc.goals
      .getGoalPlans()
      .then((plans) =>
        svc.goals.getGoals().then((goals) => {
          if (!cancelled) setState({ status: 'ready', goals, plans });
        })
      )
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [tick]);

  return state;
}
