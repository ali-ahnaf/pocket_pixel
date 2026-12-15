import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { EVENT_LINES, randomLine, TIER_LINES } from '../lib/static';
import { type MonthTotals, monthTotals, wealthEvent, type WealthTier, wealthTier } from '../lib/wealth';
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

/** This month's money status across all vaults, plus the cues that make the avatar talk. */
export function useWealth({ greet = false, refreshKey }: UseWealthOptions = {}): { tier: WealthTier; cue: AvatarCue | null; poke: () => void } {
  const userId = useLocalUserId();
  const [tier, setTier] = useState<WealthTier>('tight');
  const [cue, setCue] = useState<AvatarCue | null>(null);
  const prevTotals = useRef<MonthTotals | null>(null);
  const lastGreet = useRef(0);
  const reactsToEvents = refreshKey !== undefined;

  const say = useCallback((line: string, reaction: AvatarReaction) => setCue({ id: Date.now(), line, reaction }), []);

  const load = useCallback(() => {
    let active = true;
    const now = new Date();
    analyticsService.monthly(userId, now.getFullYear()).then(
      (rows) => {
        if (!active) return;
        const totals = monthTotals(rows, now.getMonth() + 1);
        const nextTier = wealthTier(totals);
        const event = reactsToEvents && prevTotals.current ? wealthEvent(prevTotals.current, totals) : null;
        prevTotals.current = totals;
        setTier(nextTier);
        if (event) {
          say(randomLine(EVENT_LINES[event]), event === 'income' ? 'jump' : 'shake');
        } else if (greet && Date.now() - lastGreet.current > GREET_COOLDOWN_MS) {
          lastGreet.current = Date.now();
          say(randomLine(TIER_LINES[nextTier]), 'jump');
        }
      },
      (err) => logger.error('Load wealth tier failed', { err }),
    );
    return () => {
      active = false;
    };
    // refreshKey is a trigger only: a new value re-runs the focus effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, greet, reactsToEvents, say, refreshKey]);

  useFocusEffect(load);

  const poke = useCallback(() => say(randomLine(TIER_LINES[tier]), 'jump'), [say, tier]);

  return { tier, cue, poke };
}
