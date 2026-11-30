package dev.logan.assistant.ai

import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.SystemClock
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.google.android.gms.tasks.Tasks
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.ai.Chat
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.ai
import com.google.firebase.ai.ondevice.DownloadStatus
import com.google.firebase.ai.ondevice.FirebaseAIOnDevice
import com.google.firebase.ai.ondevice.OnDeviceModelStatus
import com.google.firebase.ai.type.Content
import com.google.firebase.ai.type.FunctionDeclaration
import com.google.firebase.ai.type.FunctionResponsePart
import com.google.firebase.ai.type.GenerateContentResponse
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.Part
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.Tool
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import com.google.firebase.auth.FirebaseAuth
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
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.json.JSONArray
import java.io.File
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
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

internal data class ActiveCloudSession(
    val sessionId: String,
    val modelName: String,
    val chat: Chat,
    val synthesisModel: GenerativeModel,
    val createdAtMs: Long = SystemClock.elapsedRealtime()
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

    @Volatile
    private var isModelWarmedUp: Boolean = false

    private val activeCloudSessions = ConcurrentHashMap<String, ActiveCloudSession>()

    private val mediaPipeLocalLlm = MediaPipeLocalLlm(context.applicationContext)

    private val mlKitPromptModel: MlKitPromptModel? by lazy {
        try {
            Generation.getClient()
        } catch (_: Throwable) {
            null
        }
    }

    fun close() {
        activeCloudSessions.clear()
        try {
            mlKitPromptModel?.close()
        } catch (_: Throwable) {
        }
        mediaPipeLocalLlm.closeEngine()
    }

    fun clearAllCloudSessions() {
        activeCloudSessions.clear()
    }

    fun closeCloudInvestigationSession(sessionId: String) {
        activeCloudSessions.remove(sessionId)
    }

    private fun pruneStaleCloudSessions() {
        val now = SystemClock.elapsedRealtime()
        val ttlMs = 15L * 60L * 1000L
        activeCloudSessions.entries.removeIf { now - it.value.createdAtMs > ttlMs }
        while (activeCloudSessions.size > 8) {
            val oldest = activeCloudSessions.entries.minByOrNull { it.value.createdAtMs }?.key ?: break
            activeCloudSessions.remove(oldest)
        }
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

    fun getFirebaseConfig(): JSObject? {
        if (!isFirebaseConfigured()) return null
        return try {
            val opts = FirebaseApp.getInstance().options
            val apiKey = opts.apiKey?.trim().orEmpty()
            val projectId = opts.projectId?.trim().orEmpty()
            val appId = opts.applicationId.trim()
            if (apiKey.isEmpty() || projectId.isEmpty() || appId.isEmpty()) return null
            JSObject().apply {
                put("apiKey", apiKey)
                put("projectId", projectId)
                put("appId", appId)
                put("authDomain", "$projectId.firebaseapp.com")
                opts.storageBucket?.takeIf { it.isNotBlank() }?.let { put("storageBucket", it) }
                opts.gcmSenderId?.takeIf { it.isNotBlank() }?.let { put("messagingSenderId", it) }
            }
        } catch (_: Throwable) {
            null
        }
    }

    fun getNativeAuthUser(): JSObject? {
        if (!isFirebaseConfigured()) return null
        return try {
            val user = FirebaseAuth.getInstance().currentUser ?: return null
            JSObject().apply {
                put("uid", user.uid)
                put("isAnonymous", user.isAnonymous)
                put("email", user.email ?: org.json.JSONObject.NULL)
                put("displayName", user.displayName ?: org.json.JSONObject.NULL)
            }
        } catch (_: Throwable) {
            null
        }
    }

    suspend fun signInEmailPassword(email: String, password: String): JSObject =
        withContext(Dispatchers.IO) {
            if (!isFirebaseConfigured()) {
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "Firebase project configuration (google-services.json) is missing on Android."
                )
            }
            val cleanEmail = email.trim()
            if (cleanEmail.isEmpty() || password.isEmpty()) {
                throw NativeAiException(
                    "INVALID_RESPONSE",
                    "Enter both email and password to sign in."
                )
            }
            try {
                val result = Tasks.await(
                    FirebaseAuth.getInstance().signInWithEmailAndPassword(cleanEmail, password),
                    15,
                    TimeUnit.SECONDS
                )
                val user = result.user ?: throw NativeAiException(
                    "INVALID_RESPONSE",
                    "Firebase Auth returned no user session."
                )
                JSObject().apply {
                    put("uid", user.uid)
                    put("isAnonymous", user.isAnonymous)
                    put("email", user.email ?: org.json.JSONObject.NULL)
                    put("displayName", user.displayName ?: org.json.JSONObject.NULL)
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (ne: NativeAiException) {
                throw ne
            } catch (t: Throwable) {
                val cause = t.cause ?: t
                throw NativeAiException(
                    "INVALID_RESPONSE",
                    cause.localizedMessage ?: "Firebase Email/Password sign-in failed.",
                    cause
                )
            }
        }

    fun signOutAuth() {
        if (!isFirebaseConfigured()) return
        try {
            FirebaseAuth.getInstance().signOut()
        } catch (_: Throwable) {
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
        val roundedTemp = kotlin.math.round(cfg.temperature.toDouble() * 100.0) / 100.0
        JSObject().apply {
            put("cloudModelName", cfg.cloudModelName)
            put("temperature", roundedTemp)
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
        remoteCfg: NativeRemoteAiConfig,
        withOnDeviceSchema: Boolean = true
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
                    },
                    onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_IN_CLOUD)
                )
            }
            InferenceMode.PREFER_ON_DEVICE -> {
                if (withOnDeviceSchema) {
                    ai.generativeModel(
                        modelName = remoteCfg.cloudModelName,
                        generationConfig = generationConfig {
                            temperature = remoteCfg.temperature
                            responseMimeType = "application/json"
                            responseSchema = DiagnosisContractMapper.cloudDiagnosisSchema
                        },
                        onDeviceConfig = OnDeviceConfig(mode = InferenceMode.PREFER_ON_DEVICE)
                    )
                } else {
                    ai.generativeModel(
                        modelName = remoteCfg.cloudModelName,
                        generationConfig = generationConfig {
                            temperature = remoteCfg.temperature
                        },
                        onDeviceConfig = OnDeviceConfig(mode = InferenceMode.PREFER_ON_DEVICE)
                    )
                }
            }
            InferenceMode.ONLY_ON_DEVICE -> {
                if (withOnDeviceSchema) {
                    ai.generativeModel(
                        modelName = remoteCfg.cloudModelName,
                        generationConfig = generationConfig {
                            temperature = remoteCfg.temperature
                            responseMimeType = "application/json"
                            responseSchema = DiagnosisContractMapper.cloudDiagnosisSchema
                        },
                        onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_ON_DEVICE)
                    )
                } else {
                    ai.generativeModel(
                        modelName = remoteCfg.cloudModelName,
                        onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_ON_DEVICE)
                    )
                }
            }
            else -> {
                ai.generativeModel(
                    modelName = remoteCfg.cloudModelName,
                    onDeviceConfig = OnDeviceConfig(mode = mode)
                )
            }
        }
    }

    private fun buildInvestigatorTools(): Tool {
        val claimItemSchema = Schema.obj(
            mapOf(
                "title" to Schema.string("Short headline"),
                "text" to Schema.string("Technical finding or hypothesis"),
                "supportingEvidenceIds" to Schema.array(Schema.string("Evidence ID e.g. ev_001")),
                "contradictingEvidenceIds" to Schema.array(Schema.string("Contradicting evidence ID")),
                "confidence" to Schema.enumeration(listOf("low", "medium", "high")),
                "priority" to Schema.enumeration(listOf("immediate", "high", "medium", "low")),
                "verificationNote" to Schema.string("How to confirm or rule out")
            ),
            listOf("title", "contradictingEvidenceIds", "confidence", "priority", "verificationNote")
        )

        val declarations = listOf(
            FunctionDeclaration(
                "search_logs",
                "Search across sanitized logs and return line pointers.",
                mapOf(
                    "sourceId" to Schema.string(),
                    "query" to Schema.string(),
                    "keywords" to Schema.array(Schema.string()),
                    "errorCode" to Schema.string(),
                    "exceptionName" to Schema.string(),
                    "requestId" to Schema.string(),
                    "correlationId" to Schema.string(),
                    "service" to Schema.string(),
                    "level" to Schema.enumeration(listOf("TRACE", "DEBUG", "INFO", "WARN", "ERROR", "FATAL")),
                    "startTime" to Schema.string(),
                    "endTime" to Schema.string(),
                    "reason" to Schema.string()
                ),
                listOf(
                    "sourceId", "query", "keywords", "errorCode", "exceptionName",
                    "requestId", "correlationId", "service", "level", "startTime", "endTime", "reason"
                )
            ),
            FunctionDeclaration(
                "read_log_range",
                "Read bounded 1-based sanitized log lines and mint a citable evidenceId.",
                mapOf(
                    "sourceId" to Schema.string(),
                    "startLine" to Schema.integer(),
                    "endLine" to Schema.integer(),
                    "reason" to Schema.string()
                ),
                listOf("reason")
            ),
            FunctionDeclaration(
                "inspect_stacktrace",
                "Inspect a stack trace and return frames, chained causes, and evidenceId.",
                mapOf(
                    "sourceId" to Schema.string(),
                    "stacktraceId" to Schema.string(),
                    "lineNumber" to Schema.integer(),
                    "reason" to Schema.string()
                ),
                listOf("sourceId", "stacktraceId", "lineNumber", "reason")
            ),
            FunctionDeclaration(
                "correlate_events",
                "Correlate log events by requestId, correlationId, processId, threadId, service, or time window.",
                mapOf(
                    "sourceId" to Schema.string(),
                    "requestId" to Schema.string(),
                    "correlationId" to Schema.string(),
                    "processId" to Schema.string(),
                    "threadId" to Schema.string(),
                    "service" to Schema.string(),
                    "aroundLine" to Schema.integer(),
                    "windowSeconds" to Schema.integer(),
                    "errorCode" to Schema.string(),
                    "exceptionName" to Schema.string(),
                    "reason" to Schema.string()
                ),
                listOf(
                    "sourceId", "requestId", "correlationId", "processId", "threadId",
                    "service", "aroundLine", "windowSeconds", "errorCode", "exceptionName", "reason"
                )
            ),
            FunctionDeclaration(
                "extract_event_facts",
                "Extract timestamps, status codes, durations, error codes, and IDs from a line range.",
                mapOf(
                    "sourceId" to Schema.string(),
                    "startLine" to Schema.integer(),
                    "endLine" to Schema.integer(),
                    "reason" to Schema.string()
                ),
                listOf("reason")
            ),
            FunctionDeclaration(
                "finish_investigation",
                "Conclude the investigation with structured observedFacts, hypotheses, and actions.",
                mapOf(
                    "status" to Schema.enumeration(listOf("complete", "partial", "insufficient_evidence")),
                    "title" to Schema.string(),
                    "severity" to Schema.enumeration(listOf("critical", "high", "medium", "low", "info", "unknown")),
                    "summary" to Schema.string(),
                    "aiConfidence" to Schema.enumeration(listOf("low", "medium", "high")),
                    "observedFacts" to Schema.array(claimItemSchema),
                    "rootCauseHypotheses" to Schema.array(claimItemSchema),
                    "recommendedActions" to Schema.array(claimItemSchema),
                    "missingContext" to Schema.array(Schema.string()),
                    "caveats" to Schema.array(Schema.string()),
                    "shortReason" to Schema.string()
                ),
                listOf("aiConfidence", "missingContext", "caveats", "shortReason")
            )
        )

        return Tool.functionDeclarations(declarations)
    }

    private fun serializeCloudTurnResponse(
        sessionId: String,
        fallbackModelName: String,
        response: GenerateContentResponse
    ): JSObject {
        val functionCallsArr = JSArray()
        for (fc in response.functionCalls) {
            val argsJsonString = JsonObject(fc.args).toString()
            val callObj = JSObject().apply {
                fc.id?.let { put("id", it) }
                put("name", fc.name)
                put("args", JSObject(argsJsonString))
            }
            functionCallsArr.put(callObj)
        }

        val safeText = try {
            response.text ?: ""
        } catch (_: Throwable) {
            ""
        }

        val actualSource = when (response.inferenceSource) {
            InferenceSource.ON_DEVICE -> "ON_DEVICE"
            else -> "IN_CLOUD"
        }

        val usageObj = response.usageMetadata?.let { u ->
            JSObject().apply {
                put("promptTokenCount", u.promptTokenCount)
                u.candidatesTokenCount?.let { put("candidatesTokenCount", it) }
                u.thoughtsTokenCount?.let { put("thoughtsTokenCount", it) }
                put("totalTokenCount", u.totalTokenCount)
            }
        }

        return JSObject().apply {
            put("sessionId", sessionId)
            put("text", safeText)
            put("functionCalls", functionCallsArr)
            put("inferenceSource", actualSource)
            put("modelName", response.modelVersion ?: fallbackModelName)
            if (usageObj != null) {
                put("usageMetadata", usageObj)
            }
        }
    }

    suspend fun startCloudInvestigationSession(
        requestedModelName: String,
        systemInstruction: String,
        userPrompt: String,
        explicitCloudConsent: Boolean
    ): JSObject = withContext(Dispatchers.IO) {
        if (!explicitCloudConsent) {
            throw NativeAiException(
                "CLOUD_CONSENT_REQUIRED",
                "Explicit user consent is required before sending sanitized evidence to the cloud investigator."
            )
        }
        if (!isFirebaseConfigured()) {
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "Firebase project configuration (google-services.json) is required for Android Firebase AI Logic cloud investigation."
            )
        }
        val remoteCfg = readRemoteAiConfig()
        if (!remoteCfg.hybridModeEnabled) {
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "Cloud investigation is currently disabled via Firebase Remote Config."
            )
        }
        if (!isNetworkConnected()) {
            throw NativeAiException(
                "OFFLINE_STATE",
                "Internet connection is required for cloud investigation."
            )
        }

        pruneStaleCloudSessions()
        val targetModelName = requestedModelName.ifBlank { remoteCfg.cloudModelName }
        val isCarbonModel = targetModelName.lowercase().contains("carbon")
        val ai = Firebase.ai(
            backend = GenerativeBackend.googleAI(),
            useLimitedUseAppCheckTokens = true
        )

        val sysContent: Content? = systemInstruction.takeIf { it.isNotBlank() }?.let {
            content("system") { text(it) }
        }

        val toolModel = if (isCarbonModel) {
            // Preserve default reasoning temperature for Gemini 4 Carbon thinking turns
            ai.generativeModel(
                modelName = targetModelName,
                tools = listOf(buildInvestigatorTools()),
                systemInstruction = sysContent,
                onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_IN_CLOUD)
            )
        } else {
            ai.generativeModel(
                modelName = targetModelName,
                generationConfig = generationConfig {
                    temperature = remoteCfg.temperature
                },
                tools = listOf(buildInvestigatorTools()),
                systemInstruction = sysContent,
                onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_IN_CLOUD)
            )
        }

        val synthesisModel = ai.generativeModel(
            modelName = targetModelName,
            generationConfig = generationConfig {
                temperature = remoteCfg.temperature
                responseMimeType = "application/json"
            },
            systemInstruction = sysContent,
            onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_IN_CLOUD)
        )

        val sessionId = "cs_${UUID.randomUUID()}"
        val chat = toolModel.startChat()
        activeCloudSessions[sessionId] = ActiveCloudSession(
            sessionId = sessionId,
            modelName = targetModelName,
            chat = chat,
            synthesisModel = synthesisModel
        )

        try {
            val response = chat.sendMessage(userPrompt)
            serializeCloudTurnResponse(sessionId, targetModelName, response)
        } catch (ce: CancellationException) {
            activeCloudSessions.remove(sessionId)
            throw ce
        } catch (t: Throwable) {
            activeCloudSessions.remove(sessionId)
            throw mapSdkException(t, "CLOUD_ONLY")
        }
    }

    suspend fun sendCloudInvestigationToolResponses(
        sessionId: String,
        toolResponsesArray: JSONArray,
        forceFinishPrompt: String?
    ): JSObject = withContext(Dispatchers.IO) {
        val session = activeCloudSessions[sessionId]
            ?: throw NativeAiException(
                "INVALID_RESPONSE",
                "Cloud investigation session expired or was closed."
            )

        if (!isNetworkConnected()) {
            throw NativeAiException("OFFLINE_STATE", "Device lost internet connection during cloud investigation.")
        }

        try {
            if (!forceFinishPrompt.isNullOrBlank()) {
                val historyWithPrompt = session.chat.history + listOf(
                    content("user") { text(forceFinishPrompt) }
                )
                val synthResponse = session.synthesisModel.generateContent(historyWithPrompt)
                return@withContext serializeCloudTurnResponse(sessionId, session.modelName, synthResponse)
            }

            val parts = mutableListOf<Part>()
            for (i in 0 until toolResponsesArray.length()) {
                val item = toolResponsesArray.optJSONObject(i) ?: continue
                val fnName = item.optString("name", "").trim()
                if (fnName.isEmpty()) continue
                val fnId = item.optString("id", "").takeIf { it.isNotEmpty() }
                val respJson = item.optJSONObject("response")?.toString() ?: "{}"
                val parsedJsonObj = Json.parseToJsonElement(respJson).jsonObject
                parts.add(
                    if (fnId != null) FunctionResponsePart(fnName, parsedJsonObj, fnId)
                    else FunctionResponsePart(fnName, parsedJsonObj)
                )
            }

            val fnMessage = Content("user", parts)
            val response = session.chat.sendMessage(fnMessage)
            serializeCloudTurnResponse(sessionId, session.modelName, response)
        } catch (ce: CancellationException) {
            throw ce
        } catch (t: Throwable) {
            throw mapSdkException(t, "CLOUD_ONLY")
        }
    }

    /**
     * Queries AICore Gemini Nano status via Firebase AI Logic (`FirebaseAIOnDevice.checkStatus()`)
     * first whenever Firebase is configured, falling back to ML Kit GenAI Prompt API when offline/unconfigured.
     */
    private suspend fun checkAiCoreNanoStatus(): Pair<OnDeviceModelStatus?, Throwable?> {
        if (isFirebaseConfigured()) {
            try {
                return FirebaseAIOnDevice.checkStatus() to null
            } catch (_: Throwable) {
                // Fall through to direct ML Kit check
            }
        }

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
        var provider = "logan-deterministic"
        var localEngine = "DETERMINISTIC_RULES"
        var nanoSupported = false
        var modelReady = false
        var modelName: String? = null
        var modelVersion: String? = null
        var downloadPercent: Int? = activeDownloadPercent ?: activeLocalDownloadPercent
        var statusMessage = "Checking local AI runtime..."

        when {
            onDeviceStatus == OnDeviceModelStatus.AVAILABLE -> {
                availability = "AVAILABLE"
                provider = if (firebaseConfigured) "firebase-ai-logic" else "android-aicore-mlkit"
                localEngine = "AICORE_GEMINI_NANO"
                nanoSupported = true
                modelReady = true
                modelName = ON_DEVICE_MODEL_NAME
                modelVersion = if (firebaseConfigured) {
                    "Firebase AI Logic · Gemini Nano"
                } else {
                    "Android AICore · ML Kit GenAI"
                }
                downloadPercent = 100
                statusMessage = if (firebaseConfigured) {
                    "Gemini Nano on-device runtime is ready via Firebase AI Logic."
                } else {
                    "Gemini Nano on-device runtime is ready via Android AICore."
                }
            }
            onDeviceStatus == OnDeviceModelStatus.DOWNLOADING -> {
                availability = "DOWNLOADING"
                provider = if (firebaseConfigured) "firebase-ai-logic" else "android-aicore-mlkit"
                localEngine = "DETERMINISTIC_RULES"
                nanoSupported = true
                modelName = ON_DEVICE_MODEL_NAME
                statusMessage = "Gemini Nano on-device weights are currently downloading via AICore."
            }
            onDeviceStatus == OnDeviceModelStatus.DOWNLOADABLE -> {
                availability = "DOWNLOAD_REQUIRED"
                provider = if (firebaseConfigured) "firebase-ai-logic" else "android-aicore-mlkit"
                localEngine = "DETERMINISTIC_RULES"
                nanoSupported = true
                modelName = ON_DEVICE_MODEL_NAME
                statusMessage =
                    "Gemini Nano is supported on this device and ready to download via Firebase AI Logic / AICore (tip: enable 'AICore Persistent' in Developer Options if download stalls)."
            }
            activeLocalDownloadPercent != null -> {
                availability = "FALLBACK_MODEL_DOWNLOADING"
                provider = "mediapipe-genai"
                localEngine = "DETERMINISTIC_RULES"
                nanoSupported = false
                modelName = MediaPipeLocalLlm.DEFAULT_MODEL_NAME
                statusMessage =
                    "Downloading separate local Gemma 3 1B fallback (${activeLocalDownloadPercent ?: 0}%)..."
            }
            localMediaPipeReady -> {
                availability = "FALLBACK_MODEL_READY"
                provider = "mediapipe-genai"
                localEngine = "MEDIAPIPE_GEMMA"
                nanoSupported = false
                modelReady = true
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
                        "Android AICore is not supported on this device's chipset. Deterministic local rules are ready; optional Gemma 3 1B (~530 MB) or Cloud Investigator available."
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
            put("provider", provider)
            put("localEngine", localEngine)
            put("geminiNanoSupported", nanoSupported)
            put("modelReady", modelReady)
            put("warmedUp", modelReady && isModelWarmedUp)
            put("inferenceAvailable", modelReady || hybridAvailable)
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
                if (isFirebaseConfigured()) {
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
                                    "Firebase AI Logic Gemini Nano download failed."
                                )
                            }
                        }
                    }
                } else if (client != null) {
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
                    throw NativeAiException(
                        "MODEL_UNAVAILABLE",
                        "AICore download client is unavailable on this device."
                    )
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
        isModelWarmedUp = false
        mediaPipeLocalLlm.deleteModel()
        getRuntimeStatus()
    }

    suspend fun warmUp(): JSObject = withContext(Dispatchers.IO) {
        val started = SystemClock.elapsedRealtime()
        val (current, _) = checkAiCoreNanoStatus()

        if (current == OnDeviceModelStatus.AVAILABLE) {
            val firebaseReady = isFirebaseConfigured()
            try {
                val client = mlKitPromptModel
                if (firebaseReady) {
                    val remoteCfg = readRemoteAiConfig()
                    val model = buildCloudOrHybridModel(InferenceMode.ONLY_ON_DEVICE, remoteCfg, withOnDeviceSchema = false)
                    model.onDeviceExtension?.warmUp() ?: client?.warmup()
                } else if (client != null) {
                    client.warmup()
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
            isModelWarmedUp = true
            val latency = (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
            val label = if (firebaseReady) "Firebase AI Logic Gemini Nano" else "Gemini Nano (AICore)"
            return@withContext JSObject().apply {
                put("warmedUp", true)
                put("latencyMs", latency)
                put("message", "$label warmed up on device in ${latency}ms.")
            }
        }

        if (mediaPipeLocalLlm.isModelDownloaded()) {
            val latency = mediaPipeLocalLlm.warmUp()
            isModelWarmedUp = true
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
        preferredModelId: String? = null,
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

                var ranViaFirebaseAiLogic = false
                val rawResponseText = try {
                    val client = mlKitPromptModel
                    if (firebaseReady) {
                        val fbText = try {
                            val schemaModel = buildCloudOrHybridModel(
                                InferenceMode.ONLY_ON_DEVICE,
                                remoteCfg,
                                withOnDeviceSchema = true
                            )
                            schemaModel.generateContent(nanoPrompt).text
                        } catch (_: Throwable) {
                            val plainModel = buildCloudOrHybridModel(
                                InferenceMode.ONLY_ON_DEVICE,
                                remoteCfg,
                                withOnDeviceSchema = false
                            )
                            plainModel.generateContent(nanoPrompt).text
                        }
                        if (!fbText.isNullOrBlank()) {
                            ranViaFirebaseAiLogic = true
                            fbText
                        } else if (client != null) {
                            client.generateContent(nanoPrompt).candidates.firstOrNull()?.text
                        } else {
                            null
                        }
                    } else if (client != null) {
                        val resp = client.generateContent(nanoPrompt)
                        resp.candidates.firstOrNull()?.text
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
                        fallbackCategory = preprocessingSummary.primaryCategory,
                        sanitizedLog = sanitizedLog
                    )
                } catch (t: Throwable) {
                    throw NativeAiException(
                        "INVALID_RESPONSE",
                        t.localizedMessage ?: "Gemini Nano response did not match StructuredDiagnosis schema.",
                        t
                    )
                }

                isModelWarmedUp = true
                val elapsedMs = (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
                val caveat = if (ranViaFirebaseAiLogic) {
                    "Analyzed 100% offline on this device using Gemini Nano via Firebase AI Logic."
                } else {
                    "Analyzed 100% offline on this device using Android AICore Gemini Nano."
                }
                return@withContext JSObject().apply {
                    put("diagnosis", diagnosis)
                    put("inferenceSource", "ON_DEVICE")
                    put("localEngine", "AICORE_GEMINI_NANO")
                    put("modeUsed", mode)
                    put("elapsedMs", elapsedMs)
                    put("modelName", ON_DEVICE_MODEL_NAME)
                    put("isSampleData", false)
                    put("caveatNotice", caveat)
                }
            }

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
                        fallbackCategory = preprocessingSummary.primaryCategory,
                        sanitizedLog = sanitizedLog
                    )
                } catch (t: Throwable) {
                    throw NativeAiException(
                        "INVALID_RESPONSE",
                        t.localizedMessage ?: "Local Gemma 3 response did not match StructuredDiagnosis schema.",
                        t
                    )
                }
                isModelWarmedUp = true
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

        val effectiveCloudCfg = if (!preferredModelId.isNullOrBlank()) {
            remoteCfg.copy(cloudModelName = preferredModelId.trim())
        } else {
            remoteCfg
        }

        val response = try {
            if (targetInferenceMode == InferenceMode.PREFER_ON_DEVICE) {
                try {
                    val hybridModel = buildCloudOrHybridModel(
                        InferenceMode.PREFER_ON_DEVICE,
                        effectiveCloudCfg,
                        withOnDeviceSchema = false
                    )
                    hybridModel.generateContent(prompt)
                } catch (ce: CancellationException) {
                    throw ce
                } catch (hybridErr: Throwable) {
                    if (isNetworkConnected()) {
                        val cloudFallback = buildCloudOrHybridModel(
                            InferenceMode.ONLY_IN_CLOUD,
                            effectiveCloudCfg
                        )
                        cloudFallback.generateContent(prompt)
                    } else {
                        throw hybridErr
                    }
                }
            } else {
                val model = buildCloudOrHybridModel(targetInferenceMode, effectiveCloudCfg)
                model.generateContent(prompt)
            }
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
                fallbackCategory = preprocessingSummary.primaryCategory,
                sanitizedLog = sanitizedLog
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
        val modelUsedName = if (actualSource == "ON_DEVICE") ON_DEVICE_MODEL_NAME else effectiveCloudCfg.cloudModelName
        val caveatNotice = if (mode == "HYBRID_ALLOWED" && actualSource == "IN_CLOUD") {
            "On-device Gemini Nano could not fulfill this prompt; sanitized log fell back to Firebase AI Logic (${effectiveCloudCfg.cloudModelName}) with App Check protection."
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
        val rawMsg = t.localizedMessage ?: "Inference error (${t.javaClass.simpleName})."
        val lower = rawMsg.lowercase()
        if (mode != "LOCAL_ONLY" && ("unauthenticated" in lower || "401" in lower || "authentication" in lower)) {
            return NativeAiException(
                "MODEL_UNAVAILABLE",
                "Firebase Authentication is required for cloud inference on logan-423da. Sign in with your evaluator email and password in AI Setup or Settings, or add a personal Gemini API key.",
                t
            )
        }
        val code = when {
            "app check" in lower || "appcheck" in lower || "attestation" in lower -> "APP_CHECK_REJECTED"
            "quota" in lower || "429" in lower || "rate limit" in lower -> "QUOTA_EXCEEDED"
            "timeout" in lower || "deadline" in lower -> "REQUEST_TIMEOUT"
            "offline" in lower || "network" in lower || "unable to resolve host" in lower -> "OFFLINE_STATE"
            "busy" in lower -> "MODEL_BUSY"
            "downloading" in lower -> "MODEL_DOWNLOADING"
            mode == "LOCAL_ONLY" -> "MODEL_UNAVAILABLE"
            else -> "MODEL_UNAVAILABLE"
        }
        return NativeAiException(code, rawMsg, t)
    }

    companion object {
        private const val ON_DEVICE_MODEL_NAME = "gemini-nano"
        private const val DEFAULT_CLOUD_MODEL_NAME = "gemini-4-hydrogen"
        private const val DEFAULT_MAX_ON_DEVICE_LOG_CHARS = 3500
    }
}
