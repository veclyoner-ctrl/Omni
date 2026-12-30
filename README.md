# Omni

Omni is an AI workspace with streaming chat, multilingual support (English, Roman Urdu, Urdu script, and more), natural cloud TTS voice, image generation/editing, an in-browser Video Studio, a 100-tool Omni Brain registry, and Cloudflare Pages + Express parity.

## Key Features
- **Omni Brain (`src/utils/omniBrain.ts`)**: **100** distinct, searchable tools across 19 categories. Selecting a tool activates it in the composer and routes its system context and credit cost through `/api/chat`, or opens the relevant workflow (`Video Studio`, `Images`, `TTS`, or `Smart Tools`).
- **Allowance Pools & 10-Hour Rolling Refill (`src/utils/allowances.ts`)**:
  - **Images / Posters**: `30/30` (generation + editing + posters combined)
  - **Video generation + editing/export**: `4/4` (Gemini Omni 1.2 Flash text-to-video plus browser editing/export; one shared video pool)
  - **Chat messages**: `200/200` (Brain text tools count as chat unless generating media)
  - Refills automatically to full every **10 hours** from the user's refill timestamp (not midnight). When exhausted, Omni shows **no limit/refusal text in chat** — only a small black ticking `HH:MM:SS` countdown pill above the message box that clears automatically upon refill.
- **AI Video Generation**: Direct chat requests such as `Create a video of...` open Video Studio with the prompt prefilled; the user confirms generation after seeing the provider billing note; supports 3–15-second MP4, 360p/720p, landscape/portrait, background job polling, and automatic allowance refunds on provider failure. Requires Gemini API Paid Tier 1.
- **Smart Intent Understanding**: Explicit negations and ordered explanation requests (e.g. `"Explain in order how to make a poster, do not make an image"`, `"Tartib se samjhao poster kaise banate hain, image nahi banao"`, `"sirf samjhao"`) always return structured text only and never trigger image/video generation.
- **Exact Intent + Advanced Master Prompt + Token Report (`src/utils/masterPrompt.ts`)**: Short English, Roman Urdu, or Urdu prompts are classified exactly as image, video, image-to-video conversion, image edit, written-prompt-only, or chat. The composer shows an easy "Omni understood" line before sending, expandable to the advanced master prompt (original request kept verbatim as source of truth, plus composition, style, lighting, aspect ratio, exact quoted text, video motion/camera/duration, continuity, and negative prompt). It reports estimated prompt tokens and master-prompt tokens (about 4 Latin characters/token, denser for Urdu); this is a pre-flight estimate, not a bill — the provider's exact count is its `usageMetadata` when returned, and Omni's user allowances remain 30 images, 4 videos, and 200 chat messages per 10 hours. Video generation uses Gemini Omni 1.2 Flash text-to-video as documented above. - **Fast Reply & Professional Ordered Markdown**: Instant optimistic status indicator with small emoji, local deterministic greetings/how-are-you/thanks/maker-identity answers, multi-model Gemini fallback chain, colored accessible headings/step badges in light and dark mode, persisted local timestamps (`h:mm AM/PM`), and one-tap immediate speaker playback preserving the existing cloud TTS voice with instant browser speech fallback.
- **Clean Install / Uninstall Control**: The PWA Install/Uninstall control lives inside the profile popover menu and **Settings → Account** — never floating over chat messages or the composer.
- **Media Creation & Editing**:
  - **Images**: `POST /api/image` (`functions/api/image.ts` + `server.ts`) and inline chat generation with `Retry` UX preserving prompts on temporary provider failures.
  - **Video Studio (`src/components/VideoStudio.tsx`)**: In-browser `<video>` + `<canvas>` + `MediaRecorder` editor (trim, background blur/solid/gradient/image, color filters, text overlay, WebM export).
  - **Voice / TTS**: `POST /api/tts` (`functions/api/tts.ts` + Express parity) and `POST /api/transcribe`.

## Local Development & Verification
```bash
npm install
npm run dev          # Express + Vite on port 3000
npm run lint         # TypeScript check (tsc --noEmit)
npm run build        # Production Vite build -> dist/
npx tsx --test src/utils/*.test.ts
```

## Supabase Status
- Omni uses one connected authoritative Supabase project for profile records and initial allowance provisioning. Credentials remain server-side and are never committed to Git.
- Google profile identity is keyed by the verified provider `sub`, not email. See [`SUPABASE.md`](./SUPABASE.md) and the identity-linking migration ([`supabase/migrations/20261227054056_omni_google_identity_linking.sql`](./supabase/migrations/20261227054056_omni_google_identity_linking.sql)).
- Authenticated chat and image generation now reserve quota on the server through Supabase's atomic `consume_omni_allowance` RPC. Failed provider requests are refunded through a service-role-only RPC, and the client reconciles server-returned balances instead of locally debiting authenticated requests.
- Guest chat and the in-browser Video Studio still use local-only allowance state; they are not authoritative server-side billing/security limits. Both Express and Cloudflare Pages provide the server-side `/api/chat` route; Cloudflare Pages also provides the dedicated image function.
- Authenticated workspace data (chats, projects, library, and settings) now syncs through the Supabase `omni_workspace_state` table from Express and Cloudflare Pages. Guest state remains local. See [`SUPABASE.md`](./SUPABASE.md) for exact runtime boundaries and required environment variables.

## Omni Rules Bundle
- All product, navigation, UI/UX, code parity, permission, security, and release standards live in [`docs/omni-rules/README.md`](./docs/omni-rules/README.md) (`v1.0.0`).

