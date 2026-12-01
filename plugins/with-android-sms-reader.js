/**
 * Expo Config Plugin: SpendLy Android SMS Inbox Reader
 *
 * Keeps Continuous Native Generation (CNG) intact — never requires manually
 * checking in or editing `android/`. During `npx expo prebuild` or `eas build`,
 * this plugin:
 *  1. Ensures READ_SMS & RECEIVE_SMS permissions exist in AndroidManifest.xml.
 *  2. Generates a lightweight, parameterized Kotlin native module
 *     (`SpendLySmsReaderModule` + `SpendLySmsReaderPackage`) that queries
 *     Android's `content://sms/inbox` since a given timestamp filtered by
 *     bank sender keywords.
 *  3. Registers `SpendLySmsReaderPackage()` in `MainApplication.kt`.
 */

const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

const PACKAGE_SUBDIR = 'sms';
const MODULE_CLASS = 'SpendLySmsReaderModule';
const PACKAGE_CLASS = 'SpendLySmsReaderPackage';

function buildModuleKotlin(appPackage) {
  return `package ${appPackage}.${PACKAGE_SUBDIR}

import android.Manifest
import android.content.pm.PackageManager
import android.provider.Telephony
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray

/**
 * Local on-device Android SMS inbox reader for SpendLy.
 * Queries Telephony.Sms.Inbox with a parameterized date >= ? filter and
 * returns matching messages to JS for pure on-device parsing.
 */
class ${MODULE_CLASS}(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "SpendLySmsReader"

  @ReactMethod
  fun readInboxSince(
    sinceTimestampMs: Double,
    senderKeywords: ReadableArray,
    maxCount: Int,
    promise: Promise
  ) {
    val granted = ContextCompat.checkSelfPermission(
      reactContext,
      Manifest.permission.READ_SMS
    ) == PackageManager.PERMISSION_GRANTED

    if (!granted) {
      promise.reject("E_PERMISSION_DENIED", "READ_SMS permission has not been granted.")
      return
    }

    try {
      val keywords = mutableListOf<String>()
      for (i in 0 until senderKeywords.size()) {
        val raw = senderKeywords.getString(i)?.trim()?.lowercase()
        if (!raw.isNullOrEmpty()) {
          keywords.add(raw)
        }
      }

      val limit = if (maxCount > 0) maxCount.coerceAtMost(2500) else 1000
      val sinceMs = sinceTimestampMs.toLong().coerceAtLeast(0L)

      val projection = arrayOf(
        Telephony.Sms._ID,
        Telephony.Sms.ADDRESS,
        Telephony.Sms.BODY,
        Telephony.Sms.DATE
      )
      val selection = "\${Telephony.Sms.DATE} >= ?"
      val selectionArgs = arrayOf(sinceMs.toString())
      val sortOrder = "\${Telephony.Sms.DATE} DESC"

      val results = Arguments.createArray()
      val resolver = reactContext.contentResolver

      resolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        projection,
        selection,
        selectionArgs,
        sortOrder
      )?.use { cursor ->
        val idIdx = cursor.getColumnIndexOrThrow(Telephony.Sms._ID)
        val addrIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
        val bodyIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.BODY)
        val dateIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.DATE)

        var collected = 0
        while (cursor.moveToNext() && collected < limit) {
          val address = cursor.getString(addrIdx) ?: ""
          val body = cursor.getString(bodyIdx) ?: ""
          val date = cursor.getLong(dateIdx)
          val id = cursor.getString(idIdx) ?: date.toString()

          if (keywords.isNotEmpty()) {
            val addrLower = address.lowercase()
            val bodyLower = body.lowercase()
            val matches = keywords.any { kw ->
              addrLower.contains(kw) || bodyLower.contains(kw)
            }
            if (!matches) continue
          }

          val row = Arguments.createMap().apply {
            putString("id", id)
            putString("address", address)
            putString("body", body)
            putDouble("date", date.toDouble())
          }
          results.pushMap(row)
          collected++
        }
      }

      promise.resolve(results)
    } catch (e: SecurityException) {
      promise.reject("E_PERMISSION_DENIED", e.message ?: "Unable to access SMS inbox.", e)
    } catch (e: Exception) {
      promise.reject("E_SMS_READ_FAILED", e.message ?: "Failed to read Android SMS inbox.", e)
    }
  }
}
`;
}

function buildPackageKotlin(appPackage) {
  return `package ${appPackage}.${PACKAGE_SUBDIR}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class ${PACKAGE_CLASS} : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
    return listOf(${MODULE_CLASS}(reactContext))
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
    return emptyList()
  }
}
`;
}

function withSmsPermissions(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];

    const required = [
      'android.permission.READ_SMS',
      'android.permission.RECEIVE_SMS',
    ];

    for (const perm of required) {
      const exists = manifest['uses-permission'].some(
        (entry) => entry.$ && entry.$['android:name'] === perm
      );
      if (!exists) {
        manifest['uses-permission'].push({
          $: { 'android:name': perm },
        });
      }
    }

    return mod;
  });
}

function withSmsNativeFiles(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const appPackage = mod.android?.package || 'com.sairupathota.spendly';
      const packagePath = appPackage.replace(/\./g, path.sep);
      const targetDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        packagePath,
        PACKAGE_SUBDIR
      );

      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(
        path.join(targetDir, `${MODULE_CLASS}.kt`),
        buildModuleKotlin(appPackage),
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, `${PACKAGE_CLASS}.kt`),
        buildPackageKotlin(appPackage),
        'utf8'
      );

      return mod;
    },
  ]);
}

function withSmsMainApplicationRegistration(config) {
  return withMainApplication(config, (mod) => {
    const appPackage = mod.android?.package || 'com.sairupathota.spendly';
    const importLine = `import ${appPackage}.${PACKAGE_SUBDIR}.${PACKAGE_CLASS}`;
    let contents = mod.modResults.contents;

    if (!contents.includes(importLine)) {
      contents = contents.replace(
        /(package\s+[^\n]+\n)/,
        `$1\n${importLine}\n`
      );
    }

    if (!contents.includes(`${PACKAGE_CLASS}()`)) {
      if (contents.includes('PackageList(this).packages.apply {')) {
        contents = contents.replace(
          'PackageList(this).packages.apply {',
          `PackageList(this).packages.apply {\n              add(${PACKAGE_CLASS}())`
        );
      } else if (contents.includes('PackageList(this).packages')) {
        contents = contents.replace(
          'PackageList(this).packages',
          `PackageList(this).packages.apply { add(${PACKAGE_CLASS}()) }`
        );
      }
    }

    mod.modResults.contents = contents;
    return mod;
  });
}

function withAndroidSmsReader(config) {
  config = withSmsPermissions(config);
  config = withSmsNativeFiles(config);
  config = withSmsMainApplicationRegistration(config);
  return config;
}

module.exports = withAndroidSmsReader;
