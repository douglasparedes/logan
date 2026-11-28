package dev.logan.assistant.ai

import android.content.Context
import android.net.Uri
import android.os.SystemClock
import com.google.mediapipe.tasks.genai.llminference.LlmInference
import com.google.mediapipe.tasks.genai.llminference.LlmInferenceSession
import java.io.File
import java.io.FileOutputStream
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

/**
 * Separate, explicitly non-Nano local LLM fallback for Android devices whose
 * hardware does not support Google AICore Gemini Nano.
 *
 * Uses Google Gemma 3 1B IT (`int4`, ~530 MB) via MediaPipe LLM Inference with
 * GPU delegation preferred (`Backend.GPU`) and automatic fallback to `Backend.CPU`.
 */
internal class MediaPipeLocalLlm(private val context: Context) {

    private val modelsDir = File(context.filesDir, "models")
    private val modelFile = File(modelsDir, MODEL_FILENAME)
    private val shaFile = File(modelsDir, "$MODEL_FILENAME.sha256")
    private val tempFile = File(modelsDir, "$MODEL_FILENAME.part")
    private val gpuGuardLockFile = File(modelsDir, "gpu_init_guard.lock")
    private val gpuDisabledFlagFile = File(modelsDir, "gpu_disabled.flag")

    @Volatile
    private var cachedInference: LlmInference? = null

    @Volatile
    private var activeBackend: String = "CPU"

    fun isModelDownloaded(): Boolean {
        return modelFile.exists() && modelFile.length() >= MIN_VALID_MODEL_BYTES
    }

    fun getModelSizeMb(): Int {
        if (!modelFile.exists()) return 0
        return (modelFile.length() / (1024L * 1024L)).toInt()
    }

    fun getActiveBackend(): String {
        if (cachedInference != null) return activeBackend
        return if (!gpuDisabledFlagFile.exists() && isOpenClLoadable()) "GPU" else "CPU"
    }

    @Synchronized
    fun closeEngine() {
        try {
            cachedInference?.close()
        } catch (_: Throwable) {
        } finally {
            cachedInference = null
        }
    }

    @Synchronized
    fun deleteModel() {
        closeEngine()
        if (tempFile.exists()) tempFile.delete()
        if (shaFile.exists()) shaFile.delete()
        if (gpuGuardLockFile.exists()) gpuGuardLockFile.delete()
        if (gpuDisabledFlagFile.exists()) gpuDisabledFlagFile.delete()
        if (modelFile.exists()) modelFile.delete()
    }

    private fun isAllowedRedirectHost(host: String?): Boolean {
        val lower = host?.lowercase()?.trim() ?: return false
        return lower == "huggingface.co" ||
            lower.endsWith(".huggingface.co") ||
            lower == "hf.co" ||
            lower.endsWith(".hf.co") ||
            lower.endsWith(".cloudfront.net") ||
            lower.endsWith(".amazonaws.com")
    }

