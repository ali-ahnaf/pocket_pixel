import type { CreateRecurringInput, CreateTagInput, CreateVaultInput, GamificationProgressDto, RecurringDto, TagDto, VaultDto } from '@expense-tracker/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, SectionList, type SectionListRenderItem, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { AppBar } from '../../components/AppBar';
import { AvatarPickerModal } from '../../components/AvatarPickerModal';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Input } from '../../components/Input';
import { PixelIcon } from '../../components/PixelIcon';
import { ConfirmDeleteSheet } from '../../components/profile/ConfirmDeleteSheet';
import { DeleteVaultSheet } from '../../components/profile/DeleteVaultSheet';
import { ProfileHero } from '../../components/profile/ProfileHero';
import { type ProfileTab, ProfileTabs } from '../../components/profile/ProfileTabs';
import { QuestRow } from '../../components/profile/QuestRow';
import { RecurringQuestSheet } from '../../components/profile/RecurringQuestSheet';
import { SaveBar } from '../../components/profile/SaveBar';
import { TagFormSheet } from '../../components/profile/TagFormSheet';
import { TagRow } from '../../components/profile/TagRow';
import { VaultActionsSheet, type VaultAction } from '../../components/profile/VaultActionsSheet';
import { VaultCard } from '../../components/profile/VaultCard';
import { VaultFormSheet } from '../../components/profile/VaultFormSheet';
import { showToast } from '../../components/Toast';
import { useLocalUserId } from '../../hooks/DatabaseProvider';
import { useUser } from '../../hooks/useUser';
import { useWealth } from '../../hooks/useWealth';
import { formatCurrency } from '../../lib/formatters';
import { monthlyTotals, sortTagsByUsage } from '../../lib/profile';
import { RETRO_AVATARS } from '../../lib/static';
import { gamificationService, logger, recurringService, tagsService, usersService, vaultsService } from '../../services';
import { color, font, gutter, space, text } from '../../theme';

type Row =
  | { key: string; kind: 'head' }
  | { key: string; kind: 'group'; label: string }
  | { key: string; kind: 'vault'; vault: VaultDto }
  | { key: string; kind: 'quest'; quest: RecurringDto }
  | { key: string; kind: 'tag'; tag: TagDto }
  | { key: string; kind: 'note'; text: string };

interface Section {
  key: ProfileTab;
  data: Row[];
}

// Which sheet is open; only one at a time.
type Sheet =
  | { kind: 'avatar' }
  | { kind: 'vaultActions'; vault: VaultDto }
  | { kind: 'vault'; vault?: VaultDto }
  | { kind: 'deleteVault'; vault: VaultDto }
  | { kind: 'quest'; quest?: RecurringDto }
  | { kind: 'deleteQuest'; quest: RecurringDto }
  | { kind: 'tag'; tag?: TagDto }
  | { kind: 'deleteTag'; tag: TagDto };

const fail = (err: unknown): void => {
  logger.error('Profile action failed', { err });
  Alert.alert('Error', err instanceof Error ? err.message : 'Something went wrong');
};

const Spacer = (): React.JSX.Element => <View style={styles.spacer} />;

