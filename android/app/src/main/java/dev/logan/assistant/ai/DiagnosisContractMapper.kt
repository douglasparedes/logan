package dev.logan.assistant.ai

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import org.json.JSONArray
import org.json.JSONObject

internal data class PreprocessingSummary(
    val lineCount: Int,
    val errorLineCount: Int,
    val primaryCategory: String,
    val exceptions: List<String>
)

internal object DiagnosisContractMapper {

    private val VALID_SEVERITIES = setOf("critical", "high", "medium", "low", "info")
    private val VALID_CATEGORIES = setOf(
        "Database",
        "Network",
        "Authentication",
        "Runtime Exception",
        "HTTP / API",
        "Timeout",
        "Deployment / Container",
        "Configuration",
        "General Error"
    )
    private val VALID_CONFIDENCE = setOf("high", "medium", "low")
    private val VALID_PRIORITIES = setOf("immediate", "high", "medium", "low")

    fun buildPrompt(
        sanitizedLog: String,
        userQuestion: String?,
        summary: PreprocessingSummary
    ): String {
        val sb = StringBuilder()
        sb.appendLine("You are logan, a privacy-first debugging assistant.")
        sb.appendLine("Analyze ONLY the sanitized log below. Never invent line numbers, files, or evidence that do not appear in the log.")
        sb.appendLine("If the root cause cannot be conclusively determined from the log, set \"undeterminedRootCause\": true and state what context is missing.")
        sb.appendLine("Return ONLY strictly valid JSON matching this exact schema (no markdown fences, no commentary):")
        sb.appendLine(
            """
            {
              "title": "string (short descriptive title)",
              "summary": "string (concise 1-2 sentence executive diagnosis)",
              "severity": "critical|high|medium|low|info",
              "category": "Database|Network|Authentication|Runtime Exception|HTTP / API|Timeout|Deployment / Container|Configuration|General Error",
              "probableCauses": [
                { "title": "string", "explanation": "string", "confidence": "high|medium|low", "isHypothesis": true }
              ],
              "evidence": [
                { "startLine": 1, "endLine": 1, "explanation": "string", "excerpt": "exact excerpt from log" }
              ],
              "recommendedSteps": [
                { "title": "string", "explanation": "string", "priority": "immediate|high|medium|low" }
              ],
              "missingContext": ["string"],
              "securityFindings": [],
              "caveats": ["string"],
              "undeterminedRootCause": false
            }
            """.trimIndent()
        )
        sb.appendLine()
        val exceptionSummary = if (summary.exceptions.isEmpty()) "none" else summary.exceptions.joinToString(", ")
        sb.appendLine(
            "Preprocessing summary: ${summary.lineCount} lines, ${summary.errorLineCount} error lines, primary category=${summary.primaryCategory}, detected exceptions=$exceptionSummary."
        )
        if (!userQuestion.isNullOrBlank()) {
            sb.appendLine("Developer question: ${userQuestion.trim()}")
        }
        sb.appendLine("--- SANITIZED LOG BEGIN ---")
        sb.appendLine(sanitizedLog)
        sb.appendLine("--- SANITIZED LOG END ---")
        return sb.toString()
    }

    fun buildCompactLocalPrompt(
        sanitizedLog: String,
        userQuestion: String?,
        summary: PreprocessingSummary
    ): String {
        val sb = StringBuilder()
        sb.appendLine("Analyze this sanitized log and return ONLY valid raw JSON (no markdown, no escaping, concise 1-sentence fields):")
        sb.appendLine("""{"title":"string","summary":"string","severity":"critical|high|medium|low|info","category":"Database|Network|Authentication|Runtime Exception|HTTP / API|Timeout|Deployment / Container|Configuration|General Error","probableCauses":[{"title":"string","explanation":"string","confidence":"high|medium|low","isHypothesis":true}],"evidence":[{"startLine":1,"endLine":1,"explanation":"string","excerpt":"string"}],"recommendedSteps":[{"title":"string","explanation":"string","priority":"immediate|high|medium|low"}],"missingContext":[],"securityFindings":[],"caveats":[],"undeterminedRootCause":false}""")
        val exceptionSummary = if (summary.exceptions.isEmpty()) "none" else summary.exceptions.joinToString(", ")
        sb.appendLine("Summary: ${summary.lineCount} lines, ${summary.errorLineCount} errors, category=${summary.primaryCategory}, exceptions=$exceptionSummary.")
        if (!userQuestion.isNullOrBlank()) {
            sb.appendLine("Question: ${userQuestion.trim()}")
        }
        sb.appendLine("--- LOG ---")
        sb.appendLine(sanitizedLog)
        sb.appendLine("--- END ---")
        return sb.toString()
    }

