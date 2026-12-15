import type { OccurrenceDto, TagDto, TransactionDto, VaultDto } from '@expense-tracker/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, type ListRenderItem, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { AppBar } from '../../components/AppBar';
import { AdjustBalanceSheet } from '../../components/home/AdjustBalanceSheet';
import { DayHeader, OccurrenceRow, TransactionRow } from '../../components/home/DropRow';
import { EditTransactionSheet } from '../../components/home/EditTransactionSheet';
import { DropToolButton } from '../../components/home/DropToolButton';
import { FilterButton, FilterOption } from '../../components/home/FilterButton';
import { LogResourceSheet } from '../../components/home/LogResourceSheet';
import { MonthSelector } from '../../components/home/MonthSelector';
import { PendingExpensesPanel } from '../../components/home/PendingExpensesPanel';
import { StatusCard } from '../../components/home/StatusCard';
import { useLocalUserId } from '../../hooks/DatabaseProvider';
import { logger, recurringService, tagsService, transactionsService, vaultsService } from '../../services';
import { color, font, shadow, gutter, space, text } from '../../theme';
import { PixelIcon } from '../../components/PixelIcon';

type DropItem = { kind: 'tx'; tx: TransactionDto } | { kind: 'occ'; occ: OccurrenceDto } | { kind: 'day'; day: string; total: number };
type Searchable = Pick<TransactionDto, 'title' | 'vault' | 'tags'>;

const occKey = (o: OccurrenceDto): string => `${o.recurringId}:${o.date}`;
const keyExtractor = (item: DropItem): string => (item.kind === 'tx' ? item.tx.id : item.kind === 'occ' ? occKey(item.occ) : `day:${item.day}`);
const dayOf = (item: Exclude<DropItem, { kind: 'day' }>): string => (item.kind === 'tx' ? item.tx.date : item.occ.date).slice(0, 10);
// A day heading sits closer to its own rows than to the previous group.
const Separator = ({ leadingItem }: { leadingItem?: DropItem }) => <View style={leadingItem?.kind === 'day' ? styles.headerSeparator : styles.separator} />;

const SORT_OPTIONS = [
  { label: 'Newest first', field: 'date', order: 'desc' },
  { label: 'Oldest first', field: 'date', order: 'asc' },
  { label: 'Largest first', field: 'amount', order: 'desc' },
  { label: 'Smallest first', field: 'amount', order: 'asc' },
] as const;

const filterLabel = (selected: string[], items: { id: string; name: string }[], all: string, plural: string): string =>
  selected.length === 0 ? all : selected.length === 1 ? (items.find((i) => i.id === selected[0])?.name ?? all) : `${selected.length} ${plural}`;

