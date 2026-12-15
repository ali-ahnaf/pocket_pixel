import { AVATAR_SPRITES, avatarRows, type AvatarCharacter, type AvatarMood } from '../lib/avatars';

const MOODS: AvatarMood[] = ['neutral', 'happy', 'sad'];
const characters = Object.keys(AVATAR_SPRITES) as AvatarCharacter[];

describe('avatar sprites', () => {
  it.each(characters)('%s: every mood and frame is a 32x32 grid of palette keys', (character) => {
    const def = AVATAR_SPRITES[character];
    for (const mood of MOODS) {
      for (const frame of ['idle', ...Object.keys(def.frames)]) {
        const rows = avatarRows(character, mood, frame);
        expect(rows).toHaveLength(32);
        for (const row of rows) {
          expect(row).toHaveLength(32);
          for (const ch of row) expect(ch === '.' || ch in def.palette).toBe(true);
        }
      }
    }
  });

  it.each(characters)('%s: the sequence only uses known frames and every frame is played', (character) => {
    const def = AVATAR_SPRITES[character];
    const played = new Set(def.sequence.map(([frame]) => frame));
    for (const frame of played) expect(frame === 'idle' || frame in def.frames).toBe(true);
    for (const frame of Object.keys(def.frames)) expect(played.has(frame)).toBe(true);
  });

  it('happy and sad change the face, not just the base', () => {
    for (const character of characters) {
      expect(avatarRows(character, 'happy', 'idle')).not.toEqual(avatarRows(character, 'neutral', 'idle'));
      expect(avatarRows(character, 'sad', 'idle')).not.toEqual(avatarRows(character, 'neutral', 'idle'));
    }
  });
});
