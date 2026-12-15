import type { EmailTemplateDateFormat, EmailTemplateDto, TagDto, WatcherSource } from '@expense-tracker/shared';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { useLocalUserId } from '../../hooks/DatabaseProvider';
import { matchTemplate, parseWithTemplates, type PlaceholderSuggestion, suggestPlaceholders, validateTemplate } from '../../lib/gmail/email-template';
import { emailTemplatesService, gmailService, pendingGmailExpenseService, smsService } from '../../services';
import { color, font, space, text } from '../../theme';
import { BottomSheetModal } from '../BottomSheetModal';
import { Button } from '../Button';
import { Dropdown } from '../Dropdown';
import { TagPicker } from '../home/TagPicker';
import { IconText } from '../IconText';
import { Input } from '../Input';
import { SheetHeader } from '../SheetHeader';
import { TransactionTypeToggle } from '../TransactionTypeToggle';
import { settingsStyles } from './SettingsWindow';

export interface EmailTemplateSheetProps {
  /** The listener the template belongs to. `transactionDay` pre-fills the billing day of a new template. */
  watcher: { id: string; gmailLabelId: string; transactionDay?: number | null; source?: WatcherSource; smsSender?: string | null };
  /** The template to edit, or null to add one. */
  template: EmailTemplateDto | null;
  tags: TagDto[];
  /** New template only: the email or text to start from, used as the sample and the first draft of the body. */
  initialSample?: string;
  /** Called after a save or delete so the screen can reload. */
  onSaved: () => void;
  onClose: () => void;
}

/** A recent email or SMS to pick as the sample. An SMS carries its text; an email is fetched when picked. */
interface RecentItem {
  readonly id: string;
  readonly title: string | null;
  readonly text?: string;
}

const PLACEHOLDERS = [
  { token: '{amount}', required: true },
  { token: '{date}', required: false },
  { token: '{merchant}', required: false },
  { token: '{card_last4}', required: false },
  { token: '{any}', required: false },
];

const DATE_FORMATS: { id: EmailTemplateDateFormat; label: string }[] = [
  { id: 'DMY', label: 'DD/MM/YYYY' },
  { id: 'MDY', label: 'MM/DD/YYYY' },
  { id: 'YMD', label: 'YYYY-MM-DD' },
];

