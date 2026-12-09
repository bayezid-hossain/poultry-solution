// Slide transitions and entrance animations for the exported .pptx. pptxgenjs 3.12 writes neither, so the file
// it produces is opened again with JSZip and each slide's XML gets <p:transition> and <p:timing> (the same
// markup PowerPoint writes). Shapes are found by name: pptx.ts names every shape after its element (shapeName).
// Pure TypeScript (JSZip only): runs on Hermes and in Node.
import JSZip from "jszip";
import { animationSteps } from "./animation";
import type { Animation, AnimationDirection, Slide, Transition } from "./model";

export const shapeName = (elementId: string) => `el-${elementId}`;

const DUR = 500;   // ms, PowerPoint's default for these effects

// PowerPoint preset ids (MsoAnimEffect) and subtypes. Fly in subtypes name the edge it comes from.
export const PRESETS: Record<Animation["effect"], number> = { appear: 1, flyIn: 2, fade: 10, zoom: 53 };
export const FLY_SUBTYPE: Record<AnimationDirection, number> = { up: 1, right: 2, down: 4, left: 8 };
const subtypeOf = (a: Animation) => (a.effect === "flyIn" ? FLY_SUBTYPE[a.direction ?? "down"] : a.effect === "zoom" ? 16 : 0);

// <p:push dir="l">: the new slide moves left, i.e. comes in from the right (as the app's presenter).
export function transitionXml(t: Transition): string {
    if (t === "fade") return `<p:transition spd="med"><p:fade/></p:transition>`;
    if (t === "push") return `<p:transition spd="med"><p:push dir="l"/></p:transition>`;
    return "";
}

type Target = { spid: number; tag: "sp" | "pic" | "graphicFrame" };
export type AnimTarget = Target & { animation: Animation };

const tgt = (spid: number) => `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>`;
const tav = (tm: number, val: string) => `<p:tav tm="${tm}"><p:val><p:strVal val="${val}"/></p:val></p:tav>`;

function effectXml(t: AnimTarget, nodeType: "clickEffect" | "withEffect", id: () => number): string {
    const a = t.animation;
    const outer = id();
    const show = `<p:set><p:cBhvr><p:cTn id="${id()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${tgt(t.spid)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
    const fade = () => `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${id()}" dur="${DUR}"/>${tgt(t.spid)}</p:cBhvr></p:animEffect>`;
    const anim = (attr: string, from: string, to: string, additive = false) =>
        `<p:anim calcmode="lin" valueType="num"><p:cBhvr${additive ? ` additive="base"` : ""}><p:cTn id="${id()}" dur="${DUR}" fill="hold"/>${tgt(t.spid)}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst>${tav(0, from)}${tav(100000, to)}</p:tavLst></p:anim>`;
    let body = show;
    if (a.effect === "fade") body += fade();
    else if (a.effect === "zoom") {
        body += `<p:anim calcmode="lin" valueType="num"><p:cBhvr><p:cTn id="${id()}" dur="${DUR}" fill="hold"/>${tgt(t.spid)}<p:attrNameLst><p:attrName>ppt_w</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:fltVal val="0"/></p:val></p:tav>${tav(100000, "#ppt_w")}</p:tavLst></p:anim>`;
        body += `<p:anim calcmode="lin" valueType="num"><p:cBhvr><p:cTn id="${id()}" dur="${DUR}" fill="hold"/>${tgt(t.spid)}<p:attrNameLst><p:attrName>ppt_h</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:fltVal val="0"/></p:val></p:tav>${tav(100000, "#ppt_h")}</p:tavLst></p:anim>`;
        body += fade();
    } else if (a.effect === "flyIn") {
        const d = a.direction ?? "down";
        const x = d === "left" ? "0-#ppt_w/2" : d === "right" ? "1+#ppt_w/2" : "#ppt_x";
        const y = d === "up" ? "0-#ppt_h/2" : d === "down" ? "1+#ppt_h/2" : "#ppt_y";
        body += anim("ppt_x", x, "#ppt_x", true) + anim("ppt_y", y, "#ppt_y", true);
    }
    return `<p:par><p:cTn id="${outer}" presetID="${PRESETS[a.effect]}" presetClass="entr" presetSubtype="${subtypeOf(a)}" fill="hold" grpId="0" nodeType="${nodeType}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${body}</p:childTnLst></p:cTn></p:par>`;
}

