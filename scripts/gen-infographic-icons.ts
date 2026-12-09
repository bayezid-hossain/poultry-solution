// Writes lib/presentation/infographic-icons.ts: the infographic icons (the backend's fixed list, lucide names) as
// absolute SVG path data using only M, L, C and Z on lucide's 24 x 24 grid. The app draws them with react-native-svg
// and the PowerPoint export turns the same commands into custom-geometry shapes, so both look the same.
// Run after upgrading lucide-react-native: npx tsx scripts/gen-infographic-icons.ts
import { readFileSync, writeFileSync } from "node:fs";

// backend name -> lucide file (alert-triangle and check-circle are aliases of these files)
const ICONS: Record<string, string> = {
    thermometer: "thermometer", fan: "fan", droplets: "droplets", wheat: "wheat", "shield-check": "shield-check",
    stethoscope: "stethoscope", bug: "bug", sun: "sun", "cloud-rain": "cloud-rain", snowflake: "snowflake",
    warehouse: "warehouse", truck: "truck", "clipboard-list": "clipboard-list", calendar: "calendar",
    "trending-up": "trending-up", "trending-down": "trending-down", users: "users", egg: "egg", bird: "bird",
    "heart-pulse": "heart-pulse", syringe: "syringe", "spray-can": "spray-can", lightbulb: "lightbulb",
    "alert-triangle": "triangle-alert", "check-circle": "circle-check-big",
    // drawn by the layouts themselves (not sent by the backend)
    "chevron-right": "chevron-right", check: "check",
};

type Pt = [number, number];
type Seg = { c: "M"; p: Pt } | { c: "L"; p: Pt } | { c: "C"; p: [Pt, Pt, Pt] } | { c: "Z" };

