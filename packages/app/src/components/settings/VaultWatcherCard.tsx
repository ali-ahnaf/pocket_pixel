import type { GmailLabelDto, VaultGmailWatcherDto, WatcherSource } from '@expense-tracker/shared';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { color, font, space, text } from '../../theme';
import { Button } from '../Button';
import { IconText } from '../IconText';
import { settingsStyles } from './SettingsWindow';

export interface VaultWatcherCardProps {
  vault: { id: string; name: string };
  /** The vault's watchers, oldest first. */
  watchers: VaultGmailWatcherDto[];
  labels: GmailLabelDto[];
  /** Which kind of listeners the card shows. Defaults to Gmail. */
  source?: WatcherSource;
}

/**
 * One card per vault: a one-line summary of each Gmail watcher ("listener") and a button to the vault's
 * automation page, where listeners and their templates are added and edited.
 */
export function VaultWatcherCard({ vault, watchers, labels, source = 'gmail' }: VaultWatcherCardProps) {
  const router = useRouter();
  const isSms = source === 'sms';
  const labelName = (watcher: VaultGmailWatcherDto): string =>
    isSms ? `From ${watcher.smsSender ?? ''}` : (labels.find((label) => label.id === watcher.gmailLabelId)?.name ?? watcher.gmailLabelName ?? watcher.gmailLabelId);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <IconText icon="Vault" iconSize={20} numberOfLines={1} style={styles.vaultName}>
          {vault.name}
        </IconText>
        {watchers.length > 0 && (
          <IconText icon="Check" numberOfLines={1} style={styles.attached}>
            {watchers.length === 1 ? '1 listener' : `${watchers.length} listeners`}
          </IconText>
        )}
      </View>

      <View style={styles.body}>
        {watchers.length === 0 ? (
          <Text style={settingsStyles.hint}>
            {isSms ? "No listener yet. Enter a bank SMS sender to start logging this vault's bank texts." : "No listener yet. Pick a Gmail label or folder to start logging this vault's bank emails."}
          </Text>
        ) : (
          watchers.map((watcher, index) => (
            <Text key={watcher.id ?? index} numberOfLines={1} style={styles.listener}>
              {labelName(watcher)}
              {watcher.subjectFilter ? ` · ${isSms ? 'text' : 'subject'} "${watcher.subjectFilter}"` : ''}
            </Text>
          ))
        )}
        <Button
          label={watchers.length === 0 ? 'Set Up Automation' : 'Automation'}
          icon="Zap"
          variant={watchers.length === 0 ? 'primary' : 'secondary'}
          onPress={() => router.push({ pathname: '/settings/automation/[vaultId]', params: { vaultId: vault.id, source } })}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: ms(4), borderColor: color.border, backgroundColor: color.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: ms(space[2]),
    borderBottomWidth: ms(4),
    borderColor: color.border,
    backgroundColor: color.surfaceHigh,
    paddingHorizontal: ms(space[4]),
    paddingVertical: ms(space[3]),
  },
  vaultName: { flexShrink: 1, fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(16), color: color.onSurface, textTransform: 'uppercase', letterSpacing: 0.6 },
  attached: { flexShrink: 0, maxWidth: '50%', fontFamily: font.mono, fontSize: ms(11), color: color.primary, textTransform: 'uppercase' },
  body: { paddingHorizontal: ms(space[4]), paddingVertical: ms(space[4]), gap: ms(space[3]) },
  listener: { fontFamily: font.mono, fontSize: ms(12), lineHeight: ms(16), color: color.onSurfaceVariant },
});
