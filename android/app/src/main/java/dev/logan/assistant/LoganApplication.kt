package dev.logan.assistant

import android.app.Application
import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.remoteconfig.remoteConfig
import com.google.firebase.remoteconfig.remoteConfigSettings

class LoganApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        loadNativeSqlCipher()
        initializeFirebaseIfConfigured()
    }

    private fun loadNativeSqlCipher() {
        try {
            System.loadLibrary("sqlcipher")
        } catch (t: Throwable) {
            Log.e(TAG, "Failed to load SQLCipher native library: ${t.javaClass.simpleName}")
        }
    }

    private fun initializeFirebaseIfConfigured() {
        val googleAppIdRes = resources.getIdentifier("google_app_id", "string", packageName)
        if (googleAppIdRes == 0) {
            // google-services.json not yet supplied; on-device AICore/MediaPipe and encrypted local storage continue offline.
            return
        }

        try {
            if (FirebaseApp.getApps(this).isEmpty()) {
                FirebaseApp.initializeApp(this)
            }
            if (FirebaseApp.getApps(this).isNotEmpty()) {
                AppCheckInstaller.install(this)
                initializeRemoteConfigDefaultsOnly()
            }
        } catch (t: Throwable) {
            Log.w(TAG, "Firebase / App Check initialization skipped: ${t.javaClass.simpleName}")
        }
    }

    /**
     * Loads local XML defaults without triggering outbound network fetches or unconsented Auth sessions on cold boot.
     * Remote Config fetches and Firebase Auth sign-in happen only when cloud features are explicitly used or refreshed.
     */
    private fun initializeRemoteConfigDefaultsOnly() {
        try {
            val rc = Firebase.remoteConfig
            val intervalSec = if (BuildConfig.DEBUG) 10L else 3600L
            rc.setConfigSettingsAsync(
                remoteConfigSettings {
                    minimumFetchIntervalInSeconds = intervalSec
                }
            )
            rc.setDefaultsAsync(R.xml.remote_config_defaults)
        } catch (t: Throwable) {
            Log.w(TAG, "Remote Config local defaults setup skipped: ${t.javaClass.simpleName}")
        }
    }

    companion object {
        private const val TAG = "LoganApplication"
    }
}
