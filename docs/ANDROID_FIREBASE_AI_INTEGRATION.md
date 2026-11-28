# `logan` — Android Gemini Nano, Gemma 3 Fallback & Firebase AI Logic Integration Guide

This document explains the production and development setup for `logan` across **Android (Kotlin + Capacitor)** (`android/app/src/main/java/dev/logan/assistant/`) and **Web (`src/ai/`, `src/firebase/`)**.

---

## 1. Privacy & Security Invariants

1. **Local Deterministic Preprocessing Always Runs First**
   - [logScan.worker.ts](../src/processing/worker/logScan.worker.ts), [secretDetector.ts](../src/processing/detection/secretDetector.ts), and [redactionEngine.ts](../src/processing/redaction/redactionEngine.ts) parse logs and mask sensitive data locally on-device before any AI model is invoked, preserving 1:1 line numbers even across multiline PEM keys.
2. **Cloud-Safe Auto-Remasking**
   - `buildCloudSafeLog()` automatically re-masks any finding that was temporarily revealed for local inspection unless the user explicitly marked that item as **Not a secret (false positive)**.
   - Raw unredacted logs (`originalLog`) and secret mappings (`redactions`) stay in encrypted local storage (`SQLCipher` + `Android Keystore` AES-256-GCM on Android; `IndexedDB` on Web) and are blocked by [firestore.rules](../firestore.rules).
3. **100% Non-Blocking Local-First Operation**
   - Users can always enter `logan`, scan logs, inspect redactions, and generate deterministic local diagnostic reports (`LOCAL_RULES`) offline without creating an account, downloading weights, or configuring Firebase.

---

## 2. Android 4-Tier Inference Architecture & Strict Runtime Separation

`LoganAiEngine.kt` implements an explicit cascade that **never conflates** fallback models with real Android AICore Gemini Nano:

| Tier | Mode | Engine (`localEngine`) | SDK / Runtime | UI Badge |
| :--- | :--- | :--- | :--- | :--- |
| **1** | `LOCAL_ONLY` | `AICORE_GEMINI_NANO` | `com.google.firebase:firebase-ai` + `firebase-ai-ondevice` (`ONLY_ON_DEVICE`), with `com.google.mlkit:genai-prompt` offline fallback when unconfigured | `On-device · Gemini Nano` |
| **2** | `LOCAL_ONLY` | `MEDIAPIPE_GEMMA` | `com.google.mediapipe:tasks-genai` (`gemma-3-1b-it-int4`, GPU → CPU, 2048 KV window) | `On-device · Gemma 3` |
| **3** | `LOCAL_ONLY` | `DETERMINISTIC_RULES` | TypeScript rule-based engine (`logan-deterministic-rules-v1`) | `Local rules` |
| **4** | `CLOUD_ONLY` / `HYBRID_ALLOWED` | `AICORE_GEMINI_NANO` or `undefined` | `com.google.firebase:firebase-ai` (`ONLY_IN_CLOUD` for Hydrogen/Carbon tool loop; `PREFER_ON_DEVICE` for single-pass hybrid, App Check) | `On-device · Gemini Nano` or `Cloud Gemini` |

### Why Both Firebase AI Logic On-Device and ML Kit GenAI Are Included on Android
- **Firebase AI Logic On-Device (`com.google.firebase:firebase-ai-ondevice:16.0.0-beta01`):** Primary path whenever `google-services.json` is configured—checks status via `FirebaseAIOnDevice.checkStatus()`, downloads via `FirebaseAIOnDevice.download()`, and executes strictly via `Firebase.ai` with `OnDeviceConfig(mode = InferenceMode.ONLY_ON_DEVICE)` and App Check protection.
- **ML Kit GenAI Prompt API (`com.google.mlkit:genai-prompt:1.0.0-beta5`):** Zero-config offline fallback talking directly to Android's system `com.google.android.aicore` service when `google-services.json` is not supplied.
- **Manifest Visibility (`AndroidManifest.xml`):** Declares `<queries><package android:name="com.google.android.aicore" /></queries>` so Android 11+ (API 30+) package visibility permits inspecting AICore installation and distinguishing stub APKs from updatable AICore builds.
- **4,000-Token Context Window Fit:** Default `ai_max_on_device_log_chars` is set to `3500` so line-numbered excerpts plus structured JSON instructions stay safely inside AICore Gemini Nano's 4K total token budget.
- **Troubleshooting Supported Flagships:** On freshly reset Pixel / Samsung / Snapdragon 8 Gen 3+ devices where AICore reports `DOWNLOADABLE` or `601/606`, open **Settings → Developer options → AICore Settings**, enable **AICore Persistent**, and update **Android AICore** via Google Play over Wi-Fi.

