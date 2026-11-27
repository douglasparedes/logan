package dev.logan.assistant

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import dev.logan.assistant.ai.LoganAiEngine
import dev.logan.assistant.ai.NativeAiException
import dev.logan.assistant.ai.PreprocessingSummary
import dev.logan.assistant.storage.EncryptedLoganStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@CapacitorPlugin(name = "LoganAi")
class LoganAiPlugin : Plugin() {

    private lateinit var aiEngine: LoganAiEngine
    private lateinit var encryptedStore: EncryptedLoganStore
    private val pluginScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun load() {
        super.load()
        aiEngine = LoganAiEngine(context.applicationContext)
        encryptedStore = EncryptedLoganStore(context.applicationContext)
    }

    override fun handleOnDestroy() {
        pluginScope.cancel()
        super.handleOnDestroy()
    }

    @PluginMethod
    fun getRuntimeStatus(call: PluginCall) {
        pluginScope.launch {
            try {
                call.resolve(aiEngine.getRuntimeStatus())
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
    }

    @PluginMethod
    fun downloadModel(call: PluginCall) {
        pluginScope.launch {
            try {
                val status = aiEngine.downloadModel { percent, state ->
                    val event = JSObject().apply {
                        put("percent", percent)
                        put("status", state)
                    }
                    notifyListeners("modelDownloadProgress", event)
                }
                call.resolve(status)
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
    }

    @PluginMethod
    fun downloadLocalModel(call: PluginCall) {
        val url = call.getString("url")
        pluginScope.launch {
            try {
                val status = aiEngine.downloadLocalMediaPipeModel(url) { percent, downloadedMb, totalMb, state ->
                    val event = JSObject().apply {
                        put("percent", percent)
                        put("downloadedMb", downloadedMb)
                        put("totalMb", totalMb)
                        put("status", state)
                    }
                    notifyListeners("localModelDownloadProgress", event)
                }
                call.resolve(status)
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
    }

    @PluginMethod
    fun importLocalModel(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
        }
        startActivityForResult(call, intent, "handleImportLocalModelResult")
    }

    @ActivityCallback
    fun handleImportLocalModelResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) {
            call.reject("Model file selection cancelled.", "ABORTED")
            return
        }
        val uri = result.data?.data
        if (uri == null) {
            call.reject("No model file selected.", "MODEL_UNAVAILABLE")
            return
        }
        pluginScope.launch {
            try {
                call.resolve(aiEngine.importLocalMediaPipeModel(uri))
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
    }

    @PluginMethod
    fun deleteLocalModel(call: PluginCall) {
        pluginScope.launch {
            try {
                call.resolve(aiEngine.deleteLocalMediaPipeModel())
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
    }

    @PluginMethod
    fun warmUp(call: PluginCall) {
        pluginScope.launch {
            try {
                call.resolve(aiEngine.warmUp())
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
    }

    @PluginMethod
    fun openAiCorePlayStore(call: PluginCall) {
        try {
            val marketIntent = Intent(
                Intent.ACTION_VIEW,
                Uri.parse("market://details?id=com.google.android.aicore")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(marketIntent)
            call.resolve()
        } catch (_: Throwable) {
            try {
                val webIntent = Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.aicore")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(webIntent)
                call.resolve()
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Unable to open Google Play Store.", "INVALID_RESPONSE")
            }
        }
    }

    @PluginMethod
    fun analyze(call: PluginCall) {
        val sanitizedLog = call.getString("sanitizedLog")
        if (sanitizedLog.isNullOrBlank()) {
            call.reject("Missing sanitizedLog payload.", "INVALID_RESPONSE")
            return
        }

        val mode = call.getString("mode") ?: "LOCAL_ONLY"
        val userQuestion = call.getString("userQuestion")
        val explicitCloudConsent = call.getBoolean("explicitCloudConsent") == true
        val summaryObj = call.getObject("preprocessingSummary") ?: JSObject()

        val exceptionsList = mutableListOf<String>()
        val exceptionsJson = summaryObj.optJSONArray("exceptions")
        if (exceptionsJson != null) {
            for (i in 0 until exceptionsJson.length()) {
                exceptionsJson.optString(i, "").takeIf { it.isNotBlank() }?.let { exceptionsList.add(it) }
            }
        }

        val summary = PreprocessingSummary(
            lineCount = summaryObj.optInt("lineCount", 0),
            errorLineCount = summaryObj.optInt("errorLineCount", 0),
            primaryCategory = summaryObj.optString("primaryCategory", "General Error"),
            exceptions = exceptionsList
        )

        pluginScope.launch {
            try {
                val result = aiEngine.analyze(
                    sanitizedLog = sanitizedLog,
                    mode = mode,
                    userQuestion = userQuestion,
                    preprocessingSummary = summary,
                    explicitCloudConsent = explicitCloudConsent
                )
                call.resolve(result)
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
    }

    // Encrypted SQLCipher persistence methods

    @PluginMethod
    fun storageSaveAnalysis(call: PluginCall) {
        val analysis = call.getObject("analysis")
        if (analysis == null) {
            call.reject("Missing analysis record.")
            return
        }
        val redactions = call.getArray("redactions") ?: JSArray()
        pluginScope.launch {
            try {
                encryptedStore.saveAnalysis(JSONObject(analysis.toString()), JSONArray(redactions.toString()))
                call.resolve()
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to save analysis.", "STORAGE_ERROR")
            }
        }
    }

    @PluginMethod
    fun storageGetAnalysisById(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrBlank()) {
            call.reject("Missing analysis id.")
            return
        }
        pluginScope.launch {
            try {
                val found = encryptedStore.getAnalysisById(id)
                val res = JSObject().apply {
                    put("record", found ?: JSONObject.NULL)
                }
                call.resolve(res)
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to load analysis.", "STORAGE_ERROR")
            }
        }
    }

    @PluginMethod
    fun storageListAnalyses(call: PluginCall) {
        val query = call.getObject("query") ?: JSObject()
        val severity = query.optString("severity", "all")
        val category = query.optString("category", "all")
        val search = query.optString("search", "")
        val sortOrder = query.optString("sortOrder", "newest")

        pluginScope.launch {
            try {
                val items = encryptedStore.listAnalyses(severity, category, search, sortOrder)
                call.resolve(JSObject().apply { put("items", items) })
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to list analyses.", "STORAGE_ERROR")
            }
        }
    }

    @PluginMethod
    fun storageDeleteAnalysis(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrBlank()) {
            call.reject("Missing analysis id.")
            return
        }
        pluginScope.launch {
            try {
                encryptedStore.deleteAnalysis(id)
                call.resolve()
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to delete analysis.", "STORAGE_ERROR")
            }
        }
    }

    @PluginMethod
    fun storageClearAnalyses(call: PluginCall) {
        pluginScope.launch {
            try {
                encryptedStore.clearAnalyses()
                call.resolve()
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to clear analyses.", "STORAGE_ERROR")
            }
        }
    }

    @PluginMethod
    fun storageGetSettings(call: PluginCall) {
        pluginScope.launch {
            try {
                val settings = encryptedStore.getSettings()
                call.resolve(JSObject().apply { put("settings", settings ?: JSONObject.NULL) })
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to load settings.", "STORAGE_ERROR")
            }
        }
    }

    @PluginMethod
    fun storageSaveSettings(call: PluginCall) {
        val settings = call.getObject("settings")
        if (settings == null) {
            call.reject("Missing settings object.")
            return
        }
        pluginScope.launch {
            try {
                encryptedStore.saveSettings(JSONObject(settings.toString()))
                call.resolve()
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to save settings.", "STORAGE_ERROR")
            }
        }
    }

    @PluginMethod
    fun storageDeleteAllLocalData(call: PluginCall) {
        pluginScope.launch {
            try {
                encryptedStore.deleteAllLocalData()
                call.resolve()
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to delete local data.", "STORAGE_ERROR")
            }
        }
    }

    @PluginMethod
    fun storageGetStorageStats(call: PluginCall) {
        pluginScope.launch {
            try {
                call.resolve(encryptedStore.getStorageStats())
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to read storage stats.", "STORAGE_ERROR")
            }
        }
    }

    @PluginMethod
    fun storageApplyRetentionPolicy(call: PluginCall) {
        val retentionDays = call.getInt("retentionDays") ?: 0
        pluginScope.launch {
            try {
                val deletedCount = encryptedStore.applyRetentionPolicy(retentionDays)
                call.resolve(JSObject().apply { put("deletedCount", deletedCount) })
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to apply retention policy.", "STORAGE_ERROR")
            }
        }
    }

    private fun rejectFromThrowable(call: PluginCall, t: Throwable) {
        if (t is NativeAiException) {
            call.reject(t.message, t.code)
        } else {
            call.reject(t.localizedMessage ?: "Unexpected native error.", "INVALID_RESPONSE")
        }
    }
}
