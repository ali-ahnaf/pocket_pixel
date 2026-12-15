import { elf } from './elf';
import { goblin } from './goblin';
import { knight } from './knight';
import { wizard } from './wizard';
import type { AvatarMood, AvatarPatch, AvatarSpriteDef } from './types';

export type { AvatarMood, AvatarSpriteDef };

// Add a character by drawing it as a def (see goblin.ts) and listing it here. Order is the picker order.
export const AVATAR_SPRITES = { Goblin: goblin, Knight: knight, Wizard: wizard, Elf: elf } satisfies Record<string, AvatarSpriteDef>;
export type AvatarCharacter = keyof typeof AVATAR_SPRITES;

const applyPatch = (rows: string[], patch: AvatarPatch | undefined): string[] => {
  if (!patch) return rows;
  const next = [...rows];
  for (const [y, patchRow] of Object.entries(patch)) {
    next[Number(y)] = [...next[Number(y)]].map((ch, x) => (patchRow[x] && patchRow[x] !== ' ' ? patchRow[x] : ch)).join('');
  }
  return next;
};

/** 32 rows of 32 palette keys for one character, mood and frame ('idle' or a key of the character's frames). */
export const avatarRows = (character: AvatarCharacter, mood: AvatarMood, frame: string): string[] => {
  const def: AvatarSpriteDef = AVATAR_SPRITES[character];
  const withMood = applyPatch([...def.base], mood === 'neutral' ? undefined : def.moods[mood]);
  return applyPatch(withMood, frame === 'idle' ? undefined : def.frames[frame]);
};
