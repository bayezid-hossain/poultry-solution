# Presentation work queue (resume here)

Updated 2026-12-09. Never merge, deploy, release or touch the production DB without asking the user.

## Done
- 2026-12-14: RELEASED app v1.0.66 (GitHub release, app-release.apk). Backend #128–#132 merged and live on production (prod DB backed up, ai_usage + ai_global_usage created). Presentations (all phases so far), AI (insights/drafts/rewrites/images/beautify/infographics/voice/photo-to-table/convert), import, merged cells, auto-fill extras, target carry-forward.
- AI sub-project 1 (text + images): app PR #17 (stacked on #16), backend PR new-hope#129 (+ #128). Deployed to the DEMO project only from branch demo/presentation-ai (= #129 + #128). Tested on the Pixel 2026-12-09.

## Next, in order
- **After phase 2 (app, same branch chain):** voice-to-slide + infographics app side (backend in progress), and "Convert to table" on picture elements (AI menu → reuse ai.presentation.tableFromPhoto with the local image → review → replace the picture with a table at the same rect, continuation slides, one undo; import review notes slides with pictures).
3. **Before releasing AI to production (ask first):** backup prod DB, create `ai_usage` table (`scripts/ddl-ai-usage.js`), add GROQ/CLOUDFLARE env vars to the production Vercel project (other account), merge #128/#129.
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
