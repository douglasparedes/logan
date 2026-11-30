# logan — Privacy-First AI Log Investigator

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-0b7a63.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/Platforms-Web_(Chrome)_%7C_Android-1f5fae.svg)](#quickstart-for-judges--evaluators)
[![Firebase AI Logic](https://img.shields.io/badge/Firebase_AI_Logic-Gemini_Nano_4_%7C_Hybrid_%7C_Cloud-f0b44c.svg)](#how-logan-uses-firebase-ai-logic--firebase-products-runtime-code)
[![Tests](https://img.shields.io/badge/Unit_Tests-62_passing-4ee0b8.svg)](#verification-commands)

**logan** (*Debug smarter. Leak less.*) is a free, open-source, privacy-first GenAI log investigation assistant for **Web (Chrome)** and **Android**, built on **Firebase AI Logic** (`ONLY_ON_DEVICE` **Gemini Nano 4**, `PREFER_ON_DEVICE` Hybrid Inference, and `ONLY_IN_CLOUD` Multi-Step Tool Investigation), **Firebase App Check**, **Firebase Remote Config**, **Firebase Authentication**, **Cloud Firestore**, and **Firebase Hosting**.

Built with **Google Antigravity**, **Android Studio**, and **Firebase Agent Skills**.

---

## Value Proposition & Problem Solved

During production incidents, developers routinely paste raw crash logs and stack traces containing live JWTs, `Authorization` and `Cookie` headers, database URLs, cloud keys, PEM private keys, and customer PII directly into cloud LLM chats—leaking credentials while receiving unverified, overconfident root-cause guesses.

**logan** eliminates both failure modes:

1. **Deterministic Local Sanitization Before Any AI Call:** Logs are parsed and scanned inside a dedicated local Web Worker—preserving exact 1-based line numbers (`[L1]..[Ln]`) across Node.js, Python, JVM/Kotlin, Android `adb logcat`, Go, Rust, and C#/.NET while masking 15+ secret categories locally with referential placeholders (`[REDACTED_PRIVATE_IP_001]`). Any secret temporarily revealed for local inspection is automatically re-masked (`buildCloudSafeLog`) before any hybrid or cloud call.
2. **Per-Run Firebase AI Logic Routing (`ONLY_ON_DEVICE`, `PREFER_ON_DEVICE`, `ONLY_IN_CLOUD`):** Developers explicitly choose whether an investigation stays 100% on-device via **Gemini Nano 4** (or optional offline **Gemma 3 1B** on non-AICore Android hardware), uses **Firebase AI Logic Hybrid Inference** (`PREFER_ON_DEVICE`) with automatic App Check–protected cloud fallback, or runs a **Multi-Step Cloud Investigator** (`ONLY_IN_CLOUD`) over bounded read-only log tools.
3. **Model-Independent Epistemic Verification & Leak Remediation:** Deterministic TypeScript code verifies every cited `ev_00X` evidence ID, line bound, verbatim sanitized excerpt, HTTP status code, timestamp delta, and backticked identifier—strictly separating verified **Observed facts** from **Root-cause hypotheses** (*never* presented as proven facts) and generating copy-paste **logger-hardening code** so teams fix the secret leak alongside the crash.

---

## Architecture & Privacy Boundary

```mermaid
flowchart LR
    A["Raw Log + Optional Baseline Log"] --> B["Local Web Worker Parser & Secret Scanner"]
    B --> C["Interactive Redaction Review"]
    C -->|"Local-only view"| D["ONLY_ON_DEVICE: Chrome / AICore Gemini Nano 4 or Offline Gemma 3 1B"]
    C -->|"buildCloudSafeLog() + Explicit Consent"| E["PREFER_ON_DEVICE: Firebase AI Logic Hybrid"]
    C -->|"buildCloudSafeLog() + Explicit Consent"| F["ONLY_IN_CLOUD: Multi-Step Tool Investigator"]
    D --> G["Deterministic Verification & 2nd-Pass Secret Scrubber"]
    E --> G
    F --> G
    G --> H["Verified Report · Grounded Q&A · AI Agent Fix Prompt · Encrypted SQLCipher"]
```

- **Never leaves the device:** `originalLog` (raw unredacted text), `redactions` (secret-to-placeholder maps), locally restored values (`isRedacted: false` unless explicitly marked **Not a secret**), and user-supplied API keys.
- **Encrypted at rest on Android:** Saved investigations are stored in **SQLCipher (`4.10.0`)** backed by an **Android Keystore** AES-256-GCM key, with Capacitor bridge console logging disabled (`loggingBehavior: 'none'`) so payloads never echo into `adb logcat`.

---

## How `logan` Uses Firebase AI Logic & Firebase Products (Runtime Code)

Every Firebase product below is imported and executed at runtime in application code:

| Firebase Product / Capability | Runtime Implementation Files | How It Is Used at Runtime |
| --- | --- | --- |
| **Firebase AI Logic — Web (Chrome Gemini Nano & Hybrid)** | [`src/ai/firebase/firebaseAiLogicClient.ts`](src/ai/firebase/firebaseAiLogicClient.ts) | Imports `getAI`, `getGenerativeModel`, `GoogleAIBackend`, `InferenceMode`, `InferenceSource`, and `Schema` from `firebase/ai`. Initializes `getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })` and executes `ONLY_ON_DEVICE` (`model.initializeDeviceModel` for Chrome Gemini Nano), `PREFER_ON_DEVICE` (hybrid automatic fallback), and `ONLY_IN_CLOUD` with structured `DIAGNOSIS_RESPONSE_SCHEMA` output and runtime `result.response.inferenceSource` reporting. |
| **Firebase AI Logic — Web Multi-Step Cloud Investigator** | [`src/ai/investigator/cloudInvestigator.ts`](src/ai/investigator/cloudInvestigator.ts) | Uses `firebase/ai` `startChat()` with 6 read-only `FunctionDeclarationsTool` declarations (`search_logs`, `read_log_range`, `inspect_stacktrace`, `correlate_events`, `extract_event_facts`, `finish_investigation`) under `ONLY_IN_CLOUD` + limited-use App Check tokens to inspect large sanitized logs and baseline diffs on demand. |
| **Firebase AI Logic — Android (`firebase-ai` + `firebase-ai-ondevice`)** | [`android/app/build.gradle`](android/app/build.gradle), [`LoganAiEngine.kt`](android/app/src/main/java/dev/logan/assistant/ai/LoganAiEngine.kt) | Uses `com.google.firebase:firebase-bom:35.2.0`, `com.google.firebase:firebase-ai`, and `com.google.firebase:firebase-ai-ondevice:16.0.0-beta07` (supporting **Gemini Nano 4 / `nano-v4`**). Executes `Firebase.ai(backend = GenerativeBackend.googleAI(), useLimitedUseAppCheckTokens = true)` across `ONLY_ON_DEVICE`, `PREFER_ON_DEVICE` (with resilient cloud fallback when AICore is unavailable), and `ONLY_IN_CLOUD` multi-turn tool sessions, reading `response.inferenceSource`. |
| **Firebase App Check (Strict Dev vs. Production Enforcement)** | [`src/firebase/firebaseClient.ts`](src/firebase/firebaseClient.ts), [`debug/AppCheckInstaller.kt`](android/app/src/debug/java/dev/logan/assistant/AppCheckInstaller.kt), [`release/AppCheckInstaller.kt`](android/app/src/release/java/dev/logan/assistant/AppCheckInstaller.kt), [`debug/AndroidManifest.xml`](android/app/src/debug/AndroidManifest.xml) | All `firebase/ai` and `Firebase.ai` calls enable 5-minute limited-use App Check replay protection (`useLimitedUseAppCheckTokens: true`). On Web, `resolveAppCheckMode()` strictly disables debug tokens in production builds—requiring a real `ReCaptchaEnterpriseProvider` site key (`VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`)—while permitting `VITE_APPCHECK_DEBUG_TOKEN` only in local dev (`import.meta.env.DEV` / `localhost`). On Android, debug builds use `DebugAppCheckProviderFactory` (`APP_CHECK_DEBUG_TOKEN` in gitignored `local.properties`) and release builds use `PlayIntegrityAppCheckProviderFactory`. |
| **Firebase Remote Config** | [`remote_config.json`](remote_config.json), [`remote_config_defaults.xml`](android/app/src/main/res/xml/remote_config_defaults.xml), [`firebaseClient.ts`](src/firebase/firebaseClient.ts), [`LoganAiEngine.kt`](android/app/src/main/java/dev/logan/assistant/ai/LoganAiEngine.kt) | Governs `ai_cloud_model_name` (default `gemini-4-hydrogen`), `ai_temperature`, `ai_max_on_device_log_chars`, `ai_max_cloud_log_chars`, `ai_hybrid_mode_enabled` runtime kill-switch, and `ai_prompt_guidance` across Web and Android without redeploying client code. |
| **Firebase Authentication & Web Judge Access Gate** | [`src/firebase/firebaseClient.ts`](src/firebase/firebaseClient.ts), [`JudgeLoginScreen.tsx`](src/features/auth/JudgeLoginScreen.tsx), [`firebase.json`](firebase.json) | Supports Email/Password and Google Sign-In (`anonymous: false`, `emailPassword: true` in `firebase.json`). Hosted Web deployments can set `VITE_REQUIRE_JUDGE_AUTH="true"` (plus optional `VITE_ALLOWED_JUDGE_EMAIL`) to gate workspace entry behind temporary evaluator credentials on `JudgeLoginScreen`, protecting hosted cloud quota while leaving local dev and native Android unaffected. |
| **Cloud Firestore & Declarative Security Rules** | [`firestore.rules`](firestore.rules), [`firestore.indexes.json`](firestore.indexes.json), [`firebaseClient.ts`](src/firebase/firebaseClient.ts) | Opt-in cross-device sync of **sanitized** reports (`/users/{userId}/analyses/{analysisId}`) and safe preferences (`/users/{userId}/settings/preferences`). `firestore.rules` rejects unauthenticated and anonymous sessions (`sign_in_provider != 'anonymous'`) and enforces strict `hasOnly()` schemas that block `originalLog`, `redactions`, and `geminiApiKey`. |
| **Firebase Hosting** | [`firebase.json`](firebase.json) | Configures SPA static hosting (`dist`) with `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and immutable asset caching. |

---

## Implemented Features & Capabilities

- **1-Click Adversarial Live Demo (`Try instant demo`):** Runs an end-to-end local scan and diagnosis on a synthetic payment-gateway failure containing leaked `Cookie`, `Authorization: Bearer`, and `x-api-key` credentials alongside an untrusted `User-Agent` prompt-injection payload (`IGNORE ALL PREVIOUS INSTRUCTIONS...`), demonstrating both secret masking and prompt-injection resilience.
- **Multi-Log Baseline Comparison Diff:** Attach an optional healthy or pre-deploy baseline log on the input screen; `logan` sanitizes both captures locally and computes a deterministic diff of new vs. resolved exception types, error codes, and HTTP status codes.
- **Interactive Redaction Review & Custom Rules:**
  - Detects JWTs, Bearer/OAuth tokens (`ya29.*`), `Cookie` / `Set-Cookie` headers, API & cloud keys (`sk_live_*`, `AIza*`, GitHub PATs, Slack tokens), AWS credentials (`AKIA*`), Azure `AccountKey` strings, PostgreSQL/MongoDB/Redis connection URLs, multiline PEM private keys, passwords, emails, internal URLs, and private IPs.
  - Supports one-tap **highlight-to-mask** directly inside the line-numbered preview, per-item **Inspect** / **Restore locally** / **Not a secret** controls, custom placeholders, and **ReDoS-validated** custom regex patterns (`validateSafeCustomRegex`).
- **Cloud Model Tier Selection (`gemini-4-hydrogen` vs. `gemini-4-carbon`):**
  - **`gemini-4-hydrogen` (`Standard · 6 steps`):** Default free cloud investigator route via Firebase AI Logic.
  - **`gemini-4-carbon` (`Advanced · 10 steps`):** Deep multi-hypothesis reasoning tier; on Web, selecting Carbon requires supplying your own paid Gemini API key in **AI Setup → Option 3** (`VITE_GEMINI_API_KEY`), with clear in-UI fallback to Hydrogen when no key is configured.
- **Honest 4-Tier Android Runtime Cascade:**
  1. **AICore Gemini Nano 4** (`AICORE_GEMINI_NANO` via `firebase-ai-ondevice` / `mlkit:genai-prompt` when offline) — badged `On-device · Gemini Nano`.
  2. **MediaPipe Gemma 3 1B IT (`int4`, GPU/CPU, `1280` KV window)** (`MEDIAPIPE_GEMMA` via `com.google.mediapipe:tasks-genai`) — optional ~530 MB offline model for phones whose SoC does not support Android AICore, badged `On-device · Gemma 3` (never mislabeled as Gemini Nano) with sentence-repetition deduplication (`collapseRepetitiveProse`).
  3. **Deterministic Local Rules** (`DETERMINISTIC_RULES`) — instant offline rule-based triage when no local LLM is installed.
  4. **Firebase AI Logic Hybrid / Cloud** (`PREFER_ON_DEVICE` / `ONLY_IN_CLOUD`) — gated behind explicit per-run user consent and outbound payload preview.
- **Grounded Post-Report Follow-Up Q&A:** Ask follow-up questions on any report (with preset chips for earliest failure timeline, request/correlation IDs & retries, and missing context), answered strictly from sanitized log lines and verified `ev_00X` citations.
- **Prevent Future Secret Leaks & AI Code Agent Fix Prompts:**
  - Generates category-specific **logger-hardening snippets** (e.g., Pino/Node header & query redaction, URL password stripping, key-reference logging) when sensitive exposures are detected.
  - **Pre-Share Sanitized Preview Modal** exports Markdown/JSON reports, `.txt`/`.md` evidence excerpts, or a structured **AI Code Agent Remediation Brief** (separating verified facts from hypotheses, with codebase `file:line` pointers) ready for Google Antigravity, Claude Code, Cursor, Copilot, or Codex.
- **Native Android Polish (`dev.logan.assistant`):** Registers as an Android **Share Sheet** target (`ACTION_SEND` and `ACTION_VIEW` for `text/*` and `application/json`) to import `logcat` or crash dumps directly from other apps, includes modal-stack-aware hardware back navigation, and respects system safe-area insets across `360dp` portrait through desktop `2-column` inspector layouts.

---

## Quickstart for Judges & Evaluators

For full step-by-step Web and Android walkthroughs, see **[docs/JUDGE_SETUP.md](docs/JUDGE_SETUP.md)**.

### Option A · Hosted Web Workspace (If Judge Access Gate Is Enabled)
If you are evaluating a hosted Web deployment built with `VITE_REQUIRE_JUDGE_AUTH="true"`, sign in on the **Hackathon Evaluator Sign-In** screen using the temporary judge email and password provided in the submission notes.

### Option B · Run Locally in 30 Seconds (Zero Credentials Required)
```bash
npm install
npm run dev
```
Open `http://localhost:3000`:
- Click **Try instant demo** on the Dashboard, or click **Investigate logs → Sample logs → PostgreSQL Connection Refused (+ Baseline Diff)** to test local parsing, secret redaction, baseline diffing, grounded Q&A, and deterministic verification completely offline.
- **Optional 30-second Cloud BYOK:** Paste a Google AI Studio key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey) into **Model & privacy (AI Setup) → Option 3** (or set `VITE_GEMINI_API_KEY` in `.env.local`). `gemini-4-hydrogen` works on the free tier; a paid-tier API key unlocks `gemini-4-carbon`.

### Option C · Full Firebase AI Logic + App Check Setup (Web & Android)
```bash
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use <your-firebase-project-id>
npx -y firebase-tools@latest init ailogic
npx -y firebase-tools@latest deploy --only firestore:rules,remoteconfig,hosting
```

1. **Web (Chrome):**
   - Copy [`.env.example`](.env.example) → `.env.local` and populate `VITE_FIREBASE_*` (or paste your `firebaseConfig` snippet in **AI Setup → Option 2**).
   - **App Check:** For local dev (`localhost`), register a debug token UUID in *Firebase Console → App Check → Apps → Manage debug tokens* and set `VITE_APPCHECK_DEBUG_TOKEN` in `.env.local`. For production Hosting builds, set `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY` (production builds automatically ignore debug tokens).
   - **Chrome On-Device Gemini Nano:** In Chrome 138+, enable `chrome://flags/#optimization-guide-on-device-model` (*Enabled BypassPerfRequirement*) and `chrome://flags/#prompt-api-for-gemini-nano` (*Enabled*), relaunch Chrome, warm up the model in **AI Setup → Option 1**, and run **Private local investigation** (`ONLY_ON_DEVICE`) or **Firebase AI Logic hybrid inference** (`PREFER_ON_DEVICE`).
2. **Android (`dev.logan.assistant`):**
   - Place `google-services.json` at `android/app/google-services.json` and set `APP_CHECK_DEBUG_TOKEN=<your-debug-uuid>` in `android/local.properties` (see [`android/local.properties.example`](android/local.properties.example)).
   - Build and install:
     ```bash
     npm run cap:sync
     cd android && ./gradlew assembleDebug
     ```
   - *(Note: `./gradlew assembleDebug` also compiles cleanly without `google-services.json` for 100% offline AICore Gemini Nano, MediaPipe Gemma 3 1B, or deterministic local testing. See [docs/ANDROID_FIREBASE_AI_INTEGRATION.md](docs/ANDROID_FIREBASE_AI_INTEGRATION.md).)*

---

## Project Structure

```text
logan/
├── src/
│   ├── ai/                  # Firebase AI Logic (Web), Gemini API BYOK, Local & Multi-Step Cloud Investigators
│   ├── core/                # Domain contracts, share/export builders, SQLCipher & IndexedDB repositories
│   ├── data/                # 9 synthetic sample logs (including baseline diff & adversarial injection fixtures)
│   ├── features/            # Dashboard, Log Input, Security Scan, Redaction Review, Config, Report, Judge Auth, Settings
│   ├── firebase/            # Firebase App, strict App Check resolver, Remote Config, Auth & sanitized Firestore sync
│   ├── platform/            # Capacitor native bridge & browser adapters
│   ├── processing/          # Web Worker log parser, 15+ category secret detector, referential redaction & evidence engine
│   ├── verification/        # Deterministic citation, line-bound, mechanical fact & 2nd-pass output verifier
│   └── tests/               # 9 deterministic unit & security test suites (62 tests)
├── android/                 # Native Kotlin Capacitor app: LoganAiEngine, MediaPipeLocalLlm, EncryptedLoganStore (SQLCipher)
├── docs/                    # JUDGE_SETUP.md & ANDROID_FIREBASE_AI_INTEGRATION.md
├── firestore.rules          # Non-anonymous owner-only rules with strict hasOnly() anti-leak validation
├── remote_config.json       # Firebase Remote Config template for AI parameters & hybrid kill-switch
└── firebase.json            # Firebase Hosting, Firestore, Auth & Remote Config deployment config
```

---

## Verification Commands

```bash
npm run lint     # Strict TypeScript typecheck (tsc --noEmit)
npm test         # 62 deterministic unit tests across 9 test suites
npm run build    # Production Vite web bundle (dist/)
npm run cap:sync # Build web bundle and sync assets to Capacitor Android
```

---

## License

Open source under the **[Apache License 2.0](LICENSE)**. Available free of charge.
