package dev.logan.assistant.ai

import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.SystemClock
import com.getcapacitor.JSObject
import com.google.android.gms.tasks.Tasks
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
import com.google.firebase.remoteconfig.FirebaseRemoteConfig
import com.google.firebase.remoteconfig.remoteConfig
import com.google.mlkit.genai.common.DownloadStatus as MlKitDownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.GenerativeModel as MlKitPromptModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.withContext
import java.io.File
import java.time.Instant
import java.util.concurrent.TimeUnit

internal data class NativeRemoteAiConfig(
    val cloudModelName: String,
    val temperature: Float,
    val maxOnDeviceLogChars: Int,
    val maxCloudLogChars: Int,
    val hybridModeEnabled: Boolean,
    val promptGuidance: String,
    val source: String
)

internal data class AiCorePackageInspection(
    val installed: Boolean,
    val isStubApk: Boolean
)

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

    private val mlKitPromptModel: MlKitPromptModel? by lazy {
        try {
            Generation.getClient()
        } catch (_: Throwable) {
            null
        }
    }

    fun close() {
        try {
            mlKitPromptModel?.close()
        } catch (_: Throwable) {
        }
        mediaPipeLocalLlm.closeEngine()
    }

    private fun inspectAiCorePackage(): AiCorePackageInspection {
        return try {
            val pkgInfo = context.packageManager.getPackageInfo("com.google.android.aicore", 0)
            val sourceDir = pkgInfo.applicationInfo?.sourceDir
            val apkBytes = if (!sourceDir.isNullOrBlank()) File(sourceDir).length() else 0L
            // Preinstalled non-functional AICore OS stubs are typically < 5 MB
            val isStub = apkBytes in 1L..(5L * 1024L * 1024L)
            AiCorePackageInspection(installed = true, isStubApk = isStub)
        } catch (_: PackageManager.NameNotFoundException) {
            AiCorePackageInspection(installed = false, isStubApk = false)
        } catch (_: Throwable) {
            AiCorePackageInspection(installed = false, isStubApk = false)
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

    private fun readRemoteAiConfig(): NativeRemoteAiConfig {
        if (!isFirebaseConfigured()) {
            return NativeRemoteAiConfig(
                cloudModelName = DEFAULT_CLOUD_MODEL_NAME,
                temperature = 0.2f,
                maxOnDeviceLogChars = DEFAULT_MAX_ON_DEVICE_LOG_CHARS,
                maxCloudLogChars = 28000,
                hybridModeEnabled = true,
                promptGuidance = "",
                source = "default"
            )
        }
        return try {
            val rc = Firebase.remoteConfig
            val modelVal = rc.getValue("ai_cloud_model_name")
            val modelName = modelVal.asString().trim().ifEmpty { DEFAULT_CLOUD_MODEL_NAME }
            val temp = rc.getDouble("ai_temperature").toFloat().coerceIn(0f, 1f)
            // Cap on-device window at 3800 chars so prompt + JSON output fits Gemini Nano's 4K token limit
            val maxLocal = rc.getLong("ai_max_on_device_log_chars")
                .toInt()
                .takeIf { it > 0 }
                ?.coerceIn(1200, 3800)
                ?: DEFAULT_MAX_ON_DEVICE_LOG_CHARS
            val maxCloud = rc.getLong("ai_max_cloud_log_chars").toInt().coerceIn(4000, 120000)
            val hybridEnabled = rc.getBoolean("ai_hybrid_mode_enabled")
            val guidance = rc.getString("ai_prompt_guidance").trim()
            val src = if (modelVal.source == FirebaseRemoteConfig.VALUE_SOURCE_REMOTE) "remote" else "default"

            NativeRemoteAiConfig(
                cloudModelName = modelName,
                temperature = temp,
                maxOnDeviceLogChars = maxLocal,
                maxCloudLogChars = maxCloud,
                hybridModeEnabled = hybridEnabled,
                promptGuidance = guidance,
                source = src
            )
        } catch (_: Throwable) {
            NativeRemoteAiConfig(
                cloudModelName = DEFAULT_CLOUD_MODEL_NAME,
                temperature = 0.2f,
                maxOnDeviceLogChars = DEFAULT_MAX_ON_DEVICE_LOG_CHARS,
                maxCloudLogChars = 28000,
                hybridModeEnabled = true,
                promptGuidance = "",
                source = "default"
            )
        }
    }

    suspend fun refreshRemoteConfig(): JSObject = withContext(Dispatchers.IO) {
        if (isFirebaseConfigured()) {
            try {
                Tasks.await(Firebase.remoteConfig.fetchAndActivate(), 10, TimeUnit.SECONDS)
            } catch (_: Throwable) {
                // Fall back cleanly to cached/default Remote Config parameters
            }
        }
        val cfg = readRemoteAiConfig()
        JSObject().apply {
            put("cloudModelName", cfg.cloudModelName)
            put("temperature", cfg.temperature.toDouble())
            put("maxOnDeviceLogChars", cfg.maxOnDeviceLogChars)
            put("maxCloudLogChars", cfg.maxCloudLogChars)
            put("hybridModeEnabled", cfg.hybridModeEnabled)
            put("promptGuidance", cfg.promptGuidance)
            put("source", cfg.source)
            put("lastFetchedAt", Instant.now().toString())
        }
    }

    private fun buildCloudOrHybridModel(
        mode: InferenceMode,
        remoteCfg: NativeRemoteAiConfig
    ): GenerativeModel {
        val ai = Firebase.ai(
            backend = GenerativeBackend.googleAI(),
            useLimitedUseAppCheckTokens = true
        )
        return when (mode) {
            InferenceMode.ONLY_IN_CLOUD -> {
                ai.generativeModel(
                    modelName = remoteCfg.cloudModelName,
                    generationConfig = generationConfig {
                        temperature = remoteCfg.temperature
                        responseMimeType = "application/json"
                        responseSchema = DiagnosisContractMapper.cloudDiagnosisSchema
                    }
                )
            }
            InferenceMode.PREFER_ON_DEVICE -> {
                ai.generativeModel(
                    modelName = remoteCfg.cloudModelName,
                    generationConfig = generationConfig {
                        temperature = remoteCfg.temperature
                        responseMimeType = "application/json"
                        responseSchema = DiagnosisContractMapper.cloudDiagnosisSchema
                    },
                    onDeviceConfig = OnDeviceConfig(mode = InferenceMode.PREFER_ON_DEVICE)
                )
            }
            else -> {
                ai.generativeModel(
                    modelName = remoteCfg.cloudModelName,
                    onDeviceConfig = OnDeviceConfig(mode = mode)
                )
            }
        }
    }

    /**
     * Queries AICore Gemini Nano status via ML Kit GenAI Prompt API first (zero Firebase
     * dependency), falling back to FirebaseAIOnDevice.checkStatus() if needed.
     */
    private suspend fun checkAiCoreNanoStatus(): Pair<OnDeviceModelStatus?, Throwable?> {
        try {
            val client = mlKitPromptModel
            if (client != null) {
                return when (client.checkStatus()) {
                    FeatureStatus.AVAILABLE -> OnDeviceModelStatus.AVAILABLE to null
                    FeatureStatus.DOWNLOADABLE -> OnDeviceModelStatus.DOWNLOADABLE to null
                    FeatureStatus.DOWNLOADING -> OnDeviceModelStatus.DOWNLOADING to null
                    else -> OnDeviceModelStatus.UNAVAILABLE to null
                }
            }
        } catch (mlErr: Throwable) {
            return try {
                FirebaseAIOnDevice.checkStatus() to null
            } catch (_: Throwable) {
                null to mlErr
            }
        }

        return try {
            FirebaseAIOnDevice.checkStatus() to null
        } catch (t: Throwable) {
            null to t
        }
    }

    private fun classifyAiCoreDiagnostic(
        status: OnDeviceModelStatus?,
        pkg: AiCorePackageInspection,
        err: Throwable?
    ): String {
        return when (status) {
            OnDeviceModelStatus.AVAILABLE -> "READY"
            OnDeviceModelStatus.DOWNLOADABLE -> "DOWNLOADABLE"
            OnDeviceModelStatus.DOWNLOADING -> "DOWNLOADING"
            OnDeviceModelStatus.UNAVAILABLE -> {
                if (pkg.installed && pkg.isStubApk) "STUB_OR_UNINITIALIZED" else "UNSUPPORTED_SOC"
            }
            else -> {
                val msg = err?.message?.lowercase().orEmpty()
                when {
                    "601" in msg || "606" in msg || "binding" in msg -> "STUB_OR_UNINITIALIZED"
                    "bootloader" in msg || "attestation" in msg -> "BOOTLOADER_OR_ATTESTATION"
                    pkg.installed -> "STUB_OR_UNINITIALIZED"
                    else -> "UNSUPPORTED_SOC"
                }
            }
        }
    }

    suspend fun getRuntimeStatus(): JSObject = withContext(Dispatchers.IO) {
        val firebaseConfigured = isFirebaseConfigured()
        val remoteCfg = readRemoteAiConfig()
        val hybridAvailable = firebaseConfigured && remoteCfg.hybridModeEnabled
        val aiCorePkg = inspectAiCorePackage()
        val localMediaPipeReady = mediaPipeLocalLlm.isModelDownloaded()
        val localMediaPipeSizeMb = if (localMediaPipeReady) mediaPipeLocalLlm.getModelSizeMb() else null
        val localMediaPipeBackend = if (localMediaPipeReady) mediaPipeLocalLlm.getActiveBackend() else null

        val (onDeviceStatus, checkError) = checkAiCoreNanoStatus()
        val diagnostic = classifyAiCoreDiagnostic(onDeviceStatus, aiCorePkg, checkError)

        var availability = "UNSUPPORTED_DEVICE"
        var localEngine = "DETERMINISTIC_RULES"
        var nanoSupported = false
        var modelName: String? = null
        var modelVersion: String? = null
        var downloadPercent: Int? = activeDownloadPercent ?: activeLocalDownloadPercent
        var statusMessage = "Checking local AI runtime..."

        when {
            onDeviceStatus == OnDeviceModelStatus.AVAILABLE -> {
                availability = "AVAILABLE"
                localEngine = "AICORE_GEMINI_NANO"
                nanoSupported = true
                modelName = ON_DEVICE_MODEL_NAME
                modelVersion = "Android AICore · ML Kit GenAI"
                downloadPercent = 100
                statusMessage = "Gemini Nano on-device runtime is ready via Android AICore."
            }
            onDeviceStatus == OnDeviceModelStatus.DOWNLOADING -> {
                availability = "DOWNLOADING"
                localEngine = "DETERMINISTIC_RULES"
                nanoSupported = true
                modelName = ON_DEVICE_MODEL_NAME
                statusMessage = "Gemini Nano on-device weights are currently downloading via AICore."
            }
            onDeviceStatus == OnDeviceModelStatus.DOWNLOADABLE -> {
                availability = "DOWNLOAD_REQUIRED"
                localEngine = "DETERMINISTIC_RULES"
                nanoSupported = true
                modelName = ON_DEVICE_MODEL_NAME
                statusMessage =
                    "Gemini Nano is supported on this device and ready to download via AICore (tip: enable 'AICore Persistent' in Developer Options if download stalls)."
            }
            activeLocalDownloadPercent != null -> {
                // Strictly distinct from Gemini Nano DOWNLOADING
                availability = "FALLBACK_MODEL_DOWNLOADING"
                localEngine = "DETERMINISTIC_RULES"
                nanoSupported = false
                modelName = MediaPipeLocalLlm.DEFAULT_MODEL_NAME
                statusMessage =
                    "Downloading separate local Gemma 3 1B fallback (${activeLocalDownloadPercent ?: 0}%)..."
            }
            localMediaPipeReady -> {
                // Strictly distinct from Gemini Nano AVAILABLE — never conflates Gemma 3 with Nano
                availability = "FALLBACK_MODEL_READY"
                localEngine = "MEDIAPIPE_GEMMA"
                nanoSupported = false
                modelName = MediaPipeLocalLlm.DEFAULT_MODEL_NAME
                modelVersion = "MediaPipe $localMediaPipeBackend (${localMediaPipeSizeMb} MB)"
                downloadPercent = 100
                statusMessage =
                    "Device does not support AICore Gemini Nano. Running local Google Gemma 3 1B fallback ($localMediaPipeBackend) 100% offline."
            }
            onDeviceStatus == OnDeviceModelStatus.UNAVAILABLE -> {
                availability = "UNSUPPORTED_DEVICE"
                localEngine = "DETERMINISTIC_RULES"
                nanoSupported = false
                statusMessage = when {
                    aiCorePkg.installed && aiCorePkg.isStubApk ->
                        "AICore stub detected — update Android AICore in Play Store and enable 'AICore Persistent' in Developer Options if this is a supported flagship, or use optional Gemma 3 1B (~530 MB) / deterministic local rules."
                    !aiCorePkg.installed ->
                        "Android AICore is not supported on this device's chipset. Deterministic local rules are ready; optional Gemma 3 1B (~530 MB) or Hybrid AI available."
                    else ->
                        "Gemini Nano is unavailable on this hardware (requires locked bootloader & supported NPU). Deterministic local rules are ready; optional Gemma 3 1B (~530 MB) available."
                }
            }
            else -> {
                availability = "TEMPORARILY_UNAVAILABLE"
                localEngine = "DETERMINISTIC_RULES"
                nanoSupported = false
                val reason = checkError?.localizedMessage?.takeIf { it.isNotBlank() }
                    ?: checkError?.javaClass?.simpleName
                    ?: "AICore service not initialized"
                statusMessage =
                    "AICore not ready ($reason). On supported phones, enable 'AICore Persistent' in Developer Options and update AICore in Play Store. Deterministic local rules are ready."
            }
        }

        JSObject().apply {
            put("availability", availability)
            put("platform", "android-capacitor")
            put("localEngine", localEngine)
            put("geminiNanoSupported", nanoSupported)
            put("aiCoreInstalled", aiCorePkg.installed)
            put("aiCoreDiagnostic", diagnostic)
            put("localMediaPipeReady", localMediaPipeReady)
            put("localMediaPipeBackend", localMediaPipeBackend ?: org.json.JSONObject.NULL)
            put("localMediaPipeSizeMb", localMediaPipeSizeMb ?: org.json.JSONObject.NULL)
            put("hybridAvailable", hybridAvailable)
            put("appCheckConfigured", firebaseConfigured)
            put("remoteModelName", if (firebaseConfigured) remoteCfg.cloudModelName else org.json.JSONObject.NULL)
            put("modelName", modelName ?: org.json.JSONObject.NULL)
            put("modelVersion", modelVersion ?: org.json.JSONObject.NULL)
            put("downloadProgressPercent", downloadPercent ?: org.json.JSONObject.NULL)
            put("statusMessage", statusMessage)
            put("lastCheckedAt", Instant.now().toString())
        }
    }

    suspend fun downloadModel(onProgress: (percent: Int, status: String) -> Unit): JSObject =
        withContext(Dispatchers.IO) {
            val (current, _) = checkAiCoreNanoStatus()
            if (current == OnDeviceModelStatus.AVAILABLE) {
                onProgress(100, "available")
                return@withContext getRuntimeStatus()
            }
            if (current == OnDeviceModelStatus.UNAVAILABLE || current == null) {
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "This device cannot download AICore Gemini Nano (check Developer Options -> AICore Settings on supported flagships, or use optional Gemma 3 1B local fallback)."
                )
            }

            var totalBytes = 0L
            activeDownloadPercent = 0
            try {
                val client = mlKitPromptModel
                if (client != null) {
                    client.download().collect { state ->
                        when (state) {
                            is MlKitDownloadStatus.DownloadStarted -> {
                                totalBytes = state.bytesToDownload
                                activeDownloadPercent = 0
                                onProgress(0, "starting")
                            }
                            is MlKitDownloadStatus.DownloadProgress -> {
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
                            is MlKitDownloadStatus.DownloadCompleted -> {
                                activeDownloadPercent = 100
                                onProgress(100, "completed")
                            }
                            is MlKitDownloadStatus.DownloadFailed -> {
                                activeDownloadPercent = null
                                throw NativeAiException(
                                    "MODEL_UNAVAILABLE",
                                    state.e.localizedMessage ?: "AICore Gemini Nano download failed.",
                                    state.e
                                )
                            }
                        }
                    }
                } else {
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
                                    "AICore Gemini Nano download failed."
                                )
                            }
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
        hfToken: String?,
        onProgress: (percent: Int, downloadedMb: Int, totalMb: Int, status: String) -> Unit
    ): JSObject = withContext(Dispatchers.IO) {
        activeLocalDownloadPercent = 0
        try {
            mediaPipeLocalLlm.downloadModel(hfToken) { pct, downloadedMb, totalMb, status ->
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
        val (current, _) = checkAiCoreNanoStatus()

        if (current == OnDeviceModelStatus.AVAILABLE) {
            try {
                val client = mlKitPromptModel
                if (client != null) {
                    client.warmup()
                } else if (isFirebaseConfigured()) {
                    val remoteCfg = readRemoteAiConfig()
                    val model = buildCloudOrHybridModel(InferenceMode.ONLY_ON_DEVICE, remoteCfg)
                    model.onDeviceExtension?.warmUp()
                } else {
                    throw NativeAiException(
                        "MODEL_UNAVAILABLE",
                        "ML Kit AICore client unavailable."
                    )
                }
            } catch (t: Throwable) {
                throw NativeAiException(
                    "MODEL_BUSY",
                    t.localizedMessage ?: "Failed to warm up on-device Gemini Nano runtime.",
                    t
                )
            }
            val latency = (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
            return@withContext JSObject().apply {
                put("warmedUp", true)
                put("latencyMs", latency)
                put("message", "Gemini Nano (AICore) warmed up on device in ${latency}ms.")
            }
        }

        if (mediaPipeLocalLlm.isModelDownloaded()) {
            val latency = mediaPipeLocalLlm.warmUp()
            val backend = mediaPipeLocalLlm.getActiveBackend()
            return@withContext JSObject().apply {
                put("warmedUp", true)
                put("latencyMs", latency)
                put("message", "Local Gemma 3 1B ($backend) warmed up in ${latency}ms.")
            }
        }

        if (current == OnDeviceModelStatus.DOWNLOADING) {
            throw NativeAiException("MODEL_DOWNLOADING", "Gemini Nano model download is still in progress.")
        }
        throw NativeAiException("MODEL_UNAVAILABLE", "On-device model must be downloaded before warm-up.")
    }

    suspend fun analyze(
        sanitizedLog: String,
        windowedLog: String?,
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

        val (onDeviceStatus, _) = checkAiCoreNanoStatus()
        val firebaseReady = isFirebaseConfigured()
        val remoteCfg = readRemoteAiConfig()
        val localMediaPipeReady = mediaPipeLocalLlm.isModelDownloaded()

        if (mode == "LOCAL_ONLY") {
            // Tier 1: Direct AICore Gemini Nano via ML Kit GenAI Prompt API (zero Firebase config needed!)
            if (onDeviceStatus == OnDeviceModelStatus.AVAILABLE) {
                val started = SystemClock.elapsedRealtime()
                val nanoPrompt = DiagnosisContractMapper.buildPrompt(
                    sanitizedLog = sanitizedLog,
                    windowedLog = windowedLog,
                    userQuestion = userQuestion,
                    summary = preprocessingSummary,
                    extraGuidance = remoteCfg.promptGuidance,
                    maxLogChars = remoteCfg.maxOnDeviceLogChars
                )

                val rawResponseText = try {
                    val client = mlKitPromptModel
                    if (client != null) {
                        val resp = client.generateContent(nanoPrompt)
                        resp.candidates.firstOrNull()?.text
                    } else if (firebaseReady) {
                        val model = buildCloudOrHybridModel(InferenceMode.ONLY_ON_DEVICE, remoteCfg)
                        model.generateContent(nanoPrompt).text
                    } else {
                        null
                    }
                } catch (ce: CancellationException) {
                    throw ce
                } catch (t: Throwable) {
                    throw mapSdkException(t, mode)
                }

                if (rawResponseText.isNullOrBlank()) {
                    throw NativeAiException(
                        "INVALID_RESPONSE",
                        "AICore Gemini Nano returned an empty diagnosis response."
                    )
                }

                val diagnosis = try {
                    DiagnosisContractMapper.parseAndNormalizeDiagnosis(
                        rawText = rawResponseText,
                        fallbackCategory = preprocessingSummary.primaryCategory
                    )
                } catch (t: Throwable) {
                    throw NativeAiException(
                        "INVALID_RESPONSE",
                        t.localizedMessage ?: "Gemini Nano response did not match StructuredDiagnosis schema.",
                        t
                    )
                }

                val elapsedMs = (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
                return@withContext JSObject().apply {
                    put("diagnosis", diagnosis)
                    put("inferenceSource", "ON_DEVICE")
                    put("localEngine", "AICORE_GEMINI_NANO")
                    put("modeUsed", mode)
                    put("elapsedMs", elapsedMs)
                    put("modelName", ON_DEVICE_MODEL_NAME)
                    put("isSampleData", false)
                    put("caveatNotice", "Analyzed 100% offline on this device using Android AICore Gemini Nano.")
                }
            }

            // Tier 2: Separate non-Nano Gemma 3 1B IT (int4, GPU/CPU) MediaPipe fallback
            if (localMediaPipeReady) {
                val started = SystemClock.elapsedRealtime()
                val prompt = DiagnosisContractMapper.buildCompactLocalPrompt(
                    sanitizedLog = sanitizedLog,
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
                        t.localizedMessage ?: "Local Gemma 3 response did not match StructuredDiagnosis schema.",
                        t
                    )
                }
                val elapsedMs = (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
                val backend = mediaPipeLocalLlm.getActiveBackend()
                return@withContext JSObject().apply {
                    put("diagnosis", diagnosis)
                    put("inferenceSource", "ON_DEVICE")
                    put("localEngine", "MEDIAPIPE_GEMMA")
                    put("modeUsed", mode)
                    put("elapsedMs", elapsedMs)
                    put("modelName", MediaPipeLocalLlm.DEFAULT_MODEL_NAME)
                    put("isSampleData", false)
                    put(
                        "caveatNotice",
                        "AICore Gemini Nano unsupported on this device; analyzed 100% offline using Google Gemma 3 1B (MediaPipe $backend)."
                    )
                }
            }

            if (onDeviceStatus == OnDeviceModelStatus.DOWNLOADING) {
                throw NativeAiException(
                    "MODEL_DOWNLOADING",
                    "Gemini Nano weights are still downloading."
                )
            }
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "On-device AI model is not installed on this device."
            )
        }

        // HYBRID_ALLOWED or CLOUD_ONLY via Firebase AI Logic + App Check
        if (!firebaseReady) {
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "Firebase project configuration (google-services.json) is missing for cloud/hybrid inference."
            )
        }
        if (!remoteCfg.hybridModeEnabled) {
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "Cloud/hybrid inference is currently disabled via Firebase Remote Config."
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

        val targetInferenceMode = when (mode) {
            "CLOUD_ONLY" -> InferenceMode.ONLY_IN_CLOUD
            else -> InferenceMode.PREFER_ON_DEVICE
        }

        val started = SystemClock.elapsedRealtime()
        val prompt = DiagnosisContractMapper.buildPrompt(
            sanitizedLog = sanitizedLog,
            windowedLog = windowedLog,
            userQuestion = userQuestion,
            summary = preprocessingSummary,
            extraGuidance = remoteCfg.promptGuidance,
            maxLogChars = remoteCfg.maxCloudLogChars
        )

        val response = try {
            val model = buildCloudOrHybridModel(targetInferenceMode, remoteCfg)
            model.generateContent(prompt)
        } catch (ce: CancellationException) {
            throw ce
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

        val elapsedMs = (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
        val modelUsedName = if (actualSource == "ON_DEVICE") ON_DEVICE_MODEL_NAME else remoteCfg.cloudModelName
        val caveatNotice = if (mode == "HYBRID_ALLOWED" && actualSource == "IN_CLOUD") {
            "On-device Gemini Nano could not fulfill this prompt; sanitized log fell back to Firebase AI Logic (${remoteCfg.cloudModelName}) with App Check protection."
        } else {
            null
        }

        JSObject().apply {
            put("diagnosis", diagnosis)
            put("inferenceSource", actualSource)
            if (actualSource == "ON_DEVICE") {
                put("localEngine", "AICORE_GEMINI_NANO")
            }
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
        private const val DEFAULT_CLOUD_MODEL_NAME = "gemini-3-flash-preview"
        private const val DEFAULT_MAX_ON_DEVICE_LOG_CHARS = 3500
    }
}
