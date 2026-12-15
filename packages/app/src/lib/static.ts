import { AVATARS } from '@expense-tracker/shared';
import type { ImageSourcePropType } from 'react-native';
import type { PixelIconName } from './pixelIcons';
import type { WealthEvent, WealthTier } from './wealth';

// Ported from packages/ui/src/lib/helpers/static.ts. Icon names are lucide names, stored as vault/tag data; see toPixelIcon().
export const AVAILABLE_ICONS = [
  'Briefcase',
  'Wallet',
  'CreditCard',
  'PiggyBank',
  'Landmark',
  'Building',
  'Home',
  'Car',
  'Plane',
  'Heart',
  'Star',
  'Gift',
  'Trophy',
  'Shield',
  'Key',
  'Lock',
  'Coins',
  'Banknote',
  'Gem',
  'Vault',
  'Tag',
  'Coffee',
  'ShoppingCart',
  'Gamepad2',
  'Utensils',
  'Smartphone',
  'Zap',
  'Music',
  'Camera',
  'Book',
  'Monitor',
  'GraduationCap',
  'ShoppingBag',
  'ShoppingBasket',
  'Receipt',
  'Calculator',
  'ChartPie',
  'ChartColumn',
  'Bus',
  'Train',
  'Ship',
  'Luggage',
  'Compass',
  'Globe',
  'Mountain',
  'Tent',
  'HeartPulse',
  'Stethoscope',
  'Pill',
  'Dumbbell',
  'Activity',
  'Bike',
  'PawPrint',
  'Dog',
  'Cat',
  'Fish',
  'Leaf',
  'Flower',
  'Trees',
  'Sun',
  'Moon',
  'Cloud',
  'Laptop',
  'Folder',
  'Calendar',
  'Notebook',
  'FileText',
  'PenTool',
  'Library',
  'BookOpen',
  'Tv',
  'Film',
  'Headphones',
  'Mic',
  'Radio',
  'Palette',
  'Paintbrush',
  'Rocket',
  'Crown',
  'Sparkles',
  'Bell',
  'Mail',
  'Phone',
  'MessageCircle',
  'Users',
  'User',
  'Clock3',
  'AlarmClock',
  'Bkash',
  'Nagad',
  'Upay',
  'RocketPay',
];

export const AVAILABLE_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#84cc16', '#22c55e', '#10b981', '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#f43f5e'];

export { AVATARS };

// User.avatar stores the web path (e.g. '/avatars/avatar1.jpeg'); Metro needs a static require per file.
const AVATAR_SOURCES: Record<string, ImageSourcePropType> = {
  '/avatars/avatar1.jpeg': require('../../assets/avatars/avatar1.jpeg'),
  '/avatars/avatar2.jpeg': require('../../assets/avatars/avatar2.jpeg'),
  '/avatars/avatar3.jpeg': require('../../assets/avatars/avatar3.jpeg'),
  '/avatars/avatar4.jpeg': require('../../assets/avatars/avatar4.jpeg'),
  '/avatars/avatar5.jpeg': require('../../assets/avatars/avatar5.jpeg'),
  '/avatars/avatar6.png': require('../../assets/avatars/avatar6.png'),
  '/avatars/Avatar7.png': require('../../assets/avatars/Avatar7.png'),
  '/avatars/Avatar8.png': require('../../assets/avatars/Avatar8.png'),
  '/avatars/Avatar9.png': require('../../assets/avatars/Avatar9.png'),
  '/avatars/Avatar10.png': require('../../assets/avatars/Avatar10.png'),
  '/avatars/Avatar11.png': require('../../assets/avatars/Avatar11.png'),
  '/avatars/Avatar12.png': require('../../assets/avatars/Avatar12.png'),
  '/avatars/Avatar13.png': require('../../assets/avatars/Avatar13.png'),
  '/avatars/Avatar14.png': require('../../assets/avatars/Avatar14.png'),
  '/avatars/avatar15.png': require('../../assets/avatars/avatar15.png'),
  '/avatars/avatar16.png': require('../../assets/avatars/avatar16.png'),
  '/avatars/avatar17.png': require('../../assets/avatars/avatar17.png'),
};

export const avatarSource = (avatar?: string | null): ImageSourcePropType => AVATAR_SOURCES[avatar ?? ''] ?? AVATAR_SOURCES[AVATARS[0]];

// App-only pixel characters, stored in User.avatar as 'retro:<Character>'. Old image paths above still render.
export const RETRO_CHARACTERS = ['Knight', 'Mage', 'Robot', 'Cat'] as const;
export type RetroCharacter = (typeof RETRO_CHARACTERS)[number];
export const RETRO_AVATARS: readonly string[] = RETRO_CHARACTERS.map((c) => `retro:${c}`);

export const retroCharacter = (avatar?: string | null): RetroCharacter | null => RETRO_CHARACTERS.find((c) => avatar === `retro:${c}`) ?? null;

const TIER_MOOD: Record<WealthTier, 'Happy' | 'Neutral' | 'Sad'> = { broke: 'Sad', tight: 'Neutral', comfy: 'Happy', rich: 'Happy' };
export const retroSprite = (character: RetroCharacter, tier: WealthTier): PixelIconName => `Avatar${character}${TIER_MOOD[tier]}`;

/** Treasure shown beside the avatar, richest first. */
export const TIER_LOOT: Record<WealthTier, PixelIconName[]> = {
  broke: [],
  tight: ['Coins'],
  comfy: ['MoneyBag', 'Coins'],
  rich: ['Crown', 'Trophy', 'MoneyBag'],
};

export const TIER_LABEL: Record<WealthTier, string> = { broke: 'Broke', tight: 'Getting by', comfy: 'Comfy', rich: 'Rich' };

export const TIER_LINES: Record<WealthTier, string[]> = {
  broke: ['Is that... lint in my pocket?', 'The vault echoes. Loudly.', 'Ramen again, brave hero?', 'We spent more than we found!'],
  tight: ['Every coin counts, partner.', 'Steady... steady...', 'Not rich, not broke. A true adventurer.', 'Maybe skip the potion shop today?'],
  comfy: ['The coin pouch feels nice and heavy.', 'Saving like a seasoned adventurer!', 'A fine month in the vault.', 'Onward, with snacks!'],
  rich: ['Treasure secured!', 'Look at all this gold!', 'The dragon is jealous of our hoard.', 'Legendary savings unlocked!'],
};

export const EVENT_LINES: Record<WealthEvent, string[]> = {
  income: ['Gold incoming!', 'Ka-ching! Loot acquired.', 'The vault grows stronger!'],
  expense: ['Ouch, there goes some gold.', 'Coins out the door...', 'Was it worth it? I hope so.'],
};

export const randomLine = (lines: string[]): string => lines[Math.floor(Math.random() * lines.length)];
