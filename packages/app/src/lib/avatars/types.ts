export type AvatarMood = 'happy' | 'neutral' | 'sad';

/** Rows are { rowIndex: string }. ' ' keeps the base pixel, '.' is transparent, trailing spaces are trimmed. */
export type AvatarPatch = Readonly<Record<number, string>>;

export interface AvatarSpriteDef {
  /** One-character key to '#rrggbb'. '.' is transparent. */
  readonly palette: Readonly<Record<string, string>>;
  /** 32 rows of 32 characters: neutral mood, idle frame. */
  readonly base: readonly string[];
  /** Neutral is the base. Moods and frames are applied on top of it, moods first. */
  readonly moods: Readonly<Record<'happy' | 'sad', AvatarPatch>>;
  readonly frames: Readonly<Record<string, AvatarPatch>>;
  /** Idle loop: frame name ('idle' or a key of frames) and how long to hold it in ms. */
  readonly sequence: readonly (readonly [frame: string, ms: number])[];
}
