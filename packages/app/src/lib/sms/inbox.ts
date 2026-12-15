import { requireOptionalNativeModule } from 'expo';
import * as SecureStore from 'expo-secure-store';
import { PermissionsAndroid, Platform } from 'react-native';

/** One SMS from the phone's inbox. */
export interface InboxSms {
  /** Android's SMS row id, stable for the life of the message. */
  readonly id: string;
  readonly address: string;
  readonly body: string;
  /** Epoch ms the phone received it. */
  readonly date: number;
}

/** What SmsService needs from the phone; lets tests swap in a fake inbox. */
export interface SmsInbox {
  /** False on iOS and in builds without the native module (Expo Go). */
  isAvailable(): boolean;
  hasPermission(): Promise<boolean>;
  requestPermission(): Promise<boolean>;
  /** Newest first, at most `limit` messages received after `sinceMs`, optionally only from `address` (case-insensitive). */
  read(sinceMs: number, address: string | null, limit: number): Promise<InboxSms[]>;
}

/** How far `SmsService.sync` has read, per user: epoch ms of the last finished sync, null before the first. */
export interface SmsCursorStore {
  get(userId: string): Promise<number | null>;
  set(userId: string, syncedAt: number): Promise<void>;
}

interface SmsInboxModule {
  readInbox(sinceMs: number, address: string | null, limit: number): Promise<InboxSms[]>;
}

// The module lives in modules/sms-inbox and is Android only.
const native = Platform.OS === 'android' ? requireOptionalNativeModule<SmsInboxModule>('SmsInbox') : null;

export const smsInbox: SmsInbox = {
  isAvailable: () => native !== null,
  hasPermission: async () => native !== null && (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS)),
  requestPermission: async () => native !== null && (await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_SMS)) === PermissionsAndroid.RESULTS.GRANTED,
  read: (sinceMs, address, limit) => (native ? native.readInbox(sinceMs, address, limit) : Promise.resolve([])),
};

const cursorKey = (userId: string): string => `sms_synced_at_${userId}`;

/** Kept in the OS secure store like the Gmail cursor, so restoring a backup does not rewind or skip the inbox. */
export const smsCursorStore: SmsCursorStore = {
  async get(userId) {
    const raw = await SecureStore.getItemAsync(cursorKey(userId));
    return raw ? Number(raw) : null;
  },
  set: (userId, syncedAt) => SecureStore.setItemAsync(cursorKey(userId), String(syncedAt)),
};
