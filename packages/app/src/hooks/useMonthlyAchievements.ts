import { useEffect } from 'react';
import { AppState } from 'react-native';
import { showToast } from '../components/Toast';
import { awardMessage } from '../lib/gamification';
import { gamificationService, logger } from '../services';
import { useLocalUserId } from './DatabaseProvider';

/** Awards last month's achievements on mount and on every foreground. Safe to repeat: each is earned once per month. */
export function useMonthlyAchievements(): void {
  const userId = useLocalUserId();

  useEffect(() => {
    let running = false;
    const check = (): void => {
      if (running) return;
      running = true;
      gamificationService
        .evaluateLastMonth(userId)
        .then((result) => {
          const message = awardMessage(result);
          if (message) showToast(message, result.leveledUp ? 'levelup' : 'xp');
        })
        .catch((err) => logger.error('Monthly achievements failed', { err }))
        .finally(() => (running = false));
    };

    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => subscription.remove();
  }, [userId]);
}