// Ported from packages/ui/src/app/profile/page.tsx.
export default function ProfileScreen() {
  const userId = useLocalUserId();
  const { user, reload: reloadUser } = useUser();
  const { tier, cue, poke } = useWealth({ greet: true });
  const [loading, setLoading] = useState(true);
  const [vaults, setVaults] = useState<VaultDto[]>([]);
  const [vaultBalances, setVaultBalances] = useState<Record<string, number>>({});
  const [tags, setTags] = useState<TagDto[]>([]);
  const [tagCounts, setTagCounts] = useState<Record<string, number>>({});
  const [quests, setQuests] = useState<RecurringDto[]>([]);
  const [progress, setProgress] = useState<GamificationProgressDto | null>(null);
  const [tab, setTab] = useState<ProfileTab>('vaults');
  const [tagSearch, setTagSearch] = useState('');
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftAvatar, setDraftAvatar] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const clearDraftsOnLoad = useRef(false);

  const playerName = draftName ?? user?.name ?? '';
  const avatar = draftAvatar ?? user?.avatar ?? RETRO_AVATARS[0];
  const dirty = !!user && (playerName.trim() !== user.name || avatar !== user.avatar);
  const closeSheet = (): void => setSheet(null);

  // A native modal cannot be presented while another is still dismissing, so swap sheets over two ticks.
  const swapSheet = (next: Sheet): void => {
    setSheet(null);
    setTimeout(() => setSheet(next), 0);
  };

  // Reload on focus so vaults or tags added from other tabs show up.
  useFocusEffect(
    useCallback(() => {
      Promise.all([
        vaultsService.list(userId),
        tagsService.list(userId),
        recurringService.list(userId),
        gamificationService.progress(userId),
        tagsService.transactionCounts(userId),
        vaultsService.netBalances(userId),
      ])
        .then(([v, t, q, p, c, b]) => {
          setProgress(p);
          setVaults(v);
          setVaultBalances(b);
          setTags(t);
          setTagCounts(c);
          setQuests(q);
        }, fail)
        .finally(() => setLoading(false));
    }, [userId]),
  );

  // After a save, drop the drafts only once the reloaded user is in, so the old name never flashes back.
  useEffect(() => {
    if (!clearDraftsOnLoad.current) return;
    clearDraftsOnLoad.current = false;
    setDraftName(null);
    setDraftAvatar(null);
  }, [user]);

  const saveProfile = (): void => {
    usersService.update(userId, { name: playerName.trim(), avatar }).then(() => {
      clearDraftsOnLoad.current = true;
      reloadUser();
      showToast('Profile saved', 'success');
    }, fail);
  };

  const discardProfile = (): void => {
    setDraftName(null);
    setDraftAvatar(null);
  };

  const saveVault = (input: CreateVaultInput, id?: string): void => {
    const op = id ? vaultsService.update(userId, id, input) : vaultsService.create(userId, input);
    op.then((saved) => setVaults((prev) => (id ? prev.map((v) => (v.id === id ? saved : v)) : [...prev, saved])), fail);
  };

  const setDefaultVault = (vaultId: string): void => {
    vaultsService.setDefault(userId, vaultId).then(() => setVaults((prev) => prev.map((v) => ({ ...v, isDefault: v.id === vaultId }))), fail);
  };

  // Web ignores the move/delete choice too and always just deletes the vault.
  const deleteVault = (id: string): void => {
    vaultsService.remove(userId, id).then(() => setVaults((prev) => prev.filter((v) => v.id !== id)), fail);
  };

  const saveQuest = (input: CreateRecurringInput, id?: string): void => {
    const op = id ? recurringService.update(userId, id, input) : recurringService.create(userId, input);
    op.then((saved) => {
      if (saved) setQuests((prev) => (id ? prev.map((q) => (q.id === id ? saved : q)) : [...prev, saved]));
    }, fail);
  };

  const deleteQuest = (id: string): void => {
    recurringService.remove(userId, id).then(() => setQuests((prev) => prev.filter((q) => q.id !== id)), fail);
  };

  const createTagForQuest = async (name: string): Promise<TagDto | null> => {
    try {
      const tag = await tagsService.create(userId, { name });
      setTags((prev) => [...prev, tag]);
      return tag;
    } catch (err) {
      fail(err);
      return null;
    }
  };

  const saveTag = (input: CreateTagInput, id?: string): void => {
    const op = id ? tagsService.update(userId, id, input) : tagsService.create(userId, input);
    op.then((saved) => setTags((prev) => (id ? prev.map((t) => (t.id === id ? saved : t)) : [...prev, saved])), fail);
  };

  const deleteTag = (id: string): void => {
    tagsService.remove(userId, id).then(() => setTags((prev) => prev.filter((t) => t.id !== id)), fail);
  };

  const pickVaultAction = (vault: VaultDto, action: VaultAction | null): void => {
    if (action === 'default') setDefaultVault(vault.id);
    if (action === 'edit') return swapSheet({ kind: 'vault', vault });
    if (action === 'delete') return swapSheet({ kind: 'deleteVault', vault });
    closeSheet();
  };

  const openVault = useCallback((vault: VaultDto) => setSheet({ kind: 'vaultActions', vault }), []);
  const editQuest = useCallback((quest: RecurringDto) => setSheet({ kind: 'quest', quest }), []);
  const editTag = useCallback((tag: TagDto) => setSheet({ kind: 'tag', tag }), []);

  const { income, expense } = monthlyTotals(quests);
  const netWorth = vaults.reduce((sum, vault) => sum + (vaultBalances[vault.id] ?? 0), 0);
  const maxTagCount = Math.max(0, ...tags.map((tag) => tagCounts[tag.id] ?? 0));

  const rows = useMemo((): Row[] => {
    const head: Row = { key: 'head', kind: 'head' };
    const note = (key: string, noteText: string): Row[] => [head, { key, kind: 'note', text: noteText }];
    if (loading) return note('loading', 'Loading...');

    if (tab === 'vaults') return [head, ...vaults.map((vault): Row => ({ key: vault.id, kind: 'vault', vault }))];

    if (tab === 'quests') {
      if (quests.length === 0) return note('empty', 'No quests yet. Add rent or salary once and it logs itself.');
      const group = (type: RecurringDto['type'], label: string): Row[] => {
        const list = quests.filter((quest) => quest.type === type);
        return list.length === 0 ? [] : [{ key: `group-${type}`, kind: 'group', label }, ...list.map((quest): Row => ({ key: quest.id, kind: 'quest', quest }))];
      };
      return [head, ...group('expense', 'Gold spent'), ...group('income', 'Loot')];
    }

    if (tags.length === 0) return note('empty', 'No tags yet. Tags sort your drops into piles you can read.');
    const query = tagSearch.trim().toLowerCase();
    const found = sortTagsByUsage(tags, tagCounts).filter((tag) => tag.name.toLowerCase().includes(query));
    return found.length === 0 ? note('none', 'No tags found.') : [head, ...found.map((tag): Row => ({ key: tag.id, kind: 'tag', tag }))];
  }, [loading, tab, vaults, quests, tags, tagCounts, tagSearch]);

  const sections: Section[] = [{ key: tab, data: rows }];

  const renderHead = (): React.JSX.Element => {
    if (tab === 'vaults') {
      return (
        <View style={styles.head}>
          <View style={styles.headText}>
            <Text style={styles.caption}>Total in vaults</Text>
            <Text style={[styles.total, netWorth < 0 && styles.negative]} numberOfLines={1}>
              {netWorth < 0 ? '-' : ''}
              {formatCurrency(netWorth)}
            </Text>
          </View>
          <Button label="New vault" icon="Plus" onPress={() => setSheet({ kind: 'vault' })} />
        </View>
      );
    }
    if (tab === 'quests') {
      return (
        <View style={styles.headStack}>
          <View style={styles.head}>
            <Text style={[styles.caption, styles.headText]}>Repeats on its own</Text>
            <Button label="New quest" icon="Plus" onPress={() => setSheet({ kind: 'quest' })} />
          </View>
          <Card style={styles.summary}>
            <View style={styles.headText}>
              <Text style={styles.caption}>Out / month</Text>
              <Text style={[styles.total, styles.negative]} numberOfLines={1}>
                -{formatCurrency(expense)}
              </Text>
            </View>
            <View style={styles.headText}>
              <Text style={styles.caption}>In / month</Text>
              <Text style={styles.total} numberOfLines={1}>
                +{formatCurrency(income)}
              </Text>
            </View>
          </Card>
        </View>
      );
    }
    return (
      <View style={styles.head}>
        <View style={styles.headText}>
          <Input placeholder="Search tags..." value={tagSearch} onChangeText={setTagSearch} accessibilityLabel="Search tags" style={styles.searchInput} />
          <View style={styles.searchGlyph} pointerEvents="none">
            <PixelIcon name="Search" size={ms(18)} />
          </View>
        </View>
        <Button label="New" icon="Plus" onPress={() => setSheet({ kind: 'tag' })} />
      </View>
    );
  };

  const renderItem: SectionListRenderItem<Row, Section> = ({ item }) => {
    switch (item.kind) {
      case 'head':
        return renderHead();
      case 'group':
        return <Text style={styles.group}>{item.label}</Text>;
      case 'vault':
        return <VaultCard vault={item.vault} balance={vaultBalances[item.vault.id] ?? 0} onPress={openVault} />;
      case 'quest':
        return <QuestRow quest={item.quest} onPress={editQuest} />;
      case 'tag':
        return <TagRow tag={item.tag} transactionCount={tagCounts[item.tag.id] ?? 0} maxCount={maxTagCount} onPress={editTag} />;
      case 'note':
        return <Text style={styles.muted}>{item.text}</Text>;
    }
  };

  const header = (
    <ProfileHero
      name={playerName}
      onChangeName={setDraftName}
      avatar={avatar}
      tier={tier}
      cue={cue}
      onPokeAvatar={poke}
      onEditAvatar={() => setSheet({ kind: 'avatar' })}
      progress={progress}
      netWorth={netWorth}
      questNet={income - expense}
    />
  );

  return (
    <View style={styles.screen}>
      <AppBar />
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        renderSectionHeader={() => <ProfileTabs value={tab} onChange={setTab} counts={{ vaults: vaults.length, quests: quests.length, tags: tags.length }} />}
        ListHeaderComponent={header}
        ItemSeparatorComponent={Spacer}
        stickySectionHeadersEnabled
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}
      />
      {dirty && <SaveBar onDiscard={discardProfile} onSave={saveProfile} />}

      {sheet?.kind === 'avatar' && <AvatarPickerModal currentAvatar={avatar} onSelect={setDraftAvatar} onClose={closeSheet} />}
      {sheet?.kind === 'vaultActions' && <VaultActionsSheet vault={sheet.vault} onSelect={(action) => pickVaultAction(sheet.vault, action)} />}
      {sheet?.kind === 'vault' && <VaultFormSheet vault={sheet.vault} onSave={(input) => saveVault(input, sheet.vault?.id)} onClose={closeSheet} />}
      {sheet?.kind === 'deleteVault' && <DeleteVaultSheet vaultName={sheet.vault.name} onDelete={() => deleteVault(sheet.vault.id)} onClose={closeSheet} />}
      {sheet?.kind === 'quest' && (
        <RecurringQuestSheet
          quest={sheet.quest}
          tags={tags}
          vaults={vaults}
          onSave={(input) => saveQuest(input, sheet.quest?.id)}
          onDelete={sheet.quest ? () => swapSheet({ kind: 'deleteQuest', quest: sheet.quest as RecurringDto }) : undefined}
          onCreateTag={createTagForQuest}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'deleteQuest' && (
        <ConfirmDeleteSheet
          title="Delete Quest"
          before="Are you sure you want to delete the recurring quest "
          name={sheet.quest.title || ''}
          after="? This action cannot be undone."
          onConfirm={() => deleteQuest(sheet.quest.id)}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'tag' && (
        <TagFormSheet
          tag={sheet.tag}
          onSave={(input) => saveTag(input, sheet.tag?.id)}
          onDelete={sheet.tag ? () => swapSheet({ kind: 'deleteTag', tag: sheet.tag as TagDto }) : undefined}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'deleteTag' && (
        <ConfirmDeleteSheet
          title="Delete Tag"
          before="Are you sure you want to delete the tag "
          name={sheet.tag.name}
          after="? Transactions using this tag will keep the tag data, but it will be removed from your list of available tags."
          onConfirm={() => deleteTag(sheet.tag.id)}
          onClose={closeSheet}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  // Extra bottom room so the last row clears the floating save bar.
  content: { paddingHorizontal: ms(gutter), paddingTop: ms(space[4]), paddingBottom: ms(space[8] * 3) },
  spacer: { height: ms(space[3]) },
  muted: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurfaceVariant, textAlign: 'center', paddingVertical: ms(space[6]) },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: ms(space[3]) },
  headStack: { gap: ms(space[3]) },
  headText: { flex: 1 },
  caption: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(text.labelCaps.lineHeight), color: color.onSurfaceVariant, textTransform: 'uppercase' },
  total: { fontFamily: font.mono, fontSize: ms(text.headlineMd.fontSize), lineHeight: ms(text.headlineMd.lineHeight), color: color.primary },
  negative: { color: color.error },
  summary: { flexDirection: 'row', gap: ms(space[3]), padding: ms(space[3]) },
  group: {
    fontFamily: font.mono,
    fontSize: ms(text.labelCaps.fontSize),
    lineHeight: ms(text.labelCaps.lineHeight),
    color: color.onSurfaceVariant,
    textTransform: 'uppercase',
    marginTop: ms(space[1]),
  },
  searchInput: { paddingLeft: ms(36) },
  searchGlyph: { position: 'absolute', left: ms(space[3]), bottom: ms(12) },
});
