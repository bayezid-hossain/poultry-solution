# Presentation AI: Text and Images (Sub-project 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Officers get AI insights, narrative drafts, rewrites and generated images in the presentation builder, at element, slide and deck level, always as a preview they accept.

**Architecture:** Backend (`feed-reminder-up`, Next.js + tRPC + Drizzle) gets pure AI helpers in `lib/ai/` and a `ai.presentation` router; Groq for text, Cloudflare FLUX for images, a Postgres `ai_usage` table for per-officer daily caps. The app (`poultry-solution`) gets pure `ai-facts` / `ai-apply` modules, a thin client, two sheets, and ✨ entry points.

**Tech Stack:** groq-sdk 0.37, Cloudflare Workers AI REST, zod, Drizzle (Neon Postgres), tRPC v11, Expo SDK 54 / RN 0.81, existing presentation model (`lib/presentation/*`). Tests: `tsx` + `node:assert` scripts.

**Spec:** `docs/superpowers/specs/2026-12-09-presentation-ai-text-images-design.md`

## Branches

- Backend: `feat/presentation-ai` from `main` in `C:\Users\amiba\Projects\feed-reminder-up` (the Groq model fix is in PR #128; this plan's helper has its own model list, so it does not depend on that PR).
- App: `feat/presentation-ai` from `feat/presentation-builder` (PR #16) in `C:\Users\amiba\Projects\poultry-solution`.

## File structure

Backend (`feed-reminder-up`):

| File | Responsibility |
|---|---|
| `lib/ai/groq-json.ts` | `callGroqJSON(messages, schema, opts)`: model fallback, JSON mode, zod validation, one retry, timeout. Client injectable for tests. |
| `lib/ai/flux.ts` | `generateFluxImage(prompt, size)`: Cloudflare REST call, returns base64 JPEG. `fetch` injectable. |
| `lib/ai/quota.ts` | `takeUse(db, userId, kind, limit)` / `refundUse(...)`, Asia/Dhaka day |
| `lib/ai/redact.ts` | Strip phone-number columns and 10+ digit runs from table payloads |
| `lib/ai/number-check.ts` | Keep only insight bullets whose numbers appear in the input |
| `lib/ai/presentation-prompts.ts` | System prompt (with org name) and per-action message builders |
| `trpc/routers/ai-presentation.ts` | `quota`, `insights`, `draft`, `rewrite`, `generateImage` procedures |
| `trpc/routers/ai.ts` | mount `presentation: aiPresentationRouter` |
| `db/schema.ts` | `aiUsage` table |
| `scripts/ddl-ai-usage.js` | idempotent DDL (dev + prod, after backup) |
| `scripts/verify-ai-presentation.ts` | tests for the pure helpers (fakes for Groq/Cloudflare/db) |

App (`poultry-solution`):

| File | Responsibility |
|---|---|
| `lib/presentation/ai-facts.ts` | Deck/slide → request payloads (insights slides, draft facts, rewrite text) |
| `lib/presentation/ai-apply.ts` | Apply results: insights panel, draft text/rows, image into a card |
| `lib/presentation/ai-client.ts` | tRPC wrappers + error → message mapping |
| `components/presentation/AiSheet.tsx` | Actions for a level, quota line, language switch, image prompt input |
| `components/presentation/AiReviewSheet.tsx` | Preview cards (checkbox + editable text), Apply / Discard |
| `scripts/verify-presentation-ai.ts` | tests for ai-facts / ai-apply |
| entry points | `edit.tsx` (rail ✨, slide level), `ElementToolbar.tsx` (element ✨), `EditModals.tsx` (text editor AI), `[deckId]/index.tsx` (deck ✨) |

---

### Task 1: Backend branch, env, AI usage table

**Files:** `db/schema.ts`, `scripts/ddl-ai-usage.js`, `.env.example`

- [ ] **Step 1:** `cd C:\Users\amiba\Projects\feed-reminder-up && git switch main && git pull --ff-only && git switch -c feat/presentation-ai`
- [ ] **Step 2:** Add to `db/schema.ts` (next to other tables; import `date`, `integer`, `primaryKey`, `text`, `pgTable` as already used in the file):

```ts
export const aiUsage = pgTable("ai_usage", {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    day: date("day").notNull(),                 // Asia/Dhaka calendar day
    kind: text("kind").notNull(),               // "text" | "image"
    count: integer("count").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.day, t.kind] })]);
```

- [ ] **Step 3:** `scripts/ddl-ai-usage.js` (same style as other DDL scripts: `@neondatabase/serverless` Pool from `DATABASE_URL`, idempotent):

```js
const { Pool } = require("@neondatabase/serverless");
(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await pool.query(`CREATE TABLE IF NOT EXISTS ai_usage (
        user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
        day date NOT NULL,
        kind text NOT NULL,
        count integer NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, day, kind)
    )`);
    const r = await pool.query(`SELECT count(*)::int n FROM information_schema.tables WHERE table_name='ai_usage'`);
    console.log("ai_usage present:", r.rows[0].n === 1);
    await pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
```

- [ ] **Step 4:** Add to `.env.example`: `CLOUDFLARE_ACCOUNT_ID=`, `CLOUDFLARE_AI_TOKEN=`, `AI_TEXT_DAILY=20`, `AI_IMAGE_DAILY=5`. Check `.env` has `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` (print only whether they are set, never the values). If missing, stop and ask the user.
- [ ] **Step 5:** Run the DDL on the **dev** database only (`DATABASE_URL` from `.env` must not be the production host `ep-dark-shape`; refuse otherwise): `node scripts/ddl-ai-usage.js` → `ai_usage present: true`. Production DDL is a separate, user-approved step after a backup (`node scripts/db-backup.js`).
- [ ] **Step 6:** Commit `db/schema.ts scripts/ddl-ai-usage.js .env.example`: `feat(ai): ai_usage table for daily AI limits`.

### Task 2: Pure helpers with tests (backend)

**Files:** `lib/ai/{groq-json,flux,quota,redact,number-check,presentation-prompts}.ts`, `scripts/verify-ai-presentation.ts`

- [ ] **Step 1: Write the failing tests** in `scripts/verify-ai-presentation.ts`:

```ts
import assert from "node:assert/strict";
import { z } from "zod";
import { callGroqJSON } from "../lib/ai/groq-json";
import { generateFluxImage } from "../lib/ai/flux";
import { dhakaDay } from "../lib/ai/quota";
import { redactRows } from "../lib/ai/redact";
import { keepGroundedBullets } from "../lib/ai/number-check";
import { systemPrompt, imagePrompt } from "../lib/ai/presentation-prompts";

(async () => {
    // groq-json: falls back to the next model on error, retries once on invalid JSON
    const calls: string[] = [];
    const fake = (replies: Record<string, (string | Error)[]>) => ({
        chat: { completions: { create: async ({ model }: any) => {
            calls.push(model);
            const r = replies[model].shift()!;
            if (r instanceof Error) throw r;
            return { choices: [{ message: { content: r } }], usage: { total_tokens: 10 } };
        } } },
    });
    const schema = z.object({ ok: z.boolean() });
    const out = await callGroqJSON(fake({ "openai/gpt-oss-120b": [new Error("429")], "qwen/qwen3.8-27b": ["not json", '{"ok":true}'] }) as any, [], schema);
    assert.deepEqual(out, { ok: true });
    assert.deepEqual(calls, ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "qwen/qwen3.8-27b"]);
    await assert.rejects(callGroqJSON(fake({ "openai/gpt-oss-120b": [new Error("x")], "qwen/qwen3.8-27b": [new Error("x")], "openai/gpt-oss-20b": [new Error("x")] }) as any, [], schema), /AI_BUSY/);

    // flux: posts to the right URL with the token, returns base64
    let seen: any = null;
    const img = await generateFluxImage("a farm", { accountId: "acc", token: "tok", fetch: (async (url: string, init: any) => { seen = { url, init }; return { ok: true, json: async () => ({ success: true, result: { image: "QUJD" } }) }; }) as any });
    assert.equal(img, "QUJD");
    assert.equal(seen.url, "https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/black-forest-labs/flux-1-schnell");
    assert.equal(seen.init.headers.Authorization, "Bearer tok");
    assert.equal(JSON.parse(seen.init.body).steps, 4);

    // quota day is the Asia/Dhaka date
    assert.equal(dhakaDay(new Date("2026-12-08T19:30:00Z")), "2026-12-09");
    assert.equal(dhakaDay(new Date("2026-12-08T17:59:00Z")), "2026-12-08");

    // redact: phone columns removed, long digit runs masked
    assert.deepEqual(redactRows([["Name", "Mobile", "Qty"], ["Karim", "01712345678", "4000"], ["Note 8801712385996", "x", "1"]]),
        [["Name", "Qty"], ["Karim", "4000"], ["Note [number]", "1"]]);

    // number check: a bullet with a number not in the input is dropped
    const kept = keepGroundedBullets([{ text: "DOC 49,540 vs 40000 target (124%)", numbers: ["49540", "40000", "124%"] }, { text: "FCR 1.21", numbers: ["1.21"] }],
        { numbers: ["49540", "40000", "124", "1.46"] });
    assert.equal(kept.length, 1);

    // prompts: org name used, never hardcoded
    assert.match(systemPrompt("Acme Feeds", "en"), /Acme Feeds/);
    assert.doesNotMatch(systemPrompt("Acme Feeds", "en"), /New Hope/);
    assert.match(systemPrompt("Acme Feeds", "bn"), /Bangla|বাংলা/);
    assert.match(imagePrompt("broiler shed", "photo", "card"), /no text/);
    console.log("ai presentation helpers: all assertions passed");
})().catch((e) => { console.error(e); process.exit(1); });
```

- [ ] **Step 2:** `npx tsx scripts/verify-ai-presentation.ts` → fails (modules missing).
- [ ] **Step 3: Implement.**

`lib/ai/groq-json.ts`:

```ts
import type Groq from "groq-sdk";
import type { z } from "zod";

export const TEXT_MODELS = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"];
type Msg = { role: "system" | "user" | "assistant"; content: string };

export async function callGroqJSON<T>(groq: Pick<Groq, "chat">, messages: Msg[], schema: z.ZodType<T>, opts: { maxTokens?: number; timeoutMs?: number } = {}): Promise<T> {
    let last: unknown = null;
    for (const model of TEXT_MODELS) {
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const completion = await Promise.race([
                    groq.chat.completions.create({ model, messages, temperature: 0.3, max_tokens: opts.maxTokens ?? 4096, response_format: { type: "json_object" } } as any),
                    new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), opts.timeoutMs ?? 30000)),
                ]) as any;
                const text = completion.choices?.[0]?.message?.content ?? "";
                let parsed: unknown;
                try { parsed = JSON.parse(text); } catch { last = new Error("invalid JSON"); continue; }   // retry same model once
                const r = schema.safeParse(parsed);
                if (r.success) return r.data;
                last = r.error;                                                                            // retry same model once
            } catch (e) { last = e; break; }                                                               // API error: next model
        }
    }
    console.warn("[ai] all models failed", (last as any)?.message ?? last);
    throw new Error("AI_BUSY");
}
```

`lib/ai/flux.ts`:

```ts
export async function generateFluxImage(prompt: string, o: { accountId: string; token: string; fetch?: typeof fetch; steps?: number }): Promise<string> {
    const f = o.fetch ?? fetch;
    const res: any = await f(`https://api.cloudflare.com/client/v4/accounts/${o.accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
        method: "POST",
        headers: { Authorization: `Bearer ${o.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, steps: o.steps ?? 4 }),
    });
    const j = await res.json().catch(() => null);
    if (!res.ok || !j?.success || !j?.result?.image) throw new Error("AI_BUSY");
    return j.result.image as string;
}
```

`lib/ai/quota.ts`:

```ts
import { sql } from "drizzle-orm";

export const dhakaDay = (d = new Date()) => new Date(d.getTime() + 6 * 3600e3).toISOString().slice(0, 10);

// Returns true when a use was taken (count < limit), atomically.
export async function takeUse(db: any, userId: string, kind: "text" | "image", limit: number): Promise<boolean> {
    const day = dhakaDay();
    const r = await db.execute(sql`
        INSERT INTO ai_usage (user_id, day, kind, count) VALUES (${userId}, ${day}, ${kind}, 1)
        ON CONFLICT (user_id, day, kind) DO UPDATE SET count = ai_usage.count + 1 WHERE ai_usage.count < ${limit}
        RETURNING count`);
    return (r.rows ?? r).length > 0;
}

export async function refundUse(db: any, userId: string, kind: "text" | "image") {
    await db.execute(sql`UPDATE ai_usage SET count = GREATEST(count - 1, 0) WHERE user_id = ${userId} AND day = ${dhakaDay()} AND kind = ${kind}`);
}

export async function usage(db: any, userId: string) {
    const r = await db.execute(sql`SELECT kind, count FROM ai_usage WHERE user_id = ${userId} AND day = ${dhakaDay()}`);
    const rows: { kind: string; count: number }[] = r.rows ?? r;
    const of = (k: string) => rows.find((x) => x.kind === k)?.count ?? 0;
    return { text: of("text"), image: of("image") };
}
```

`lib/ai/redact.ts`:

```ts
const PHONE_HEAD = /mobile|phone|contact|ফোন|মোবাইল/i;
export function redactRows(rows: string[][]): string[][] {
    if (!rows.length) return rows;
    const drop = new Set(rows[0].map((h, i) => (PHONE_HEAD.test(h) ? i : -1)).filter((i) => i >= 0));
    return rows.map((r) => r.filter((_, i) => !drop.has(i)).map((c) => c.replace(/\+?\d[\d\s-]{9,}\d/g, "[number]")));
}
export const redactText = (s: string) => s.replace(/\+?\d[\d\s-]{9,}\d/g, "[number]");
```

`lib/ai/number-check.ts`:

```ts
const norm = (s: string) => s.replace(/[,\s%৳]|BDT|Pcs|Ton/gi, "").replace(/^0+(?=\d)/, "");
// Keeps bullets whose every number (as listed by the model and found in the text) occurs in the input numbers.
export function keepGroundedBullets(bullets: { text: string; numbers?: string[] }[], input: { numbers: string[] }) {
    const known = new Set(input.numbers.map(norm));
    return bullets.filter((b) => {
        const found = [...(b.text.match(/\d[\d,]*(\.\d+)?%?/g) ?? []), ...(b.numbers ?? [])];
        return found.every((n) => known.has(norm(n)) || isDerivable(norm(n), known));
    });
}
// Allows a percentage or difference computed from two known numbers (e.g. 124% from 49540 / 40000).
function isDerivable(n: string, known: Set<string>): boolean {
    const v = Number(n);
    if (!Number.isFinite(v)) return false;
    const nums = [...known].map(Number).filter(Number.isFinite);
    for (const a of nums) for (const b of nums) {
        if (b && Math.abs((a / b) * 100 - v) < 1) return true;
        if (Math.abs(a - b - v) < 0.011) return true;
    }
    return false;
}
```

Note for the implementer: the test expects `"124%"` kept (derivable from 49540/40000 ≈ 123.85 → |123.85-124| < 1) and `"1.21"` dropped. Collect `input.numbers` server-side from the request (every numeric cell/value).

`lib/ai/presentation-prompts.ts`:

```ts
export type Lang = "en" | "bn";
export function systemPrompt(orgName: string, lang: Lang): string {
    return [
        `You write slides for a poultry contract-farming officer of ${orgName || "the company"} in Bangladesh, for the monthly review.`,
        "Use only the numbers given. Never invent a number. If data is missing, say so in a few words.",
        "Bullets: about 12 words, 2-3 per slide. Keep units (Pcs, Ton, BDT, %). Keep names like CP, ACI, DOC, FCR as written.",
        lang === "bn" ? "Write in Bangla (বাংলা), keeping numbers and the names above in English." : "Write in English.",
        "Reply with JSON only, exactly in the requested shape.",
    ].join("\n");
}
const STYLE = { photo: "realistic photo", illustration: "clean flat illustration", icon: "simple flat icon, plain background" } as const;
export function imagePrompt(desc: string, style: keyof typeof STYLE, shape: "slide" | "card"): string {
    return `${desc}. ${STYLE[style]}, poultry farm, Bangladesh, clean, professional, ${shape === "slide" ? "wide 16:9 composition" : "centered subject"}, no text, no letters, no watermark.`;
}
export const insightsUser = (slides: unknown) => `For each slide write 2-3 insight bullets. Shape: {"slides":[{"slideId":string,"bullets":[{"text":string,"numbers":string[]}]}]}. Slides: ${JSON.stringify(slides)}`;
export const draftUser = (facts: unknown, slides: unknown) => `Draft these slides from the facts. Keep the officer's existing lines and rows, improve them, add what is missing. Shape: {"slides":[{"slideId":string,"text"?:string,"rows"?:string[][]}]}. Facts: ${JSON.stringify(facts)}. Slides: ${JSON.stringify(slides)}`;
export const rewriteUser = (mode: string, instruction: string | undefined, payload: unknown) => `Rewrite (${mode}${instruction ? `: ${instruction}` : ""}). Keep every number and name unchanged. Shape: {"text"?:string,"rows"?:string[][]}. Input: ${JSON.stringify(payload)}`;
```

- [ ] **Step 4:** `npx tsx scripts/verify-ai-presentation.ts` → `ai presentation helpers: all assertions passed`. Fix implementation (not tests) until it passes.
- [ ] **Step 5:** Commit: `feat(ai): groq JSON, flux, quota, redaction and grounding helpers`.

### Task 3: `ai.presentation` router

**Files:** `trpc/routers/ai-presentation.ts`, `trpc/routers/ai.ts`

- [ ] **Step 1:** Create the router. Org name: `ctx.db.query.member.findFirst({ where: eq(member.userId, ctx.user.id), with: { organization: true } })` → `membership?.organization.name ?? ""`. Limits: `Number(process.env.AI_TEXT_DAILY ?? 20)`, `Number(process.env.AI_IMAGE_DAILY ?? 5)`. Pattern for every mutation:

```ts
const withUse = async <T>(ctx: any, kind: "text" | "image", fn: () => Promise<T>): Promise<T> => {
    const limit = kind === "text" ? TEXT_LIMIT : IMAGE_LIMIT;
    if (!(await takeUse(ctx.db, ctx.user.id, kind, limit))) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "AI_LIMIT" });
    try { return await fn(); }
    catch (e) { await refundUse(ctx.db, ctx.user.id, kind); throw new TRPCError({ code: "SERVICE_UNAVAILABLE" as any, message: "AI_BUSY" }); }
};
```

(If `SERVICE_UNAVAILABLE` isn't a valid tRPC code in this version, use `INTERNAL_SERVER_ERROR` with message `AI_BUSY`.)

Inputs (zod, with caps): `lang: z.enum(["en","bn"])`; insights `slides: z.array(z.object({ slideId: z.string().max(40), title: z.string().max(200), kind: z.enum(["chart","table"]), categories: z.array(z.string().max(40)).max(40).optional(), series: z.array(z.object({ name: z.string().max(60), values: z.array(z.number().nullable()).max(40) })).max(8).optional(), rows: z.array(z.array(z.string().max(120)).max(12)).max(31).optional() })).max(20)`; draft `facts: z.record(z.string(), z.any())` (stringify length ≤ 8000 checked), `slides: z.array(z.object({ slideId, kind: z.enum(["targets","workPlan","problemsByMonth","problemsSolution"]), text: z.string().max(3000).optional(), rows: z.array(z.array(z.string().max(300)).max(4)).max(30).optional() })).max(6)`; rewrite `mode: z.enum(["shorter","professional","grammar","translate","custom"]), instruction: z.string().max(200).optional(), text: z.string().max(3000).optional(), rows: z.array(z.array(z.string().max(200)).max(12)).max(31).optional()`; generateImage `prompt: z.string().min(3).max(300), style: z.enum(["photo","illustration","icon"]), shape: z.enum(["slide","card"])`.

Procedures: `quota` (query) returns `{ text: { used, limit }, image: { used, limit } }`; `insights` redacts `rows`, collects all numbers from categories/values/rows into `input.numbers`, calls `callGroqJSON` with `systemPrompt` + `insightsUser`, then applies `keepGroundedBullets` per slide (max 3 bullets); `draft`, `rewrite` similar (redact text/rows); `generateImage` uses `generateFluxImage(imagePrompt(...))` with env keys, returns `{ jpegBase64 }`.

- [ ] **Step 2:** In `trpc/routers/ai.ts` import and mount: `presentation: aiPresentationRouter,` inside `createTRPCRouter({ ... })`.
- [ ] **Step 3:** `npx tsc --noEmit -p . 2>&1 | grep -E "lib/ai|ai-presentation"` → no errors in new files.
- [ ] **Step 4: Live smoke test** (dev server via `npm run dev` or a tsx script calling the helpers directly with the real `.env` keys): one `callGroqJSON` insights call on a 2-slide fixture, one `generateFluxImage` call (save to scratchpad `.jpg`, view it). Report token use.
- [ ] **Step 5:** Commit: `feat(ai): presentation router (insights, draft, rewrite, image, quota)`. Push and open a PR (do not merge or deploy).

### Task 4: App pure modules (test first)

**Files:** `lib/presentation/ai-facts.ts`, `lib/presentation/ai-apply.ts`, `lib/presentation/model.ts` (TextElement `aiRole?: "insights"`), `scripts/verify-presentation-ai.ts`

- [ ] **Step 1:** App branch: `cd C:\Users\amiba\Projects\poultry-solution && git switch feat/presentation-builder && git switch -c feat/presentation-ai`.
- [ ] **Step 2: Write failing tests** `scripts/verify-presentation-ai.ts` covering:
  - `insightSlides(deck)`: returns one payload per data slide (sources `docByMonth`, `targetVsAchievement`, `areaVolume`, `productionRecord`, `annualPerformance`, `feedByMonth`, `fcrByMonth`, `priceSummary`, plus any slide with a chart), chart → `{kind:"chart", categories, series}`, table-only → `{kind:"table", rows}` capped to 31 rows; skips hidden slides; continuation slides of one source are merged into one payload (rows concatenated).
  - Phone columns removed in `rows` (header matching Mobile/Phone).
  - `draftPayload(deck)`: finds Targets (title starts "Targets"), Work Plan, problems-by-month ("Faced with problems"), Problems & Solution; facts include DOC vs target by month, FCR by month, survival, average price (from the deck's charts/tables).
  - `applyInsights(slide, bullets, theme)`: for a chartTable slide narrows the chart to w ≈ 760 and adds a text element `aiRole: "insights"` at the right (x ≥ 840, inside 1280x720), text "Key insights\n• …" with the heading as a bold run; running again replaces the same element (one insights element), never touches other text; for a table-only slide adds a strip under the table (inside the slide; shrinks the table height if needed).
  - `applyDraft(slide, result)`: text slide → replaces the body text box (the largest text element that is not the title), keeps the title; table slide → replaces rows below the header, keeps header.
  - `applyImageToCard(deck, slideId, cardId, photo)`: replaces a roundRect card with an image element at the card rect with cover crop (reuse `coverCrop` / `newImageElement` from `components/presentation/ElementToolbar.tsx` by moving them into `lib/presentation/images.ts` first and re-exporting from ElementToolbar).
- [ ] **Step 3:** Run → fails. **Step 4:** Implement until green. **Step 5:** Run all `scripts/verify-presentation-*.ts`. **Step 6:** Commit `feat(presentations): AI payloads and apply helpers`.

### Task 5: App client and sheets

**Files:** `lib/presentation/ai-client.ts`, `components/presentation/AiSheet.tsx`, `components/presentation/AiReviewSheet.tsx`

- [ ] **Step 1:** `ai-client.ts`: functions taking `utils`/mutations from `trpc` (`trpc.ai.presentation.*`): `getQuota`, `runInsights(slides, lang)`, `runDraft(payload, lang)`, `runRewrite(input)`, `runImage(prompt, style, shape)`; map errors: network → "AI needs internet.", `AI_LIMIT` → "You've used today's AI uses. Try again tomorrow.", anything else → "AI is busy right now. Try again later."
- [ ] **Step 2:** `AiSheet.tsx`: props `{ open, title, actions: { key, label, description, icon, kind: "text" | "image", needsPrompt? }[], onRun(key, { lang, prompt?, style? }), onClose }`; shows "N of 20 left today" / "N of 5 images left" (from `getQuota`), English/বাংলা segmented switch (persist in AsyncStorage `presentations:aiLang`), and for image actions an input + style chips (Photo / Illustration / Icon). Use the app-styled `Sheet` look from `EditModals.tsx` (export a shared `SheetFrame` if needed).
- [ ] **Step 3:** `AiReviewSheet.tsx`: props `{ open, items: { id, title, text?, rows? }[], onApply(selected), onClose }`; each item a card with a checkbox (default on) and editable text (TextInput) or a read-only small table; Apply / Discard buttons (SheetButtons style). Loading state while running (spinner + "Writing…").
- [ ] **Step 4:** typecheck + eslint; commit `feat(presentations): AI sheets and client`.

### Task 6: Entry points (element, slide, deck)

- [ ] **Element** (`ElementToolbar.tsx`): ✨ AI tool button per kind → AiSheet with the actions from the spec (text: shorter/professional/grammar/translate/custom; table: fix names/spelling, translate headers, fill empty column; chart: insights, suggest title; roundRect card or image: generate image). Results → AiReviewSheet → apply via `commit` (one undo step).
- [ ] **Text editor** (`EditModals.tsx` TextEditModal): AI button in the format bar; acts on the selection (or all), replaces via `applyTextEdit` so runs survive.
- [ ] **Slide** (`edit.tsx` right rail): ✨ button → AiSheet for the current slide (insights for data slides, draft for narrative slides, improve all text, generate background/illustration for photo/section slides).
- [ ] **Deck** (`[deckId]/index.tsx`): ✨ AI button next to Present/Export → "Insights for all data slides", "Draft all narrative slides" → review sheet → one commit.
- [ ] Generated images saved via `FileSystem.writeAsStringAsync(photosDir()+newId()+".jpg", base64, {encoding: Base64})` with natural size read via `ImageManipulator` (or the known FLUX size), then placed with `applyImageToCard`.
- [ ] typecheck, eslint, all verify scripts, Metro bundle 200; commit `feat(presentations): AI at element, slide and deck level`.

### Task 7: Verify end to end

- [ ] Backend dev server (`npm run dev` in feed-reminder-up) or demo deployment preview with the branch; point the app's preview mode at it if needed (ask the user before deploying anything).
- [ ] On the Pixel: insights for one slide, deck-wide insights, draft Targets, rewrite a text box (Bangla), generate an image into a Market Visit card, undo each; network off → message; limit reached (set `AI_TEXT_DAILY=1` on dev) → message.
- [ ] PowerPoint check with an insights panel slide.
- [ ] Changelog entry (`node add-changelog.js "..." --type Added`, tidy headers), push app branch, open PR. Do not merge, deploy or release.

## Self-review

- Spec coverage: three levels (Tasks 5-6), insights panel placement (Task 4 applyInsights), drafts (Task 4/6), rewrites incl. per-word formatting (Task 6 text editor via applyTextEdit), images (Tasks 2, 3, 6), quota + refunds (Tasks 1-3), org name (Task 3; template part already done in commit 901b621), privacy redaction (Task 2 + Task 4), number grounding (Task 2/3), errors (Task 5), tests (Tasks 2, 4, 7).
- Types: `callGroqJSON`, `generateFluxImage`, `takeUse/refundUse/usage`, `redactRows`, `keepGroundedBullets`, `systemPrompt/imagePrompt` defined in Task 2 and used in Task 3 with the same signatures; app payload shapes match the router's zod inputs.
