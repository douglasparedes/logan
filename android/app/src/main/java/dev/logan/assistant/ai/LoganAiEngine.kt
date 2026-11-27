package dev.logan.assistant.ai

import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.SystemClock
import com.getcapacitor.JSObject
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.ai
import com.google.firebase.ai.ondevice.DownloadStatus
import com.google.firebase.ai.ondevice.FirebaseAIOnDevice
import com.google.firebase.ai.ondevice.OnDeviceModelStatus
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.generationConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.withContext
import java.time.Instant

internal class NativeAiException(
    val code: String,
    override val message: String,
    cause: Throwable? = null
) : Exception(message, cause)

@OptIn(PublicPreviewAPI::class)
internal class LoganAiEngine(private val context: Context) {

    @Volatile
    private var activeDownloadPercent: Int? = null

    @Volatile
    private var activeLocalDownloadPercent: Int? = null

    private val mediaPipeLocalLlm = MediaPipeLocalLlm(context.applicationContext)

    private fun isAiCoreInstalled(): Boolean {
        return try {
            context.packageManager.getPackageInfo("com.google.android.aicore", 0)
            true
        } catch (_: PackageManager.NameNotFoundException) {
            false
        } catch (_: Throwable) {
            false
        }
    }

    private fun isFirebaseConfigured(): Boolean {
        return try {
            FirebaseApp.getApps(context).isNotEmpty()
        } catch (_: Throwable) {
            false
        }
    }

