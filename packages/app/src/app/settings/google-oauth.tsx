import type { GmailLabelDto, OAuthCredentialsStatusDto, TagDto, VaultDto, VaultGmailWatcherDto } from '@expense-tracker/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ms } from 'react-native-size-matters';
import { BackButton } from '../../components/BackButton';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { SettingsWindow, settingsStyles } from '../../components/settings/SettingsWindow';
import { RecentEmailsSection } from '../../components/settings/RecentEmailsSection';
import { StatusNote } from '../../components/settings/StatusNote';
import { VaultWatcherCard } from '../../components/settings/VaultWatcherCard';
import { useLocalUserId } from '../../hooks/DatabaseProvider';
import { gmailService, logger, tagsService, vaultsService, vaultWatchersService } from '../../services';
import { color, font, gutter, space } from '../../theme';
import { PixelIcon } from '../../components/PixelIcon';

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : 'Something went wrong');

const APP_PASSWORDS_URL = 'https://myaccount.google.com/apppasswords';

// Gmail connection screen (route name kept as google-oauth for existing links). The app reads mail over IMAP with a Gmail app password.
export default function GmailSettingsScreen() {
  const insets = useSafeAreaInsets();
  const userId = useLocalUserId();

  const [status, setStatus] = useState<OAuthCredentialsStatusDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  // null until the user types, so the field shows the saved address (prefilled on reconnect) without an effect.
  const [typedEmail, setTypedEmail] = useState<string | null>(null);
  const [appPassword, setAppPassword] = useState('');

  const [tags, setTags] = useState<TagDto[]>([]);
  const [vaults, setVaults] = useState<VaultDto[]>([]);
  const [watchers, setWatchers] = useState<VaultGmailWatcherDto[]>([]);
  const [watchLoading, setWatchLoading] = useState(true);

  // Loads the connection state and, once connected, the vaults, tags and watchers (all local, so no IMAP login is needed to show the page). Reused after a watcher is saved/removed.
  const load = useCallback(async (): Promise<void> => {
    const nextStatus = await gmailService.getStatus(userId);
    setStatus(nextStatus);
    if (!nextStatus.connected || nextStatus.reconnectRequired) return;

    setWatchLoading(true);
    try {
      const [vaultList, watcherList, tagList] = await Promise.all([vaultsService.list(userId), vaultWatchersService.listForUser(userId), tagsService.list(userId)]);
      setVaults(vaultList);
      setWatchers(watcherList);
      setTags(tagList);
    } finally {
      setWatchLoading(false);
    }
  }, [userId]);

  const reload = useCallback(() => {
    load().catch((err) => {
      logger.error('Load Gmail settings failed', { err });
      setError(errorMessage(err));
      // A rejected app password flips the stored status to reconnect; show that.
      gmailService.getStatus(userId).then(setStatus, () => undefined);
    });
  }, [load, userId]);

  useFocusEffect(reload);

  const email = typedEmail ?? status?.googleEmail ?? '';

  const handleConnect = async (): Promise<void> => {
    setError(null);
    setConnecting(true);
    try {
      await gmailService.connect(userId, email.trim(), appPassword);
      setTypedEmail(null);
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      // The password is never kept after an attempt, success or not.
      setAppPassword('');
      setConnecting(false);
    }
  };

  const disconnect = async (): Promise<void> => {
    setError(null);
    try {
      await gmailService.disconnect(userId);
      reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleDisconnect = (): void => {
    Alert.alert('Disconnect Gmail?', 'Bank alert emails will stop being imported until you connect again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: disconnect },
    ]);
  };

  const reconnectRequired = status?.reconnectRequired ?? false;
  const connected = (status?.connected ?? false) && !reconnectRequired;
  // Built from the saved listeners, so the recent emails do not wait for a folder listing from Gmail.
  const watchedLabels = useMemo<GmailLabelDto[]>(() => [...new Map(watchers.map((w) => [w.gmailLabelId, { id: w.gmailLabelId, name: w.gmailLabelName ?? w.gmailLabelId }])).values()], [watchers]);

  // The recent emails list is now the first IMAP call on this screen, so a rejected app password surfaces there.
  const handleRecentError = useCallback(
    (message: string): void => {
      setError(message);
      gmailService.getStatus(userId).then(setStatus, () => undefined);
    },
    [userId],
  );

  return (
    <ScrollView
      // Safe-area padding is applied by hand below; "automatic" would add the top inset a second time on iOS.
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + ms(space[4]), paddingBottom: insets.bottom + ms(space[8]) }]}
    >
      <BackButton />

      <SettingsWindow icon="Mail" title="Gmail Connection">
        <View style={settingsStyles.section}>
          {connected ? (
            <>
              <StatusNote tone="success" icon="Check" label={status?.googleEmail ? `Connected as ${status.googleEmail}` : 'Gmail connected'} />
              {error && <StatusNote tone="error" label={error} />}
              <Button label="Disconnect" variant="danger" size="md" onPress={handleDisconnect} />
            </>
          ) : (
            <>
              <Text style={settingsStyles.hint}>
                The app reads your bank alert emails over IMAP with a Gmail app password. Your Google account needs 2-Step Verification turned on. Create an app password at{' '}
                <Text accessibilityRole="link" style={styles.link} onPress={() => Linking.openURL(APP_PASSWORDS_URL)}>
                  {APP_PASSWORDS_URL}
                </Text>
                , then paste it below.
              </Text>

              {reconnectRequired && <StatusNote tone="error" icon="TriangleAlert" label="Your Gmail app password stopped working. Enter a new one to resume importing." />}
              {error && <StatusNote tone="error" label={error} />}

              <Input
                label="Gmail address"
                value={email}
                onChangeText={setTypedEmail}
                placeholder="you@gmail.com"
                keyboardType="email-address"
                textContentType="emailAddress"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Input label="App password" value={appPassword} onChangeText={setAppPassword} placeholder="16-letter app password" secureTextEntry autoCapitalize="none" autoCorrect={false} />

              <Button
                label={connecting ? 'Connecting…' : reconnectRequired ? 'Reconnect Gmail' : 'Connect Gmail'}
                variant="primary"
                size="lg"
                disabled={connecting || !email.trim() || !appPassword}
                onPress={handleConnect}
              />
            </>
          )}
        </View>

        {connected && (
          <View style={[settingsStyles.section, settingsStyles.dividerTop]}>
            <View style={settingsStyles.titleRow}>
              <PixelIcon name="Bell" size={ms(24)} />
              <Text accessibilityRole="header" style={settingsStyles.sectionTitle}>
                Bank Alert Watch
              </Text>
            </View>

            <Text style={settingsStyles.hint}>
              Attach one or more Gmail listeners (a Gmail label, or folder) to a vault. Add email templates to a listener to log matching emails on this device, instantly. AI can read the emails no
              template matches.
            </Text>

            <StatusNote label="Checks for new mail each time you open the app" />

            {watchLoading ? (
              <Text style={settingsStyles.hint}>Loading vaults…</Text>
            ) : vaults.length === 0 ? (
              <Text style={settingsStyles.hint}>No vaults yet. Create a vault first.</Text>
            ) : (
              <View style={styles.cards}>
                {vaults.map((vault) => (
                  <VaultWatcherCard key={vault.id} vault={vault} watchers={watchers.filter((w) => w.vaultId === vault.id)} labels={watchedLabels} />
                ))}
              </View>
            )}
          </View>
        )}

        {connected && !watchLoading && <RecentEmailsSection labels={watchedLabels} vaults={vaults} tags={tags} onError={handleRecentError} />}
      </SettingsWindow>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { paddingHorizontal: ms(gutter), gap: ms(space[4]) },
  cards: { gap: ms(space[4]) },
  link: { fontFamily: font.body, color: color.primary, textDecorationLine: 'underline' },
});
