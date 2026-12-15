import type { TransactionDto, VaultDto } from '@expense-tracker/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useLocalUserId } from '../../hooks/DatabaseProvider';
import { toIsoDate } from '../../lib/formatters';
import { allTimeSource, type DerivedStats, deriveStats, monthSource, type StatsSource, TOP_DRAINS } from '../../lib/stats';
import { analyticsService, logger, transactionsService, vaultsService } from '../../services';

export const ALL_TIME_PERIOD = 'all-time';
export const currentMonthYear = (): string => toIsoDate(new Date()).slice(0, 7);

export interface StatsData extends DerivedStats {
  loading: boolean;
  vaults: VaultDto[];
  /** The selected month's transactions, filtered by the selected vaults. Empty for all time. */
  transactions: TransactionDto[];
}

// The period travels with its data, so switching period keeps the old numbers and labels together until the new ones load.
type Loaded = { period: string; transactions: TransactionDto[] } | { period: typeof ALL_TIME_PERIOD; allTime: StatsSource };

async function loadPeriod(userId: string, period: string, vaultIds: string[]): Promise<Loaded> {
  if (period === ALL_TIME_PERIOD) {
    const [rows, tags, top] = await Promise.all([
      analyticsService.monthlyByVault(userId, vaultIds),
      analyticsService.tagExpenses(userId, vaultIds),
      transactionsService.list(userId, { period: 'all', type: 'expense', vaultIds, top: TOP_DRAINS }),
    ]);
    return { period: ALL_TIME_PERIOD, allTime: allTimeSource(rows, tags, top) };
  }
  const [year, month] = period.split('-').map(Number);
  return { period, transactions: await transactionsService.list(userId, { month, year }) };
}

/**
 * Stats for one month or all time. A month loads that month's transactions (bounded) and filters vaults in memory. All time
 * uses SQL aggregates filtered by vault. Empty `vaultIds` means every vault.
 */
export function useStats(period: string, vaultIds: string[]): StatsData {
  const userId = useLocalUserId();
  // Only all time reloads when the vault selection changes. A string key keeps the effect stable across renders.
  const allTimeVaultKey = period === ALL_TIME_PERIOD ? [...vaultIds].sort().join(',') : '';
  const [loading, setLoading] = useState(true);
  const [vaults, setVaults] = useState<VaultDto[]>([]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      // loading stays false on later reloads, so refocusing the tab does not flash skeletons over data.
      Promise.all([vaultsService.list(userId), loadPeriod(userId, period, allTimeVaultKey ? allTimeVaultKey.split(',') : [])])
        .then(([vaultList, data]) => {
          if (cancelled) return;
          setVaults(vaultList);
          setLoaded(data);
        })
        .catch((err) => logger.error('Load stats failed', { err }))
        .finally(() => !cancelled && setLoading(false));
      return () => {
        cancelled = true;
      };
    }, [userId, period, allTimeVaultKey]),
  );

  return useMemo<StatsData>(() => {
    const isSelected = (id: string | null): boolean => vaultIds.length === 0 || (id !== null && vaultIds.includes(id));
    const transactions = loaded && 'transactions' in loaded ? loaded.transactions.filter((t) => isSelected(t.vaultId)) : [];
    const source = loaded && 'allTime' in loaded ? loaded.allTime : monthSource(transactions, loaded?.period ?? currentMonthYear());
    const selectedVaults = vaults.filter((v) => isSelected(v.id));
    return { ...deriveStats(source, selectedVaults), loading, vaults, transactions };
  }, [loading, vaults, loaded, vaultIds]);
}
