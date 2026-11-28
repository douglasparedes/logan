package dev.logan.assistant

import android.app.Application
import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.remoteconfig.ConfigUpdate
import com.google.firebase.remoteconfig.ConfigUpdateListener
import com.google.firebase.remoteconfig.FirebaseRemoteConfigException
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
                initializeRemoteConfigAsync()
                initializeAnonymousAuthAsync()
            }
        } catch (t: Throwable) {
            Log.w(TAG, "Firebase / App Check initialization skipped: ${t.javaClass.simpleName}")
        }
    }

    private fun initializeRemoteConfigAsync() {
        try {
            val rc = Firebase.remoteConfig
            val intervalSec = if (BuildConfig.DEBUG) 10L else 3600L
            rc.setConfigSettingsAsync(
                remoteConfigSettings {
                    minimumFetchIntervalInSeconds = intervalSec
                }
            )
            rc.setDefaultsAsync(R.xml.remote_config_defaults)
                .addOnCompleteListener {
                    rc.fetchAndActivate()
                }
            rc.addOnConfigUpdateListener(object : ConfigUpdateListener {
                override fun onUpdate(configUpdate: ConfigUpdate) {
                    rc.activate()
                }

                override fun onError(error: FirebaseRemoteConfigException) {
                    Log.d(TAG, "Remote Config real-time stream warning: ${error.code}")
                }
            })
        } catch (t: Throwable) {
            Log.w(TAG, "Remote Config initialization skipped: ${t.javaClass.simpleName}")
        }
    }

    private fun initializeAnonymousAuthAsync() {
        try {
            val auth = FirebaseAuth.getInstance()
            if (auth.currentUser == null) {
                auth.signInAnonymously()
            }
        } catch (t: Throwable) {
            Log.w(TAG, "Anonymous Auth initialization skipped: ${t.javaClass.simpleName}")
        }
    }

    companion object {
        private const val TAG = "LoganApplication"
    }
}
