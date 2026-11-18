# logan — Android Native Gemini Nano & Firebase AI Logic Integration Guide

This document describes the native Android (Kotlin + Capacitor) implementation boundary for the React application in `src/platform/capacitor/capacitorNativeAdapter.ts` and `src/platform/native-ai/nativeContract.ts`.

## 1. Architecture Boundaries

1. **Sanitization happens strictly before AI invocation**
   - `src/processing/detection/secretDetector.ts` and `src/processing/redaction/redactionEngine.ts` execute locally inside the WebView / Capacitor runtime.
   - Only `sanitizedLog`, `userQuestion`, and `preprocessingSummary` cross the bridge to `LoganAiPlugin`.
   - Raw unredacted logs and local redaction mappings stay in encrypted local storage (SQLCipher + Android Keystore on Android; IndexedDB in browser preview).

2. **Inference Modes**
   - `LOCAL_ONLY`: Calls Android AICore / Gemini Nano on-device only. If the on-device model is not downloaded or unsupported, falls back strictly to deterministic local rules (`LOCAL_RULES`) or returns `MODEL_UNAVAILABLE` — never calls cloud endpoints.
   - `HYBRID_ALLOWED`: Uses Firebase AI Logic Hybrid (`InferenceMode.PREFER_ON_DEVICE`) only when `explicitCloudConsent === true`.
   - `CLOUD_ONLY`: Requires explicit user confirmation and sends only `sanitizedLog`.

3. **Inference Source Reporting**
   - The native Kotlin plugin must inspect the actual response metadata from Firebase AI Logic / AICore and return:
     - `ON_DEVICE` when executed locally on Gemini Nano.
     - `IN_CLOUD` when executed via Firebase AI Logic cloud fallback.
     - `LOCAL_RULES` when executed deterministically without LLM inference.

## 2. Firebase & App Check Setup

1. Create a Firebase project and register the Android app (`google-services.json` placed in `android/app/`).
2. **Enable Firebase App Check** (mandatory before enabling cloud fallback):
   - Production builds: Play Integrity provider (`PlayIntegrityAppCheckProviderFactory`).
   - Debug builds: Debug App Check provider (`DebugAppCheckProviderFactory`) with debug token registered in Firebase Console.
3. Do **not** embed Gemini API keys in `src/` or `assets/`, do **not** enable Firebase Analytics on log payloads, and do **not** create Firestore sync collections for logs.

## 3. Native Android Dependencies (`android/app/build.gradle`)

Configured in `android/app/build.gradle` (`minSdkVersion = 26`, `compileSdkVersion = 36`, Java/Kotlin JVM 21):
- `com.google.firebase:firebase-bom:35.2.0`
- `com.google.firebase:firebase-ai` (Firebase AI Logic SDK with hybrid on-device + cloud support)
- `com.google.firebase:firebase-ai-ondevice:16.0.0-beta01` (AICore / ML Kit Prompt API extension; requires `minSdkVersion >= 26`)
- `com.google.firebase:firebase-appcheck-playintegrity` + `debugImplementation 'com.google.firebase:firebase-appcheck-debug'` (switched cleanly via `src/debug` and `src/release` `AppCheckInstaller.kt`)
- `net.zetetic:sqlcipher-android:4.10.0@aar` + `androidx.sqlite:sqlite:2.4.0` + Android Keystore (`AES/GCM/NoPadding`) for encrypted local SQLite persistence (`analyses`, `redactions`, `settings`) with `android:allowBackup="false"`.

## 4. Implemented Native Modules (`android/app/src/main/java/dev/logan/assistant/`)

- `LoganApplication.kt`: Loads native `sqlcipher` library and initializes Firebase + variant-appropriate App Check when `google-services.json` is present (safe offline fallback if omitted).
- `MainActivity.kt`: Registers `LoganAiPlugin` before `super.onCreate(savedInstanceState)`.
- `LoganAiPlugin.kt`: `@CapacitorPlugin(name = "LoganAi")` implementing `getRuntimeStatus`, `downloadModel` (with `modelDownloadProgress` listener events), `warmUp`, `analyze`, and SQLCipher `storage*` methods bridged by `src/storage/repositories/capacitorSqlCipherRepository.ts`.
- `ai/LoganAiEngine.kt` & `ai/DiagnosisContractMapper.kt`: Wraps `FirebaseAIOnDevice.checkStatus()` / `.download()` / `warmUp()`, enforces `explicitCloudConsent`, routes `LOCAL_ONLY` via `InferenceMode.ONLY_ON_DEVICE`, `HYBRID_ALLOWED` via `InferenceMode.PREFER_ON_DEVICE`, and `CLOUD_ONLY` via `InferenceMode.ONLY_IN_CLOUD`, normalizes `StructuredDiagnosis` JSON, and reports actual `ON_DEVICE` / `IN_CLOUD` inference source.
- `storage/KeystoreKeyManager.kt` & `storage/EncryptedLoganStore.kt`: Hardware-backed AES-256-GCM key wrapping a random 256-bit SQLCipher passphrase (`logan_encrypted.db`).

## 5. Privacy Constraints

- Never log `sanitizedLog` or `originalLog` to Android `Log.d` / Crashlytics / Firebase Analytics.
- Never transmit `originalLog` or `redactions` records to any remote endpoint.
- Always honor user retention settings and `deleteAllLocalData` by deleting SQLCipher database files and destroying the Android Keystore key alias + wrapped passphrase.
