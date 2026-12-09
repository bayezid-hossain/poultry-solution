# Presentation Builder: AI Text and Images (Sub-project 1)

**Date:** 2026-12-09
**Status:** Approved in brainstorming, awaiting spec review
**Repos:** mobile app `poultry-solution` (branch `feat/presentation-builder`), backend `feed-reminder-up`
**Related:** `2026-12-08-presentation-builder-design.md` (the builder itself)

## Goal

Officers get AI help while building their monthly deck: insights written from the deck's own numbers, drafts of the narrative slides, rewrites of any text, and generated pictures for photo cards. AI never changes a slide without the officer accepting it.

Out of scope here (later sub-projects, in order): **2. AI infographics** (text AI picks a layout and fills it; app draws it natively; optional generated background), **3. Voice to slide** (Whisper), **4. Photo to table** (Gemini Flash vision).

## Decisions

| Topic | Decision |
|---|---|
| Text AI | Groq, models in order `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b` (the ones the key can use today) |
| Images | Cloudflare Workers AI, `@cf/black-forest-labs/flux-1-schnell`, 4 steps |
| Architecture | Approach A: the phone sends the slide's own numbers and text to backend procedures; keys stay on the server |
| Languages | English by default, Bangla on request (switch in every AI sheet) |
| Daily limits | Per officer: 20 text uses, 5 images (backend settings `AI_TEXT_DAILY`, `AI_IMAGE_DAILY`) |
| Organization name | Never hardcoded: the backend takes it from the officer's membership; the app uses `membership.orgName` |
| Review | Every result is a preview (Accept / Discard, or checkboxes for many changes); applying is one undo step |

## What the officer sees

### Three levels

**A. Selected element** (✨ AI in the element toolbar)

| Selected | Actions |
|---|---|
| Text box | Shorter, Professional, Fix grammar, Translate, "Rewrite as…" (own instruction). In the text editor with words selected, it acts on those words only. |
| Table | Fix spelling and capitalisation, make names consistent, translate headers, fill an empty column from the other columns where possible |
| Chart | Write insights for this chart; suggest a clearer title |
| Photo card or image | Generate image from a short description, styles: photo, illustration, flat icon. The image lands in the card (cover-cropped) and behaves like any photo. |

