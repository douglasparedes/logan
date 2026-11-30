package dev.logan.assistant

import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowInsetsControllerCompat
import com.getcapacitor.BridgeActivity

data class PendingSharedLogPayload(
    val content: String,
    val sourceName: String
)

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(LoganAiPlugin::class.java)
        super.onCreate(savedInstanceState)

        captureIncomingShareIntent(intent)

        val nightModeFlags = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        val isSystemDark = nightModeFlags == Configuration.UI_MODE_NIGHT_YES
        applySystemBarsTheme(isDark = if (nightModeFlags == Configuration.UI_MODE_NIGHT_UNDEFINED) true else isSystemDark)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    val webView = bridge?.webView
                    if (webView == null) {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                        return
                    }

                    webView.evaluateJavascript(
                        "(function(){ return window.__loganHandleAndroidBack ? Boolean(window.__loganHandleAndroidBack()) : false; })()"
                    ) { result ->
                        if (result != "true") {
                            runOnUiThread {
                                isEnabled = false
                                onBackPressedDispatcher.onBackPressed()
                                isEnabled = true
                            }
                        }
                    }
                }
            }
        )
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        captureIncomingShareIntent(intent)
        bridge?.webView?.evaluateJavascript(
            "(function(){ if (window.__loganNotifySharedIntent) window.__loganNotifySharedIntent(); })()",
            null
        )
    }

    private fun captureIncomingShareIntent(incoming: Intent?) {
        if (incoming == null) return
        val action = incoming.action ?: return
        try {
            if (action == Intent.ACTION_SEND) {
                val directText = incoming.getStringExtra(Intent.EXTRA_TEXT)
                if (!directText.isNullOrBlank()) {
                    pendingSharedLog = PendingSharedLogPayload(
                        content = directText.take(MAX_SHARED_CHARS),
                        sourceName = incoming.getStringExtra(Intent.EXTRA_SUBJECT)
                            ?.takeIf { it.isNotBlank() }
                            ?: "shared-log.txt"
                    )
                    return
                }
                @Suppress("DEPRECATION")
                val streamUri = incoming.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
                if (streamUri != null) {
                    readTextFromUri(streamUri)?.let { pendingSharedLog = it }
                }
            } else if (action == Intent.ACTION_VIEW) {
                val dataUri = incoming.data
                if (dataUri != null) {
                    readTextFromUri(dataUri)?.let { pendingSharedLog = it }
                }
            }
        } catch (_: Throwable) {
            // Safely ignore unreadable external intents
        }
    }

    private fun readTextFromUri(uri: Uri): PendingSharedLogPayload? {
        val displayName = try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) cursor.getString(0) else null
            }
        } catch (_: Throwable) {
            null
        } ?: uri.lastPathSegment?.substringAfterLast('/') ?: "imported-log.txt"

        val text = contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { reader ->
            val buf = CharArray(8192)
            val sb = StringBuilder()
            var read: Int
            while (reader.read(buf).also { read = it } != -1 && sb.length < MAX_SHARED_CHARS) {
                val remaining = MAX_SHARED_CHARS - sb.length
                sb.append(buf, 0, minOf(read, remaining))
            }
            sb.toString()
        }
        if (text.isNullOrBlank()) return null
        return PendingSharedLogPayload(content = text, sourceName = displayName)
    }

    @Suppress("DEPRECATION")
    fun applySystemBarsTheme(isDark: Boolean) {
        val barColor = if (isDark) Color.parseColor("#0A0B0D") else Color.parseColor("#F5F6F7")
        window.statusBarColor = barColor
        window.navigationBarColor = barColor
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = !isDark
            isAppearanceLightNavigationBars = !isDark
        }
    }

    companion object {
        private const val MAX_SHARED_CHARS = 2 * 1024 * 1024

        @Volatile
        var pendingSharedLog: PendingSharedLogPayload? = null

        fun consumePendingSharedLog(): PendingSharedLogPayload? {
            val current = pendingSharedLog
            pendingSharedLog = null
            return current
        }
    }
}
