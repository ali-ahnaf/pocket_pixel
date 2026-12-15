import type { EmailTemplateDto, GmailLabelDto, TagDto, VaultGmailWatcherDto, WatcherSource } from '@expense-tracker/shared';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ms } from 'react-native-size-matters';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';
import { BackButton } from '../../../components/BackButton';
import { ListenerSheet } from '../../../components/settings/ListenerSheet';
import { StatusNote } from '../../../components/settings/StatusNote';
import { settingsStyles } from '../../../components/settings/SettingsWindow';
import { TemplateFlow } from '../../../components/settings/TemplateFlow';
import { useLocalUserId } from '../../../hooks/DatabaseProvider';
import { emailTemplatesService, gmailService, logger, tagsService, vaultsService, vaultWatchersService } from '../../../services';
import { color, font, gutter, space } from '../../../theme';

const GRID = ms(24);

/** Faint 24px grid behind the flow, like the mockup's CSS background. */
function GridBackground() {
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Defs>
        <Pattern id="grid" width={GRID} height={GRID} patternUnits="userSpaceOnUse">
          <Path d={`M0 1H${GRID}M1 0V${GRID}`} stroke={color.gridLine} strokeWidth={2} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#grid)" />
    </Svg>
  );
}

/** The automation flow of every Gmail (or, with `source=sms`, SMS) listener on one vault, reached from the vault's card on the Gmail or SMS screen. Listeners are added and edited here. */
export default function VaultAutomationScreen() {
  const insets = useSafeAreaInsets();
  const userId = useLocalUserId();
  const { vaultId, source = 'gmail' } = useLocalSearchParams<{ vaultId: string; source?: WatcherSource }>();
  const isSms = source === 'sms';

  const [vaultName, setVaultName] = useState('');
  const [labels, setLabels] = useState<GmailLabelDto[]>([]);
  const [tags, setTags] = useState<TagDto[]>([]);
  const [watchers, setWatchers] = useState<VaultGmailWatcherDto[]>([]);
  const [templates, setTemplates] = useState<EmailTemplateDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // `watcher: undefined` opens the sheet to add a listener.
  const [sheet, setSheet] = useState<{ watcher?: VaultGmailWatcherDto } | null>(null);

  const reload = useCallback(() => {
    Promise.all([
      isSms ? [] : gmailService.listLabels(userId),
      vaultsService.list(userId),
      vaultWatchersService.listForUser(userId, source),
      tagsService.list(userId),
      emailTemplatesService.listForUser(userId),
    ])
      .then(([labelList, vaultList, watcherList, tagList, templateList]) => {
        setLabels(labelList);
        setVaultName(vaultList.find((vault) => vault.id === vaultId)?.name ?? '');
        setWatchers(watcherList.filter((watcher) => watcher.vaultId === vaultId));
        setTags(tagList);
        setTemplates(templateList);
      })
      .catch((err) => {
        logger.error('Load vault automation failed', { err });
        setError(err instanceof Error ? err.message : 'Something went wrong');
      })
      .finally(() => setLoading(false));
  }, [userId, vaultId, isSms, source]);

  useFocusEffect(reload);

  const labelName = (watcher: VaultGmailWatcherDto): string =>
    isSms ? (watcher.smsSender ?? '') : (labels.find((label) => label.id === watcher.gmailLabelId)?.name ?? watcher.gmailLabelName ?? watcher.gmailLabelId);

  return (
    <View style={styles.screen}>
      <GridBackground />
      <ScrollView
        // Safe-area padding is applied by hand below; "automatic" would add the top inset a second time on iOS.
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.content, { paddingTop: insets.top + ms(space[4]), paddingBottom: insets.bottom + ms(space[8]) }]}
      >
        <BackButton label={isSms ? 'SMS' : 'Gmail'} />

        {error && <StatusNote tone="error" label={error} />}

        {loading ? (
          <Text style={settingsStyles.hint}>Loading automation…</Text>
        ) : (
          <>
            {watchers.map((watcher, index) =>
              watcher.id ? (
                <View key={watcher.id} style={styles.listener}>
                  <Text style={styles.listenerLabel}>Listener {index + 1}</Text>
                  <TemplateFlow
                    watcher={{ ...watcher, id: watcher.id }}
                    labelName={labelName(watcher)}
                    vaultName={vaultName}
                    templates={templates.filter((template) => template.watcherId === watcher.id)}
                    tags={tags}
                    onChanged={reload}
                    onError={setError}
                    onEditListener={() => setSheet({ watcher })}
                  />
                </View>
              ) : null,
            )}
            <Pressable accessibilityRole="button" accessibilityLabel="Add listener" onPress={() => setSheet({})} style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
              <Text style={styles.addText}>
                {watchers.length === 0 ? (isSms ? 'No trigger yet. Tap to add an SMS sender' : 'No trigger yet. Tap to pick a Gmail label or folder') : '+ Add listener'}
              </Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      {sheet && <ListenerSheet vaultId={vaultId} watcher={sheet.watcher} labels={labels} source={source} onChanged={reload} onClose={() => setSheet(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { paddingHorizontal: ms(gutter), gap: ms(space[8]) },
  listener: { gap: ms(space[2]) },
  listenerLabel: { fontFamily: font.mono, fontSize: ms(11), color: color.onSurfaceVariant, textTransform: 'uppercase', letterSpacing: 1 },
  add: { borderWidth: ms(4), borderColor: color.border, borderStyle: 'dashed', padding: ms(space[4]), alignItems: 'center' },
  addText: { fontFamily: font.mono, fontSize: ms(12), color: color.primary, textTransform: 'uppercase', textAlign: 'center' },
  pressed: { transform: [{ translateY: 2 }] },
});