**B. Current slide** (✨ AI in the editor's right-hand action rail): Write insights (data slides), Draft this slide (Targets, Work Plan, Problems by month, Problems & Solution), Improve all text on this slide, Generate a background or illustration.

**C. Whole deck** (✨ AI button in the slide list, next to Present and Export): Insights for all data slides; Draft all narrative slides. One request each.

Every AI sheet shows "N of 20 left today" (and images "N of 5"), and the English / বাংলা switch.

### Insights placement

- **Chart + table slides:** the chart narrows to about two thirds of the width; a "Key insights" panel (light fill, 2-3 bullets) takes the right third. The linked table below is unchanged.
- **Table-only data slides:** a slim insights strip under the table, moved up/table shortened only if needed to stay inside 1280x720.
- Re-running insights replaces only that panel (marked `aiRole: "insights"`), never the officer's own text boxes.

### Errors

"AI needs internet", "You've used today's 20 AI uses" (or 5 images), "AI is busy, try again later" (Groq or Cloudflare limit, timeout). The deck always works without AI. A failed call refunds the use.

## Backend (feed-reminder-up)

### Router `ai.presentation` (Pro procedures, like the existing AI routes)

| Procedure | Input | Output |
|---|---|---|
| `quota` (query) | none | `{ text: { used, limit }, image: { used, limit } }` |
| `insights` | `lang`, `slides: { slideId, title, kind: "chart" \| "table", categories?, series?: { name, values }[], rows?: string[][] (max 30) }[]` (max 20 slides) | `{ slides: { slideId, bullets: { text, numbers: string[] }[] }[] }` |
| `draft` | `lang`, `facts` (compact deck numbers: DOC vs target by month, FCR, mortality, prices), `slides: { slideId, kind: "targets" \| "workPlan" \| "problemsByMonth" \| "problemsSolution", text?, rows? }[]` | `{ slides: { slideId, text? , rows? }[] }` |
| `rewrite` | `lang`, `mode: "shorter" \| "professional" \| "grammar" \| "translate" \| "custom"`, `instruction?`, `text?` or `rows?` | `{ text? , rows? }` |
| `generateImage` | `prompt` (max 300 chars), `style: "photo" \| "illustration" \| "icon"`, `shape: "slide" \| "card"` | `{ jpegBase64 }` (about 150 KB) |

All inputs are validated with zod (length caps on every string and array).

### Shared helpers

- `callGroqJSON(messages, schema)`: tries the three models in order, `response_format: json_object`, validates with the zod schema, retries once on malformed output, 30 s timeout.
- The existing `callAiWithFallback` model list in `trpc/routers/ai.ts` (all four models retired, so the current AI features fail) is changed to the same three models. Separate small commit.
- `callFlux(prompt, size)`: Cloudflare REST `POST /accounts/{CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-1-schnell` with `Authorization: Bearer {CLOUDFLARE_AI_TOKEN}`, body `{ prompt, steps: 4 }`, returns `result.image` (base64 JPEG).

### Organization name

`ctx` gives the officer's membership; the procedures load the organization's name and pass it to the system prompt. Nothing in prompts or templates names a specific company.

### Quota

Table `ai_usage (user_id, day date, kind text, count int, primary key (user_id, day, kind))`, day in Asia/Dhaka.

- Before calling the AI: `insert ... on conflict do update set count = count + 1 where ai_usage.count < limit returning count` (atomic; no row returned = limit reached).
- On failure: decrement (refund).
- Migration: backup first (`node scripts/db-backup.js`), then DDL on dev, then prod (same procedure as earlier schema changes).

### Privacy

The phone sends titles, numbers and slide text only. Columns whose header looks like a phone number column (Mobile, Phone, ফোন) are removed in `ai-facts` before sending, and the backend also strips digit runs of 10+ digits from table cells.

## Prompts and quality

- **System prompt:** "You write slides for a poultry contract-farming officer of {orgName} in Bangladesh, for the monthly review." Rules: use only the numbers provided; never invent a number; say "data missing" briefly when needed; bullets of about 12 words, 2-3 per slide; keep units (Pcs, Ton, BDT, %); answer in the chosen language; keep product and company names (CP, ACI, DOC, FCR) as written.
- **Number check:** each insight bullet returns the numbers it used; the backend drops any bullet containing a number not present in that slide's input (after normalising 1,234 / 1234 / 12.5%).
- **Drafts:** Targets and Work Plan start from the officer's lines and adjust to the data (e.g. FCR 1.62 → "Achieve FCR under 1.55"); Problems by month fills only empty months; Problems & Solution keeps existing rows and adds suggestions.
- **Rewrites:** numbers and names unchanged; per-word formatting kept where words survive (map via the rich-text helpers).
- **Images:** prompt suffix "no text, no letters, no watermark, clean, professional, poultry farm, Bangladesh" + style + shape (slide 16:9 1280x720, card from the card's aspect).

## Template fix (organization name)

`lib/presentation/templates.ts` currently hardcodes the company:

- `DEPARTMENT` "CBF Department, New Hope Farms BD Ltd" → `"CBF Department, {orgName}"` (orgName from `membership.orgName`, passed into `buildDeck`; falls back to "CBF Department").
- `POLICY_COMPANIES` "New Hope" row → the first row is the officer's own organization (`orgName`), filled from their price policy; the competitor names stay as the editable default list.

The theme name and logo stay as they are (a per-organization logo is a separate feature).

## App (poultry-solution)

| Unit | Responsibility |
|---|---|
| `lib/presentation/ai-facts.ts` (pure) | Deck → compact facts and slide payloads for `insights` / `draft`; strips phone columns; caps rows |
| `lib/presentation/ai-apply.ts` (pure) | Apply results: insights panel geometry (narrow chart, add/replace `aiRole: "insights"` text box), draft text and rows, generated image into a card |
| `lib/presentation/ai-client.ts` | Thin wrappers over the tRPC procedures, maps errors to the three messages |
| `components/presentation/AiSheet.tsx` | The per-level action sheet (quota, language switch, actions) |
| `components/presentation/AiReviewSheet.tsx` | Preview cards with checkboxes and inline editing; Apply / Discard |
| Editor, sorter, toolbar, text editor | ✨ entry points for the three levels |

Generated images are saved into the shared photos folder like picked photos (unique names), so cropping, export and cleanup work unchanged.

## Testing

- **Backend** (tsx + node:assert, Groq and Cloudflare faked): JSON validation and retry, model fallback order, quota count / refund / day boundary, number check drops invented numbers, phone-number stripping, org name in the prompt.
- **App:** `ai-facts` (right slides and numbers, phones stripped), `ai-apply` (panel inside the slide, re-run replaces only the panel, drafts keep rows and formatting), PowerPoint check still passes with an insights panel.
- **Live smoke test** on the dev server with the real keys: one insights call, one rewrite, one image.
- **On the Pixel:** each level, Undo after Apply, error messages with the network off and with the limit reached.
