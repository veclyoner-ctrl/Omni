# 02 — UI / UX & Design System Rules

## Layout & Visual Consistency
- [ ] Use Tailwind CSS utility classes only (no separate ad-hoc CSS files or inline style hacks).
- [ ] Keep light and dark themes readable with strong contrast (`text-zinc-900 dark:text-zinc-100`, subtle `border-zinc-200 dark:border-zinc-800` surfaces).
- [ ] Avoid floating widgets overlapping chat messages or the composer (e.g., Install Omni lives in the sidebar footer and Settings → Account).
- [ ] Keep plugin cards/rows clean and scannable with zero duplicate entries.
- [ ] Empty home stays minimal: centered heading + Ask Omni composer (plus active plugin chips if enabled).

## Required Feature States
Every interactive view/workflow MUST handle:
- [ ] **Empty state**: explain clearly how items appear (e.g., Library explains chats, images/posters, and chat-built websites are saved automatically).
- [ ] **Loading state**: honest progress text (`Searching...`, `Thinking...`, `Creating image...`, `Writing your reply...`) without regressing backwards.
- [ ] **Error state**: specific, friendly, actionable message with `Retry` where safe; never leak stack traces, env var names, or raw upstream payloads.
- [ ] **Offline / disconnected state**: degrade gracefully (e.g., local Library remains usable; cloud sync failures never log the user out).

## Accessibility & Keyboard Navigation
- [ ] Keyboard `Tab` order MUST match visual order (left→right in composer toolbar, top→bottom in sidebar).
- [ ] Every icon-only button requires a clear, accurate `aria-label` matching its tooltip and action.
- [ ] Toggle controls (like `Think` and plugin chips) expose `aria-pressed`.
- [ ] Disabled controls (like `Think` on `Omni 0.1` or `Coming soon` plugins) use `disabled` + `title` / explanation so state is unambiguous.

## Mobile & Responsive Rules
- [ ] Primary composer controls stay comfortably tappable (`w-9 h-9` / `h-9` min) on `360px+` screens without overflowing horizontally.
- [ ] The composer textarea sits cleanly full-width above the control bar so typing works smoothly on small viewports.
- [ ] Sidebar collapses cleanly into a slide-over drawer with backdrop close on mobile.