// <p:timing> for click groups (each group plays on one click; its effects together). Empty: no groups.
export function timingXml(groups: AnimTarget[][]): string {
    const gs = groups.filter((g) => g.length);
    if (!gs.length) return "";
    let n = 0;
    const id = () => ++n;
    const root = id(), seq = id();
    const clicks = gs.map((g) => {
        const click = id(), inner = id();
        const effects = g.map((t, k) => effectXml(t, k === 0 ? "clickEffect" : "withEffect", id)).join("");
        return `<p:par><p:cTn id="${click}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
    }).join("");
    const seen = new Set<number>();
    const builds = gs.flat().filter((t) => !seen.has(t.spid) && seen.add(t.spid)).map((t) =>
        t.tag === "sp" ? `<p:bldP spid="${t.spid}" grpId="0" animBg="1"/>` : t.tag === "graphicFrame" ? `<p:bldGraphic spid="${t.spid}" grpId="0"><p:bldAsOne/></p:bldGraphic>` : "").join("");
    return `<p:timing><p:tnLst><p:par><p:cTn id="${root}" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>`
        + `<p:seq concurrent="1" nextAc="seek"><p:cTn id="${seq}" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn>`
        + `<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>`
        + `<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>`
        + `</p:childTnLst></p:cTn></p:par></p:tnLst>${builds ? `<p:bldLst>${builds}</p:bldLst>` : ""}</p:timing>`;
}

const SHAPE_RE = /<p:(sp|pic|graphicFrame)>\s*<p:nv(?:Sp|Pic|GraphicFrame)Pr>\s*<p:cNvPr id="(\d+)" name="([^"]*)"/g;

// Gives every shape of a slide a unique id (pptxgenjs can give a table the id of a text box) and returns the
// slide XML with the ids of the shapes by name.
export function renumberShapes(xml: string): { xml: string; byName: Map<string, Target> } {
    let n = 0;
    const out = xml.replace(/<p:cNvPr id="\d+"/g, () => `<p:cNvPr id="${++n}"`);
    const byName = new Map<string, Target>();
    for (const m of out.matchAll(SHAPE_RE)) if (!byName.has(m[3])) byName.set(m[3], { spid: Number(m[2]), tag: m[1] as Target["tag"] });
    return { xml: out, byName };
}

// Icon shapes (shape "icon") get round line caps and joins, as lucide draws them; pptxgenjs writes flat ones.
export function roundIconLines(xml: string, elements: Slide["elements"]): string {
    const names = new Set(elements.filter((e) => e.kind === "shape" && e.shape === "icon").map((e) => shapeName(e.id)));
    if (!names.size) return xml;
    return xml.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, (sp) => {
        const name = /<p:cNvPr id="\d+" name="([^"]*)"/.exec(sp)?.[1];
        if (!name || !names.has(name)) return sp;
        return sp.replace(/<a:ln( w="\d+")?>/, (_m, w) => `<a:ln${w ?? ""} cap="rnd">`).replace(/<\/a:ln>/, "<a:round/></a:ln>");
    });
}

// Transition + timing into one slide's XML (after <p:clrMapOvr>, before any <p:extLst>, as the schema orders them).
export function injectSlide(xml: string, slide: Pick<Slide, "transition" | "elements">): string {
    const { xml: numbered, byName } = renumberShapes(xml);
    const renumbered = roundIconLines(numbered, slide.elements);
    const groups = animationSteps(slide).map((ids) => ids.flatMap((id) => {
        const t = byName.get(shapeName(id));
        const el = slide.elements.find((e) => e.id === id);
        return t && el?.animation ? [{ ...t, animation: el.animation }] : [];
    }));
    const add = transitionXml(slide.transition) + timingXml(groups);
    if (!add) return renumbered;
    const clean = renumbered.replace(/<p:transition[\s\S]*?<\/p:transition>|<p:transition[^>]*\/>|<p:timing>[\s\S]*?<\/p:timing>/g, "");
    if (clean.includes("</p:clrMapOvr>")) return clean.replace("</p:clrMapOvr>", `</p:clrMapOvr>${add}`);
    if (clean.includes("<p:extLst>") && clean.lastIndexOf("<p:extLst>") > clean.indexOf("</p:cSld>")) {
        const at = clean.lastIndexOf("<p:extLst>");
        return clean.slice(0, at) + add + clean.slice(at);
    }
    return clean.replace("</p:sld>", `${add}</p:sld>`);
}

/**
 * Adds transitions and entrance animations to a .pptx written by buildPptx. `slides` are the exported slides in
 * file order (hidden slides left out). Returns the file as base64; unchanged when there is nothing to add.
 */
export async function injectAnimations(pptxBase64: string, slides: Pick<Slide, "transition" | "elements">[]): Promise<string> {
    if (!slides.some((s) => (s.transition && s.transition !== "none") || s.elements.some((e) => e.animation || (e.kind === "shape" && e.shape === "icon")))) return pptxBase64;
    const zip = await JSZip.loadAsync(pptxBase64, { base64: true });
    for (let i = 0; i < slides.length; i++) {
        const path = `ppt/slides/slide${i + 1}.xml`;
        const file = zip.file(path);
        if (!file) continue;
        zip.file(path, injectSlide(await file.async("string"), slides[i]));
    }
    return zip.generateAsync({ type: "base64", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}
