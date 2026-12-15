package expo.modules.smsinbox

import android.provider.Telephony
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Reads the phone's SMS inbox for `src/lib/sms/inbox.ts`. The caller checks READ_SMS first;
 * without it the query throws a SecurityException, which reaches JS as a rejected promise.
 */
class SmsInboxModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SmsInbox")

    // Newest first, at most `limit` messages received after `sinceMs`, optionally only from `address` (case-insensitive).
    AsyncFunction("readInbox") { sinceMs: Double, address: String?, limit: Int ->
      val resolver = appContext.reactContext?.contentResolver ?: throw IllegalStateException("Android context is not ready")
      var selection = "${Telephony.Sms.DATE} > ?"
      val args = mutableListOf(sinceMs.toLong().toString())
      if (address != null) {
        selection += " AND ${Telephony.Sms.ADDRESS} = ? COLLATE NOCASE"
        args.add(address)
      }
      val projection = arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE)

      val messages = mutableListOf<Map<String, Any?>>()
      resolver.query(Telephony.Sms.Inbox.CONTENT_URI, projection, selection, args.toTypedArray(), "${Telephony.Sms.DATE} DESC")?.use { cursor ->
        while (messages.size < limit && cursor.moveToNext()) {
          messages.add(
            mapOf(
              "id" to cursor.getString(0),
              "address" to (cursor.getString(1) ?: ""),
              "body" to (cursor.getString(2) ?: ""),
              "date" to cursor.getLong(3).toDouble(),
            ),
          )
        }
      }
      messages
    }
  }
}
