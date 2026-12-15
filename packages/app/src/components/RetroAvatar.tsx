import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Image, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import type { AvatarCue } from '../hooks/useWealth';
import { AVATAR_SPRITES } from '../lib/avatars';
import { avatarSource, retroCharacter, TIER_LOOT, TIER_MOOD } from '../lib/static';
import type { WealthTier } from '../lib/wealth';
import { color, font, shadow, space, text } from '../theme';
import { AvatarSprite } from './AvatarSprite';
import { PixelIcon } from './PixelIcon';

const BUBBLE_MS = 3000;
const STILL: readonly (readonly [string, number])[] = [['idle', 60000]];

// Idle loop per tier: how far the character bobs (share of size), how long one half-cycle takes, and how much it stretches.
// Broke sinks and slumps; rich bounces fast.
const IDLE: Record<WealthTier, { dy: number; ms: number; scaleY: number }> = {
  broke: { dy: 0.03, ms: 1800, scaleY: 0.94 },
  tight: { dy: -0.02, ms: 1400, scaleY: 1.02 },
  comfy: { dy: -0.04, ms: 900, scaleY: 1.03 },
  rich: { dy: -0.07, ms: 500, scaleY: 1.05 },
};

function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

/** Repeats 0 -> 1 -> 0 while the screen is focused, unless reduce motion is on. */
function useLoop(duration: number, reduce: boolean): Animated.Value {
  const [value] = useState(() => new Animated.Value(0));
  useFocusEffect(
    useCallback(() => {
      if (reduce) return;
      const timing = (toValue: number) => Animated.timing(value, { toValue, duration, useNativeDriver: true });
      const loop = Animated.loop(Animated.sequence([timing(1), timing(0)]));
      loop.start();
      return () => {
        loop.stop();
        value.setValue(0);
      };
    }, [value, duration, reduce]),
  );
  return value;
}

/** Steps through a character's frame sequence (blink, look around, ...) while the screen is focused. Stays on 'idle' with reduce motion. */
function useSpriteFrame(sequence: readonly (readonly [string, number])[], reduce: boolean): string {
  const [step, setStep] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (reduce || sequence.length < 2) return;
      let i = 0;
      let timer: ReturnType<typeof setTimeout>;
      const next = () => {
        timer = setTimeout(() => {
          i = (i + 1) % sequence.length;
          setStep(i);
          next();
        }, sequence[i][1]);
      };
      next();
      return () => {
        clearTimeout(timer);
        setStep(0);
      };
    }, [sequence, reduce]),
  );
  return reduce ? 'idle' : (sequence[step]?.[0] ?? 'idle');
}

export interface RetroAvatarProps {
  /** User.avatar: 'retro:<Character>' or an older image path. */
  avatar: string | null | undefined;
  tier: WealthTier;
  /** Rendered width and height. Already scaled; pass ms(n). */
  size: number;
  /** Latest line and reaction from useWealth. A new id plays it. */
  cue?: AvatarCue | null;
  /** Which edge the speech bubble lines up with, so it stays on screen. */
  bubbleSide?: 'left' | 'right';
}

/** Animated pixel character whose mood follows the wealth tier. Decorative: the pressable around it carries the label. */
export function RetroAvatar({ avatar, tier, size, cue, bubbleSide = 'left' }: RetroAvatarProps) {
  const reduce = useReduceMotion();
  const idle = useLoop(IDLE[tier].ms, reduce);
  const [jump] = useState(() => new Animated.Value(0));
  const [shake] = useState(() => new Animated.Value(0));
  const [bubbleOpacity] = useState(() => new Animated.Value(0));
  // The cue id whose bubble has faded out. The bubble shows while the latest cue is not that one.
  const [hiddenCueId, setHiddenCueId] = useState<number | null>(null);
  const line = cue && cue.id !== hiddenCueId ? cue.line : null;
  const character = retroCharacter(avatar);
  const frame = useSpriteFrame(character ? AVATAR_SPRITES[character].sequence : STILL, reduce);

  useEffect(() => {
    if (!cue) return;
    Animated.timing(bubbleOpacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    const timer = setTimeout(() => Animated.timing(bubbleOpacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(({ finished }) => finished && setHiddenCueId(cue.id)), BUBBLE_MS);

    if (!reduce) {
      const step = (v: Animated.Value, toValue: number, duration: number) => Animated.timing(v, { toValue, duration, useNativeDriver: true });
      const reaction =
        cue.reaction === 'jump'
          ? Animated.sequence([step(jump, 1, 140), Animated.spring(jump, { toValue: 0, friction: 3, useNativeDriver: true })])
          : Animated.sequence([step(shake, 1, 60), step(shake, -1, 90), step(shake, 1, 90), step(shake, 0, 60)]);
      reaction.start();
    }
    return () => clearTimeout(timer);
  }, [cue, reduce, jump, shake, bubbleOpacity]);

  const { dy, scaleY } = IDLE[tier];
  const transform = [
    { translateY: Animated.add(idle.interpolate({ inputRange: [0, 1], outputRange: [0, dy * size] }), jump.interpolate({ inputRange: [0, 1], outputRange: [0, -0.25 * size] })) },
    { translateX: shake.interpolate({ inputRange: [-1, 1], outputRange: [-0.08 * size, 0.08 * size] }) },
    { scaleY: idle.interpolate({ inputRange: [0, 1], outputRange: [1, scaleY] }) },
  ];

  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[styles.fill, { transform }]}>
        {character ? (
          <AvatarSprite character={character} mood={TIER_MOOD[tier]} frame={frame} size={size} />
        ) : (
          <Image source={avatarSource(avatar)} style={styles.fill} accessibilityIgnoresInvertColors />
        )}
      </Animated.View>
      {line ? (
        <Animated.View pointerEvents="none" style={[styles.bubble, bubbleSide === 'right' ? styles.bubbleRight : styles.bubbleLeft, { top: size + ms(space[2]), opacity: bubbleOpacity }]}>
          <Text style={styles.bubbleText}>{line}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

export interface LootProps {
  tier: WealthTier;
  /** Size of each treasure sprite. Already scaled; pass ms(n). */
  size: number;
  /** Show at most this many items, richest first. */
  limit?: number;
}

/** Treasure for the tier, with a pulsing sparkle when rich. Decorative. */
export function Loot({ tier, size, limit }: LootProps) {
  const reduce = useReduceMotion();
  const pulse = useLoop(700, reduce || tier !== 'rich');
  const items = TIER_LOOT[tier].slice(0, limit);
  if (items.length === 0) return null;

  return (
    <View style={styles.loot} pointerEvents="none">
      {items.map((name) => (
        <PixelIcon key={name} name={name} size={size} />
      ))}
      {tier === 'rich' && (
        <Animated.View style={[styles.sparkle, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }]}>
          <PixelIcon name="Sparkles" size={size * 0.6} />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  bubble: {
    position: 'absolute',
    zIndex: 10,
    width: ms(180),
    paddingHorizontal: ms(space[3]),
    paddingVertical: ms(space[2]),
    backgroundColor: color.surfaceHighest,
    borderWidth: ms(3),
    borderColor: color.border,
    boxShadow: shadow.coin,
  },
  bubbleLeft: { left: 0 },
  bubbleRight: { right: 0 },
  bubbleText: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(text.labelCaps.fontSize * 1.5), color: color.onSurface },
  loot: { flexDirection: 'row', alignItems: 'flex-end', gap: ms(2) },
  sparkle: { position: 'absolute', top: 0, right: 0 },
});
