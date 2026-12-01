/**
 * Safe JS bridge to SpendLy's native Android SMS inbox reader (`SpendLySmsReader`).
 *
 * - On an installed Android APK (EAS development / preview / production build),
 *   requests runtime READ_SMS permission and reads `content://sms/inbox` locally
 *   starting from the user's chosen salary cycle start date.
 * - On Web, iOS, or Expo Go (where native SMS access is unavailable), returns a
 *   clean `{ status: 'unavailable' }` result without throwing.
 */

import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

import type { RawSmsMessage } from '@/domain/sms-scraper';

interface NativeSpendLySmsReader {
  readInboxSince(
    sinceTimestampMs: number,
    senderKeywords: string[],
    maxCount: number
  ): Promise<
    {
      id?: string;
      address?: string;
      body?: string;
      date?: number;
    }[]
  >;
}

export type NativeSmsReadResult =
  | { status: 'ok'; messages: RawSmsMessage[] }
  | { status: 'permission_denied'; reason: string }
  | { status: 'unavailable'; reason: string }
  | { status: 'error'; reason: string };

function getNativeModule(): NativeSpendLySmsReader | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules?.SpendLySmsReader as NativeSpendLySmsReader | undefined;
  return mod && typeof mod.readInboxSince === 'function' ? mod : null;
}

/**
 * True only when running inside an installed Android build that includes the
 * `SpendLySmsReader` native module injected by `plugins/with-android-sms-reader.js`.
 */
export function isNativeSmsReaderAvailable(): boolean {
  return getNativeModule() !== null;
}

/**
 * Requests Android READ_SMS permission and reads inbox messages received on or
 * after `sinceTimestamp` that match any of `senderKeywords`.
 */
export async function requestSmsPermissionAndRead(params: {
  sinceTimestamp: number;
  senderKeywords: string[];
  maxCount?: number;
}): Promise<NativeSmsReadResult> {
  if (Platform.OS !== 'android') {
    return {
      status: 'unavailable',
      reason:
        Platform.OS === 'ios'
          ? 'iOS does not allow apps to read the SMS inbox. Use Paste Bank SMS below to import transactions.'
          : 'Live SMS inbox scraping runs on the installed Android APK. You can paste bank SMS or run a sample sync right here.',
    };
  }

  const nativeMod = getNativeModule();
  if (!nativeMod) {
    return {
      status: 'unavailable',
      reason:
        'Native SMS inbox access requires the installed SpendLy Android APK (EAS preview or development build, not Expo Go).',
    };
  }

  try {
    const alreadyGranted = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.READ_SMS
    );

    let granted = alreadyGranted;
    if (!alreadyGranted) {
      const response = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.READ_SMS,
        {
          title: 'Allow SpendLy to read bank SMS',
          message:
            'SpendLy scans only transaction alerts from your chosen bank since your salary date. Everything stays 100% private on your phone.',
          buttonPositive: 'Allow',
          buttonNegative: 'Not now',
        }
      );
      granted = response === PermissionsAndroid.RESULTS.GRANTED;
    }

    if (!granted) {
      return {
        status: 'permission_denied',
        reason:
          'SMS permission was not granted. Enable SMS access in Android Settings or paste bank messages manually.',
      };
    }

    const rows = await nativeMod.readInboxSince(
      params.sinceTimestamp,
      params.senderKeywords,
      params.maxCount ?? 1500
    );

    const messages: RawSmsMessage[] = (rows ?? []).map((row, idx) => ({
      id: row.id ?? `android-sms-${idx}`,
      address: row.address ?? '',
      body: row.body ?? '',
      date: typeof row.date === 'number' ? row.date : Date.now(),
    }));

    return { status: 'ok', messages };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Unable to read SMS inbox on this device.';
    return { status: 'error', reason: message };
  }
}
