import { memo } from 'react';
import { ms } from 'react-native-size-matters';
import Svg, { Path } from 'react-native-svg';
import { PIXEL_ICONS, PixelIconName, SPRITE_HIGHLIGHT, SPRITE_OUTLINE } from '../lib/pixelIcons';
import { buildSpritePaths, type SpritePath } from '../lib/spritePaths';

export type { PixelIconName };

const GRID = 16;
const DEFAULT_SIZE = ms(16);
const pathCache = new Map<PixelIconName, SpritePath[]>();

const spritePaths = (name: PixelIconName): SpritePath[] => {
  const cached = pathCache.get(name);
  if (cached) return cached;
  const { palette, rows } = PIXEL_ICONS[name];
  const paths = buildSpritePaths(rows, { k: SPRITE_OUTLINE, w: SPRITE_HIGHLIGHT, ...palette });
  pathCache.set(name, paths);
  return paths;
};

export interface PixelIconProps {
  name: PixelIconName;
  /** Rendered width and height. Already scaled; pass ms(n) when overriding. */
  size?: number;
}

// Retro sprite icon. Decorative: the pressable or text around it carries the accessible label.
export const PixelIcon = memo(function PixelIcon({ name, size = DEFAULT_SIZE }: PixelIconProps) {
  return (
    <Svg width={Math.round(size)} height={Math.round(size)} viewBox={`0 0 ${GRID} ${GRID}`} accessible={false}>
      {spritePaths(name).map((p) => (
        <Path key={p.key} fill={p.fill} d={p.d} />
      ))}
    </Svg>
  );
});
