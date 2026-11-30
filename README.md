# logan — Privacy-First AI Log Investigator

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-teal.svg)](LICENSE)

**logan** (*Debug smarter. Leak less.*) is a free, open-source, privacy-first GenAI debugging application for **Web (Chrome)** and **Android** built on **Firebase AI Logic** (On-Device **Gemini Nano 4** + Hybrid `PREFER_ON_DEVICE` + Multi-Step Cloud `ONLY_IN_CLOUD`), **Firebase App Check**, **Firebase Remote Config**, **Cloud Firestore**, **Firebase Authentication**, and **Firebase Hosting**.

Built with **Google Antigravity**, **Android Studio**, and **Firebase Agent Skills**.

---

## Value Proposition & Problem Solved

Every day, developers copy production crash logs and stack traces containing live JWTs, `Authorization` / `Cookie` headers, database connection strings, OAuth tokens, PEM private keys, and customer emails directly into cloud LLM chats—creating severe credential leaks while receiving unverified, hallucinated root-cause claims.

**logan** solves both halves of that problem:
1. **Zero-Leak Local Sanitization First:** Before any AI model sees a single character, `logan` parses logs in a local Web Worker (preserving exact 1-based line numbers across Node.js, Python, JVM/Kotlin, Android `adb logcat`, Go, Rust, and .NET), detects and masks 15+ secret categories locally, re-masks any locally inspected values before outbound calls, and generates copy-paste **logger-hardening remediation snippets** so teams fix the leak alongside the crash.
2. **Firebase AI Logic Hybrid & Multi-Step Architecture:** Developers choose per-run between:
   - **Private On-Device (`ONLY_ON_DEVICE`):** Runs **Gemini Nano** 100% locally in Chrome (`firebase/ai`) or on Android (`com.google.firebase:firebase-ai-ondevice`) with zero network traffic (plus optional offline Google Gemma 3 1B IT `int4` MediaPipe fallback on non-AICore phones).
   - **Firebase Hybrid Inference (`PREFER_ON_DEVICE`):** Runs on-device **Gemini Nano** first when available and seamlessly falls back to App Check–protected cloud Gemini on sanitized logs when local Nano is unavailable or exceeded—reporting the exact runtime `inferenceSource` (`ON_DEVICE` vs `IN_CLOUD`).
   - **Deep Cloud Investigator (`ONLY_IN_CLOUD`):** Multi-step read-only tool loop (`search_logs`, `read_log_range`, `inspect_stacktrace`, `correlate_events`, `extract_event_facts`) powered by **`gemini-4-hydrogen`** (6-step standard) or **`gemini-4-carbon`** (10-step deep reasoning).
3. **Model-Independent Epistemic Verification:** Deterministic TypeScript code verifies every cited `ev_00X` ID, line range, verbatim sanitized excerpt, HTTP status, timestamp delta, backticked identifier, and second-pass output secret scan—strictly separating verified **Observed facts** from **Root-cause hypotheses** (*never* presented as proven facts).

---

## How `logan` Uses Firebase AI Logic & Supported Firebase Products (Runtime Code)

Firebase AI Logic and the Firebase ecosystem are imported and called directly at runtime across both Web and Android:

| Product / Capability | Runtime Implementation Files | How It Is Used at Runtime |
| --- | --- | --- |
| **Firebase AI Logic — Web (Chrome Gemini Nano & Hybrid)** | [`src/ai/firebase/firebaseAiLogicClient.ts`](src/ai/firebase/firebaseAiLogicClient.ts) | Imports `getAI`, `getGenerativeModel`, `GoogleAIBackend`, `InferenceMode`, `InferenceSource`, and `Schema` from `firebase/ai`. Executes `ONLY_ON_DEVICE` (`initializeDeviceModel` for Chrome Gemini Nano), `PREFER_ON_DEVICE` (hybrid automatic fallback), and `ONLY_IN_CLOUD` with `useLimitedUseAppCheckTokens: true` and structured JSON schemas. |
| **Firebase AI Logic — Web Multi-Step Cloud Investigator** | [`src/ai/investigator/cloudInvestigator.ts`](src/ai/investigator/cloudInvestigator.ts) | Uses `firebase/ai` `startChat()` with 6 read-only `FunctionDeclarationsTool` declarations (`ONLY_IN_CLOUD` + limited-use App Check tokens) to investigate large sanitized logs and baseline diffs without uploading full raw files. |
| **Firebase AI Logic — Android (Kotlin + AICore Gemini Nano 4)** | [`android/app/src/main/java/dev/logan/assistant/ai/LoganAiEngine.kt`](android/app/src/main/java/dev/logan/assistant/ai/LoganAiEngine.kt) | Uses `com.google.firebase:firebase-ai` (`firebase-bom:35.2.0`) and `com.google.firebase:firebase-ai-ondevice:16.0.0-beta07` (`Firebase.ai(backend = GenerativeBackend.googleAI(), useLimitedUseAppCheckTokens = true)`, `OnDeviceConfig(mode = InferenceMode.ONLY_ON_DEVICE / PREFER_ON_DEVICE / ONLY_IN_CLOUD)`, `Tool.functionDeclarations`, and `response.inferenceSource`). |
| **Firebase App Check (Debug Tokens + Production Attestation)** | [`src/firebase/firebaseClient.ts`](src/firebase/firebaseClient.ts), [`android/app/src/debug/java/dev/logan/assistant/AppCheckInstaller.kt`](android/app/src/debug/java/dev/logan/assistant/AppCheckInstaller.kt), [`android/app/src/release/java/dev/logan/assistant/AppCheckInstaller.kt`](android/app/src/release/java/dev/logan/assistant/AppCheckInstaller.kt) | Enforces `ReCaptchaEnterpriseProvider` + `FIREBASE_APPCHECK_DEBUG_TOKEN` on Web, and `DebugAppCheckProviderFactory` (via `local.properties` `APP_CHECK_DEBUG_TOKEN`) / `PlayIntegrityAppCheckProviderFactory` on Android, paired with 5-minute limited-use App Check replay protection on all `firebase/ai` calls. |
| **Firebase Remote Config** | [`remote_config.json`](remote_config.json), [`src/firebase/firebaseClient.ts`](src/firebase/firebaseClient.ts), [`LoganAiEngine.kt`](android/app/src/main/java/dev/logan/assistant/ai/LoganAiEngine.kt) | Dynamically controls `ai_cloud_model_name`, `ai_temperature`, `ai_max_on_device_log_chars`, `ai_max_cloud_log_chars`, `ai_hybrid_mode_enabled` kill-switch, and `ai_prompt_guidance` without redeploying client code. |
| **Firebase Authentication & Cloud Firestore** | [`src/firebase/firebaseClient.ts`](src/firebase/firebaseClient.ts), [`firestore.rules`](firestore.rules) | Optional Anonymous Auth & Google Sign-In for opt-in cross-device sync of **strictly sanitized** reports (`/users/{uid}/analyses/{id}`). Client scrubbers and `firestore.rules` (`hasOnly` schema validation) block `originalLog`, redaction maps, and API keys from ever reaching Firestore. |
| **Firebase Hosting** | [`firebase.json`](firebase.json) | Configured SPA static hosting (`dist`) alongside declarative `firestore.rules` and `remote_config.json` deployment. |

