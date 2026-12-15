import type { GamificationProgressDto } from '@expense-tracker/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { gamificationService, logger } from '../services';
import { useLocalUserId } from './DatabaseProvider';

/** The user's level and XP, re-read each time the screen gains focus and whenever `refreshKey` changes. */
export function useLevelProgress(refreshKey?: unknown): GamificationProgressDto | null {
  const userId = useLocalUserId();
  const [progress, setProgress] = useState<GamificationProgressDto | null>(null);

  const load = useCallback(() => {
    let active = true;
    gamificationService.progress(userId).then(
      (next) => active && setProgress(next),
      (err) => logger.error('Load level progress failed', { err }),
    );
    return () => {
      active = false;
    };
    // refreshKey is a trigger only: a new value re-runs the focus effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, refreshKey]);

  useFocusEffect(load);

  return progress;
}