/** Add or edit one email template: paste a real email, swap the changing parts for placeholders, and check it on a sample. Mount to open. */
export function EmailTemplateSheet({ watcher, template, tags, initialSample, onSaved, onClose }: EmailTemplateSheetProps) {
  const userId = useLocalUserId();
  const [name, setName] = useState(template?.name ?? '');
  const [body, setBody] = useState(template?.body ?? initialSample ?? '');
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [dateFormat, setDateFormat] = useState(DATE_FORMATS.find((format) => format.id === template?.dateFormat) ?? DATE_FORMATS[0]);
  const [isExpense, setIsExpense] = useState(template?.type !== 'income');
  const [selectedTags, setSelectedTags] = useState<TagDto[]>(tags.filter((t) => template?.tagIds.includes(t.id)));
  const [billingDay, setBillingDay] = useState((template ? template.billingDay : watcher.transactionDay)?.toString() ?? '');
  const [sample, setSample] = useState(template?.sampleEmail ?? initialSample ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSms = watcher.source === 'sms';
  // The listener's recent emails or texts while the picker is open, null while it is closed.
  const [recent, setRecent] = useState<RecentItem[] | null>(null);
  // A new template loads the recent list on mount, so it starts in the loading state.
  const [picking, setPicking] = useState(!template && !initialSample);

  const parsedDay = billingDay.trim() ? Number(billingDay) : null;

  // Inserts a placeholder where the cursor is, then moves the cursor after it.
  const insert = (token: string): void => {
    setBody(body.slice(0, selection.start) + token + body.slice(selection.end));
    const cursor = selection.start + token.length;
    setSelection({ start: cursor, end: cursor });
  };

  const listRecent = async (): Promise<RecentItem[]> =>
    isSms
      ? (await smsService.listRecent(watcher.smsSender ?? '')).map((sms) => ({ id: sms.id, title: sms.body.replace(/\s+/g, ' ').trim(), text: sms.body }))
      : (await gmailService.listRecentMessages(userId, watcher.gmailLabelId)).map((message) => ({ id: message.id, title: message.subject }));

  const recentError = (err: unknown): string => (err instanceof Error ? err.message : 'Loading recent emails failed');

  const loadRecent = async (): Promise<void> => {
    setPicking(true);
    setError(null);
    try {
      setRecent(await listRecent());
    } catch (err) {
      setError(recentError(err));
    } finally {
      setPicking(false);
    }
  };

  // Real values still in the body that can become placeholders. Applying one removes it from this list, since the body changes.
  const suggestions = useMemo(() => suggestPlaceholders(body), [body]);

  const applySuggestion = (suggestion: PlaceholderSuggestion): void => {
    setBody(body.slice(0, suggestion.start) + suggestion.token + body.slice(suggestion.end));
    setDateFormat((current) => DATE_FORMATS.find((format) => format.id === suggestion.dateFormat) ?? current);
  };

  // A new template opens with the list already showing, so the first step is picking a real email, not pasting.
  useEffect(() => {
    if (template || initialSample) return;
    let active = true;
    listRecent()
      .then(
        (items) => active && setRecent(items),
        (err) => active && setError(recentError(err)),
      )
      .finally(() => active && setPicking(false));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on mount
  }, []);

  // Fills the sample with the email text exactly as sync reads it. A body already written is kept; an empty one starts from the email.
  const pickRecent = async (message: RecentItem): Promise<void> => {
    setPicking(true);
    setError(null);
    try {
      const bodyText = message.text ?? (await pendingGmailExpenseService.getMessageEmail(userId, watcher.gmailLabelId, message.id)).bodyText;
      setSample(bodyText);
      if (!body.trim()) setBody(bodyText);
      setRecent(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Loading the email failed');
    } finally {
      setPicking(false);
    }
  };

  // The live check runs the same code sync uses, so what it shows is what a real email would log.
  const check = useMemo(() => {
    if (!body.trim()) return { status: 'empty' as const };
    const problem = validateTemplate(body);
    if (problem) return { status: 'invalid' as const, problem };
    if (!sample.trim()) return { status: 'no-sample' as const };

    const draft: EmailTemplateDto = {
      id: 'draft',
      watcherId: watcher.id,
      name: name.trim() || 'Template',
      body,
      dateFormat: dateFormat.id,
      type: isExpense ? 'expense' : 'income',
      tagIds: selectedTags.map((t) => t.id),
      billingDay: parsedDay,
      sampleEmail: null,
    };
    const email = { bodyText: sample, emailDate: null };
    const result = parseWithTemplates([draft], email, new Set(tags.map((t) => t.id)));
    return result ? { status: 'match' as const, result, fields: matchTemplate(draft, sample) } : { status: 'no-match' as const };
  }, [body, sample, name, dateFormat, isExpense, selectedTags, parsedDay, tags, watcher.id]);

  const handleSave = async (close: () => void): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await emailTemplatesService.save(
        userId,
        watcher.id,
        { name, body, dateFormat: dateFormat.id, type: isExpense ? 'expense' : 'income', tagIds: selectedTags.map((t) => t.id), billingDay: parsedDay, sampleEmail: sample },
        template?.id,
      );
      onSaved();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saving the template failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (close: () => void): Promise<void> => {
    if (!template) return;
    setBusy(true);
    try {
      await emailTemplatesService.remove(userId, template.id);
      onSaved();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Removing the template failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheetModal onClose={onClose}>
      {(close) => (
        <>
          <SheetHeader title={template ? 'Edit Template' : 'New Template'} icon="FileText" onClose={close} />

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
            <Input label="Name" value={name} onChangeText={setName} placeholder="e.g. City Bank credit card" maxLength={100} />

            <View style={styles.field}>
              <Button
                label={picking ? 'Loading…' : recent ? `Hide recent ${isSms ? 'texts' : 'emails'}` : `Pick a recent ${isSms ? 'text' : 'email'}`}
                icon={isSms ? 'MessageCircle' : 'Mail'}
                variant="secondary"
                size="sm"
                disabled={picking}
                onPress={() => (recent ? setRecent(null) : loadRecent())}
              />
              {recent?.length === 0 && <Text style={settingsStyles.hint}>{isSms ? 'No texts from this sender, or SMS access is off.' : "No emails on this listener's label."}</Text>}
              {recent?.map((message) => (
                <Pressable
                  key={message.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${message.title ?? 'email with no subject'}`}
                  onPress={() => pickRecent(message)}
                  style={({ pressed }) => [styles.recentItem, pressed && styles.pressed]}
                >
                  <Text style={styles.recentSubject} numberOfLines={1}>
                    {message.title ?? 'No subject'}
                  </Text>
                </Pressable>
              ))}
              <Text style={settingsStyles.hint}>Pick one of your real {isSms ? 'texts' : 'emails'} to fill the template with the text sync reads. You can also paste text into the body yourself.</Text>
            </View>

            <View style={styles.field}>
              <Input
                label={isSms ? 'SMS text' : 'Email body'}
                value={body}
                onChangeText={setBody}
                selection={selection}
                onSelectionChange={(event) => setSelection(event.nativeEvent.selection)}
                placeholder="Paste a real email, then replace the parts that change with placeholders"
                multiline
                textAlignVertical="top"
                autoCorrect={false}
                spellCheck={false}
                autoCapitalize="none"
                style={styles.bodyInput}
              />
              {suggestions.length > 0 && (
                <>
                  <Text style={settingsStyles.hint}>Found in your email. Tap to turn it into a placeholder:</Text>
                  <View style={styles.chips}>
                    {suggestions.map((suggestion) => (
                      <Pressable
                        key={suggestion.token}
                        accessibilityRole="button"
                        accessibilityLabel={`Use ${suggestion.token} for ${suggestion.value}`}
                        onPress={() => applySuggestion(suggestion)}
                        style={({ pressed }) => [styles.chip, styles.suggestion, pressed && styles.pressed]}
                      >
                        <Text style={styles.chipText}>
                          {suggestion.value} as {suggestion.token}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
              <View style={styles.chips}>
                {PLACEHOLDERS.map(({ token, required }) => (
                  <Pressable
                    key={token}
                    accessibilityRole="button"
                    accessibilityLabel={`Insert ${token}`}
                    onPress={() => insert(token)}
                    style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                  >
                    <Text style={styles.chipText}>
                      {token}
                      {required ? ' *' : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={settingsStyles.hint}>Tap a chip to insert it at the cursor. {'{any}'} skips text that changes. * is required.</Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Date format in the email</Text>
              <Dropdown
                options={DATE_FORMATS}
                value={dateFormat}
                onChange={setDateFormat}
                keyExtractor={(format) => format.id}
                accessibilityLabel="Date format"
                renderValue={(format) => <Text style={styles.optionText}>{format.label}</Text>}
                renderOption={(format) => <Text style={styles.optionText}>{format.label}</Text>}
              />
              <Text style={settingsStyles.hint}>Only used when the body has {'{date}'}. Without it, the date Gmail received the email is used.</Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Type</Text>
              <TransactionTypeToggle isExpense={isExpense} onChange={setIsExpense} />
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Tag</Text>
              <TagPicker tags={tags} selected={selectedTags} onChange={setSelectedTags} />
            </View>

            <View style={styles.field}>
              <Input label="Billing day (optional)" value={billingDay} onChangeText={setBillingDay} placeholder="e.g. 25. Blank keeps the email's date" keyboardType="number-pad" maxLength={2} />
              <Text style={settingsStyles.hint}>On or before this day books on this day of the same month. After it, on this day of the next month. Short months use their last day.</Text>
            </View>

            <Input
              label="Check against a sample email"
              value={sample}
              onChangeText={setSample}
              placeholder="Paste an example email to test this template"
              multiline
              textAlignVertical="top"
              autoCorrect={false}
              spellCheck={false}
              autoCapitalize="none"
              style={styles.sampleInput}
            />

            <View style={styles.resultBox}>
              {check.status === 'empty' && <Text style={styles.muted}>Add a template body to test it.</Text>}
              {check.status === 'invalid' && <Text style={styles.bad}>{check.problem}</Text>}
              {check.status === 'no-sample' && <Text style={styles.muted}>Paste a sample email to test this template.</Text>}
              {check.status === 'no-match' && <Text style={styles.bad}>No match. The sample does not fit this template.</Text>}
              {check.status === 'match' && (
                <>
                  <IconText icon="Check" style={styles.good}>
                    Match
                  </IconText>
                  {[
                    ['Amount', check.result.parsed.amount],
                    ['Merchant', check.fields?.merchant],
                    ['Card', check.fields?.cardLast4],
                    ['Booked on', check.result.parsed.date],
                  ]
                    .filter(([, value]) => value !== null && value !== undefined)
                    .map(([label, value]) => (
                      <View key={label} style={styles.row}>
                        <Text style={styles.rowLabel}>{label}</Text>
                        <Text style={styles.rowValue}>{value}</Text>
                      </View>
                    ))}
                  {!check.result.dateFromBody && <Text style={settingsStyles.hint}>No date was read from the email, so a real email books on the date Gmail received it. This check uses today.</Text>}
                </>
              )}
            </View>

            {error && <Text style={styles.bad}>{error}</Text>}
          </ScrollView>

          <Button label={busy ? 'Saving…' : 'Save Template'} variant="primary" size="lg" disabled={busy} onPress={() => handleSave(close)} />
          {template && <Button label="Delete Template" icon="Trash" variant="danger" disabled={busy} onPress={() => handleDelete(close)} />}
        </>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  // Fixed height so the sheet does not change size while it slides in.
  body: { height: ms(420) },
  bodyContent: { gap: ms(space[4]), paddingBottom: ms(space[2]) },
  field: { gap: ms(space[2]) },
  fieldLabel: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(text.labelCaps.lineHeight), color: color.onSurfaceVariant, textTransform: 'uppercase' },
  bodyInput: { height: ms(130), fontFamily: font.mono, fontSize: ms(12), lineHeight: ms(18) },
  sampleInput: { height: ms(100), fontFamily: font.mono, fontSize: ms(12), lineHeight: ms(18) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: ms(space[2]) },
  chip: { borderWidth: ms(4), borderColor: color.border, backgroundColor: color.surface, paddingHorizontal: ms(space[2]), paddingVertical: ms(2) },
  suggestion: { borderColor: color.primary },
  chipText: { fontFamily: font.mono, fontSize: ms(11), color: color.tertiary },
  recentItem: { minHeight: ms(44), justifyContent: 'center', padding: ms(space[3]), borderWidth: ms(4), borderColor: color.border, backgroundColor: color.surface },
  recentSubject: { fontFamily: font.bodyBold, fontSize: ms(text.bodySm.fontSize), color: color.onSurface },
  pressed: { transform: [{ translateY: 2 }] },
  optionText: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), color: color.onSurface },
  resultBox: { borderWidth: ms(4), borderColor: color.border, backgroundColor: color.surface, padding: ms(space[3]), gap: ms(space[2]) },
  good: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.primary, textTransform: 'uppercase' },
  bad: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.error },
  muted: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.onSurfaceVariant },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: ms(space[4]) },
  rowLabel: { fontFamily: font.body, fontSize: ms(12), color: color.onSurfaceVariant },
  rowValue: { flexShrink: 1, fontFamily: font.body, fontSize: ms(12), color: color.onSurface, textAlign: 'right' },
});
