import type { TransactionDto } from '@expense-tracker/shared';
import { useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { AppBar } from '../../components/AppBar';
import { Card } from '../../components/Card';
import { IconText } from '../../components/IconText';
import { PixelIcon } from '../../components/PixelIcon';
import { ProgressBar } from '../../components/ProgressBar';
import { CategoryBreakdown } from '../../components/stats/CategoryBreakdown';
import { NetYieldCard } from '../../components/stats/NetYieldCard';
import { PeriodPicker } from '../../components/stats/PeriodPicker';
import { currentMonthYear, useStats } from '../../components/stats/useStats';
import { VaultExpenseChart } from '../../components/stats/VaultExpenseChart';
import { VaultFilter } from '../../components/stats/VaultFilter';
import { WizardChatSheet } from '../../components/stats/WizardChatSheet';
import { WizardFab } from '../../components/stats/WizardFab';
import { formatCoins, formatDate, formatSignedCoins } from '../../lib/formatters';
import { toPixelIcon } from '../../lib/iconMapper';
import type { VaultSaving } from '../../lib/stats';
import { color, font, shadow, gutter, space, text } from '../../theme';

type SpendingView = 'category' | 'time';

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

// The web downloads a .csv file. With no file-system module installed, the native share sheet carries the CSV text instead.
function exportCsv(transactions: TransactionDto[]): void {
  const headers = ['ID', 'Date', 'Title', 'Type', 'Amount', 'Vault', 'Category', 'Tags', 'Created At', 'Updated At'];
  const rows = transactions.map((tx) =>
    [
      tx.id,
      tx.date,
      tx.title || (tx.type === 'income' ? 'Unnamed Income' : 'Unnamed Expense'),
      tx.type,
      tx.amount,
      tx.vault?.name || '',
      tx.tags?.[0]?.name || (tx.type === 'income' ? 'Income' : 'Expense'),
      tx.tags?.map((t) => t.name).join('; ') || '',
      tx.createdAt,
      tx.updatedAt,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  Share.share({ title: `transactions_export_${new Date().toISOString().slice(0, 10)}.csv`, message: [headers.join(','), ...rows].join('\n') });
}

function Skeleton({ height = 56 }: { height?: number }) {
  return <View style={[styles.skeleton, { height: ms(height) }]} />;
}

function Empty({ label }: { label: string }) {
  return <Text style={styles.empty}>{label}</Text>;
}

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card style={styles.tile}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.hint}>{hint}</Text>
    </Card>
  );
}

function VaultRow({ vault, income, spent, savings, budget, budgetSpent, isAllTime }: VaultSaving & { isAllTime: boolean }) {
  const left = budget - budgetSpent;
  const perMonth = isAllTime ? ' / mo' : '';
  return (
    <View style={styles.inset}>
      <View style={styles.row}>
        <PixelIcon name={toPixelIcon(vault.icon || 'Briefcase')} size={ms(24)} />
        <View style={styles.flex}>
          <Text style={styles.vaultName} numberOfLines={1}>
            {vault.name}
          </Text>
          <Text style={styles.small}>
            {formatCoins(income)} in · {formatCoins(spent)} out
          </Text>
        </View>
        <Text style={[styles.savings, savings < 0 && styles.error]}>{formatSignedCoins(savings)}</Text>
      </View>
      {budget > 0 && (
        <View style={styles.budget}>
          <ProgressBar value={budgetSpent} max={budget} blocks={20} variant={left < 0 ? 'error' : 'primary'} />
          <View style={styles.budgetNote}>
            <Text style={styles.note}>
              {isAllTime ? 'Avg ' : ''}
              {formatCoins(budgetSpent)} / {formatCoins(budget)}
            </Text>
            <Text style={[styles.note, left < 0 && styles.error]}>{left < 0 ? `Over by ${formatCoins(left)}${perMonth}` : `${formatCoins(left)} left${perMonth}`}</Text>
          </View>
        </View>
      )}
    </View>
  );
}

