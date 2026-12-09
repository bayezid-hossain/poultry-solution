// Small ordered XML tree over fast-xml-parser (pure JS, runs on Hermes). Order matters in Office XML:
// runs and line breaks inside a paragraph, and shapes in a slide (their order is the z-order).
import { XMLParser } from "fast-xml-parser";

// n: tag name with prefix ("a:r"), a: attributes, c: element children, t: text content (text nodes joined).
export type XNode = { n: string; a: Record<string, string>; c: XNode[]; t: string };

const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: "",
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
    processEntities: true,
    htmlEntities: true,
});

// Numeric character references the parser may leave in place.
const decodeRefs = (s: string) =>
    s.indexOf("&#") < 0 ? s : s.replace(/&#(x[0-9a-fA-F]+|\d+);/g, (_, v: string) => {
        const code = v[0] === "x" ? parseInt(v.slice(1), 16) : parseInt(v, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });

type Raw = Record<string, unknown>;

function convert(raw: Raw): XNode | null {
    let name = "";
    for (const k of Object.keys(raw)) if (k !== ":@") { name = k; break; }
    if (!name || name === "#text" || name[0] === "?") return null;
    const attrs = (raw[":@"] as Record<string, string> | undefined) ?? {};
    const node: XNode = { n: name, a: attrs, c: [], t: "" };
    const kids = raw[name] as Raw[] | undefined;
    if (Array.isArray(kids)) {
        for (const k of kids) {
            if ("#text" in k) node.t += decodeRefs(String(k["#text"] ?? ""));
            else {
                const c = convert(k);
                if (c) node.c.push(c);
            }
        }
    }
    return node;
}

// The document element, or null when the text is not XML with an element.
export function parseXml(text: string): XNode | null {
    const out = parser.parse(text) as Raw[];
    for (const r of out) {
        const n = convert(r);
        if (n) return n;
    }
    return null;
}

export const child = (n: XNode | null | undefined, name: string): XNode | undefined => n?.c.find((c) => c.n === name);
export const children = (n: XNode | null | undefined, name: string): XNode[] => (n ? n.c.filter((c) => c.n === name) : []);
// Follows a path of direct children: path(sp, "p:spPr", "a:xfrm", "a:off").
export function path(n: XNode | null | undefined, ...names: string[]): XNode | undefined {
    let cur: XNode | undefined = n ?? undefined;
    for (const nm of names) { cur = child(cur, nm); if (!cur) return undefined; }
    return cur;
}
// First descendant (depth first) with this name.
export function find(n: XNode | null | undefined, name: string): XNode | undefined {
    if (!n) return undefined;
    for (const c of n.c) {
        if (c.n === name) return c;
        const d = find(c, name);
        if (d) return d;
    }
    return undefined;
}
export function findAll(n: XNode | null | undefined, name: string, out: XNode[] = []): XNode[] {
    if (!n) return out;
    for (const c of n.c) {
        if (c.n === name) out.push(c);
        findAll(c, name, out);
    }
    return out;
}
export const num = (v: string | undefined, d = 0) => {
    if (v == null || v === "") return d;
    const x = Number(v);
    return Number.isFinite(x) ? x : d;
};
