# Omni

Omni is an AI workspace with streaming chat, multilingual support (English, Roman Urdu, Urdu script, and more), natural cloud TTS voice, image generation/editing, an in-browser Video Studio, a 100-tool Omni Brain registry, and Cloudflare Pages + Express parity.

## Plans (Settings > Plans)

- **Free (Rs 0, hamesha free, card nahi chahiye):** unlimited chat, images, posters aur video; roz **10 websites** banana (limit raat 12 baje reset); voice chat aur voice replies; photo 25 MB, file 10 MB, audio 8 MB tak upload; 120 saved chats, 100 library items, 50 memories. Koi achanak block nahi hota aur chats safe rehti hain — user ko koi pareshani nahi.
- **Omni Pro (paid plan, Rs 500/month):** free ki har cheez, unlimited websites, advanced models, lambi memory aur priority access. Payment Settings > Plans mein seedha **JazzCash** se hota hai (QR scan ya number copy, phir screenshot bhejein, Pro activate ho jayega). Pro lena lazmi nahi hai.

## Key Features
- **Omni Brain (`src/utils/omniBrain.ts`)**: **100** distinct, searchable tools across 19 categories. Selecting a tool activates it in the composer and routes its system context and credit cost through `/api/chat`, or opens the relevant workflow (`Video Studio`, `Images`, `TTS`, or `Smart Tools`).
- **Usage & refills**: The Supabase allowance schema is configured for `30` images/posters, `4` videos, and `200` chat messages per rolling 10 hours. The current client allowance helper reports these pools as **Unlimited**, so those database limits and the countdown are not currently enforced or shown in the app. Website builds have a separate daily quota that resets at local midnight.
- **AI Video Generation**: Direct chat requests such as `Create a video of...` open Video Studio with the prompt prefilled; the user confirms generation after seeing the provider billing note; supports 3–15-second MP4, 360p/720p, landscape/portrait, background job polling, and automatic allowance refunds on provider failure. Requires Gemini API Paid Tier 1.
- **Smart Intent Understanding**: Explicit negations and ordered explanation requests (e.g. `"Explain in order how to make a poster, do not make an image"`, `"Tartib se samjhao poster kaise banate hain, image nahi banao"`, `"sirf samjhao"`) always return structured text only and never trigger media or website building. Direct English, Roman Urdu, and Urdu-script website requests open the Website Builder from chat with the prompt and inferred category prefilled.
- **Exact Intent + Advanced Master Prompt + Token Report (`src/utils/masterPrompt.ts`)**: Short English, Roman Urdu, or Urdu prompts are classified exactly as image, video, image-to-video conversion, image edit, written-prompt-only, or chat. The composer shows an easy "Omni understood" line before sending, expandable to the advanced master prompt (original request kept verbatim as source of truth, plus composition, style, lighting, aspect ratio, exact quoted text, video motion/camera/duration, continuity, and negative prompt). It reports estimated prompt tokens and master-prompt tokens (about 4 Latin characters/token, denser for Urdu); this is a pre-flight estimate, not a bill — the provider's exact count is its `usageMetadata` when returned. The Supabase schema defines 30 images, 4 videos, and 200 chat messages per 10 hours, but those limits are not enforced by the current allowance helpers. Video generation uses Gemini Omni 1.2 Flash text-to-video as documented above. - **Fast Reply & Professional Ordered Markdown**: Instant optimistic status indicator with small emoji, local deterministic greetings/how-are-you/thanks/maker-identity answers, multi-model Gemini fallback chain, colored accessible headings/step badges in light and dark mode, persisted local timestamps (`h:mm AM/PM`) and local-time Library date/time, and one-tap speaker playback preserving the existing cloud TTS voice with browser speech fallback.
- **Clean Install / Uninstall Control**: The PWA Install/Uninstall control lives inside the profile popover menu and **Settings → Account** — never floating over chat messages or the composer.
- **Plans & Website Builder**: `Settings → Plans` presents Free before Pro. Omni Pro is Rs 500 per month (PKR) for local professional users in Pakistan, marked Payment opening soon with a waitlist; there is no purchase or checkout yet, no payment will be taken, and no personal payment account is published. When payment opens and payment is confirmed, the full Pro user limit will unlock immediately; starting limits are reasonable, not unlimited, and benefits will be increased over time. Website building is entered from chat intent, not a Websites navigation item. The builder offers One go and a guided, ordered Build in phases flow with phase descriptions and next actions.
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
- Supabase has an atomic `consume_omni_allowance` RPC and refund RPC, but current allowance helpers bypass those limits and report unlimited usage. The configured database limits are therefore not currently enforced or reconciled in the client.
- Guest chat and the in-browser Video Studio still use local-only allowance state; they are not authoritative server-side billing/security limits. Both Express and Cloudflare Pages provide the server-side `/api/chat` route; Cloudflare Pages also provides the dedicated image function.
- Authenticated workspace data (chats, projects, library, and settings) now syncs through the Supabase `omni_workspace_state` table from Express and Cloudflare Pages. Guest state remains local. See [`SUPABASE.md`](./SUPABASE.md) for exact runtime boundaries and required environment variables.

## Omni Rules Bundle
- All product, navigation, UI/UX, code parity, permission, security, and release standards live in [`docs/omni-rules/README.md`](./docs/omni-rules/README.md) (`v1.0.0`).