// Port of packages/ui/src/app/page.tsx (the dashboard). OnboardingWalkthrough is skipped: it is a DOM spotlight tour.
export default function Home() {
  const userId = useLocalUserId();
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [loaded, setLoaded] = useState(false);

  const [transactions, setTransactions] = useState<TransactionDto[]>([]);
  const [occurrences, setOccurrences] = useState<OccurrenceDto[]>([]);
  const [vaults, setVaults] = useState<VaultDto[]>([]);
  const [tags, setTags] = useState<TagDto[]>([]);
  // null until the first load picks the default vault, as the web page does once per visit.
  const [selectedVaultFilter, setSelectedVaultFilter] = useState<string[] | null>(null);
  const [selectedTagFilter, setSelectedTagFilter] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [sortField, setSortField] = useState<'date' | 'amount'>('date');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [applyingKey, setApplyingKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [gmailRefreshKey, setGmailRefreshKey] = useState(0);

  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isAdjustOpen, setIsAdjustOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<TransactionDto | null>(null);

  const vaultFilter = useMemo(() => selectedVaultFilter ?? [], [selectedVaultFilter]);

  // isActive lets the focus effect drop results that land after the screen lost focus.
  const load = useCallback(
    (isActive: () => boolean = () => true): Promise<void> =>
      Promise.all([
        transactionsService.list(userId, { month: selectedMonth + 1, year: selectedYear }),
        vaultsService.list(userId),
        recurringService.occurrences(userId, selectedYear, selectedMonth + 1),
        tagsService.list(userId),
      ]).then(
        ([txs, vaultList, occs, tagList]) => {
          if (!isActive()) return;
          setTransactions(txs);
          setVaults(vaultList);
          setOccurrences(occs);
          setTags(tagList);
          setSelectedVaultFilter((prev) => prev ?? vaultList.filter((v) => v.isDefault).map((v) => v.id));
          setLoaded(true);
        },
        (err) => logger.error('Load dashboard failed', { err }),
      ),
    [userId, selectedMonth, selectedYear],
  );

  // Re-read on focus (other tabs can add transactions) and after every change made from this screen.
  const refetch = useCallback(() => {
    let active = true;
    load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  // Pull to refresh re-reads local data and asks the Pending Expenses panel to sync Gmail in the background.
  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    setGmailRefreshKey((k) => k + 1);
    load().finally(() => setRefreshing(false));
  }, [load]);

  useFocusEffect(refetch);

  const { filteredDrops, filteredOccurrences, totalIncome, totalExpenses, vaultsSpent } = useMemo(() => {
    const matchesVault = (vaultId: string | null): boolean => vaultFilter.length === 0 || vaultFilter.includes(vaultId ?? '');
    const matchesTag = (itemTags: TagDto[]): boolean => selectedTagFilter.length === 0 || itemTags.some((t) => selectedTagFilter.includes(t.id));
    const search = searchQuery.trim().toLowerCase();
    const matchesSearch = (item: Searchable): boolean => !search || [item.title ?? '', item.vault?.name ?? '', ...item.tags.map((t) => t.name)].some((v) => v.toLowerCase().includes(search));

    const drops = transactions
      .filter((t) => matchesVault(t.vaultId) && matchesTag(t.tags) && matchesSearch(t))
      .sort((a, b) => {
        const byDate = sortOrder === 'desc' ? b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt) : a.date.localeCompare(b.date) || a.updatedAt.localeCompare(b.updatedAt);
        if (sortField === 'amount') return (sortOrder === 'desc' ? b.amount - a.amount : a.amount - b.amount) || byDate;
        return byDate;
      });
    const sum = (list: TransactionDto[], type: string): number => list.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);
    return {
      filteredDrops: drops,
      filteredOccurrences: occurrences.filter((o) => matchesVault(o.vaultId) && matchesTag(o.tags) && matchesSearch(o)),
      totalIncome: sum(drops, 'income'),
      totalExpenses: sum(drops, 'expense'),
      vaultsSpent: sum(
        transactions.filter((t) => matchesVault(t.vaultId)),
        'expense',
      ),
    };
  }, [transactions, occurrences, vaultFilter, selectedTagFilter, searchQuery, sortOrder, sortField]);

  // Sorted by date: one heading per day with that day's net total. Sorted by amount the days are not contiguous, so the list stays flat and rows show their own date.
  const groupByDay = sortField === 'date';
  const items = useMemo<DropItem[]>(() => {
    const rows = [...filteredDrops.map((tx): DropItem => ({ kind: 'tx', tx })), ...filteredOccurrences.map((occ): DropItem => ({ kind: 'occ', occ }))];
    if (!groupByDay) return rows;
    // Stable sort: transactions keep their order within a day and ghost entries land on their own day.
    const dated = (rows as Exclude<DropItem, { kind: 'day' }>[]).sort((a, b) => (sortOrder === 'desc' ? dayOf(b).localeCompare(dayOf(a)) : dayOf(a).localeCompare(dayOf(b))));
    const grouped: DropItem[] = [];
    let current: Extract<DropItem, { kind: 'day' }> | null = null;
    for (const row of dated) {
      if (current?.day !== dayOf(row)) {
        current = { kind: 'day', day: dayOf(row), total: 0 };
        grouped.push(current);
      }
      if (row.kind === 'tx') current.total += row.tx.type === 'income' ? row.tx.amount : -row.tx.amount;
      grouped.push(row);
    }
    return grouped;
  }, [filteredDrops, filteredOccurrences, groupByDay, sortOrder]);

  const netYield = totalIncome - totalExpenses;
  const selectedVaults = vaultFilter.length === 0 ? vaults : vaults.filter((v) => vaultFilter.includes(v.id));
  // monthlyBudget is a SQLite decimal and can come back as a string, so coerce before summing.
  const totalBudget = selectedVaults.reduce((sum, v) => sum + (Number(v.monthlyBudget) || 0), 0);
  const usagePercent = totalBudget > 0 ? Math.min((vaultsSpent / totalBudget) * 100, 100) : 0;
  const normalizedSearch = searchQuery.trim();

  // Hiding the field also drops the query, so no invisible filter keeps hiding rows.
  const toggleSearch = (): void => {
    if (isSearchOpen) setSearchQuery('');
    setIsSearchOpen((open) => !open);
  };

  const handleNetYieldPress = (): void => {
    if (vaultFilter.length !== 1) {
      Alert.alert('Please select a single vault to adjust balance.');
      return;
    }
    setIsAdjustOpen(true);
  };

  const handleApply = useCallback(
    (occ: OccurrenceDto) => {
      setApplyingKey(occKey(occ));
      recurringService
        .apply(userId, occ.recurringId, occ.date)
        .then(refetch, (err) => logger.error('Apply occurrence failed', { err }))
        .finally(() => setApplyingKey(null));
    },
    [userId, refetch],
  );

  const handleSkip = useCallback(
    (occ: OccurrenceDto) => {
      setOccurrences((prev) => prev.filter((o) => occKey(o) !== occKey(occ)));
      recurringService.skip(userId, occ.recurringId, occ.date).catch((err) => {
        logger.error('Skip occurrence failed', { err });
        refetch();
      });
    },
    [userId, refetch],
  );

  const handleDelete = useCallback(
    (tx: TransactionDto) => {
      transactionsService.remove(userId, tx.id).then(refetch, (err) => logger.error('Delete transaction failed', { err }));
    },
    [userId, refetch],
  );

  const handleChangeDate = useCallback(
    (tx: TransactionDto, date: string) => {
      transactionsService.update(userId, tx.id, { date }).then(refetch, (err) => logger.error('Change transaction date failed', { err }));
    },
    [userId, refetch],
  );

  const renderItem = useCallback<ListRenderItem<DropItem>>(
    ({ item }) =>
      item.kind === 'day' ? (
        <DayHeader day={item.day} total={item.total} />
      ) : item.kind === 'tx' ? (
        <TransactionRow tx={item.tx} onPress={setEditingTransaction} onDelete={handleDelete} onChangeDate={handleChangeDate} showDate={!groupByDay} />
      ) : (
        <OccurrenceRow occ={item.occ} isApplying={applyingKey === occKey(item.occ)} onApply={handleApply} onSkip={handleSkip} showDate={!groupByDay} />
      ),
    [applyingKey, groupByDay, handleApply, handleSkip, handleDelete, handleChangeDate],
  );

  const header = (
    <View style={styles.header}>
      <MonthSelector
        month={selectedMonth}
        year={selectedYear}
        onChange={(m, y) => {
          setSelectedMonth(m);
          setSelectedYear(y);
        }}
      />
      <PendingExpensesPanel vaults={vaults} tags={tags} selectedMonth={selectedMonth} selectedYear={selectedYear} onTransactionCreated={refetch} refreshKey={gmailRefreshKey} />
      <StatusCard
        isLoading={!loaded}
        totalIncome={totalIncome}
        totalExpenses={totalExpenses}
        netYield={netYield}
        totalBudget={totalBudget}
        usagePercent={usagePercent}
        budgetLeft={totalBudget - vaultsSpent}
        onNetYieldPress={handleNetYieldPress}
      />

      <View style={styles.drops}>
        <View style={styles.dropsHeader}>
          <Text style={styles.dropsTitle} accessibilityRole="header">
            Drops
          </Text>
          <View style={styles.tools}>
            <DropToolButton icon="Search" accessibilityLabel={isSearchOpen ? 'Hide search' : 'Show search'} active={isSearchOpen} onPress={toggleSearch} />
            <DropToolButton
              icon="Filter"
              label="Filters"
              badge={vaultFilter.length + selectedTagFilter.length}
              accessibilityLabel={isFiltersOpen ? 'Hide filters' : 'Show filters'}
              active={isFiltersOpen}
              onPress={() => setIsFiltersOpen((open) => !open)}
            />
            <FilterButton label="Sort drops" icon="ArrowUpDown">
              {(close) =>
                SORT_OPTIONS.map((option) => (
                  <FilterOption
                    key={option.label}
                    label={option.label}
                    selected={sortField === option.field && sortOrder === option.order}
                    onPress={() => {
                      setSortField(option.field);
                      setSortOrder(option.order);
                      close();
                    }}
                  />
                ))
              }
            </FilterButton>
          </View>
        </View>

        {isSearchOpen ? (
          <View style={styles.search}>
            <View style={styles.searchIcon}>
              <PixelIcon name="Search" size={ms(18)} />
            </View>
            <TextInput
              autoFocus
              accessibilityLabel="Search transactions"
              placeholder="SEARCH DROPS..."
              placeholderTextColor={color.outline}
              selectionColor={color.primary}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
              style={styles.searchInput}
            />
            {searchQuery ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={12} onPress={() => setSearchQuery('')}>
                <PixelIcon name="X" size={ms(16)} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {isFiltersOpen ? (
          <View style={styles.filters}>
            <FilterButton label={filterLabel(vaultFilter, vaults, 'All Vaults', 'Vaults')} style={styles.flex}>
              {(close) => (
                <>
                  <FilterOption
                    label="All Vaults"
                    selected={vaultFilter.length === 0}
                    onPress={() => {
                      setSelectedVaultFilter([]);
                      close();
                    }}
                  />
                  {vaults.map((v) => (
                    <FilterOption
                      key={v.id}
                      label={v.name}
                      selected={vaultFilter.includes(v.id)}
                      onPress={() => setSelectedVaultFilter((prev) => ((prev ?? []).includes(v.id) ? (prev ?? []).filter((id) => id !== v.id) : [...(prev ?? []), v.id]))}
                    />
                  ))}
                </>
              )}
            </FilterButton>
            <FilterButton label={filterLabel(selectedTagFilter, tags, 'All Tags', 'Tags')} style={styles.flex}>
              {(close) => (
                <>
                  <FilterOption
                    label="All Tags"
                    selected={selectedTagFilter.length === 0}
                    onPress={() => {
                      setSelectedTagFilter([]);
                      close();
                    }}
                  />
                  {tags.map((t) => (
                    <FilterOption
                      key={t.id}
                      label={t.name}
                      selected={selectedTagFilter.includes(t.id)}
                      onPress={() => setSelectedTagFilter((prev) => (prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id]))}
                    />
                  ))}
                </>
              )}
            </FilterButton>
          </View>
        ) : null}
      </View>
    </View>
  );

  const empty = !loaded ? (
    <View style={styles.skeletonList}>
      {[1, 2, 3].map((i) => (
        <View key={i} style={styles.skeletonRow}>
          <View style={styles.skeletonIcon} />
          <View style={styles.skeletonBody}>
            <View style={[styles.skeletonBar, styles.skeletonWide]} />
            <View style={[styles.skeletonBar, styles.skeletonNarrow]} />
          </View>
        </View>
      ))}
    </View>
  ) : (
    <View style={styles.empty}>
      <View style={styles.emptyGlyph}>
        <PixelIcon name="Package" size={ms(56)} />
      </View>
      <Text style={styles.emptyTitle}>{normalizedSearch ? 'No matching drops' : 'No drops this month'}</Text>
      <Text style={styles.emptyBody}>{normalizedSearch ? 'Try a different search term' : 'Log a transaction to get started'}</Text>
    </View>
  );

  return (
    <View style={styles.screen}>
      <AppBar refreshKey={transactions} />
      <FlatList
        data={items}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        extraData={applyingKey}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={color.primary} colors={[color.primary]} progressBackgroundColor={color.surface} />}
      />

      <Pressable accessibilityRole="button" accessibilityLabel="Log new resource" onPress={() => setIsLogOpen(true)} style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}>
        <Text style={styles.fabGlyph}>+</Text>
      </Pressable>

      {isLogOpen ? <LogResourceSheet vaults={vaults} tags={tags} selectedMonth={selectedMonth} selectedYear={selectedYear} onSuccess={refetch} onClose={() => setIsLogOpen(false)} /> : null}
      {editingTransaction ? <EditTransactionSheet transaction={editingTransaction} vaults={vaults} tags={tags} onSuccess={refetch} onClose={() => setEditingTransaction(null)} /> : null}
      {isAdjustOpen ? (
        <AdjustBalanceSheet
          currentNetYield={netYield}
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          vaultId={vaultFilter.length === 1 ? vaultFilter[0] : null}
          onSuccess={refetch}
          onClose={() => setIsAdjustOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { padding: ms(space[3]), paddingHorizontal: ms(gutter), paddingBottom: ms(96) },
  header: { gap: ms(space[4]), marginBottom: ms(space[3]) },
  separator: { height: ms(space[3]) },
  headerSeparator: { height: ms(space[2]) },
  flex: { flex: 1 },
  drops: { gap: ms(space[3]) },
  dropsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: ms(space[2]) },
  dropsTitle: { flexShrink: 1, fontFamily: font.heading, fontSize: ms(text.headlineMd.fontSize), lineHeight: ms(text.headlineMd.lineHeight), color: color.onSurface, textTransform: 'uppercase' },
  tools: { flexDirection: 'row', gap: ms(space[2]) },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(space[3]),
    paddingHorizontal: ms(space[4]),
    backgroundColor: color.surfaceLowest,
    borderWidth: ms(4),
    borderColor: color.border,
    boxShadow: shadow.input,
  },
  searchIcon: { opacity: 0.6 },
  searchInput: { flex: 1, minHeight: ms(44), fontFamily: font.mono, fontSize: ms(12), letterSpacing: 0.7, color: color.onSurface, textTransform: 'uppercase' },
  filters: { flexDirection: 'row', gap: ms(space[2]), padding: ms(space[3]), backgroundColor: color.surface, borderWidth: ms(4), borderColor: color.border, boxShadow: shadow.card },
  skeletonList: { gap: ms(space[3]) },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: ms(space[4]), padding: ms(space[3]), backgroundColor: color.bg, borderWidth: ms(4), borderColor: color.border },
  skeletonIcon: { width: ms(40), height: ms(40), backgroundColor: color.surfaceHighest, borderWidth: ms(2), borderColor: color.border },
  skeletonBody: { flex: 1, gap: ms(space[2]) },
  skeletonBar: { height: ms(12), backgroundColor: color.surfaceHighest },
  skeletonWide: { width: '66%' },
  skeletonNarrow: { width: '33%' },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: ms(48), gap: ms(space[3]) },
  emptyGlyph: { opacity: 0.6 },
  emptyTitle: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.outline, textTransform: 'uppercase' },
  emptyBody: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), color: color.onSurfaceVariant, textAlign: 'center' },
  fab: {
    position: 'absolute',
    right: ms(space[4]),
    bottom: ms(space[4]),
    width: ms(64),
    height: ms(64),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.primary,
    borderWidth: ms(4),
    borderColor: color.border,
    boxShadow: shadow.coin,
  },
  fabPressed: { transform: [{ translateY: 4 }], boxShadow: 'none' },
  fabGlyph: { fontFamily: font.heading, fontSize: ms(32), lineHeight: ms(36), color: color.onPrimary },
});