    private fun openModelConnection(startUrl: String, cleanToken: String?): HttpsURLConnection? {
        var currentUrl = startUrl
        var redirects = 0
        while (redirects < 8) {
            val parsedUrl = URL(currentUrl)
            if (!parsedUrl.protocol.equals("https", ignoreCase = true) ||
                !isAllowedRedirectHost(parsedUrl.host)
            ) {
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "Blocked redirect outside allowlisted Hugging Face CDN HTTPS hosts (${parsedUrl.host})."
                )
            }

            val conn = (parsedUrl.openConnection() as HttpsURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 20_000
                readTimeout = 60_000
                setRequestProperty("User-Agent", "logan-android/1.1")
                // Strictly attach Bearer token ONLY on primary huggingface.co host before signed CDN redirect
                if (cleanToken != null && parsedUrl.host.equals("huggingface.co", ignoreCase = true)) {
                    setRequestProperty("Authorization", "Bearer $cleanToken")
                }
            }
            val code = conn.responseCode
            if (code in 300..399) {
                val location = conn.getHeaderField("Location")
                conn.disconnect()
                if (location.isNullOrBlank()) {
                    throw NativeAiException(
                        "MODEL_UNAVAILABLE",
                        "Model download redirect missing Location header."
                    )
                }
                currentUrl = URL(parsedUrl, location).toString()
                redirects++
                continue
            }
            if (code == 404) {
                conn.disconnect()
                return null
            }
            if (code == 401) {
                conn.disconnect()
                val detail = if (cleanToken == null) {
                    "Gemma 3 1B is hosted in a gated Hugging Face repository. Please accept Google's Gemma Terms of Use on huggingface.co/litert-community/Gemma3-1B-IT and paste a Hugging Face Read token (hf_...), or import a downloaded .task file."
                } else {
                    "Hugging Face rejected the supplied token (HTTP 401 Unauthorized). Check that your hf_... Read token was copied completely without extra spaces."
                }
                throw NativeAiException("MODEL_UNAVAILABLE", detail)
            }
            if (code == 403) {
                conn.disconnect()
                val detail = if (cleanToken == null) {
                    "Gemma 3 1B requires accepting Google's Gemma Terms of Use on huggingface.co/litert-community/Gemma3-1B-IT and entering a Hugging Face Read token (hf_...), or importing a downloaded .task file."
                } else {
                    "Hugging Face returned HTTP 403 Forbidden. Make sure your Hugging Face account has clicked 'Agree and access repository' on huggingface.co/litert-community/Gemma3-1B-IT and that your token has Read access to public gated repositories."
                }
                throw NativeAiException("MODEL_UNAVAILABLE", detail)
            }
            if (code !in 200..299) {
                conn.disconnect()
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "Gemma 3 model download failed with HTTP $code."
                )
            }
            return conn
        }

        throw NativeAiException(
            "MODEL_UNAVAILABLE",
            "Too many redirects while downloading Gemma 3 model."
        )
    }

    fun downloadModel(
        hfToken: String? = null,
        onProgress: (percent: Int, downloadedMb: Int, totalMb: Int, status: String) -> Unit
    ) {
        if (!modelsDir.exists()) {
            modelsDir.mkdirs()
        }
        closeEngine()

        val cleanToken = hfToken?.trim()?.takeIf { it.isNotEmpty() }

        try {
            var activeConn: HttpsURLConnection? = null
            for (candidateUrl in CANDIDATE_MODEL_URLS) {
                val resolved = openModelConnection(candidateUrl, cleanToken)
                if (resolved != null) {
                    activeConn = resolved
                    break
                }
            }

            if (activeConn == null) {
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "Could not locate Gemma 3 1B .task artifact on Hugging Face (HTTP 404). You can download the .task file in your browser from huggingface.co/litert-community/Gemma3-1B-IT and tap 'Import .task file'."
                )
            }

            val totalBytes = activeConn.contentLengthLong.coerceAtLeast(0L)
            val totalMb = (totalBytes / (1024L * 1024L)).toInt()

            if (tempFile.exists()) tempFile.delete()
            onProgress(0, 0, totalMb, "downloading")

            val digest = MessageDigest.getInstance("SHA-256")
            activeConn.inputStream.use { input ->
                FileOutputStream(tempFile).use { output ->
                    val buffer = ByteArray(64 * 1024)
                    var downloaded = 0L
                    var lastReportedPct = -1
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
                        digest.update(buffer, 0, read)
                        downloaded += read
                        val downloadedMb = (downloaded / (1024L * 1024L)).toInt()
                        val pct = if (totalBytes > 0L) {
                            ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 99)
                        } else {
                            (lastReportedPct + 1).coerceIn(1, 95)
                        }
                        if (pct != lastReportedPct) {
                            lastReportedPct = pct
                            onProgress(pct, downloadedMb, totalMb, "downloading")
                        }
                    }
                    output.flush()
                }
            }
            activeConn.disconnect()

            if (!tempFile.exists() || tempFile.length() < MIN_VALID_MODEL_BYTES) {
                tempFile.delete()
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "Downloaded file is incomplete or too small to be a valid Gemma 3 .task bundle."
                )
            }

            if (totalBytes > 0L && tempFile.length() != totalBytes) {
                tempFile.delete()
                throw NativeAiException(
                    "MODEL_UNAVAILABLE",
                    "Downloaded byte count did not match expected Content-Length; aborted corrupt model."
                )
            }

            val shaHex = digest.digest().joinToString("") { "%02x".format(it) }
            if (modelFile.exists()) modelFile.delete()
            if (!tempFile.renameTo(modelFile)) {
                tempFile.copyTo(modelFile, overwrite = true)
                tempFile.delete()
            }
            shaFile.writeText(shaHex)

            val finalMb = getModelSizeMb()
            onProgress(100, finalMb, finalMb, "completed")
        } catch (e: NativeAiException) {
            tempFile.delete()
            throw e
        } catch (t: Throwable) {
            tempFile.delete()
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                t.localizedMessage ?: "Failed to download Gemma 3 MediaPipe fallback model.",
                t
            )
        }
    }

    fun importFromUri(uri: Uri) {
        if (!modelsDir.exists()) {
            modelsDir.mkdirs()
        }
        closeEngine()
        if (tempFile.exists()) tempFile.delete()

        val input = context.contentResolver.openInputStream(uri)
            ?: throw NativeAiException("MODEL_UNAVAILABLE", "Unable to open selected model file.")

        val digest = MessageDigest.getInstance("SHA-256")
        input.use { src ->
            FileOutputStream(tempFile).use { dst ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val read = src.read(buffer)
                    if (read <= 0) break
                    dst.write(buffer, 0, read)
                    digest.update(buffer, 0, read)
                }
                dst.flush()
            }
        }

        if (!tempFile.exists() || tempFile.length() < MIN_VALID_MODEL_BYTES) {
            tempFile.delete()
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "Selected file is too small to be a valid MediaPipe .task / .litertlm model."
            )
        }

        val shaHex = digest.digest().joinToString("") { "%02x".format(it) }
        if (modelFile.exists()) modelFile.delete()
        if (!tempFile.renameTo(modelFile)) {
            tempFile.copyTo(modelFile, overwrite = true)
            tempFile.delete()
        }
        shaFile.writeText(shaHex)
    }

    private fun isOpenClLoadable(): Boolean {
        return try {
            System.loadLibrary("OpenCL")
            true
        } catch (_: Throwable) {
            false
        }
    }

    private fun createEngineWithBackend(backend: LlmInference.Backend, maxTokens: Int): LlmInference {
        val options = LlmInference.LlmInferenceOptions.builder()
            .setModelPath(modelFile.absolutePath)
            .setMaxTokens(maxTokens)
            .setMaxTopK(40)
            .setPreferredBackend(backend)
            .build()
        return LlmInference.createFromOptions(context, options)
    }

    private fun createCpuEngine(): LlmInference {
        activeBackend = "CPU"
        return try {
            createEngineWithBackend(LlmInference.Backend.CPU, 2048)
        } catch (_: Throwable) {
            createEngineWithBackend(LlmInference.Backend.CPU, 1280)
        }
    }

    @Synchronized
    private fun getOrCreateEngine(): LlmInference {
        cachedInference?.let { return it }
        if (!isModelDownloaded()) {
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "Offline Gemma 3 MediaPipe fallback model is not downloaded yet."
            )
        }

        // If a previous native GPU init/prefill triggered a C++ SIGSEGV before completing,
        // permanently mark GPU disabled for this model and run reliably on CPU.
        if (gpuGuardLockFile.exists()) {
            gpuGuardLockFile.delete()
            runCatching { gpuDisabledFlagFile.writeText("disabled_after_native_abort") }
        }

        val allowGpu = !gpuDisabledFlagFile.exists() && isOpenClLoadable()
        val engine = if (allowGpu) {
            try {
                runCatching {
                    if (!modelsDir.exists()) modelsDir.mkdirs()
                    gpuGuardLockFile.writeText("initializing")
                }
                activeBackend = "GPU"
                try {
                    createEngineWithBackend(LlmInference.Backend.GPU, 2048)
                } catch (_: Throwable) {
                    createEngineWithBackend(LlmInference.Backend.GPU, 1280)
                }
            } catch (_: Throwable) {
                runCatching { gpuGuardLockFile.delete() }
                runCatching { gpuDisabledFlagFile.writeText("gpu_init_exception") }
                createCpuEngine()
            }
        } else {
            createCpuEngine()
        }

        cachedInference = engine
        return engine
    }

    fun warmUp(): Long {
        val started = SystemClock.elapsedRealtime()
        getOrCreateEngine()
        runCatching { if (gpuGuardLockFile.exists()) gpuGuardLockFile.delete() }
        return (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
    }

    @Synchronized
    fun generateResponse(prompt: String): String {
        val engine = getOrCreateEngine()
        val output = try {
            try {
                val sessionOpts = LlmInferenceSession.LlmInferenceSessionOptions.builder()
                    .setTopK(20)
                    .setTemperature(0.35f)
                    .setRandomSeed(42)
                    .build()
                LlmInferenceSession.createFromOptions(engine, sessionOpts).use { session ->
                    session.addQueryChunk(prompt)
                    session.generateResponse()
                }
            } catch (_: Throwable) {
                engine.generateResponse(prompt)
            }
        } finally {
            runCatching { if (gpuGuardLockFile.exists()) gpuGuardLockFile.delete() }
        }
        return output
            ?: throw NativeAiException(
                "INVALID_RESPONSE",
                "Local Gemma 3 MediaPipe model returned an empty response."
            )
    }

    companion object {
        private const val MODEL_FILENAME = "gemma3_1b_it_int4.task"
        private const val MIN_VALID_MODEL_BYTES = 50L * 1024L * 1024L // 50 MB floor for quantized 1B .task
        const val DEFAULT_MODEL_NAME = "gemma-3-1b-it-int4"
        const val DEFAULT_MODEL_URL =
            "https://huggingface.co/litert-community/Gemma3-1B-IT/resolve/main/Gemma3-1B-IT_multi-prefill-seq_q4_ekv2048.task?download=true"
        private val CANDIDATE_MODEL_URLS = listOf(
            DEFAULT_MODEL_URL,
            "https://huggingface.co/litert-community/Gemma3-1B-IT/resolve/main/gemma3-1b-it-int4.task?download=true",
            "https://huggingface.co/litert-community/Gemma3-1B-IT/resolve/main/Gemma3-1B-IT_multi-prefill-seq_q4_ekv1280.task?download=true"
        )
    }
}
