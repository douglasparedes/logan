package dev.logan.assistant

import android.app.Application
import android.util.Log
import com.google.firebase.FirebaseApp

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
            // google-services.json not yet supplied; on-device AICore and encrypted local storage continue offline.
            return
        }

        try {
            if (FirebaseApp.getApps(this).isEmpty()) {
                FirebaseApp.initializeApp(this)
            }
            if (FirebaseApp.getApps(this).isNotEmpty()) {
                AppCheckInstaller.install(this)
            }
        } catch (t: Throwable) {
            Log.w(TAG, "Firebase / App Check initialization skipped: ${t.javaClass.simpleName}")
        }
    }

    companion object {
        private const val TAG = "LoganApplication"
    }
}