### Separate Non-AICore Fallback: Google Gemma 3 1B IT (`int4`, ~530 MB)
- On devices whose SoC does not support Android AICore, `MediaPipeLocalLlm.kt` offers an optional **Gemma 3 1B IT (`int4`)** download (`litert-community/Gemma3-1B-IT`) with hardware `Backend.GPU` preferred and automatic fallback to `Backend.CPU`.
- Downloads are pinned strictly to HTTPS Hugging Face hosts with Content-Length + SHA-256 verification (no arbitrary URLs). Because `litert-community/Gemma3-1B-IT` is gated by the Gemma Terms of Use on Hugging Face, users can either supply an ephemeral Hugging Face read token (`hf_...`, never persisted) or sideload/import a `.task` / `.litertlm` file via Android's document picker (`adb push` + Import).

---

## 3. Firebase Provisioning & Native Setup

### Step 1: Provision Firebase AI Logic
From the repository root (requires Node.js 20+ and Firebase CLI login):

```bash
npx -y firebase-tools@latest projects:list
npx -y firebase-tools@latest apps:list
npx -y firebase-tools@latest init ailogic
npx -y firebase-tools@latest deploy --only firestore:rules,remoteconfig,auth
```

### Step 2: Native Android Dependencies (`android/app/build.gradle`)
- `com.google.firebase:firebase-bom:35.2.0`
- `com.google.firebase:firebase-ai`
- `com.google.firebase:firebase-ai-ondevice:16.0.0-beta01`
- `com.google.firebase:firebase-appcheck-playintegrity` (release) & `firebase-appcheck-debug` (debug)
- `com.google.firebase:firebase-config`
- `com.google.mlkit:genai-prompt:1.0.0-beta5`
- `com.google.mediapipe:tasks-genai:0.10.22`
- `net.zetetic:sqlcipher-android:4.10.0@aar` & `androidx.sqlite:sqlite:2.4.0`

Place your Android `google-services.json` in `android/app/google-services.json`.

### Step 3: Firebase App Check (Debug vs. Production)
Firebase AI Logic calls initialize `Firebase.ai(backend = GenerativeBackend.googleAI(), useLimitedUseAppCheckTokens = true)` for replay protection.

- **Debug Configuration (`src/debug/.../AppCheckInstaller.kt`):**
  1. Uses `DebugAppCheckProviderFactory`.
  2. Generate a debug token in **Firebase Console → App Check → Apps → Manage debug tokens**.
  3. Add it to gitignored `android/local.properties` (never commit debug tokens):
     ```properties
     APP_CHECK_DEBUG_TOKEN=your-registered-uuid
     ```
  4. For Web local dev, set `VITE_APPCHECK_DEBUG_TOKEN` in gitignored `.env.local`.
- **Production Configuration (`src/release/.../AppCheckInstaller.kt`):**
  1. Register your release signing key's **SHA-256** fingerprint in Firebase Console and enable **Play Integrity** for the Android app.
  2. On Web, register a **reCAPTCHA Enterprise** site key and set `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`.

---

## 4. Physical Android Device Verification Checklist

1. Build and sync web assets into the Capacitor Android project:
   ```bash
   npm run cap:sync
   ```
2. Open `android/` in Android Studio and deploy to a physical Android device (locked bootloader required for AICore).
3. Verify on an AICore-supported phone:
   - Dashboard & AI Options show **Gemini Nano available** (`AICore_GEMINI_NANO`).
   - Running **Local only** produces a report badged `On-device · Gemini Nano` even in Airplane Mode.
4. Verify on a non-AICore phone:
   - Status honestly reports **Device not supported for Gemini Nano**.
   - **Local only** immediately succeeds with `Local rules` (or `On-device · Gemma 3` after importing/downloading Gemma 3 1B).