    private fun isNetworkConnected(): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return false
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }

    private fun buildCloudOrHybridModel(mode: InferenceMode): GenerativeModel {
        val ai = Firebase.ai(backend = GenerativeBackend.googleAI())
        return if (mode == InferenceMode.ONLY_IN_CLOUD) {
            ai.generativeModel(
                modelName = CLOUD_MODEL_NAME,
                generationConfig = generationConfig {
                    temperature = 0.2f
                    responseMimeType = "application/json"
                }
            )
        } else {
            ai.generativeModel(
                modelName = CLOUD_MODEL_NAME,
                onDeviceConfig = OnDeviceConfig(mode = mode)
            )
        }
    }

    suspend fun getRuntimeStatus(): JSObject = withContext(Dispatchers.IO) {
        val hybridAvailable = isFirebaseConfigured()
        val aiCoreInstalled = isAiCoreInstalled()
        val localMediaPipeReady = mediaPipeLocalLlm.isModelDownloaded()
        var availability = "UNSUPPORTED_DEVICE"
        var supported = false
        var modelName: String? = null
        var modelVersion: String? = null
        var downloadPercent: Int? = activeDownloadPercent ?: activeLocalDownloadPercent
        var statusMessage = "Checking local AI runtime..."

        var checkError: Throwable? = null
        val onDeviceStatus = try {
            FirebaseAIOnDevice.checkStatus()
        } catch (t: Throwable) {
            checkError = t
            null
        }

        when {
            onDeviceStatus == OnDeviceModelStatus.AVAILABLE -> {
                availability = "AVAILABLE"
                supported = true
                modelName = ON_DEVICE_MODEL_NAME
                modelVersion = "AICore"
                downloadPercent = 100
                statusMessage = "Gemini Nano on-device runtime is ready for offline local analysis."
            }
            localMediaPipeReady -> {
                availability = "AVAILABLE"
                supported = false
                modelName = MediaPipeLocalLlm.DEFAULT_MODEL_NAME
                modelVersion = "MediaPipe Offline (${mediaPipeLocalLlm.getModelSizeMb()} MB)"
                downloadPercent = 100
                statusMessage = "Offline MediaPipe LLM is downloaded and ready for 100% local analysis (no AICore required)."
            }
            activeLocalDownloadPercent != null -> {
                availability = "DOWNLOADING"
                supported = false
                modelName = MediaPipeLocalLlm.DEFAULT_MODEL_NAME
                statusMessage = "Downloading offline MediaPipe LLM (${activeLocalDownloadPercent ?: 0}%)..."
            }
            onDeviceStatus == OnDeviceModelStatus.DOWNLOADABLE -> {
                availability = "DOWNLOAD_REQUIRED"
                supported = true
                modelName = ON_DEVICE_MODEL_NAME
                statusMessage = "Gemini Nano is supported on this device and ready to download via AICore."
            }
            onDeviceStatus == OnDeviceModelStatus.DOWNLOADING -> {
                availability = "DOWNLOADING"
                supported = true
                modelName = ON_DEVICE_MODEL_NAME
                statusMessage = "Gemini Nano on-device weights are currently downloading via AICore."
            }
            onDeviceStatus == OnDeviceModelStatus.UNAVAILABLE -> {
                availability = "UNSUPPORTED_DEVICE"
                supported = false
                statusMessage = when {
                    !aiCoreInstalled ->
                        "Android AICore is not supported on this device. Download the offline MediaPipe model (~1.6 GB) or configure a Gemini API key in AI Setup."
                    else ->
                        "Gemini Nano is not supported on this device's hardware. Download the offline MediaPipe model (~1.6 GB) or configure a Gemini API key in AI Setup."
                }
            }
            else -> {
                availability = "TEMPORARILY_UNAVAILABLE"
                supported = false
                val reason = checkError?.localizedMessage?.takeIf { it.isNotBlank() }
                    ?: checkError?.javaClass?.simpleName
                    ?: "unknown error"
                statusMessage = if (!hybridAvailable) {
                    "AICore/Gemini Nano unavailable ($reason). Download the offline MediaPipe model (~1.6 GB, no AICore needed) or configure a Gemini API key in AI Setup."
                } else {
                    "Unable to query Android AICore ($reason). Download the offline MediaPipe model (~1.6 GB) or configure a Gemini API key in AI Setup."
                }
            }
        }

        JSObject().apply {
            put("availability", availability)
            put("platform", "android-capacitor")
            put("geminiNanoSupported", supported)
            put("localMediaPipeReady", localMediaPipeReady)
            put("hybridAvailable", hybridAvailable)
            put("modelName", modelName ?: org.json.JSONObject.NULL)
            put("modelVersion", modelVersion ?: org.json.JSONObject.NULL)
            put("downloadProgressPercent", downloadPercent ?: org.json.JSONObject.NULL)
            put("statusMessage", statusMessage)
            put("lastCheckedAt", Instant.now().toString())
        }
    }

    suspend fun downloadModel(onProgress: (percent: Int, status: String) -> Unit): JSObject =
        withContext(Dispatchers.IO) {
            val current = try {
                FirebaseAIOnDevice.checkStatus()
            } catch (t: Throwable) {
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "AICore status check failed on this device.",
                    t
                )
            }

            if (current == OnDeviceModelStatus.AVAILABLE) {
                onProgress(100, "available")
                return@withContext getRuntimeStatus()
            }
            if (current == OnDeviceModelStatus.UNAVAILABLE) {
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "This device does not support AICore Gemini Nano downloads."
                )
            }

            var totalBytes = 0L
            activeDownloadPercent = 0
            try {
                FirebaseAIOnDevice.download().collect { state ->
                    when (state) {
                        is DownloadStatus.DownloadStarted -> {
                            totalBytes = state.bytesToDownload
                            activeDownloadPercent = 0
                            onProgress(0, "starting")
                        }
                        is DownloadStatus.DownloadInProgress -> {
                            val pct = if (totalBytes > 0L) {
                                ((state.totalBytesDownloaded * 100L) / totalBytes)
                                    .toInt()
                                    .coerceIn(1, 99)
                            } else {
                                ((activeDownloadPercent ?: 0) + 5).coerceAtMost(95)
                            }
                            activeDownloadPercent = pct
                            onProgress(pct, "downloading")
                        }
                        is DownloadStatus.DownloadCompleted -> {
                            activeDownloadPercent = 100
                            onProgress(100, "completed")
                        }
                        is DownloadStatus.DownloadFailed -> {
                            activeDownloadPercent = null
                            val ex = (state as Any).let { s ->
                                try {
                                    s.javaClass.getMethod("getException").invoke(s) as? Throwable
                                } catch (_: Throwable) {
                                    null
                                }
                            }
                            throw NativeAiException(
                                "MODEL_UNAVAILABLE",
                                ex?.localizedMessage ?: "On-device model download failed.",
                                ex
                            )
                        }
                    }
                }
            } finally {
                if (activeDownloadPercent != 100) {
                    activeDownloadPercent = null
                }
            }

            getRuntimeStatus()
        }

    suspend fun downloadLocalMediaPipeModel(
        customUrl: String?,
        onProgress: (percent: Int, downloadedMb: Int, totalMb: Int, status: String) -> Unit
    ): JSObject = withContext(Dispatchers.IO) {
        val url = customUrl?.takeIf { it.isNotBlank() } ?: MediaPipeLocalLlm.DEFAULT_MODEL_URL
        activeLocalDownloadPercent = 0
        try {
            mediaPipeLocalLlm.downloadModel(url) { pct, downloadedMb, totalMb, status ->
                activeLocalDownloadPercent = pct
                onProgress(pct, downloadedMb, totalMb, status)
            }
        } finally {
            activeLocalDownloadPercent = null
        }
        getRuntimeStatus()
    }

    suspend fun importLocalMediaPipeModel(uri: Uri): JSObject = withContext(Dispatchers.IO) {
        mediaPipeLocalLlm.importFromUri(uri)
        getRuntimeStatus()
    }

    suspend fun deleteLocalMediaPipeModel(): JSObject = withContext(Dispatchers.IO) {
        mediaPipeLocalLlm.deleteModel()
        getRuntimeStatus()
    }

    suspend fun warmUp(): JSObject = withContext(Dispatchers.IO) {
        val started = SystemClock.elapsedRealtime()
        val current = try {
            FirebaseAIOnDevice.checkStatus()
        } catch (_: Throwable) {
            null
        }

        if (current != OnDeviceModelStatus.AVAILABLE && mediaPipeLocalLlm.isModelDownloaded()) {
            val latency = mediaPipeLocalLlm.warmUp()
            return@withContext JSObject().apply {
                put("warmedUp", true)
                put("latencyMs", latency)
                put("message", "Offline MediaPipe model warmed up in ${latency}ms.")
            }
        }

        if (current == OnDeviceModelStatus.DOWNLOADING) {
            throw NativeAiException("MODEL_DOWNLOADING", "Gemini Nano model download is still in progress.")
        }
        if (current != OnDeviceModelStatus.AVAILABLE) {
            throw NativeAiException("MODEL_UNAVAILABLE", "On-device model must be downloaded before warm-up.")
        }
        if (!isFirebaseConfigured()) {
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "Firebase initialization (google-services.json) is required to instantiate GenerativeModel warm-up."
            )
        }

        try {
            val model = buildCloudOrHybridModel(InferenceMode.ONLY_ON_DEVICE)
            model.onDeviceExtension?.warmUp()
        } catch (t: Throwable) {
            throw NativeAiException(
                "MODEL_BUSY",
                t.localizedMessage ?: "Failed to warm up on-device Gemini Nano runtime.",
                t
            )
        }

        val latency = (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
        JSObject().apply {
            put("warmedUp", true)
            put("latencyMs", latency)
            put("message", "Gemini Nano warmed up on device in ${latency}ms.")
        }
    }

    suspend fun analyze(
        sanitizedLog: String,
        mode: String,
        userQuestion: String?,
        preprocessingSummary: PreprocessingSummary,
        explicitCloudConsent: Boolean
    ): JSObject = withContext(Dispatchers.IO) {
        if (mode != "LOCAL_ONLY" && !explicitCloudConsent) {
            throw NativeAiException(
                "CLOUD_CONSENT_REQUIRED",
                "Explicit user consent is required before invoking hybrid or cloud inference."
            )
        }

        val onDeviceStatus = try {
            FirebaseAIOnDevice.checkStatus()
        } catch (_: Throwable) {
            null
        }

        val firebaseReady = isFirebaseConfigured()
        val localMediaPipeReady = mediaPipeLocalLlm.isModelDownloaded()

        if (mode == "LOCAL_ONLY") {
            if (onDeviceStatus != OnDeviceModelStatus.AVAILABLE && localMediaPipeReady) {
                val started = SystemClock.elapsedRealtime()
                val compactLog = if (sanitizedLog.length > 1400) {
                    sanitizedLog.take(700) + "\n...[truncated for local context window]...\n" + sanitizedLog.takeLast(650)
                } else {
                    sanitizedLog
                }
                val prompt = DiagnosisContractMapper.buildCompactLocalPrompt(
                    sanitizedLog = compactLog,
                    userQuestion = userQuestion,
                    summary = preprocessingSummary
                )
                val rawResponse = mediaPipeLocalLlm.generateResponse(prompt)
                val diagnosis = try {
                    DiagnosisContractMapper.parseAndNormalizeDiagnosis(
                        rawText = rawResponse,
                        fallbackCategory = preprocessingSummary.primaryCategory
                    )
                } catch (t: Throwable) {
                    throw NativeAiException(
                        "INVALID_RESPONSE",
                        t.localizedMessage ?: "Offline model response did not match StructuredDiagnosis schema.",
                        t
                    )
                }
                val elapsedMs = (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
                return@withContext JSObject().apply {
                    put("diagnosis", diagnosis)
                    put("inferenceSource", "ON_DEVICE")
                    put("modeUsed", mode)
                    put("elapsedMs", elapsedMs)
                    put("modelName", MediaPipeLocalLlm.DEFAULT_MODEL_NAME)
                    put("isSampleData", false)
                    put("caveatNotice", "Analyzed 100% offline on this device using MediaPipe LLM.")
                }
            }
            if (onDeviceStatus == OnDeviceModelStatus.DOWNLOADING) {
                throw NativeAiException(
                    "MODEL_DOWNLOADING",
                    "Gemini Nano weights are still downloading."
                )
            }
            if (onDeviceStatus != OnDeviceModelStatus.AVAILABLE) {
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "On-device AI model is not ready on this device."
                )
            }
            if (!firebaseReady) {
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "Firebase runtime is not configured; using deterministic local rules."
                )
            }
        } else {
            if (!firebaseReady) {
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "Firebase project configuration (google-services.json) is missing for cloud/hybrid inference."
                )
            }
            if (mode == "CLOUD_ONLY" && !isNetworkConnected()) {
                throw NativeAiException(
                    "OFFLINE_STATE",
                    "Internet connection is required for cloud inference."
                )
            }
            if (mode == "HYBRID_ALLOWED" && onDeviceStatus != OnDeviceModelStatus.AVAILABLE && !isNetworkConnected()) {
                throw NativeAiException(
                    "OFFLINE_STATE",
                    "On-device Gemini Nano is unavailable and the device is currently offline."
                )
            }
        }

        val targetInferenceMode = when (mode) {
            "LOCAL_ONLY" -> InferenceMode.ONLY_ON_DEVICE
            "CLOUD_ONLY" -> InferenceMode.ONLY_IN_CLOUD
            else -> InferenceMode.PREFER_ON_DEVICE
        }

        val started = SystemClock.elapsedRealtime()
        val prompt = DiagnosisContractMapper.buildPrompt(
            sanitizedLog = sanitizedLog,
            userQuestion = userQuestion,
            summary = preprocessingSummary
        )

        val response = try {
            val model = buildCloudOrHybridModel(targetInferenceMode)
            model.generateContent(prompt)
        } catch (t: Throwable) {
            throw mapSdkException(t, mode)
        }

        val responseText = response.text
        if (responseText.isNullOrBlank()) {
            throw NativeAiException("INVALID_RESPONSE", "AI runtime returned an empty diagnosis response.")
        }

        val diagnosis = try {
            DiagnosisContractMapper.parseAndNormalizeDiagnosis(
                rawText = responseText,
                fallbackCategory = preprocessingSummary.primaryCategory
            )
        } catch (t: Throwable) {
            throw NativeAiException(
                "INVALID_RESPONSE",
                t.localizedMessage ?: "Model response did not match the StructuredDiagnosis schema.",
                t
            )
        }

        val actualSource = when (response.inferenceSource) {
            InferenceSource.ON_DEVICE -> "ON_DEVICE"
            InferenceSource.IN_CLOUD -> "IN_CLOUD"
            else -> if (targetInferenceMode == InferenceMode.ONLY_IN_CLOUD) "IN_CLOUD" else "ON_DEVICE"
        }

        // Strict guarantee: LOCAL_ONLY must never emit IN_CLOUD.
        if (mode == "LOCAL_ONLY" && actualSource == "IN_CLOUD") {
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "Local-only constraint violated; rejected non-local execution."
            )
        }

        val elapsedMs = (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
        val modelUsedName = if (actualSource == "ON_DEVICE") ON_DEVICE_MODEL_NAME else CLOUD_MODEL_NAME
        val caveatNotice = if (mode == "HYBRID_ALLOWED" && actualSource == "IN_CLOUD") {
            "On-device Gemini Nano could not fulfill this prompt; sanitized log fell back to cloud inference."
        } else {
            null
        }

        JSObject().apply {
            put("diagnosis", diagnosis)
            put("inferenceSource", actualSource)
            put("modeUsed", mode)
            put("elapsedMs", elapsedMs)
            put("modelName", modelUsedName)
            put("isSampleData", false)
            put("caveatNotice", caveatNotice ?: org.json.JSONObject.NULL)
        }
    }

    private fun mapSdkException(t: Throwable, mode: String): NativeAiException {
        val msg = t.localizedMessage ?: "Inference error (${t.javaClass.simpleName})."
        val lower = msg.lowercase()
        val code = when {
            "quota" in lower || "429" in lower || "rate limit" in lower -> "QUOTA_EXCEEDED"
            "timeout" in lower || "deadline" in lower -> "REQUEST_TIMEOUT"
            "offline" in lower || "network" in lower || "unable to resolve host" in lower -> "OFFLINE_STATE"
            "busy" in lower -> "MODEL_BUSY"
            "downloading" in lower -> "MODEL_DOWNLOADING"
            mode == "LOCAL_ONLY" -> "MODEL_UNAVAILABLE"
            else -> "MODEL_UNAVAILABLE"
        }
        return NativeAiException(code, msg, t)
    }

    companion object {
        private const val ON_DEVICE_MODEL_NAME = "gemini-nano"
        private const val CLOUD_MODEL_NAME = "gemini-2.5-flash"
    }
}
