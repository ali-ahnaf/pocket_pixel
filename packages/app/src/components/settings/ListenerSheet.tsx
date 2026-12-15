import type { GmailLabelDto, VaultGmailWatcherDto, WatcherSource } from '@expense-tracker/shared';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { useLocalUserId } from '../../hooks/DatabaseProvider';
import { vaultWatchersService } from '../../services';
import { color, font, space, text } from '../../theme';
import { BottomSheetModal } from '../BottomSheetModal';
import { Button } from '../Button';
import { Dropdown } from '../Dropdown';
import { Input } from '../Input';
import { SheetHeader } from '../SheetHeader';

export interface ListenerSheetProps {
  vaultId: string;
  /** Absent when adding a new listener. */
  watcher?: VaultGmailWatcherDto;
  labels: GmailLabelDto[];
  /** An SMS listener is triggered by a sender instead of a Gmail label. Defaults to Gmail. */
  source?: WatcherSource;
  /** Called after the listener is saved or removed so the screen can reload. */
  onChanged: () => void;
  onClose: () => void;
}

const NO_LABEL: GmailLabelDto = { id: '', name: 'Select a label or folder…' };

/**
 * Edits a listener's trigger: the Gmail label and an optional subject filter, or for SMS the sender and an optional text filter. The AI fallback's guidance and
 * billing day are edited on the flow's AI node, so they are passed through unchanged here.
 */
export function ListenerSheet({ vaultId, watcher, labels, source = 'gmail', onChanged, onClose }: ListenerSheetProps) {
  const userId = useLocalUserId();
  const [gmailLabelId, setGmailLabelId] = useState(watcher?.gmailLabelId ?? '');
  const [smsSender, setSmsSender] = useState(watcher?.smsSender ?? '');
  const isSms = source === 'sms';
  const [subjectFilter, setSubjectFilter] = useState(watcher?.subjectFilter ?? '');
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (close: () => void): Promise<void> => {
    if (isSms ? !smsSender.trim() : !gmailLabelId) {
      setError(isSms ? 'Enter the SMS sender' : 'Pick a Gmail label or folder');
      return;
    }
    setBusy(true);
    try {
      await vaultWatchersService.upsert(
        userId,
        vaultId,
        {
          source,
          smsSender: isSms ? smsSender.trim() : undefined,
          gmailLabelId,
          gmailLabelName: labels.find((label) => label.id === gmailLabelId)?.name,
          subjectFilter: subjectFilter.trim() || undefined,
          // upsert overwrites every field, so keep the AI fallback settings as they are.
          guidanceHint: watcher?.guidanceHint ?? undefined,
          transactionDay: watcher?.transactionDay ?? undefined,
        },
        watcher?.id,
      );
      onChanged();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saving the listener failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (close: () => void): Promise<void> => {
    if (!watcher?.id) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    setBusy(true);
    try {
      await vaultWatchersService.remove(userId, watcher.id);
      onChanged();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Removing the listener failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheetModal onClose={onClose}>
      {(close) => (
        <>
          <SheetHeader title={`${watcher ? 'Edit' : 'New'} ${isSms ? 'SMS ' : ''}Listener`} icon="Zap" onClose={close} />

          {isSms ? (
            <View style={styles.field}>
              <Input label="Sender" value={smsSender} onChangeText={setSmsSender} placeholder="e.g. BRAC BANK" autoCapitalize="characters" autoCorrect={false} />
              <Text style={styles.fieldHint}>Exactly as it shows in your messages app. Case does not matter.</Text>
            </View>
          ) : (
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Gmail label or folder</Text>
              <Dropdown
                options={labels}
                value={labels.find((label) => label.id === gmailLabelId) ?? NO_LABEL}
                onChange={(label) => setGmailLabelId(label.id)}
                keyExtractor={(label) => label.id}
                accessibilityLabel="Gmail label or folder"
                renderValue={(label) => <Text style={[styles.optionText, !label.id && styles.placeholder]}>{label.name}</Text>}
                renderOption={(label) => <Text style={styles.optionText}>{label.name}</Text>}
              />
            </View>
          )}

          <View style={styles.field}>
            <Input
              label={isSms ? 'Text filter (optional)' : 'Subject filter (optional)'}
              value={subjectFilter}
              onChangeText={setSubjectFilter}
              placeholder={isSms ? 'e.g. debited. Leave blank to match any text' : 'e.g. Debit Alert. Leave blank to match any subject'}
            />
            <Text style={styles.fieldHint}>
              {isSms ? 'Case-insensitive. Only texts that contain this go through this listener.' : 'Case-insensitive. Only emails whose subject contains this go through this listener.'}
            </Text>
          </View>

          {error && <Text style={styles.bad}>{error}</Text>}

          <Button label={busy ? 'Saving…' : 'Save Listener'} variant="primary" size="lg" disabled={busy} onPress={() => handleSave(close)} />
          {watcher && <Button label={confirmRemove ? 'Tap Again To Remove' : 'Remove Listener'} icon="Trash" variant="danger" disabled={busy} onPress={() => handleRemove(close)} />}
        </>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  field: { gap: ms(space[1]) },
  fieldLabel: {
    fontFamily: font.mono,
    fontSize: ms(text.labelCaps.fontSize),
    lineHeight: ms(text.labelCaps.lineHeight),
    color: color.onSurfaceVariant,
    textTransform: 'uppercase',
    marginBottom: ms(space[1]),
  },
  fieldHint: { fontFamily: font.body, fontSize: ms(11), lineHeight: ms(15), color: color.onSurfaceVariant },
  optionText: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), color: color.onSurface },
  placeholder: { color: color.onSurfaceVariant },
  bad: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.error },
});
