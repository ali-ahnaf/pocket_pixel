import type { VaultDto, VaultGmailWatcherDto } from '@expense-tracker/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ms } from 'react-native-size-matters';
import { BackButton } from '../../components/BackButton';
import { Button } from '../../components/Button';
import { PixelIcon } from '../../components/PixelIcon';
import { SettingsWindow, settingsStyles } from '../../components/settings/SettingsWindow';
import { StatusNote } from '../../components/settings/StatusNote';
import { VaultWatcherCard } from '../../components/settings/VaultWatcherCard';
import { useLocalUserId } from '../../hooks/DatabaseProvider';
import { logger, smsService, vaultsService, vaultWatchersService } from '../../services';
import { color, gutter, space } from '../../theme';

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : 'Something went wrong');

/** SMS automations, the Android counterpart of the Gmail screen: grant SMS access, then attach SMS listeners to vaults. */
export default function SmsSettingsScreen() {
  const insets = useSafeAreaInsets();
  const userId = useLocalUserId();

  const [permitted, setPermitted] = useState<boolean | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vaults, setVaults] = useState<VaultDto[]>([]);
  const [watchers, setWatchers] = useState<VaultGmailWatcherDto[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    Promise.all([smsService.hasPermission(), vaultsService.list(userId), vaultWatchersService.listForUser(userId, 'sms')])
      .then(([granted, vaultList, watcherList]) => {
        setPermitted(granted);
        setVaults(vaultList);
        setWatchers(watcherList);
      })
      .catch((err) => {
        logger.error('Load SMS settings failed', { err });
        setError(errorMessage(err));
      })
      .finally(() => setLoading(false));
  }, [userId]);

  useFocusEffect(reload);

  const handleGrant = async (): Promise<void> => {
    setError(null);
    setRequesting(true);
    try {
      setPermitted(await smsService.requestPermission());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRequesting(false);
    }
  };

  return (
    <ScrollView
      // Safe-area padding is applied by hand below; "automatic" would add the top inset a second time on iOS.
      contentInsetAdjustmentBehavior="never"
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + ms(space[4]), paddingBottom: insets.bottom + ms(space[8]) }]}
    >
      <BackButton />

      <SettingsWindow icon="MessageCircle" title="SMS Access">
        <View style={settingsStyles.section}>
          <Text style={settingsStyles.hint}>
            Let the app read your SMS inbox so bank alert texts can be logged as transactions. Texts are read on this phone only and only from the senders you add below.
          </Text>

          {!smsService.isAvailable() && <StatusNote tone="error" icon="TriangleAlert" label="SMS reading needs the Android app build." />}
          {permitted && <StatusNote tone="success" icon="Check" label="SMS access granted" />}
          {permitted === false && smsService.isAvailable() && <StatusNote label="If Android stops asking, allow SMS for this app in system settings." />}
          {error && <StatusNote tone="error" label={error} />}

          {!permitted && smsService.isAvailable() && <Button label={requesting ? 'Asking…' : 'Allow SMS Access'} variant="primary" size="lg" disabled={requesting} onPress={handleGrant} />}
        </View>

        <View style={[settingsStyles.section, settingsStyles.dividerTop]}>
          <View style={settingsStyles.titleRow}>
            <PixelIcon name="Bell" size={ms(24)} />
            <Text accessibilityRole="header" style={settingsStyles.sectionTitle}>
              Bank SMS Watch
            </Text>
          </View>

          <Text style={settingsStyles.hint}>
            Attach one or more SMS listeners to a vault. Add templates to a listener to log matching texts on this device, instantly. AI can read the texts no template matches.
          </Text>

          <StatusNote label="Checks for new texts each time you open the app" />

          {loading ? (
            <Text style={settingsStyles.hint}>Loading vaults…</Text>
          ) : vaults.length === 0 ? (
            <Text style={settingsStyles.hint}>No vaults yet. Create a vault first.</Text>
          ) : (
            <View style={styles.cards}>
              {vaults.map((vault) => (
                <VaultWatcherCard key={vault.id} vault={vault} watchers={watchers.filter((w) => w.vaultId === vault.id)} labels={[]} source="sms" />
              ))}
            </View>
          )}
        </View>
      </SettingsWindow>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { paddingHorizontal: ms(gutter), gap: ms(space[4]) },
  cards: { gap: ms(space[4]) },
});
