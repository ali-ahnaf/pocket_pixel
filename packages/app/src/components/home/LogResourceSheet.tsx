import type { ParsedEmailDto, TagDto, VaultDto } from '@expense-tracker/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { useLocalUserId } from '../../hooks/DatabaseProvider';
import { useDisplaySettings } from '../../hooks/useDisplaySettings';
import { aiService, gamificationService, logger, transactionsService } from '../../services';
import { color, font, shadow, space, text } from '../../theme';
import { BottomSheetModal } from '../BottomSheetModal';
import { Button } from '../Button';
import { Input } from '../Input';
import { PixelIcon } from '../PixelIcon';
import { TransactionTypeToggle } from '../TransactionTypeToggle';
import { SheetHeader } from '../SheetHeader';
import { TagPicker } from './TagPicker';
import { VaultSelect } from './VaultSelect';
import { PixelDatePicker } from '../PixelDatePicker';
import { getDatePresets } from '../../lib/date-presets';
import { toIsoDate } from '../../lib/formatters';
import { awardMessage } from '../../lib/gamification';
import { showToast } from '../Toast';

export interface LogResourceSheetProps {
  vaults: VaultDto[];
  tags: TagDto[];
  /** 0-based month on screen. A month other than the current one logs the transaction on its 1st. */
  selectedMonth: number;
  selectedYear: number;
  /** An AI-parsed email to review: fills the form, skips the AI prompt, and logs on the parsed date. */
  prefill?: ParsedEmailDto & { vaultId: string };
  onSuccess: () => void;
  onClose: () => void;
}