    fun parseAndNormalizeDiagnosis(
        rawText: String,
        fallbackCategory: String
    ): JSObject {
        val raw = parseJsonResiliently(rawText)

        val title = raw.optString("title", "").trim()
        val summary = raw.optString("summary", "").trim()
        if (title.isEmpty() || summary.isEmpty()) {
            throw IllegalArgumentException("Model JSON omitted required title or summary fields.")
        }

        val severityRaw = raw.optString("severity", "medium").lowercase().trim()
        val severity = if (severityRaw in VALID_SEVERITIES) severityRaw else "medium"

        val categoryRaw = raw.optString("category", fallbackCategory).trim()
        val category = VALID_CATEGORIES.firstOrNull { it.equals(categoryRaw, ignoreCase = true) }
            ?: VALID_CATEGORIES.firstOrNull { it.equals(fallbackCategory, ignoreCase = true) }
            ?: "General Error"

        val probableCauses = normalizeCauses(raw.optJSONArray("probableCauses"))
        val evidence = normalizeEvidence(raw.optJSONArray("evidence"))
        val recommendedSteps = normalizeSteps(raw.optJSONArray("recommendedSteps"))
        val missingContext = normalizeStringArray(raw.optJSONArray("missingContext"))
        val caveats = normalizeStringArray(raw.optJSONArray("caveats"))
        val undetermined = raw.optBoolean("undeterminedRootCause", probableCauses.length() == 0)

        return JSObject().apply {
            put("title", title)
            put("summary", summary)
            put("severity", severity)
            put("category", category)
            put("probableCauses", probableCauses)
            put("evidence", evidence)
            put("recommendedSteps", recommendedSteps)
            put("missingContext", missingContext)
            put("securityFindings", JSArray())
            put("caveats", caveats)
            put("undeterminedRootCause", undetermined)
        }
    }

    private fun parseJsonResiliently(text: String): JSONObject {
        var candidate = extractJsonObject(text)
        if (candidate.startsWith("{\\n") || candidate.startsWith("{\\\"")) {
            candidate = candidate
                .replace("\\n", "\n")
                .replace("\\\"", "\"")
                .replace("\\\\", "\\")
        }
        try {
            return JSONObject(candidate)
        } catch (_: Throwable) {
            val repaired = repairTruncatedJson(candidate)
            return JSONObject(repaired)
        }
    }

    private fun repairTruncatedJson(json: String): String {
        val sb = StringBuilder(json.trimEnd())
        var inString = false
        var escaped = false
        val stack = ArrayDeque<Char>()

        for (ch in sb) {
            if (escaped) {
                escaped = false
                continue
            }
            if (ch == '\\' && inString) {
                escaped = true
                continue
            }
            if (ch == '"') {
                inString = !inString
                continue
            }
            if (!inString) {
                when (ch) {
                    '{', '[' -> stack.addLast(ch)
                    '}' -> if (stack.lastOrNull() == '{') stack.removeLast()
                    ']' -> if (stack.lastOrNull() == '[') stack.removeLast()
                }
            }
        }

        if (inString) {
            sb.append('"')
        }
        while (sb.isNotEmpty() && (sb.last() == ',' || sb.last() == ':')) {
            if (sb.last() == ':') {
                sb.append("null")
                break
            }
            sb.deleteCharAt(sb.length - 1)
        }
        while (stack.isNotEmpty()) {
            val open = stack.removeLast()
            sb.append(if (open == '{') '}' else ']')
        }
        return sb.toString()
    }

    private fun extractJsonObject(text: String): String {
        val trimmed = text.trim()
            .removePrefix("```json")
            .removePrefix("```")
            .removeSuffix("```")
            .trim()
        val firstBrace = trimmed.indexOf('{')
        if (firstBrace < 0) {
            throw IllegalArgumentException("Model response did not contain a valid JSON object.")
        }
        val lastBrace = trimmed.lastIndexOf('}')
        if (lastBrace > firstBrace) {
            return trimmed.substring(firstBrace, lastBrace + 1)
        }
        return trimmed.substring(firstBrace)
    }

    private fun normalizeCauses(arr: JSONArray?): JSArray {
        val out = JSArray()
        if (arr == null) return out
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val title = item.optString("title", "").trim()
            val explanation = item.optString("explanation", "").trim()
            if (title.isEmpty() || explanation.isEmpty()) continue
            val confidenceRaw = item.optString("confidence", "medium").lowercase().trim()
            val confidence = if (confidenceRaw in VALID_CONFIDENCE) confidenceRaw else "medium"
            out.put(
                JSObject().apply {
                    put("title", title)
                    put("explanation", explanation)
                    put("confidence", confidence)
                    put("isHypothesis", item.optBoolean("isHypothesis", confidence != "high"))
                }
            )
        }
        return out
    }

    private fun normalizeEvidence(arr: JSONArray?): JSArray {
        val out = JSArray()
        if (arr == null) return out
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val startLine = item.optInt("startLine", 1).coerceAtLeast(1)
            val endLine = item.optInt("endLine", startLine).coerceAtLeast(startLine)
            val explanation = item.optString("explanation", "Relevant log entry").trim()
            val excerpt = item.optString("excerpt", "")
            out.put(
                JSObject().apply {
                    put("startLine", startLine)
                    put("endLine", endLine)
                    put("explanation", explanation.ifEmpty { "Relevant log entry" })
                    put("excerpt", excerpt)
                }
            )
        }
        return out
    }

    private fun normalizeSteps(arr: JSONArray?): JSArray {
        val out = JSArray()
        if (arr == null) return out
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val title = item.optString("title", "").trim()
            if (title.isEmpty()) continue
            val explanation = item.optString("explanation", "").trim()
            val priorityRaw = item.optString("priority", "medium").lowercase().trim()
            val priority = if (priorityRaw in VALID_PRIORITIES) priorityRaw else "medium"
            out.put(
                JSObject().apply {
                    put("title", title)
                    put("explanation", explanation)
                    put("priority", priority)
                }
            )
        }
        return out
    }

    private fun normalizeStringArray(arr: JSONArray?): JSArray {
        val out = JSArray()
        if (arr == null) return out
        for (i in 0 until arr.length()) {
            val s = arr.optString(i).trim()
            if (s.isNotEmpty()) {
                out.put(s)
            }
        }
        return out
    }
}
