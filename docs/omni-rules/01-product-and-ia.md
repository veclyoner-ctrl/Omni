# 01 — Product Principles & Information Architecture

## Core Principles
- [ ] **Honest capabilities only**: Never present an unconfigured integration, placeholder action, or simulated reply as working. Unconfigured OAuth plugins stay labeled `Coming soon` with `Connect` disabled.
- [ ] **Creator identity**: When asked who created/made Omni, reply clearly: *"Omni was created by M King."*
- [ ] **Guests stay useful**: Guests can chat, browse/enable built-in plugins (`Weather`, `News`, `Wikipedia`, `Translate`, `Google Maps`), enter Website Builder from a website-creation chat request, and view/search/manage their local `Library` without a forced sign-in wall.
- [ ] **Single source of truth**: Navigation order and composer order come from `src/utils/navigation.ts` — never re-order or hardcode duplicate menus elsewhere.

## Canonical Navigation Order (Desktop Sidebar, Mobile Drawer & Tab Order)
1. **New chat** (`new-chat`)
2. **Images** (`images`) — includes **Poster** as a template/preset (`?view=poster` aliases here)
3. **Library** (`library`) — always before Plugins
4. **Plugins** (`plugins`) — ordered `Connected → Works now → Coming soon`
5. **More** (`tools`) — Omni Brain / Smart Tools / Video Studio
6. **Projects** (`projects`)
7. **Recents** (`recents`) — deduplicated newest-first
8. **Account** (`account`, pinned at bottom) — **one entry only**:
   - Guest: `Sign in` (never `"Login"`)
   - Signed in: user profile (avatar, name, email) opening **Settings → Account** (where Logout lives, strictly once; never duplicated in sidebar or header menus)

Website Builder is not a navigation destination. Direct website-building requests from chat (English, Roman Urdu, or Urdu script) open the builder with the prompt prefilled. Old `?view=websites` links fall back to chat.

## Poster Rule
- [ ] Poster is a **mode/template inside Images** (`PRESETS` id `"poster"`, `3:4` aspect ratio), NOT a competing top-level navigation item.
- [ ] Deep links `?view=poster` or `?view=posters` redirect cleanly to Images with the Poster template preselected.

## Canonical Composer Order (Left → Right = Task Order & Keyboard Focus Order)
1. **`+` Attach / tools** (`attach-tools`) — Gallery, Camera, Files, Create or edit image, Smart Tools
2. **`Think` toggle** (`think-toggle`) — explicit reasoning **MODE** toggle (`aria-pressed`), clearly separate from model selection
3. **Model selector** (`model-selector`) — shows actual selected model name (`Omni 0.1`, `Omni 0.5`, `Omni 1.2`) persisted across reload
4. **Voice input** (`voice-input`) — microphone dictation
5. **Send / Stop / Voice call** (`send-or-call`)

### Think ↔ Model Consistency Rule
- [ ] `Omni 0.1` (`supportsThinking: false`): `Think` is **disabled** with visible tooltip/aria explanation. Switching to `Omni 0.1` while `Think` is active automatically turns `Think` off and notifies the user.
- [ ] `Omni 0.5` and `Omni 1.2` (`supportsThinking: true`): `Think` can be toggled freely and persists across reload.
- [ ] Desktop home, mobile home, and active chat composer MUST render identical enabled plugin chips and controls.
