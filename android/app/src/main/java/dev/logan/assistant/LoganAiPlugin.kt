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
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

@CapacitorPlugin(name = "LoganAi")
class LoganAiPlugin : Plugin() {

    private lateinit var aiEngine: LoganAiEngine
    private lateinit var encryptedStore: EncryptedLoganStore
    private val pluginScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @Volatile
    private var activeAnalysisJob: Job? = null

    override fun load() {
        super.load()
        aiEngine = LoganAiEngine(context.applicationContext)
        encryptedStore = EncryptedLoganStore(context.applicationContext)
    }

    override fun handleOnDestroy() {
        activeAnalysisJob?.cancel()
        if (::aiEngine.isInitialized) {
            aiEngine.close()
        }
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
    fun refreshRemoteConfig(call: PluginCall) {
        pluginScope.launch {
            try {
                call.resolve(aiEngine.refreshRemoteConfig())
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
    }

    @PluginMethod
    fun getFirebaseConfig(call: PluginCall) {
        val cfg = aiEngine.getFirebaseConfig()
        call.resolve(JSObject().apply {
            put("config", cfg ?: JSONObject.NULL)
        })
    }

    @PluginMethod
    fun authGetCurrentUser(call: PluginCall) {
        val user = aiEngine.getNativeAuthUser()
        call.resolve(JSObject().apply {
            put("user", user ?: JSONObject.NULL)
        })
    }

    @PluginMethod
    fun authSignInEmailPassword(call: PluginCall) {
        val email = call.getString("email").orEmpty()
        val password = call.getString("password").orEmpty()
        pluginScope.launch {
            try {
                val user = aiEngine.signInEmailPassword(email, password)
                call.resolve(JSObject().apply {
                    put("user", user)
                })
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
    }

    @PluginMethod
    fun authSignOut(call: PluginCall) {
        aiEngine.signOutAuth()
        call.resolve()
    }

    @PluginMethod
    fun consumeSharedIntent(call: PluginCall) {
        val pending = MainActivity.consumePendingSharedLog()
        if (pending == null) {
            call.resolve(JSObject().apply { put("shared", JSONObject.NULL) })
            return
        }
        val sharedObj = JSObject().apply {
            put("content", pending.content)
            put("sourceName", pending.sourceName)
        }
        call.resolve(JSObject().apply { put("shared", sharedObj) })
    }

    @PluginMethod
    fun cancelAnalysis(call: PluginCall) {
        activeAnalysisJob?.cancel()
        activeAnalysisJob = null
        aiEngine.clearAllCloudSessions()
        call.resolve()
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
        val hfToken = call.getString("hfToken")
        pluginScope.launch {
            try {
                val status = aiEngine.downloadLocalMediaPipeModel(hfToken) { percent, downloadedMb, totalMb, state ->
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
    fun setSystemBarsTheme(call: PluginCall) {
        val isDark = call.getBoolean("dark", true) ?: true
        val hostActivity = activity
        if (hostActivity is MainActivity) {
            hostActivity.runOnUiThread {
                hostActivity.applySystemBarsTheme(isDark)
                call.resolve()
            }
        } else {
            call.resolve()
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
    fun openExternalUrl(call: PluginCall) {
        val rawUrl = call.getString("url")?.trim()
        if (rawUrl.isNullOrEmpty()) {
            call.reject("Missing URL.", "INVALID_RESPONSE")
            return
        }
        val parsed = Uri.parse(rawUrl)
        if (!parsed.scheme.equals("https", ignoreCase = true)) {
            call.reject("Only HTTPS URLs can be opened externally.", "INVALID_RESPONSE")
            return
        }
        try {
            val browserIntent = Intent(Intent.ACTION_VIEW, parsed).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(browserIntent)
            call.resolve()
        } catch (t: Throwable) {
            call.reject(t.localizedMessage ?: "Unable to open browser.", "INVALID_RESPONSE")
        }
    }

    @PluginMethod
    fun analyze(call: PluginCall) {
        val sanitizedLog = call.getString("sanitizedLog")
        if (sanitizedLog.isNullOrBlank()) {
            call.reject("Missing sanitizedLog payload.", "INVALID_RESPONSE")
            return
        }

        val windowedLog = call.getString("windowedLog")
        val mode = call.getString("mode") ?: "LOCAL_ONLY"
        val userQuestion = call.getString("userQuestion")
        val preferredModelId = call.getString("preferredModelId")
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

        activeAnalysisJob?.cancel()
        val job = pluginScope.launch {
            try {
                val result = aiEngine.analyze(
                    sanitizedLog = sanitizedLog,
                    windowedLog = windowedLog,
                    mode = mode,
                    userQuestion = userQuestion,
                    preprocessingSummary = summary,
                    preferredModelId = preferredModelId,
                    explicitCloudConsent = explicitCloudConsent
                )
                call.resolve(result)
            } catch (_: CancellationException) {
                call.reject("Analysis was cancelled by the user.", "ABORTED")
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
        activeAnalysisJob = job
    }

    @PluginMethod
    fun cloudStartSession(call: PluginCall) {
        val modelName = call.getString("modelName")?.trim().orEmpty()
        val systemInstruction = call.getString("systemInstruction").orEmpty()
        val userPrompt = call.getString("userPrompt")
        val explicitCloudConsent = call.getBoolean("explicitCloudConsent") == true

        if (userPrompt.isNullOrBlank()) {
            call.reject("Missing userPrompt for cloud investigation.", "INVALID_RESPONSE")
            return
        }

        activeAnalysisJob?.cancel()
        val job = pluginScope.launch {
            try {
                val res = aiEngine.startCloudInvestigationSession(
                    requestedModelName = modelName,
                    systemInstruction = systemInstruction,
                    userPrompt = userPrompt,
                    explicitCloudConsent = explicitCloudConsent
                )
                call.resolve(res)
            } catch (_: CancellationException) {
                call.reject("Cloud investigation was cancelled by the user.", "ABORTED")
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
        activeAnalysisJob = job
    }

    @PluginMethod
    fun cloudSendToolResponses(call: PluginCall) {
        val sessionId = call.getString("sessionId")
        if (sessionId.isNullOrBlank()) {
            call.reject("Missing sessionId.", "INVALID_RESPONSE")
            return
        }
        val toolResponses = call.getArray("toolResponses") ?: JSArray()
        val forceFinishPrompt = call.getString("forceFinishPrompt")

        val job = pluginScope.launch {
            try {
                val res = aiEngine.sendCloudInvestigationToolResponses(
                    sessionId = sessionId,
                    toolResponsesArray = JSONArray(toolResponses.toString()),
                    forceFinishPrompt = forceFinishPrompt
                )
                call.resolve(res)
            } catch (_: CancellationException) {
                call.reject("Cloud investigation was cancelled by the user.", "ABORTED")
            } catch (t: Throwable) {
                rejectFromThrowable(call, t)
            }
        }
        activeAnalysisJob = job
    }

    @PluginMethod
    fun cloudCloseSession(call: PluginCall) {
        val sessionId = call.getString("sessionId")
        if (!sessionId.isNullOrBlank()) {
            aiEngine.closeCloudInvestigationSession(sessionId)
        }
        call.resolve()
    }

    @PluginMethod
    fun writeTempShareFile(call: PluginCall) {
        val rawFilename = call.getString("filename")?.trim().orEmpty()
        val content = call.getString("content")
        if (content == null) {
            call.reject("Missing export content.", "INVALID_RESPONSE")
            return
        }

        pluginScope.launch {
            try {
                val shareDir = File(context.cacheDir, "shared_exports")
                if (!shareDir.exists() && !shareDir.mkdirs()) {
                    call.reject("Could not initialize temporary share cache directory.", "INVALID_RESPONSE")
                    return@launch
                }

                // Safely prune stale temp export files older than 24 hours without touching recent files
                // that a receiving Android app may still be reading via FileProvider URI grant.
                val staleCutoffMs = System.currentTimeMillis() - (24L * 60L * 60L * 1000L)
                shareDir.listFiles()?.forEach { existing ->
                    if (existing.isFile && existing.lastModified() < staleCutoffMs) {
                        existing.delete()
                    }
                }

                val baseName = rawFilename
                    .substringAfterLast('/')
                    .substringAfterLast('\\')
                    .replace(Regex("[^A-Za-z0-9._-]"), "_")
                    .take(96)
                    .ifBlank { "logan-evidence-export.txt" }

                val targetFile = File(shareDir, baseName)
                targetFile.writeText(content, Charsets.UTF_8)

                val result = JSObject().apply {
                    put("uri", Uri.fromFile(targetFile).toString())
                    put("filename", baseName)
                }
                call.resolve(result)
            } catch (t: Throwable) {
                call.reject(t.localizedMessage ?: "Failed to write temporary share export file.", "INVALID_RESPONSE")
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
