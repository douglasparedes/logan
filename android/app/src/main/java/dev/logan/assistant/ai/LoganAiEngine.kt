package dev.logan.assistant.ai

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.SystemClock
import com.getcapacitor.JSObject
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.ai
import com.google.firebase.ai.ondevice.DownloadStatus
import com.google.firebase.ai.ondevice.FirebaseAIOnDevice
import com.google.firebase.ai.ondevice.OnDeviceModelStatus
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.InferenceSource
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
        var availability = "UNSUPPORTED_DEVICE"
        var supported = false
        var modelName: String? = null
        var modelVersion: String? = null
        var downloadPercent: Int? = activeDownloadPercent
        val statusMessage: String

        val onDeviceStatus = try {
            FirebaseAIOnDevice.checkStatus()
        } catch (_: Throwable) {
            null
        }

        when (onDeviceStatus) {
            OnDeviceModelStatus.AVAILABLE -> {
                availability = "AVAILABLE"
                supported = true
                modelName = ON_DEVICE_MODEL_NAME
                modelVersion = "AICore"
                downloadPercent = 100
                statusMessage = "Gemini Nano on-device runtime is ready for offline local analysis."
            }
            OnDeviceModelStatus.DOWNLOADABLE -> {
                availability = "DOWNLOAD_REQUIRED"
                supported = true
                modelName = ON_DEVICE_MODEL_NAME
                statusMessage = "Gemini Nano is supported on this device and ready to download via AICore."
            }
            OnDeviceModelStatus.DOWNLOADING -> {
                availability = "DOWNLOADING"
                supported = true
                modelName = ON_DEVICE_MODEL_NAME
                statusMessage = "Gemini Nano on-device weights are currently downloading via AICore."
            }
            OnDeviceModelStatus.UNAVAILABLE -> {
                availability = "UNSUPPORTED_DEVICE"
                supported = false
                statusMessage = if (hybridAvailable) {
                    "Gemini Nano is unavailable on this hardware. Deterministic local rules or explicit-consent hybrid cloud inference can be used."
                } else {
                    "Gemini Nano is unavailable on this hardware; deterministic local rules are active."
                }
            }
            null -> {
                availability = "TEMPORARILY_UNAVAILABLE"
                supported = false
                statusMessage = "Unable to query Android AICore status right now; deterministic local rules remain available."
            }
        }

        JSObject().apply {
            put("availability", availability)
            put("platform", "android-capacitor")
            put("geminiNanoSupported", supported)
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
                            throw NativeAiException(
                                "MODEL_UNAVAILABLE",
                                state.exception.localizedMessage ?: "On-device model download failed.",
                                state.exception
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

    suspend fun warmUp(): JSObject = withContext(Dispatchers.IO) {
        val started = SystemClock.elapsedRealtime()
        val current = try {
            FirebaseAIOnDevice.checkStatus()
        } catch (t: Throwable) {
            throw NativeAiException("MODEL_UNAVAILABLE", "AICore unavailable on this device.", t)
        }

        if (current == OnDeviceModelStatus.DOWNLOADING) {
            throw NativeAiException("MODEL_DOWNLOADING", "Gemini Nano model download is still in progress.")
        }
        if (current != OnDeviceModelStatus.AVAILABLE) {
            throw NativeAiException("MODEL_UNAVAILABLE", "Gemini Nano model must be downloaded before warm-up.")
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

        if (mode == "LOCAL_ONLY") {
            if (onDeviceStatus == OnDeviceModelStatus.DOWNLOADING) {
                throw NativeAiException(
                    "MODEL_DOWNLOADING",
                    "Gemini Nano weights are still downloading."
                )
            }
            if (onDeviceStatus != OnDeviceModelStatus.AVAILABLE) {
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "Gemini Nano is not ready on this device."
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
