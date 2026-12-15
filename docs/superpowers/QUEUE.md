# Presentation work queue (resume here)

Updated 2026-12-15. Never merge, deploy, release or touch the production DB without asking the user.

## Done
- 2026-12-15: RELEASED app v1.0.67 (tag v1.0.67, release.yml builds app-release.apk). Backend new-hope #133 merged to main (Beautify redesign + key sentence; no DB change). App PR #23: officers' feedback on v1.0.66, Beautify redesigns (list / paragraph / table + KPI / chart), easier colouring, sync this month or whole year, import sync off by default, imported charts linked to tables (drawn charts replaced when they agree with the table), new decks follow the standard deck (Nafi-Ul-Habib_Nov_2026.pptx), values inside bars on bar + target charts.
- 2026-12-14: RELEASED app v1.0.66. Backend #128–#132 live on production (prod DB backed up, ai_usage + ai_global_usage created).

## Next
- Check v1.0.67 on the Pixel with real decks (sync sheets, Beautify option chips, import notes for drawn charts) — none of the new sheets has been seen on a device yet.
- Small leftovers vs the standard deck: slide 8 table numbers without separators, slide 6 axis without separators, problems title year format ("JAN To DEC-26").
- Phase 3 polish (deeper undo, more layouts, chart editing).
- Per-organization logo; iOS landscape (app.json portrait-only).

## Environment notes
- Production backend: feed-newhope.vercel.app (other Vercel account; redeploys from new-hope main). Demo: bayezids-projects-3c192d74/new-hope, deployed by pushing to demo/presentation-ai and `vercel promote`.
- Backend `.env` uses the DEV database.
- Pixel: adb at %LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe (not on PATH); dev app launch: `adb reverse tcp:8081 tcp:8081`, then `am start -a android.intent.action.VIEW -d "poultrysolution://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081" com.poultrysolution`. Metro: `EXPO_PUBLIC_API_MODE=preview npx expo start --dev-client --port 8081`.