function DrainRow({ transaction, rank, max, showYear }: { transaction: TransactionDto; rank: number; max: number; showYear: boolean }) {
  const { title, tags, vault, amount, date } = transaction;
  const tag = tags[0];
  const day = showYear ? `${formatDate(date)}, ${date.slice(0, 4)}` : formatDate(date);
  return (
    <View style={[styles.inset, styles.row]}>
      <Text style={styles.rank}>{rank}</Text>
      <View style={[styles.drainIcon, { backgroundColor: tag?.backgroundColor || color.onErrorContainer }]}>
        <PixelIcon name={toPixelIcon(tag?.icon || vault?.icon || 'ShoppingCart')} size={ms(20)} />
      </View>
      <View style={[styles.flex, styles.drainBody]}>
        <View style={styles.row}>
          <Text style={[styles.body, styles.flex]} numberOfLines={1}>
            {title || tag?.name || 'Expense'}
          </Text>
          <Text style={styles.drainAmount}>-{formatCoins(amount)}</Text>
        </View>
        <Text style={styles.small} numberOfLines={1}>
          {vault ? `${vault.name} · ${day}` : day}
        </Text>
        <View style={styles.relativeTrack}>
          <View style={[styles.relativeFill, { width: `${(amount / max) * 100}%` }]} />
        </View>
      </View>
    </View>
  );
}

