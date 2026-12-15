import type { GamificationProgressDto } from '@expense-tracker/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import type { AvatarCue } from '../../hooks/useWealth';
import { formatCurrency } from '../../lib/formatters';
import { TIER_LABEL } from '../../lib/static';
import type { WealthTier } from '../../lib/wealth';
import { color, font, shadow, space, text } from '../../theme';
import { Badge } from '../Badge';
import { Card } from '../Card';
import { Input } from '../Input';
import { PixelIcon } from '../PixelIcon';
import { Loot, RetroAvatar } from '../RetroAvatar';
import { LevelCard } from './LevelCard';

export interface ProfileHeroProps {
  name: string;
  onChangeName: (name: string) => void;
  avatar: string;
  tier: WealthTier;
  cue: AvatarCue | null;
  /** Tapping the avatar makes it talk. */
  onPokeAvatar: () => void;
  onEditAvatar: () => void;
  progress: GamificationProgressDto | null;
  netWorth: number;
  /** Income minus expense of the recurring quests, per month. */
  questNet: number;
}

const signed = (amount: number, plus = false): string => `${amount < 0 ? '-' : plus ? '+' : ''}${formatCurrency(amount)}`;

function StatTile({ label, value, negative }: { label: string; value: string; negative: boolean }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={[styles.tileValue, negative && styles.negative]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

// Player card: avatar, name, level and the two numbers worth seeing without opening a tab.
export function ProfileHero({ name, onChangeName, avatar, tier, cue, onPokeAvatar, onEditAvatar, progress, netWorth, questNet }: ProfileHeroProps) {
  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <View style={styles.avatarWrap}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Profile avatar. Money status: ${TIER_LABEL[tier]}. Tap to chat`} onPress={onPokeAvatar}>
            <RetroAvatar avatar={avatar} tier={tier} size={ms(80)} cue={cue} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Change avatar" hitSlop={8} onPress={onEditAvatar} style={styles.avatarEdit}>
            <PixelIcon name="Pencil" size={ms(18)} />
          </Pressable>
        </View>
        <View style={styles.who}>
          <Input label="Player Name" value={name} onChangeText={onChangeName} maxLength={24} />
          <View style={styles.status}>
            <Badge label={TIER_LABEL[tier]} variant="secondary" />
            <Loot tier={tier} size={ms(24)} />
          </View>
        </View>
      </View>
      {progress && <LevelCard progress={progress} />}
      <View style={styles.tiles}>
        <StatTile label="Net worth" value={signed(netWorth)} negative={netWorth < 0} />
        <StatTile label="Quests / month" value={signed(questNet, true)} negative={questNet < 0} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  // zIndex keeps the avatar speech bubble above the fields below it.
  card: { zIndex: 1, gap: ms(space[4]), padding: ms(space[4]), backgroundColor: color.surfaceLow, borderColor: color.secondaryContainer, boxShadow: shadow.toggleActive },
  top: { flexDirection: 'row', alignItems: 'center', gap: ms(space[4]) },
  avatarWrap: { width: ms(88), height: ms(88), borderWidth: ms(4), borderColor: color.border },
  avatarEdit: {
    position: 'absolute',
    right: ms(-10),
    bottom: ms(-10),
    width: ms(32),
    height: ms(32),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.primary,
    borderWidth: ms(4),
    borderColor: color.border,
  },
  who: { flex: 1, gap: ms(space[2]) },
  status: { flexDirection: 'row', alignItems: 'center', gap: ms(space[2]) },
  tiles: { flexDirection: 'row', gap: ms(space[3]) },
  tile: { flex: 1, gap: ms(space[1]), padding: ms(space[3]), backgroundColor: color.surface, borderWidth: ms(4), borderColor: color.border, boxShadow: shadow.card },
  tileLabel: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(text.labelCaps.lineHeight), color: color.onSurfaceVariant, textTransform: 'uppercase' },
  tileValue: { fontFamily: font.mono, fontSize: ms(text.bodyLg.fontSize), lineHeight: ms(text.bodyLg.lineHeight), color: color.primary },
  negative: { color: color.error },
});
