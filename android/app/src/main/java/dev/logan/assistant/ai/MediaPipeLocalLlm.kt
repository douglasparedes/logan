package dev.logan.assistant.ai

import android.content.Context
import android.net.Uri
import android.os.SystemClock
import com.google.mediapipe.tasks.genai.llminference.LlmInference
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

internal class MediaPipeLocalLlm(private val context: Context) {

    private val modelsDir = File(context.filesDir, "models")
    private val modelFile = File(modelsDir, MODEL_FILENAME)
    private val tempFile = File(modelsDir, "$MODEL_FILENAME.part")

    @Volatile
    private var cachedInference: LlmInference? = null

    fun isModelDownloaded(): Boolean {
        return modelFile.exists() && modelFile.length() >= MIN_VALID_MODEL_BYTES
    }

    fun getModelSizeMb(): Int {
        if (!modelFile.exists()) return 0
        return (modelFile.length() / (1024L * 1024L)).toInt()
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
        if (modelFile.exists()) modelFile.delete()
    }

    fun downloadModel(
        downloadUrl: String = DEFAULT_MODEL_URL,
        onProgress: (percent: Int, downloadedMb: Int, totalMb: Int, status: String) -> Unit
    ) {
        if (!modelsDir.exists()) {
            modelsDir.mkdirs()
        }
        closeEngine()

        var currentUrl = downloadUrl
        var redirects = 0
        var connection: HttpURLConnection? = null

        try {
            while (redirects < 6) {
                val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = false
                    connectTimeout = 20_000
                    readTimeout = 60_000
                    setRequestProperty("User-Agent", "logan-android/1.0")
                }
                val code = conn.responseCode
                if (code in 300..399) {
                    val location = conn.getHeaderField("Location")
                    conn.disconnect()
                    if (location.isNullOrBlank()) {
                        throw NativeAiException("MODEL_UNAVAILABLE", "Model download redirect missing Location header.")
                    }
                    currentUrl = URL(URL(currentUrl), location).toString()
                    redirects++
                    continue
                }
                if (code !in 200..299) {
                    conn.disconnect()
                    throw NativeAiException(
                        "MODEL_UNAVAILABLE",
                        "Model download failed with HTTP $code."
                    )
                }
                connection = conn
                break
            }

            val activeConn = connection
                ?: throw NativeAiException("MODEL_UNAVAILABLE", "Too many redirects while downloading local model.")

            val totalBytes = activeConn.contentLengthLong.coerceAtLeast(0L)
            val totalMb = (totalBytes / (1024L * 1024L)).toInt()

            if (tempFile.exists()) tempFile.delete()
            onProgress(0, 0, totalMb, "downloading")

            activeConn.inputStream.use { input ->
                FileOutputStream(tempFile).use { output ->
                    val buffer = ByteArray(64 * 1024)
                    var downloaded = 0L
                    var lastReportedPct = -1
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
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
                    "Downloaded file is incomplete or too small to be a valid MediaPipe .task model."
                )
            }

            if (modelFile.exists()) modelFile.delete()
            if (!tempFile.renameTo(modelFile)) {
                tempFile.copyTo(modelFile, overwrite = true)
                tempFile.delete()
            }

            val finalMb = getModelSizeMb()
            onProgress(100, finalMb, finalMb, "completed")
        } catch (e: NativeAiException) {
            tempFile.delete()
            throw e
        } catch (t: Throwable) {
            tempFile.delete()
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                t.localizedMessage ?: "Failed to download offline MediaPipe model.",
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

        input.use { src ->
            FileOutputStream(tempFile).use { dst ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val read = src.read(buffer)
                    if (read <= 0) break
                    dst.write(buffer, 0, read)
                }
                dst.flush()
            }
        }

        if (!tempFile.exists() || tempFile.length() < MIN_VALID_MODEL_BYTES) {
            tempFile.delete()
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "Selected file is too small to be a valid MediaPipe .task model."
            )
        }

        if (modelFile.exists()) modelFile.delete()
        if (!tempFile.renameTo(modelFile)) {
            tempFile.copyTo(modelFile, overwrite = true)
            tempFile.delete()
        }
    }

    @Synchronized
    private fun getOrCreateEngine(): LlmInference {
        cachedInference?.let { return it }
        if (!isModelDownloaded()) {
            throw NativeAiException(
                "MODEL_UNAVAILABLE",
                "Offline MediaPipe model is not downloaded yet."
            )
        }

        val options = LlmInference.LlmInferenceOptions.builder()
            .setModelPath(modelFile.absolutePath)
            .setMaxTokens(1280)
            .setPreferredBackend(LlmInference.Backend.CPU)
            .build()

        val engine = LlmInference.createFromOptions(context, options)
        cachedInference = engine
        return engine
    }

    fun warmUp(): Long {
        val started = SystemClock.elapsedRealtime()
        getOrCreateEngine()
        return (SystemClock.elapsedRealtime() - started).coerceAtLeast(1L)
    }

    fun generateResponse(prompt: String): String {
        val engine = getOrCreateEngine()
        return engine.generateResponse(prompt)
            ?: throw NativeAiException("INVALID_RESPONSE", "Local MediaPipe model returned an empty response.")
    }

    companion object {
        private const val MODEL_FILENAME = "local_llm.task"
        private const val MIN_VALID_MODEL_BYTES = 10L * 1024L * 1024L // 10 MB sanity floor
        const val DEFAULT_MODEL_NAME = "qwen2.5-1.5b-instruct-q8"
        const val DEFAULT_MODEL_URL =
            "https://huggingface.co/litert-community/Qwen2.5-1.5B-Instruct/resolve/main/Qwen2.5-1.5B-Instruct_multi-prefill-seq_q8_ekv1280.task?download=true"
    }
}