// Port of packages/ui/src/components/LogResourceModal.tsx.
export function LogResourceSheet({ vaults, tags, selectedMonth, selectedYear, prefill, onSuccess, onClose }: LogResourceSheetProps) {
  const userId = useLocalUserId();
  const { height } = useWindowDimensions();
  const { aiTransactionEntryEnabled, loaded: preferencesLoaded } = useDisplaySettings();

  // null follows the preference: AI entry on opens on the prompt, otherwise on the form.
  const [manualEntryOverride, setManualEntryOverride] = useState<boolean | null>(null);
  const manualEntry = aiTransactionEntryEnabled && !prefill ? (manualEntryOverride ?? false) : true;
  const [promptText, setPromptText] = useState('');
  const [promptResult, setPromptResult] = useState<string | null>(null);
  const [isPrompting, setIsPrompting] = useState(false);
  const [promptNeedsAiSetup, setPromptNeedsAiSetup] = useState(false);

  const [isExpense, setIsExpense] = useState(prefill ? prefill.type === 'expense' : true);
  const [amount, setAmount] = useState(prefill ? String(prefill.amount) : '');
  const [title, setTitle] = useState(prefill?.title ?? '');
  const [selectedTags, setSelectedTags] = useState<TagDto[]>(prefill ? tags.filter((tag) => prefill.tagIds.includes(tag.id)) : []);
  const [selectedVaultId, setSelectedVaultId] = useState<string | null>(prefill?.vaultId ?? (vaults.find((v) => v.isDefault) ?? vaults[0])?.id ?? null);
  const [isTransfer, setIsTransfer] = useState(false);
  const [targetVaultId, setTargetVaultId] = useState<string | null>(vaults.find((v) => v.id !== selectedVaultId)?.id ?? null);
  const canTransfer = !!selectedVaultId && !!targetVaultId && selectedVaultId !== targetVaultId;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [date, setDate] = useState(() => {
    if (prefill) return prefill.date;
    const now = new Date();
    const isCurrentMonth = selectedMonth === now.getMonth() && selectedYear === now.getFullYear();
    return isCurrentMonth ? toIsoDate(now) : `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-01`;
  });

  const typeColor = isTransfer ? color.tertiary : isExpense ? color.error : color.primary;
  const typeLabel = isTransfer ? 'TRANSFER' : isExpense ? 'EXPENSE' : 'INCOME';
  const sign = isTransfer ? '' : isExpense ? '-' : '+';
  const presets = getDatePresets();
  const customDate = !!date && !presets.some((preset) => preset.date === date);
  const dateLabel = date ? new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }).replace(',', '').toUpperCase() : 'NO DATE';
  const vaultName = (id: string | null): string => vaults.find((v) => v.id === id)?.name ?? 'NO VAULT';
  const canRecord = !!amount && !isSubmitting && !(isTransfer && !canTransfer);
  const hint = !amount
    ? 'ENTER AN AMOUNT TO CONTINUE'
    : isTransfer && !canTransfer
      ? 'PICK TWO DIFFERENT VAULTS'
      : `${typeLabel} · ${isTransfer ? `${vaultName(selectedVaultId)} TO ${vaultName(targetVaultId)}` : vaultName(selectedVaultId)} · ${dateLabel}`;

  const swapVaults = (): void => {
    setSelectedVaultId(targetVaultId);
    setTargetVaultId(selectedVaultId);
  };

  const sendPrompt = async (): Promise<void> => {
    if (!promptText.trim() || isPrompting) return;
    setIsPrompting(true);
    setPromptResult(null);
    setPromptNeedsAiSetup(false);

    try {
      const outcome = await aiService.parseTransactionPrompt(promptText, tags, vaults);

      if (outcome.status !== 'success') {
        setPromptResult(outcome.message);
        setPromptNeedsAiSetup(outcome.status === 'needs-ai-setup');
        return;
      }

      const parsed = outcome.transaction;
      setTitle(parsed.title);
      setAmount(String(parsed.amount));
      setIsExpense(parsed.type === 'expense');
      setIsTransfer(false);
      setSelectedTags(tags.filter((tag) => parsed.tagIds.includes(tag.id)));
      setSelectedVaultId(parsed.vaultId ?? null);
      setManualEntryOverride(true);
    } catch (err) {
      logger.error('Parse transaction prompt failed', { err });
      setPromptResult(err instanceof Error ? err.message : 'Could not parse your prompt. Please try again.');
      setManualEntryOverride(true);
    } finally {
      setIsPrompting(false);
    }
  };

  // The transaction is already saved, so a failure here must not fail the log.
  const awardXp = async (): Promise<void> => {
    try {
      const result = await gamificationService.recordLog(userId);
      const message = awardMessage(result);
      if (message) showToast(message, result.leveledUp ? 'levelup' : 'xp');
    } catch (err) {
      logger.error('Award XP failed', { err });
    }
  };

  const submit = async (close: () => void): Promise<void> => {
    if (!amount || isSubmitting || (isTransfer && !canTransfer)) return;
    setIsSubmitting(true);
    const input = {
      amount: parseFloat(amount),
      type: isExpense ? ('expense' as const) : ('income' as const),
      tagIds: selectedTags.map((t) => t.id),
      title: title || undefined,
      vaultId: selectedVaultId,
      date: date || undefined,
    };
    try {
      if (isTransfer && targetVaultId) {
        await transactionsService.createTransferTransaction(userId, { ...input, targetVaultId });
      } else {
        await transactionsService.create(userId, input);
        await awardXp();
      }
      onSuccess();
      close();
    } catch (err) {
      logger.error('Create transaction failed', { err });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BottomSheetModal onClose={onClose}>
      {(close) => (
        <>
          <SheetHeader
            title={prefill ? 'REVIEW PARSED EMAIL' : 'LOG NEW RESOURCE'}
            onClose={close}
            accessory={
              preferencesLoaded && aiTransactionEntryEnabled && !prefill ? (
                <View style={styles.mode} accessibilityRole="radiogroup">
                  {[
                    { label: 'MANUAL', value: true },
                    { label: 'AI', value: false },
                  ].map((option) => (
                    <Pressable
                      key={option.label}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: manualEntry === option.value }}
                      onPress={() => setManualEntryOverride(option.value)}
                      style={[styles.modeOption, manualEntry === option.value && styles.modeActive]}
                    >
                      <Text style={[styles.modeText, manualEntry === option.value && styles.modeActiveText]}>{option.label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : undefined
            }
          />
          <ScrollView style={{ maxHeight: height * 0.7 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {preferencesLoaded && !manualEntry && (
              <View style={styles.group}>
                <TextInput
                  accessibilityLabel="Describe your transaction"
                  multiline
                  placeholder="Describe your transaction... e.g. Spent 24 on groceries at the market"
                  placeholderTextColor={color.outline}
                  selectionColor={color.primary}
                  value={promptText}
                  onChangeText={setPromptText}
                  style={styles.prompt}
                />
                {promptResult && (
                  <View style={styles.result}>
                    <Text style={styles.resultText}>{promptResult}</Text>
                    {promptNeedsAiSetup && (
                      <Pressable
                        accessibilityRole="link"
                        hitSlop={10}
                        onPress={() => {
                          close();
                          router.push('/settings/ai');
                        }}
                      >
                        <Text style={styles.link}>GO TO SETTINGS</Text>
                      </Pressable>
                    )}
                  </View>
                )}
              </View>
            )}

            {preferencesLoaded && manualEntry && (
              <>
                <TransactionTypeToggle
                  labeled
                  isExpense={isExpense}
                  onChange={(value) => {
                    setIsExpense(value);
                    setIsTransfer(false);
                  }}
                  isTransfer={isTransfer}
                  onSelectTransfer={vaults.length > 1 ? () => setIsTransfer(true) : undefined}
                />

                <View style={styles.amountWrap}>
                  <Input
                    accessibilityLabel="Amount"
                    autoFocus={!prefill}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    value={amount}
                    onChangeText={setAmount}
                    style={[styles.amountInput, { color: typeColor }, !!sign && !!amount && styles.amountInputSigned]}
                  />
                  {!!sign && !!amount && (
                    <Text style={[styles.sign, { color: typeColor }]} pointerEvents="none">
                      {sign}
                    </Text>
                  )}
                  <View style={styles.coin} pointerEvents="none">
                    <PixelIcon name="Coins" size={ms(28)} />
                  </View>
                </View>

                <Input label="What was it for? (optional)" placeholder="e.g. Grocery run" value={title} onChangeText={setTitle} />

                <View style={styles.field}>
                  <Text style={styles.caps}>DATE</Text>
                  <View style={styles.chips}>
                    {presets.map((preset) => (
                      <Pressable
                        key={preset.label}
                        accessibilityRole="button"
                        accessibilityState={{ selected: date === preset.date }}
                        onPress={() => setDate(preset.date)}
                        style={[styles.chip, date === preset.date && { backgroundColor: typeColor }]}
                      >
                        <Text style={[styles.chipText, date === preset.date && styles.chipTextActive]}>{preset.label}</Text>
                      </Pressable>
                    ))}
                    <View style={styles.spacer} />
                    <PixelDatePicker compact active={customDate} value={date} onChange={setDate} />
                  </View>
                </View>

                {isTransfer ? (
                  <View style={styles.transferRow}>
                    <View style={styles.transferSide}>
                      <Text style={styles.caps}>FROM</Text>
                      <VaultSelect vaults={vaults} value={selectedVaultId} onChange={setSelectedVaultId} />
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel="Swap vaults" onPress={swapVaults} style={({ pressed }) => [styles.swap, pressed && styles.pressed]}>
                      <PixelIcon name="ArrowLeftRight" size={ms(18)} />
                    </Pressable>
                    <View style={styles.transferSide}>
                      <Text style={styles.caps}>TO</Text>
                      <VaultSelect vaults={vaults} value={targetVaultId} onChange={setTargetVaultId} />
                    </View>
                  </View>
                ) : (
                  vaults.length > 0 && (
                    <View style={styles.field}>
                      <Text style={styles.caps}>VAULT</Text>
                      <VaultSelect vaults={vaults} value={selectedVaultId} onChange={setSelectedVaultId} />
                    </View>
                  )
                )}
                {isTransfer && selectedVaultId === targetVaultId && <Text style={styles.error}>Pick two different vaults.</Text>}

                <View style={styles.field}>
                  <Text style={styles.caps}>TAGS</Text>
                  <TagPicker compact tags={tags} selected={selectedTags} onChange={setSelectedTags} />
                </View>
              </>
            )}
          </ScrollView>

          {preferencesLoaded && (
            <View style={styles.footer}>
              <Text style={styles.hint} numberOfLines={1}>
                {manualEntry ? hint : promptText.trim() ? '' : 'DESCRIBE YOUR TRANSACTION TO CONTINUE'}
              </Text>
              {manualEntry ? (
                <Button
                  label={isSubmitting ? 'RECORDING...' : `RECORD${amount ? ` ${sign}${amount}` : ''}`}
                  icon="Package"
                  size="lg"
                  variant={!canRecord ? 'ghost' : isTransfer ? 'tertiary' : 'primary'}
                  disabled={!canRecord}
                  onPress={() => submit(close)}
                />
              ) : (
                <Button
                  label={isPrompting ? 'SENDING...' : 'SEND'}
                  icon="Send"
                  size="lg"
                  variant={!promptText.trim() || isPrompting ? 'ghost' : 'primary'}
                  disabled={!promptText.trim() || isPrompting}
                  onPress={sendPrompt}
                />
              )}
            </View>
          )}
        </>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  content: { gap: ms(space[4]), paddingBottom: ms(space[3]) },
  group: { gap: ms(space[3]) },
  field: { gap: ms(space[2]) },
  chips: { flexDirection: 'row', alignItems: 'center', gap: ms(space[2]) },
  spacer: { flex: 1 },
  chip: { height: ms(40), paddingHorizontal: ms(space[3]), justifyContent: 'center', backgroundColor: color.surfaceHighest, borderWidth: ms(3), borderColor: color.border, boxShadow: shadow.card },
  chipText: { fontFamily: font.mono, fontSize: ms(12), color: color.onSurfaceVariant },
  chipTextActive: { color: color.border },
  prompt: {
    height: ms(128),
    padding: ms(space[4]),
    backgroundColor: color.surfaceLowest,
    borderWidth: ms(4),
    borderColor: color.border,
    boxShadow: shadow.input,
    color: color.onSurface,
    fontFamily: font.body,
    fontSize: ms(text.bodyLg.fontSize),
    textAlignVertical: 'top',
  },
  result: { padding: ms(space[4]), gap: ms(space[2]), backgroundColor: color.surfaceLowest, borderWidth: ms(4), borderColor: color.border, boxShadow: shadow.input },
  resultText: { fontFamily: font.body, fontSize: ms(text.bodyLg.fontSize), lineHeight: ms(text.bodyLg.lineHeight), color: color.onSurface },
  link: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.primary, textDecorationLine: 'underline' },
  error: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), color: color.error },
  pressed: { transform: [{ translateY: 2 }] },
  mode: { flexDirection: 'row', borderWidth: ms(3), borderColor: color.border, backgroundColor: color.surfaceLowest },
  modeOption: { paddingHorizontal: ms(space[2]), paddingVertical: ms(space[2]) },
  modeActive: { backgroundColor: color.primary },
  modeText: { fontFamily: font.mono, fontSize: ms(11), color: color.outline },
  modeActiveText: { color: color.onPrimary },
  amountWrap: { justifyContent: 'center' },
  amountInput: { height: ms(72), paddingLeft: ms(space[4]), paddingRight: ms(64), fontFamily: font.mono, fontSize: ms(32) },
  amountInputSigned: { paddingLeft: ms(40) },
  sign: { position: 'absolute', left: ms(space[4]), fontFamily: font.mono, fontSize: ms(32) },
  coin: { position: 'absolute', right: ms(space[4]) },
  transferRow: { flexDirection: 'row', alignItems: 'flex-end', gap: ms(space[2]) },
  transferSide: { flex: 1, minWidth: 0, gap: ms(space[1]) },
  swap: { width: ms(44), height: ms(56), alignItems: 'center', justifyContent: 'center', backgroundColor: color.surfaceHighest, borderWidth: ms(3), borderColor: color.border, boxShadow: shadow.card },
  caps: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.outline },
  footer: { gap: ms(space[2]) },
  hint: { textAlign: 'center', fontFamily: font.mono, fontSize: ms(11), color: color.outline },
});
