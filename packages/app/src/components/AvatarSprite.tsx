import { memo } from 'react';
import Svg, { Path } from 'react-native-svg';
import { AVATAR_SPRITES, avatarRows, type AvatarCharacter, type AvatarMood } from '../lib/avatars';
import { buildSpritePaths, type SpritePath } from '../lib/spritePaths';

const GRID = 32;
const pathCache = new Map<string, SpritePath[]>();

const spritePaths = (character: AvatarCharacter, mood: AvatarMood, frame: string): SpritePath[] => {
  const cacheKey = `${character}:${mood}:${frame}`;
  const cached = pathCache.get(cacheKey);
  if (cached) return cached;
  const paths = buildSpritePaths(avatarRows(character, mood, frame), AVATAR_SPRITES[character].palette);
  pathCache.set(cacheKey, paths);
  return paths;
};

export interface AvatarSpriteProps {
  character: AvatarCharacter;
  mood: AvatarMood;
  /** 'idle' or one of the character's animation frames. */
  frame?: string;
  /** Rendered width and height. Already scaled; pass ms(n). */
  size: number;
}

/** One still frame of a 32x32 pixel character. Decorative: the pressable or text around it carries the accessible label. */
export const AvatarSprite = memo(function AvatarSprite({ character, mood, frame = 'idle', size }: AvatarSpriteProps) {
  return (
    <Svg width={Math.round(size)} height={Math.round(size)} viewBox={`0 0 ${GRID} ${GRID}`} accessible={false}>
      {spritePaths(character, mood, frame).map((p) => (
        <Path key={p.key} fill={p.fill} d={p.d} />
      ))}
    </Svg>
  );
});
