import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { toIsoDate } from '../lib/formatters';
import { EVENT_LINES, randomLine, TIER_LINES } from '../lib/static';
import {
  budgetInsight,
  frequencyInsight,
  insightLines,
  type MonthTotals,
  monthTotals,
  paceInsight,
  spendingInsights,
  type SpendingInsight,
  wealthEvent,
  type WealthTier,
  wealthTier,
} from '../lib/wealth';
import { analyticsService, logger } from '../services';
import { useLocalUserId } from './DatabaseProvider';

export type AvatarReaction = 'jump' | 'shake';

/** One thing for the avatar to say and do. A new `id` replays it even when the line repeats. */
export interface AvatarCue {
  readonly id: number;
  readonly line: string;
  readonly reaction: AvatarReaction;
}

export interface UseWealthOptions {
  /** Greet with a tier line each time the screen gains focus (at most once per GREET_COOLDOWN_MS). */
  greet?: boolean;
  /** Pass to react to new income or spending: the totals are re-read whenever it changes. */
  refreshKey?: unknown;
}

const GREET_COOLDOWN_MS = 10_000;
// How often a remark about real spending replaces a generic line, when there is one.
const INSIGHT_CHANCE = 0.5;

/** This month's money status across all vaults, plus the cues that make the avatar talk. */
export function useWealth({ greet = false, refreshKey }: UseWealthOptions = {}): { tier: WealthTier; cue: AvatarCue | null; poke: () => void } {
  const userId = useLocalUserId();
  const [tier, setTier] = useState<WealthTier>('tight');
  const [cue, setCue] = useState<AvatarCue | null>(null);
  const prevTotals = useRef<MonthTotals | null>(null);
  const lastGreet = useRef(0);
  const insights = useRef<SpendingInsight[]>([]);
  const reactsToEvents = refreshKey !== undefined;

  const say = useCallback((line: string, reaction: AvatarReaction) => setCue({ id: Date.now(), line, reaction }), []);

  /** A remark about real spending some of the time, otherwise one of `fallback`. */
  const pickLine = useCallback((fallback: string[]) => (insights.current.length > 0 && Math.random() < INSIGHT_CHANCE ? randomLine(insights.current.flatMap(insightLines)) : randomLine(fallback)), []);

  const load = useCallback(() => {
    let active = true;
    const now = new Date();
    const [year, month] = [now.getFullYear(), now.getMonth()];
    const thisMonth = { from: toIsoDate(new Date(year, month, 1)), to: toIsoDate(new Date(year, month + 1, 0)) };
    const lastMonth = { from: toIsoDate(new Date(year, month - 1, 1)), to: toIsoDate(new Date(year, month, 0)) };
    const lastWeek = { from: toIsoDate(new Date(year, month, now.getDate() - 6)), to: toIsoDate(now) };
    Promise.all([
      analyticsService.monthly(userId, year),
      analyticsService.tagSpend(userId, thisMonth),
      analyticsService.tagSpend(userId, lastMonth),
      analyticsService.vaultSpend(userId, thisMonth),
      analyticsService.tagSpend(userId, lastWeek),
    ]).then(
      ([rows, currentTags, previousTags, vaults, weekTags]) => {
        if (!active) return;
        const totals = monthTotals(rows, month + 1);
        const nextTier = wealthTier(totals);
        insights.current = [...spendingInsights(currentTags, previousTags, totals.expense), budgetInsight(vaults, now), paceInsight(totals, now), frequencyInsight(weekTags)].filter((i) => i !== null);
        const event = reactsToEvents && prevTotals.current ? wealthEvent(prevTotals.current, totals) : null;
        prevTotals.current = totals;
        setTier(nextTier);
        if (event) {
          say(event === 'income' ? randomLine(EVENT_LINES.income) : pickLine(EVENT_LINES.expense), event === 'income' ? 'jump' : 'shake');
        } else if (greet && Date.now() - lastGreet.current > GREET_COOLDOWN_MS) {
          lastGreet.current = Date.now();
          say(pickLine(TIER_LINES[nextTier]), 'jump');
        }
      },
      (err) => logger.error('Load wealth tier failed', { err }),
    );
    return () => {
      active = false;
    };
    // refreshKey is a trigger only: a new value re-runs the focus effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, greet, reactsToEvents, say, pickLine, refreshKey]);

  useFocusEffect(load);

  const poke = useCallback(() => say(pickLine(TIER_LINES[tier]), 'jump'), [say, pickLine, tier]);

  return { tier, cue, poke };
}
