import type { EmailTemplateDto, TagDto, VaultGmailWatcherDto } from '@expense-tracker/shared';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { useLocalUserId } from '../../hooks/DatabaseProvider';
import { useDisplaySettings } from '../../hooks/useDisplaySettings';
import { compileTemplate } from '../../lib/gmail/email-template';
import { emailTemplatesService, vaultWatchersService } from '../../services';
import { color, font, space } from '../../theme';
import { TagPicker } from '../home/TagPicker';
import { Input } from '../Input';
import { PixelIcon, type PixelIconName } from '../PixelIcon';
import { EmailTemplateSheet } from './EmailTemplateSheet';

export interface TemplateFlowProps {
  watcher: VaultGmailWatcherDto & { id: string };
  /** Display name of the watcher's Gmail label, or its SMS sender. */
  labelName: string;
  /** Name of the vault the listener books into. */
  vaultName: string;
  /** The listener's templates, in the order they are tried. */
  templates: EmailTemplateDto[];
  tags: TagDto[];
  /** Called after a template, tag or AI setting changed so the screen can reload. */
  onChanged: () => void;
  onError: (message: string) => void;
  /** Opens the listener's trigger (label and subject) for editing. */
  onEditListener: () => void;
}

// Space between nodes, which is also the length of a connector.
const GAP = ms(space[6]);
// How far down a branch node its connector arrow points; roughly the middle of the node's title row.
const STUB_Y = ms(32);
const RAIL_X = ms(12);
const BRANCH_INDENT = ms(32);

type RailStyle = 'solid' | 'dashed' | 'none';

/**
 * A vertical connector line. Dashed lines are a tall dashed box clipped to its left edge,
 * because a dashed border on a single side is unreliable on iOS.
 */
function Rail({ kind, top, bottom, height }: { kind: RailStyle; top: number; bottom?: number; height?: number }) {
  if (kind === 'none') return null;
  const geometry = { top, bottom, height, left: RAIL_X, width: ms(4) };
  if (kind === 'solid') return <View pointerEvents="none" style={[styles.rail, geometry, { backgroundColor: color.tertiary }]} />;
  return (
    <View pointerEvents="none" style={[styles.rail, geometry, { overflow: 'hidden' }]}>
      <View style={styles.dashedBox} />
    </View>
  );
}

/**
 * A branch of the flow: a node column with an arrow from the rail on the left. `above` joins the rail
 * to the previous branch (or the trigger) and ends at this branch's arrow; `below` carries it along
 * the rest of this branch's nodes to the next one.
 */
function Branch({ above, below, dashedStub = false, children }: { above: RailStyle; below: RailStyle; dashedStub?: boolean; children: ReactNode }) {
  const tint = dashedStub ? color.outline : color.tertiary;
  return (
    <View style={styles.branch}>
      <Rail kind={above} top={-GAP} height={GAP + STUB_Y + ms(4)} />
      <Rail kind={below} top={STUB_Y} bottom={0} />
      <View pointerEvents="none" style={[styles.stub, { top: STUB_Y, backgroundColor: tint }]} />
      <View pointerEvents="none" style={[styles.stubHead, { top: STUB_Y - ms(4), borderLeftColor: tint }]} />
      <View style={styles.branchNodes}>{children}</View>
    </View>
  );
}

/** Short arrow pointing down between two nodes of one branch. */
function DownArrow({ dashed = false }: { dashed?: boolean }) {
  const tint = dashed ? color.outline : color.tertiary;
  return (
    <View style={styles.downArrow}>
      <View style={[styles.downLine, { backgroundColor: tint }]} />
      <View style={[styles.downHead, { borderTopColor: tint }]} />
    </View>
  );
}

interface NodeProps {
  caption: string;
  icon: PixelIconName;
  iconBg: string;
  title: string;
  detail?: string;
  tint: string;
  dashed?: boolean;
  onPress?: () => void;
  children?: ReactNode;
}

