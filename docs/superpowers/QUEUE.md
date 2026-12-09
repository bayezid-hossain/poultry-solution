# Presentation work queue (resume here)

Updated 2026-12-09. Never merge, deploy, release or touch the production DB without asking the user.

## In progress (agents started 2026-12-09)
1. **Review of AI tasks 1-4** (backend PR #129 `feat/presentation-ai` in feed-reminder-up; app commit 957f89f on `feat/presentation-ai`). Fix findings after it reports.
2. **AI tasks 5-6** (app UI: ai-client, AiSheet, AiReviewSheet, ✨ entry points). If not committed, re-dispatch from plan `docs/superpowers/plans/2026-12-09-presentation-ai-text-images.md`.

## Next, in order
3. **AI task 7:** deploy PR #129 to the demo server only (ask first), test on the Pixel, changelog, app PR. Production: backup then `scripts/ddl-ai-usage.js` (ask first).
4. **Import PowerPoint:** spec `docs/superpowers/specs/2026-12-09-presentation-pptx-import-design.md` → write plan → implement (needs expo-document-picker + new dev build).
5. **AI infographics** (sub-project 2): brainstorm → spec → plan → build.
6. **Voice to slide** (Whisper, sub-project 3).
7. **Photo to table** (Gemini Flash, sub-project 4; needs a Gemini key from the user).
8. **Phase 2:** animations, transitions, themes + theme picker, layout variants (spec `2026-12-08-presentation-builder-design.md`).
9. **Phase 3:** polish (deeper undo, more layouts, chart editing).
10. Follow-ups: per-organization logo; iOS landscape (`app.json` portrait-only).

## Open PRs
- poultry-solution #16 `feat/presentation-builder` (presentation feature, needs native build)
- new-hope #128 `fix/groq-models` (AI models fix)
- new-hope #129 `feat/presentation-ai` (AI router; prod needs `ai_usage` table)

## Environment notes
- Backend `.env` now uses the DEV database (prod line commented, 2026-12-09).
- Pixel over hotspot: `adb connect 10.121.48.182:5555` (after USB `adb tcpip 5555`); Metro: `EXPO_PUBLIC_API_MODE=preview npx expo start --dev-client`.
