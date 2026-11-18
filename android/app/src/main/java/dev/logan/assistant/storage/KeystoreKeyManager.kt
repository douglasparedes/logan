package dev.logan.assistant.storage

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class KeystoreKeyManager(private val context: Context) {

    private val keyStore: KeyStore by lazy {
        KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
    }

    private val prefs by lazy {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    @Synchronized
    fun getOrCreateDatabasePassphrase(): ByteArray {
        val encryptedStr = prefs.getString(KEY_WRAPPED_BYTES, null)
        val ivStr = prefs.getString(KEY_WRAPPED_IV, null)

        if (encryptedStr != null && ivStr != null && keyStore.containsAlias(KEY_ALIAS)) {
            return unwrapPassphrase(encryptedStr, ivStr)
        }

        ensureMasterKey()
        val rawPassphrase = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val secretKey = getMasterKey()
        val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION).apply {
            init(Cipher.ENCRYPT_MODE, secretKey)
        }
        val wrapped = cipher.doFinal(rawPassphrase)
        val iv = cipher.iv

        prefs.edit()
            .putString(KEY_WRAPPED_BYTES, Base64.encodeToString(wrapped, Base64.NO_WRAP))
            .putString(KEY_WRAPPED_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
            .apply()

        return rawPassphrase
    }

    @Synchronized
    fun destroyKeyMaterial() {
        prefs.edit().clear().apply()
        try {
            if (keyStore.containsAlias(KEY_ALIAS)) {
                keyStore.deleteEntry(KEY_ALIAS)
            }
        } catch (_: Throwable) {
            // Best-effort destruction when clearing all local data
        }
    }

    private fun ensureMasterKey() {
        if (keyStore.containsAlias(KEY_ALIAS)) return
        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        keyGenerator.init(spec)
        keyGenerator.generateKey()
    }

    private fun getMasterKey(): SecretKey {
        val entry = keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry
            ?: throw IllegalStateException("Android Keystore alias missing for Logan encrypted store.")
        return entry.secretKey
    }

    private fun unwrapPassphrase(encryptedStr: String, ivStr: String): ByteArray {
        val wrapped = Base64.decode(encryptedStr, Base64.NO_WRAP)
        val iv = Base64.decode(ivStr, Base64.NO_WRAP)
        val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION).apply {
            init(Cipher.DECRYPT_MODE, getMasterKey(), GCMParameterSpec(128, iv))
        }
        return cipher.doFinal(wrapped)
    }

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "logan_sqlcipher_master_key_v1"
        private const val PREFS_NAME = "logan_keystore_wrapped_db_key"
        private const val KEY_WRAPPED_BYTES = "wrapped_db_key"
        private const val KEY_WRAPPED_IV = "wrapped_db_iv"
        private const val AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding"
    }
}
