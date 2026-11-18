package dev.logan.assistant.storage

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Instant

internal class EncryptedLoganStore(private val context: Context) {

    private val keyManager = KeystoreKeyManager(context.applicationContext)

    @Volatile
    private var openHelper: SupportSQLiteOpenHelper? = null

    private fun getHelper(): SupportSQLiteOpenHelper {
        return openHelper ?: synchronized(this) {
            openHelper ?: createHelper().also { openHelper = it }
        }
    }

    private fun createHelper(): SupportSQLiteOpenHelper {
        System.loadLibrary("sqlcipher")
        val passphrase = keyManager.getOrCreateDatabasePassphrase()
        val factory = SupportOpenHelperFactory(passphrase)
        val config = SupportSQLiteOpenHelper.Configuration.builder(context.applicationContext)
            .name(DB_NAME)
            .callback(object : SupportSQLiteOpenHelper.Callback(DB_VERSION) {
                override fun onCreate(db: SupportSQLiteDatabase) {
                    db.execSQL(
                        """
                        CREATE TABLE IF NOT EXISTS analyses (
                            id TEXT PRIMARY KEY,
                            title TEXT NOT NULL,
                            severity TEXT NOT NULL,
                            category TEXT NOT NULL,
                            inference_source TEXT NOT NULL,
                            created_at TEXT NOT NULL,
                            updated_at TEXT NOT NULL,
                            payload_json TEXT NOT NULL
                        )
                        """.trimIndent()
                    )
                    db.execSQL("CREATE INDEX IF NOT EXISTS idx_analyses_created_at ON analyses (created_at)")
                    db.execSQL("CREATE INDEX IF NOT EXISTS idx_analyses_severity ON analyses (severity)")
                    db.execSQL("CREATE INDEX IF NOT EXISTS idx_analyses_category ON analyses (category)")

                    db.execSQL(
                        """
                        CREATE TABLE IF NOT EXISTS redactions (
                            id TEXT PRIMARY KEY,
                            analysis_id TEXT NOT NULL,
                            category TEXT NOT NULL,
                            placeholder TEXT NOT NULL,
                            original_value TEXT NOT NULL,
                            line_number INTEGER NOT NULL
                        )
                        """.trimIndent()
                    )
                    db.execSQL("CREATE INDEX IF NOT EXISTS idx_redactions_analysis_id ON redactions (analysis_id)")

                    db.execSQL(
                        """
                        CREATE TABLE IF NOT EXISTS settings (
                            setting_key TEXT PRIMARY KEY,
                            value_json TEXT NOT NULL
                        )
                        """.trimIndent()
                    )
                }

                override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) {
                    // Initial schema v1; future additive migrations go here.
                }
            })
            .build()
        return factory.create(config)
    }

    @Synchronized
    fun saveAnalysis(analysisJson: JSONObject, redactionsArray: JSONArray) {
        val db = getHelper().writableDatabase
        val analysisId = analysisJson.getString("id")
        db.beginTransaction()
        try {
            val values = ContentValues().apply {
                put("id", analysisId)
                put("title", analysisJson.optString("title", "Diagnosis"))
                put("severity", analysisJson.optString("severity", "medium"))
                put("category", analysisJson.optString("category", "General Error"))
                put("inference_source", analysisJson.optString("inferenceSource", "LOCAL_RULES"))
                put("created_at", analysisJson.optString("createdAt", Instant.now().toString()))
                put("updated_at", analysisJson.optString("updatedAt", Instant.now().toString()))
                put("payload_json", analysisJson.toString())
            }
            db.insert("analyses", SQLiteDatabase.CONFLICT_REPLACE, values)

            db.delete("redactions", "analysis_id = ?", arrayOf(analysisId))
            for (i in 0 until redactionsArray.length()) {
                val r = redactionsArray.optJSONObject(i) ?: continue
                val rv = ContentValues().apply {
                    put("id", r.getString("id"))
                    put("analysis_id", r.optString("analysisId", analysisId))
                    put("category", r.optString("category", "Custom Pattern"))
                    put("placeholder", r.optString("placeholder", "[REDACTED]"))
                    put("original_value", r.optString("originalValue", "[NOT_STORED]"))
                    put("line_number", r.optInt("lineNumber", 1))
                }
                db.insert("redactions", SQLiteDatabase.CONFLICT_REPLACE, rv)
            }

            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun getAnalysisById(id: String): JSObject? {
        val db = getHelper().readableDatabase
        val analysisJson = db.query(
            "SELECT payload_json FROM analyses WHERE id = ? LIMIT 1",
            arrayOf(id)
        ).use { cursor ->
            if (cursor.moveToFirst()) cursor.getString(0) else null
        } ?: return null

        val redactions = JSArray()
        db.query(
            "SELECT id, analysis_id, category, placeholder, original_value, line_number FROM redactions WHERE analysis_id = ? ORDER BY line_number ASC",
            arrayOf(id)
        ).use { cursor ->
            while (cursor.moveToNext()) {
                redactions.put(
                    JSObject().apply {
                        put("id", cursor.getString(0))
                        put("analysisId", cursor.getString(1))
                        put("category", cursor.getString(2))
                        put("placeholder", cursor.getString(3))
                        put("originalValue", cursor.getString(4))
                        put("lineNumber", cursor.getInt(5))
                    }
                )
            }
        }

        return JSObject().apply {
            put("analysis", JSObject(analysisJson))
            put("redactions", redactions)
        }
    }

    @Synchronized
    fun listAnalyses(
        severity: String?,
        category: String?,
        search: String?,
        sortOrder: String?
    ): JSArray {
        val db = getHelper().readableDatabase
        val clauses = mutableListOf<String>()
        val args = mutableListOf<Any>()

        if (!severity.isNullOrBlank() && severity != "all") {
            clauses.add("severity = ?")
            args.add(severity)
        }
        if (!category.isNullOrBlank() && category != "all") {
            clauses.add("category = ?")
            args.add(category)
        }
        val orderSql = if (sortOrder == "oldest") "ASC" else "DESC"
        val whereSql = if (clauses.isEmpty()) "" else "WHERE ${clauses.joinToString(" AND ")}"
        val sql = "SELECT payload_json FROM analyses $whereSql ORDER BY created_at $orderSql"

        val queryLower = search?.trim()?.lowercase().orEmpty()
        val results = JSArray()
        db.query(sql, args.toTypedArray()).use { cursor ->
            while (cursor.moveToNext()) {
                val payload = cursor.getString(0)
                if (queryLower.isNotEmpty()) {
                    val obj = JSONObject(payload)
                    val matches = obj.optString("title", "").lowercase().contains(queryLower) ||
                        obj.optString("category", "").lowercase().contains(queryLower) ||
                        obj.optString("sanitizedLog", "").lowercase().contains(queryLower) ||
                        obj.optJSONObject("diagnosis")?.optString("summary", "")?.lowercase()?.contains(queryLower) == true
                    if (!matches) continue
                }
                results.put(JSObject(payload))
            }
        }
        return results
    }

    @Synchronized
    fun deleteAnalysis(id: String) {
        val db = getHelper().writableDatabase
        db.beginTransaction()
        try {
            db.delete("redactions", "analysis_id = ?", arrayOf(id))
            db.delete("analyses", "id = ?", arrayOf(id))
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun clearAnalyses() {
        val db = getHelper().writableDatabase
        db.beginTransaction()
        try {
            db.execSQL("DELETE FROM redactions")
            db.execSQL("DELETE FROM analyses")
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun getSettings(): JSObject? {
        val db = getHelper().readableDatabase
        val raw = db.query(
            "SELECT value_json FROM settings WHERE setting_key = ? LIMIT 1",
            arrayOf(SETTINGS_KEY)
        ).use { cursor ->
            if (cursor.moveToFirst()) cursor.getString(0) else null
        } ?: return null
        return JSObject(raw)
    }

    @Synchronized
    fun saveSettings(settingsJson: JSONObject) {
        val db = getHelper().writableDatabase
        val values = ContentValues().apply {
            put("setting_key", SETTINGS_KEY)
            put("value_json", settingsJson.toString())
        }
        db.insert("settings", SQLiteDatabase.CONFLICT_REPLACE, values)
    }

    @Synchronized
    fun deleteAllLocalData() {
        try {
            openHelper?.close()
        } catch (_: Throwable) {
            // Ignore close errors before deleting DB files
        } finally {
            openHelper = null
        }

        val dbFile = context.applicationContext.getDatabasePath(DB_NAME)
        deleteFileIfExists(dbFile)
        deleteFileIfExists(File("${dbFile.path}-wal"))
        deleteFileIfExists(File("${dbFile.path}-shm"))
        deleteFileIfExists(File("${dbFile.path}-journal"))
        keyManager.destroyKeyMaterial()
    }

    @Synchronized
    fun getStorageStats(): JSObject {
        val db = getHelper().readableDatabase
        val analysisCount = db.query("SELECT COUNT(*) FROM analyses").use { c ->
            if (c.moveToFirst()) c.getInt(0) else 0
        }
        val redactionCount = db.query("SELECT COUNT(*) FROM redactions").use { c ->
            if (c.moveToFirst()) c.getInt(0) else 0
        }
        val dbFile = context.applicationContext.getDatabasePath(DB_NAME)
        val estimatedBytes = if (dbFile.exists()) dbFile.length() else 0L

        return JSObject().apply {
            put("engine", "SQLCipher (Android)")
            put("analysisCount", analysisCount)
            put("redactionCount", redactionCount)
            put("estimatedBytes", estimatedBytes)
            put("encryptedAtRest", true)
        }
    }

    @Synchronized
    fun applyRetentionPolicy(retentionDays: Int): Int {
        if (retentionDays <= 0) return 0
        val cutoffMillis = System.currentTimeMillis() - retentionDays.toLong() * 24L * 60L * 60L * 1000L
        val db = getHelper().writableDatabase
        val expiredIds = mutableListOf<String>()

        db.query("SELECT id, created_at FROM analyses").use { cursor ->
            while (cursor.moveToNext()) {
                val id = cursor.getString(0)
                val createdAtStr = cursor.getString(1)
                val createdMillis = try {
                    Instant.parse(createdAtStr).toEpochMilli()
                } catch (_: Throwable) {
                    continue
                }
                if (createdMillis < cutoffMillis) {
                    expiredIds.add(id)
                }
            }
        }

        if (expiredIds.isEmpty()) return 0

        db.beginTransaction()
        try {
            for (id in expiredIds) {
                db.delete("redactions", "analysis_id = ?", arrayOf(id))
                db.delete("analyses", "id = ?", arrayOf(id))
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        return expiredIds.size
    }

    private fun deleteFileIfExists(file: File) {
        if (file.exists()) {
            file.delete()
        }
    }

    companion object {
        private const val DB_NAME = "logan_encrypted.db"
        private const val DB_VERSION = 1
        private const val SETTINGS_KEY = "app_settings"
    }
}