---

## Summary of Features & Hackathon Implementation

Built from the ground up as a complete cross-platform Web (Chrome) + Android product:
- **1-Click Adversarial Live Demo:** Instant dashboard demo showing `logan` intercepting leaked `Cookie`, `x-api-key`, and Google OAuth `ya29.*` tokens while neutralizing an untrusted `User-Agent` prompt-injection attack.
- **Multi-Log Baseline Diffing:** Attach a pre-deploy or healthy baseline log on the input screen; `logan` sanitizes both captures locally and diffs new vs. resolved exceptions, error codes, and HTTP statuses.
- **Interactive Redaction Review:** Line-numbered preview with referential placeholders (`[REDACTED_PRIVATE_IP_001]`), highlight-any-text-to-mask, local-only inspection (`Restore locally` with automatic cloud re-masking), false-positive marking, and ReDoS-safe custom regex rules.
- **Grounded Post-Report Follow-Up Q&A:** Ask follow-up questions directly on any diagnosis report, backed by sanitized evidence search and clickable `ev_00X` citation chips.
- **Safe Sharing & AI Code Agent Fix Prompts:** Export sanitized summaries, bounded `.txt`/`.md` log excerpts, or a structured **AI Code Agent Remediation Brief** (including codebase file:line pointers and **Secret-Leak Prevention** logger-hardening code) ready for Google Antigravity, Claude Code, Cursor, or Codex—plus Android native Share Sheet intake (`ACTION_SEND` / `ACTION_VIEW`) and SQLCipher + Android Keystore encryption at rest.

---

## Quickstart for Judges & Evaluators

See **[docs/JUDGE_SETUP.md](docs/JUDGE_SETUP.md)** for complete step-by-step instructions across Web (Chrome) and Android.

### 1. Run Locally (Zero-Config Offline + Instant Demo)
```bash
npm install
npm run dev
```
Open `http://localhost:3000` and click **Try instant demo** (or **Investigate logs → Sample logs**). Local parsing, secret redaction, baseline diffing, and deterministic verification work immediately with zero credentials.

### 2. Provision & Connect Firebase AI Logic + App Check (Primary Evaluation Path)
```bash
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use <your-firebase-project-id>
npx -y firebase-tools@latest init ailogic
npx -y firebase-tools@latest deploy --only firestore:rules,remoteconfig,hosting
```
- **Web (Chrome):** Copy `.env.example` → `.env.local` (`VITE_FIREBASE_*` + `VITE_APPCHECK_DEBUG_TOKEN`) or paste your `firebaseConfig` + App Check debug token directly in **AI Setup → Option 2**. Enable Chrome 138+ Built-in AI flags (`#optimization-guide-on-device-model` and `#prompt-api-for-gemini-nano`) to test on-device **Gemini Nano** via `firebase/ai` (`ONLY_ON_DEVICE` and `PREFER_ON_DEVICE`).
- **Android (`dev.logan.assistant`):** Place `google-services.json` in `android/app/`, set `APP_CHECK_DEBUG_TOKEN=<your-debug-uuid>` in `android/local.properties` (see `android/local.properties.example`), and run:
  ```bash
  npm run cap:sync
  cd android && ./gradlew assembleDebug
  ```
  *(Note: `./gradlew assembleDebug` also builds cleanly without `google-services.json` for offline AICore / Gemma 3 / Option 3 testing.)*

---

## Verification Commands

```bash
npm run lint     # Strict TypeScript check (tsc --noEmit)
npm test         # 59 deterministic unit tests (redaction, ReDoS, logcat/Go/Rust/.NET parsers, tools, hybrid/cloud investigator, verifier, sharing)
npm run build    # Production Vite bundle
```

For Android native architecture details, see [docs/ANDROID_FIREBASE_AI_INTEGRATION.md](docs/ANDROID_FIREBASE_AI_INTEGRATION.md).

---

## License

Open source under the **[Apache License 2.0](LICENSE)**. Available free of charge.