function Node({ caption, icon, iconBg, title, detail, tint, dashed = false, onPress, children }: NodeProps) {
  const content = (
    <>
      <View style={styles.nodeHead}>
        <View style={[styles.iconBox, { backgroundColor: iconBg }]}>
          <PixelIcon name={icon} size={ms(24)} />
        </View>
        <View style={styles.nodeTitles}>
          <Text style={styles.caption}>{caption}</Text>
          <Text style={styles.title}>{title}</Text>
        </View>
      </View>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      {children}
    </>
  );
  const nodeStyle = [styles.node, { backgroundColor: tint }, dashed && styles.nodeDashed];
  if (!onPress) return <View style={nodeStyle}>{content}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [...nodeStyle, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

/** The action node of a template: its tag and billing day, both editable in place. */
function TemplateActions({ template, tags, onChanged, onError }: { template: EmailTemplateDto; tags: TagDto[]; onChanged: () => void; onError: (message: string) => void }) {
  const userId = useLocalUserId();
  const [pickingTag, setPickingTag] = useState(false);
  const [day, setDay] = useState(template.billingDay?.toString() ?? '');
  const tag = tags.find((t) => t.id === template.tagId) ?? null;

  const save = async (patch: Partial<Pick<EmailTemplateDto, 'tagId' | 'billingDay'>>): Promise<void> => {
    try {
      const { name, body, dateFormat, type, tagId, billingDay, sampleEmail } = { ...template, ...patch };
      await emailTemplatesService.save(userId, template.watcherId, { name, body, dateFormat, type, tagId, billingDay, sampleEmail: sampleEmail ?? undefined }, template.id);
      onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Saving the template failed');
    }
  };

  const saveDay = (): void => {
    const next = day.trim() ? Number(day) : null;
    if (next !== template.billingDay) void save({ billingDay: next });
  };

  const rule = template.billingDay ? `After day ${template.billingDay}, books on day ${template.billingDay} of the next month` : "Keeps the email's date";

  return (
    <>
      <View style={styles.actionRow}>
        <Text style={styles.actionLabel}>Tag</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Change tag" onPress={() => setPickingTag(!pickingTag)} style={({ pressed }) => [styles.tagButton, pressed && styles.pressed]}>
          <Text style={styles.tagButtonText}>{tag ? tag.name : 'No tag'} +</Text>
        </Pressable>
      </View>
      {pickingTag && (
        <View style={styles.picker}>
          <TagPicker
            tags={tags}
            selected={tag ? [tag] : []}
            onChange={(selected) => {
              setPickingTag(false);
              void save({ tagId: selected.at(-1)?.id ?? null });
            }}
          />
        </View>
      )}
      <View style={styles.actionRow}>
        <Text style={styles.actionLabel}>Billing day</Text>
        <View style={styles.dayInput}>
          <Input value={day} onChangeText={setDay} onEndEditing={saveDay} placeholder="none" keyboardType="number-pad" maxLength={2} accessibilityLabel="Billing day" />
        </View>
      </View>
      <Text style={styles.detail}>{rule}</Text>
    </>
  );
}

/** The AI fallback node's settings: guidance for the AI and the credit card billing day, both saved on the listener. */
function AiFallbackSettings({ watcher, onChanged, onError }: { watcher: TemplateFlowProps['watcher']; onChanged: () => void; onError: (message: string) => void }) {
  const userId = useLocalUserId();
  const [guidance, setGuidance] = useState(watcher.guidanceHint ?? '');
  const [day, setDay] = useState(watcher.transactionDay?.toString() ?? '');

  const save = async (): Promise<void> => {
    const guidanceHint = guidance.trim() || null;
    const transactionDay = day.trim() ? Number(day) : null;
    if (guidanceHint === watcher.guidanceHint && transactionDay === watcher.transactionDay) return;
    try {
      const { vaultId, gmailLabelId, gmailLabelName, subjectFilter } = watcher;
      await vaultWatchersService.upsert(
        userId,
        vaultId,
        { gmailLabelId, gmailLabelName: gmailLabelName ?? undefined, subjectFilter: subjectFilter ?? undefined, guidanceHint: guidanceHint ?? undefined, transactionDay: transactionDay ?? undefined },
        watcher.id,
      );
      onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Saving the AI settings failed');
    }
  };

  return (
    <>
      <Input
        label="Guidance (optional)"
        value={guidance}
        onChangeText={setGuidance}
        onEndEditing={save}
        placeholder="e.g. these are always groceries"
        multiline
        textAlignVertical="top"
        spellCheck={false}
        autoCorrect={false}
        style={styles.guidanceInput}
      />
      <View style={styles.actionRow}>
        <Text style={styles.actionLabel}>Card billing day</Text>
        <View style={styles.dayInput}>
          <Input value={day} onChangeText={setDay} onEndEditing={save} placeholder="none" keyboardType="number-pad" maxLength={2} accessibilityLabel="Credit card billing day" />
        </View>
      </View>
      <Text style={styles.detail}>
        {watcher.transactionDay ? `Credit card spends after day ${watcher.transactionDay} book on day ${watcher.transactionDay} of the next month` : "Keeps the email's date"}
      </Text>
    </>
  );
}

/**
 * The automation flow of one listener, top to bottom: the Gmail label (trigger), each template (logic) with the
 * tag, billing day and transaction it produces (actions), then where an email no template matches goes. Templates
 * and tags are added and edited from here.
 */
export function TemplateFlow({ watcher, labelName, vaultName, templates, tags, onChanged, onError, onEditListener }: TemplateFlowProps) {
  const { aiFallbackEnabled } = useDisplaySettings();
  const [sheet, setSheet] = useState<{ template: EmailTemplateDto | null } | null>(null);

  return (
    <View style={styles.flow}>
      <Node
        caption="Trigger"
        icon="Zap"
        iconBg={color.tertiary}
        tint="#1d2433"
        title={watcher.source === 'sms' ? 'SMS sender' : 'Gmail label or folder'}
        detail={`${labelName}, vault ${vaultName}\n${watcher.subjectFilter ? `${watcher.source === 'sms' ? 'Text' : 'Subject'} contains "${watcher.subjectFilter}"` : watcher.source === 'sms' ? 'Any text' : 'Any subject'}. Tap to edit`}
        onPress={onEditListener}
      />

      <View style={styles.branches}>
        {templates.map((template, index) => (
          <Branch key={template.id} above="solid" below={index === templates.length - 1 ? 'dashed' : 'solid'}>
            <Node
              caption="Logic"
              icon="FileText"
              iconBg="#d7a8ff"
              tint="#2a2338"
              title={template.name}
              detail={`Reads: ${compileTemplate(template.body).fields.join(', ')}. Tap to edit`}
              onPress={() => setSheet({ template })}
            />
            <DownArrow />
            <Node caption="Action" icon="Check" iconBg={color.primary} tint="#1b2a1a" title="Create transaction">
              <TemplateActions template={template} tags={tags} onChanged={onChanged} onError={onError} />
            </Node>
          </Branch>
        ))}

        <Branch above="dashed" below="none" dashedStub>
          <Node caption="Logic" icon="CircleHelp" iconBg={color.outline} tint="transparent" title="No template matches" dashed />
          <DownArrow dashed />
          {aiFallbackEnabled ? (
            <Node caption="Action" icon="Sparkles" iconBg="#ff9e7a" tint="#1b2a1a" title="Parse with OpenRouter" detail="Slower. The result goes to Pending for review">
              <AiFallbackSettings watcher={watcher} onChanged={onChanged} onError={onError} />
            </Node>
          ) : (
            <Node caption="Action" icon="Eye" iconBg="#ff9e7a" tint="transparent" title="Needs review" detail="The email stays on this device. Add a template from it" dashed />
          )}
        </Branch>

        <Pressable accessibilityRole="button" accessibilityLabel="Add template" onPress={() => setSheet({ template: null })} style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
          <Text style={styles.addText}>+ Add template</Text>
        </Pressable>
      </View>

      {sheet && <EmailTemplateSheet watcher={watcher} template={sheet.template} tags={tags} onSaved={onChanged} onClose={() => setSheet(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  flow: { gap: 0 },
  branches: { paddingTop: GAP, gap: GAP },
  branch: { position: 'relative', paddingLeft: BRANCH_INDENT },
  branchNodes: { gap: 0 },
  rail: { position: 'absolute' },
  // Taller than any rail and shifted up so its top border is clipped away; only the dashed left edge shows.
  dashedBox: { position: 'absolute', left: 0, top: -ms(4), width: ms(8), height: ms(1200), borderWidth: ms(4), borderStyle: 'dashed', borderColor: color.outline },
  stub: { position: 'absolute', left: RAIL_X, width: BRANCH_INDENT - RAIL_X - ms(8), height: ms(4) },
  stubHead: {
    position: 'absolute',
    left: BRANCH_INDENT - ms(8),
    width: 0,
    height: 0,
    borderTopWidth: ms(6),
    borderBottomWidth: ms(6),
    borderLeftWidth: ms(8),
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  downArrow: { alignItems: 'center', height: GAP },
  downLine: { width: ms(4), flex: 1 },
  downHead: { width: 0, height: 0, borderLeftWidth: ms(6), borderRightWidth: ms(6), borderTopWidth: ms(8), borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  node: { borderWidth: ms(4), borderColor: color.border, padding: ms(space[3]), gap: ms(space[2]) },
  nodeDashed: { borderStyle: 'dashed' },
  nodeHead: { flexDirection: 'row', alignItems: 'center', gap: ms(space[3]) },
  nodeTitles: { flex: 1 },
  iconBox: { width: ms(40), height: ms(40), borderWidth: ms(4), borderColor: color.border, alignItems: 'center', justifyContent: 'center' },
  caption: { fontFamily: font.mono, fontSize: ms(10), lineHeight: ms(12), color: color.onSurfaceVariant, textTransform: 'uppercase', letterSpacing: 1 },
  title: { fontFamily: font.mono, fontSize: ms(13), lineHeight: ms(17), color: color.onSurface, textTransform: 'uppercase' },
  detail: { fontFamily: font.body, fontSize: ms(11), lineHeight: ms(15), color: color.onSurfaceVariant },
  pressed: { transform: [{ translateY: 2 }] },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: ms(space[2]) },
  actionLabel: { fontFamily: font.mono, fontSize: ms(11), color: color.onSurfaceVariant, textTransform: 'uppercase' },
  tagButton: { borderWidth: ms(4), borderColor: color.border, backgroundColor: color.surfaceHigh, paddingHorizontal: ms(space[2]), paddingVertical: ms(2) },
  tagButtonText: { fontFamily: font.mono, fontSize: ms(11), color: color.onSurface, textTransform: 'uppercase' },
  picker: { borderWidth: ms(4), borderColor: color.border, backgroundColor: color.bg, padding: ms(space[2]) },
  dayInput: { width: ms(96) },
  guidanceInput: { minHeight: ms(72), fontFamily: font.mono, fontSize: ms(12), lineHeight: ms(18) },
  add: { borderWidth: ms(4), borderColor: color.border, borderStyle: 'dashed', padding: ms(space[3]), alignItems: 'center', marginLeft: BRANCH_INDENT },
  addText: { fontFamily: font.mono, fontSize: ms(12), color: color.primary, textTransform: 'uppercase' },
});