export default function StatsScreen() {
  const [period, setPeriod] = useState(currentMonthYear);
  // Empty means every vault.
  const [vaultIds, setVaultIds] = useState<string[]>([]);
  const [spendingView, setSpendingView] = useState<SpendingView>('category');
  const [wizardOpen, setWizardOpen] = useState(false);

  const stats = useStats(period, vaultIds);
  const { loading, isAllTime } = stats;
  const bucketName = isAllTime ? 'month' : 'day';
  const canExport = !loading && stats.transactions.length > 0;
  const views: { id: SpendingView; label: string }[] = [
    { id: 'category', label: 'By category' },
    { id: 'time', label: `By ${bucketName}` },
  ];

  return (
    <View style={styles.screen}>
      <AppBar />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <View style={styles.filters}>
          <View style={styles.periodRow}>
            <PeriodPicker value={period} onChange={setPeriod} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Export CSV"
              accessibilityState={{ disabled: !canExport }}
              disabled={!canExport}
              onPress={() => exportCsv(stats.transactions)}
              style={({ pressed }) => [styles.exportButton, pressed && styles.pressed, !canExport && styles.disabled]}
            >
              <Text style={styles.exportGlyph}>⤓</Text>
            </Pressable>
          </View>
          <VaultFilter vaults={stats.vaults} selectedIds={vaultIds} onChange={setVaultIds} />
        </View>

        <NetYieldCard loading={loading} income={stats.totalIncome} expenses={stats.totalExpenses} netLine={stats.netLine} labels={stats.chartLabels} />

        {!loading && stats.peakExpense && (
          <View style={styles.tiles}>
            <Tile label={isAllTime ? 'Monthly avg' : 'Daily avg'} value={formatCoins(stats.averageExpense)} hint={`Spent per ${bucketName}`} />
            <Tile label={`Biggest ${bucketName}`} value={formatCoins(stats.peakExpense.amount)} hint={stats.peakExpense.label} />
          </View>
        )}

        <Card style={styles.card}>
          <IconText icon="ChartColumn" iconSize={20} style={styles.sectionTitle} accessibilityRole="header">
            Spending
          </IconText>
          <View style={styles.tabs}>
            {views.map(({ id, label }) => {
              const active = spendingView === id;
              return (
                <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => setSpendingView(id)} style={[styles.tab, active && styles.tabActive]}>
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          {loading ? (
            <Skeleton height={112} />
          ) : stats.totalExpenses === 0 ? (
            <Empty label="No expense data for this period." />
          ) : spendingView === 'category' ? (
            <CategoryBreakdown allocation={stats.allocation} />
          ) : (
            <VaultExpenseChart key={period} labels={stats.chartLabels} series={stats.chartSeries} formatValue={formatCoins} />
          )}
        </Card>

        <Card style={styles.card}>
          <IconText icon="Vault" iconSize={20} style={styles.sectionTitle} accessibilityRole="header">
            Vaults
          </IconText>
          {loading ? (
            <Skeleton />
          ) : stats.vaultSavings.length === 0 ? (
            <Empty label="No vaults found." />
          ) : (
            stats.vaultSavings.map((saving) => <VaultRow key={saving.vault.id} {...saving} isAllTime={isAllTime} />)
          )}
        </Card>

        <Card style={styles.card}>
          <IconText icon="Flame" iconSize={20} style={styles.sectionTitle} accessibilityRole="header">
            Top drains
          </IconText>
          {loading ? (
            <Skeleton />
          ) : stats.topDrains.length === 0 ? (
            <Empty label="No expenses recorded this period." />
          ) : (
            stats.topDrains.map((t, i) => <DrainRow key={t.id} transaction={t} rank={i + 1} max={stats.topDrains[0].amount || 1} showYear={isAllTime} />)
          )}
        </Card>
      </ScrollView>

      <WizardFab onPress={() => setWizardOpen(true)} />
      {wizardOpen ? <WizardChatSheet onClose={() => setWizardOpen(false)} /> : null}
    </View>
  );
}

const bodySm = { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight) };
const labelCaps = { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(16), textTransform: 'uppercase' as const };

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { padding: ms(space[4]), paddingHorizontal: ms(gutter), paddingBottom: ms(96), gap: ms(space[4]) },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: ms(space[3]) },
  error: { color: color.error },
  filters: { gap: ms(space[2]) },
  periodRow: { flexDirection: 'row', gap: ms(space[2]) },
  exportButton: { width: ms(48), alignItems: 'center', justifyContent: 'center', backgroundColor: color.surface, borderWidth: ms(4), borderColor: color.border, boxShadow: shadow.card },
  exportGlyph: { fontSize: ms(20), color: color.primary },
  pressed: { backgroundColor: color.surfaceHighest, transform: [{ translateY: 2 }] },
  disabled: { opacity: 0.35 },
  card: { padding: ms(space[4]), gap: ms(space[3]) },
  tiles: { flexDirection: 'row', gap: ms(space[4]) },
  tile: { flex: 1, padding: ms(space[3]), gap: ms(space[1]), backgroundColor: color.surface },
  tileValue: { fontFamily: font.heading, fontSize: ms(text.headlineMd.fontSize), lineHeight: ms(text.headlineMd.lineHeight), color: color.error },
  label: { ...labelCaps, color: color.onSurfaceVariant },
  hint: { fontFamily: font.mono, fontSize: ms(10), color: color.outline, textTransform: 'uppercase' },
  skeleton: { width: '100%', backgroundColor: color.surfaceHighest },
  sectionTitle: { fontFamily: font.heading, fontSize: ms(text.headlineMd.fontSize), lineHeight: ms(text.headlineMd.lineHeight), color: color.onSurface, textTransform: 'uppercase' },
  empty: { ...bodySm, color: color.onSurfaceVariant, textAlign: 'center', paddingVertical: ms(space[4]), borderWidth: ms(3), borderStyle: 'dashed', borderColor: color.border },
  tabs: { flexDirection: 'row', gap: ms(space[1]), padding: ms(space[1]), backgroundColor: color.border },
  tab: { flex: 1, minHeight: ms(44), alignItems: 'center', justifyContent: 'center', backgroundColor: color.surface },
  tabActive: { backgroundColor: color.primary, boxShadow: shadow.toggleActive },
  tabText: { ...labelCaps, color: color.onSurfaceVariant },
  tabTextActive: { color: color.onPrimary },
  inset: { gap: ms(space[3]), backgroundColor: color.surfaceLowest, padding: ms(space[3]), borderWidth: ms(3), borderColor: color.border },
  body: { ...bodySm, color: color.onSurface },
  small: { fontFamily: font.body, fontSize: ms(11), lineHeight: ms(16), color: color.onSurfaceVariant },
  vaultName: { ...labelCaps, color: color.onSurface },
  savings: { fontFamily: font.heading, fontSize: ms(18), color: color.primary },
  budget: { gap: ms(space[1]) },
  budgetNote: { flexDirection: 'row', justifyContent: 'space-between', gap: ms(space[2]) },
  note: { fontFamily: font.mono, fontSize: ms(10), color: color.onSurfaceVariant, textTransform: 'uppercase' },
  rank: { width: ms(16), textAlign: 'center', fontFamily: font.heading, fontSize: ms(16), color: color.outline },
  drainIcon: { padding: ms(space[2]), borderWidth: ms(3), borderColor: color.border },
  drainBody: { gap: ms(2) },
  drainAmount: { ...labelCaps, color: color.error },
  relativeTrack: { height: ms(4), marginTop: ms(space[1]), backgroundColor: color.border },
  relativeFill: { height: '100%', backgroundColor: color.error },
});
