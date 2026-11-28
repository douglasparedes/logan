package dev.logan.assistant

import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowInsetsControllerCompat
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(LoganAiPlugin::class.java)
        super.onCreate(savedInstanceState)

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

    @Suppress("DEPRECATION")
    fun applySystemBarsTheme(isDark: Boolean) {
        val barColor = if (isDark) Color.parseColor("#0F1113") else Color.parseColor("#FAFAFA")
        window.statusBarColor = barColor
        window.navigationBarColor = barColor
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = !isDark
            isAppearanceLightNavigationBars = !isDark
        }
    }
}