// Elliptical arc (SVG endpoint form) as cubic Béziers, at most 90° each.
function arcToCubics(p0: Pt, rx: number, ry: number, phiDeg: number, large: boolean, sweep: boolean, p1: Pt): [Pt, Pt, Pt][] {
    if (rx === 0 || ry === 0) return [[p0, p1, p1]];
    const phi = (phiDeg * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
    const dx = (p0[0] - p1[0]) / 2, dy = (p0[1] - p1[1]) / 2;
    const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy;
    rx = Math.abs(rx); ry = Math.abs(ry);
    const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
    if (lambda > 1) { rx *= Math.sqrt(lambda); ry *= Math.sqrt(lambda); }
    const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
    const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
    let k = Math.sqrt(Math.max(0, num / den));
    if (large === sweep) k = -k;
    const cx1 = (k * rx * y1) / ry, cy1 = (-k * ry * x1) / rx;
    const cx = cos * cx1 - sin * cy1 + (p0[0] + p1[0]) / 2, cy = sin * cx1 + cos * cy1 + (p0[1] + p1[1]) / 2;
    const ang = (ux: number, uy: number, vx: number, vy: number) => {
        const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
        return a;
    };
    const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
    let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
    if (!sweep && dt > 0) dt -= 2 * Math.PI;
    if (sweep && dt < 0) dt += 2 * Math.PI;
    const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
    const step = dt / n, alpha = (4 / 3) * Math.tan(step / 4);
    const at = (t: number): Pt => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
    const der = (t: number): Pt => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
    const out: [Pt, Pt, Pt][] = [];
    for (let i = 0; i < n; i++) {
        const a = t1 + i * step, b = a + step;
        const pa = at(a), pb = i === n - 1 ? p1 : at(b), da = der(a), db = der(b);
        out.push([[pa[0] + alpha * da[0], pa[1] + alpha * da[1]], [pb[0] - alpha * db[0], pb[1] - alpha * db[1]], pb]);
    }
    return out;
}

function parsePath(d: string): Seg[] {
    const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
    const out: Seg[] = [];
    let i = 0, cmd = "", cur: Pt = [0, 0], start: Pt = [0, 0], lastC: Pt | null = null, lastQ: Pt | null = null;
    const num = () => Number(tokens[i++]);
    // arc flags may be written together ("a1 1 0 01..." -> "01"): split a leading flag digit off
    const flag = () => {
        const t = tokens[i];
        if (t.length > 1 && (t[0] === "0" || t[0] === "1") && !t.startsWith("0.")) { tokens[i] = t.slice(1); return t[0] === "1"; }
        i++;
        return t === "1";
    };
    while (i < tokens.length) {
        if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
        const rel = cmd === cmd.toLowerCase();
        const C = cmd.toUpperCase();
        const abs = (x: number, y: number): Pt => (rel ? [cur[0] + x, cur[1] + y] : [x, y]);
        if (C === "Z") { out.push({ c: "Z" }); cur = start; lastC = lastQ = null; continue; }
        if (C === "M") { cur = abs(num(), num()); start = cur; out.push({ c: "M", p: cur }); cmd = rel ? "l" : "L"; lastC = lastQ = null; continue; }
        if (C === "L") { cur = abs(num(), num()); out.push({ c: "L", p: cur }); lastC = lastQ = null; continue; }
        if (C === "H") { const x = num(); cur = [rel ? cur[0] + x : x, cur[1]]; out.push({ c: "L", p: cur }); lastC = lastQ = null; continue; }
        if (C === "V") { const y = num(); cur = [cur[0], rel ? cur[1] + y : y]; out.push({ c: "L", p: cur }); lastC = lastQ = null; continue; }
        if (C === "C" || C === "S") {
            const c1: Pt = C === "C" ? abs(num(), num()) : lastC ? [2 * cur[0] - lastC[0], 2 * cur[1] - lastC[1]] : cur;
            const c2 = abs(num(), num()), p = abs(num(), num());
            out.push({ c: "C", p: [c1, c2, p] }); lastC = c2; lastQ = null; cur = p; continue;
        }
        if (C === "Q" || C === "T") {
            const q: Pt = C === "Q" ? abs(num(), num()) : lastQ ? [2 * cur[0] - lastQ[0], 2 * cur[1] - lastQ[1]] : cur;
            const p = abs(num(), num());
            out.push({ c: "C", p: [[cur[0] + (2 / 3) * (q[0] - cur[0]), cur[1] + (2 / 3) * (q[1] - cur[1])], [p[0] + (2 / 3) * (q[0] - p[0]), p[1] + (2 / 3) * (q[1] - p[1])], p] });
            lastQ = q; lastC = null; cur = p; continue;
        }
        if (C === "A") {
            const rx = num(), ry = num(), rot = num(), large = flag(), sweep = flag();
            const p = abs(num(), num());
            for (const c of arcToCubics(cur, rx, ry, rot, large, sweep, p)) out.push({ c: "C", p: c });
            cur = p; lastC = lastQ = null; continue;
        }
        throw new Error(`unknown path command ${cmd} in ${d}`);
    }
    return out;
}

const n = (v: string | undefined) => Number(v ?? 0);
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
    `M${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}Z`;

function nodeToPath(tag: string, a: Record<string, string>): string {
    switch (tag) {
        case "path": return a.d;
        case "circle": return ellipse(n(a.cx), n(a.cy), n(a.r), n(a.r));
        case "ellipse": return ellipse(n(a.cx), n(a.cy), n(a.rx), n(a.ry));
        case "line": return `M${n(a.x1)} ${n(a.y1)}L${n(a.x2)} ${n(a.y2)}`;
        case "polyline": case "polygon": {
            const p = a.points.trim().split(/[\s,]+/).map(Number);
            let d = `M${p[0]} ${p[1]}`;
            for (let k = 2; k < p.length; k += 2) d += `L${p[k]} ${p[k + 1]}`;
            return tag === "polygon" ? `${d}Z` : d;
        }
        case "rect": {
            const x = n(a.x), y = n(a.y), w = n(a.width), h = n(a.height);
            const r = Math.min(n(a.rx ?? a.ry), w / 2, h / 2);
            if (!r) return `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`;
            return `M${x + r} ${y}L${x + w - r} ${y}A${r} ${r} 0 0 1 ${x + w} ${y + r}L${x + w} ${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}`
                + `L${x + r} ${y + h}A${r} ${r} 0 0 1 ${x} ${y + h - r}L${x} ${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
        }
    }
    throw new Error(`unknown node ${tag}`);
}

const f = (v: number) => String(Math.round(v * 1000) / 1000);
const serialize = (segs: Seg[]) => segs.map((s) => (s.c === "Z" ? "Z" : s.c === "C" ? `C${s.p.map((q) => `${f(q[0])} ${f(q[1])}`).join(" ")}` : `${s.c}${f(s.p[0])} ${f(s.p[1])}`)).join("");

const out: Record<string, string[]> = {};
for (const [name, file] of Object.entries(ICONS)) {
    const src = readFileSync(`node_modules/lucide-react-native/dist/esm/icons/${file}.js`, "utf8");
    const nodes = [...src.matchAll(/\[\s*"(\w+)",\s*\{([^}]*)\}\s*\]/g)].map((m) => {
        const attrs: Record<string, string> = {};
        for (const a of m[2].matchAll(/(\w+):\s*"([^"]*)"/g)) attrs[a[1]] = a[2];
        return { tag: m[1], attrs };
    });
    if (!nodes.length) throw new Error(`no nodes in ${file}`);
    out[name] = nodes.map((x) => serialize(parsePath(nodeToPath(x.tag, x.attrs))));
}

const version = JSON.parse(readFileSync("node_modules/lucide-react-native/package.json", "utf8")).version;
const body = Object.entries(out).map(([k, v]) => `    ${JSON.stringify(k)}: [\n${v.map((d) => `        ${JSON.stringify(d)},`).join("\n")}\n    ],`).join("\n");
writeFileSync("lib/presentation/infographic-icons.ts", `// Generated by scripts/gen-infographic-icons.ts from lucide-react-native ${version} (ISC licence). Do not edit.
// Each icon: stroked paths on a 24 x 24 grid (stroke width 2, round caps and joins, no fill), absolute M / L / C / Z only.
export const ICON_PATHS = {
${body}
} as const satisfies Record<string, readonly string[]>;

export type IconName = keyof typeof ICON_PATHS;
`);
console.log(`wrote ${Object.keys(out).length} icons`);
