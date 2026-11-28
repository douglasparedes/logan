# logan — Privacy-First AI Log Debugger

**logan** (*Debug smarter. Leak less.*) is a local-first AI debugging assistant for developers built with **React**, **TypeScript**, **Capacitor (Android)**, **Gemini Nano** (via **ML Kit GenAI Prompt API** & **Firebase AI Logic**), **Google Gemma 3 1B** (optional non-AICore MediaPipe GPU fallback), **Firebase App Check**, and **SQLCipher / IndexedDB** persistence.

## Key Capabilities

- **100% Local-First & Non-Blocking**: Parse logs, fingerprint duplicate errors, redact exposed secrets, and run deterministic diagnostics offline with zero mandatory accounts, keys, or model downloads.
- **Line-Preserving Secret Redaction & Cloud Safety**: Detects JWTs, Bearer tokens, cloud API keys, database URLs, PEM private keys (preserving exact line numbers), emails, internal URLs, and custom regexes in a background Web Worker, with manual text masking and automatic cloud re-masking unless explicitly marked as a false positive.
- **Honest Tiered On-Device AI**:
  - **Android AICore (`On-device · Gemini Nano`)**: Direct zero-config execution via `com.google.mlkit:genai-prompt` plus hybrid `PREFER_ON_DEVICE` via `com.google.firebase:firebase-ai`.
  - **Android Non-AICore Fallback (`On-device · Gemma 3`)**: Separate optional `gemma-3-1b-it-int4` (~530 MB, GPU-accelerated) MediaPipe runtime — never conflated with Gemini Nano.
  - **Web (Chrome)**: Supports Chrome Built-in Gemini Nano (`firebase/ai`) and instant deterministic local rules everywhere.
- **Self-Hosted Offline Typography**: Bundles `Inter` and `JetBrains Mono` locally so the interface renders identically with zero external CDN requests.
- **Encrypted Local Persistence**: Uses `SQLCipher` + `Android Keystore` AES-256-GCM on Android and `IndexedDB` in browser preview, with optional opt-in sanitized Firestore sync protected by `firestore.rules`.

## Local Setup & Verification

1. Install dependencies:
   ```bash
   bun install
   ```
2. Run strict TypeScript checks and unit tests:
   ```bash
   bun run lint
   bun run test
   ```
3. Provision Firebase AI Logic (optional, for Hybrid/Cloud inference):
   ```bash
   npx -y firebase-tools@latest init ailogic
   npx -y firebase-tools@latest deploy --only firestore:rules,remoteconfig,auth
   ```
4. Start local development or build & sync Android:
   ```bash
   bun run dev
   bun run cap:sync
   ```

See [docs/ANDROID_FIREBASE_AI_INTEGRATION.md](docs/ANDROID_FIREBASE_AI_INTEGRATION.md) for complete Android AICore, Gemma 3 fallback, and App Check configuration details.
