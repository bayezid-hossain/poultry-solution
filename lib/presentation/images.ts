// Placing photos on a slide: pure geometry shared by the toolbar, the editor and the AI image action.
import { newId, type Crop, type ImageElement, type Rect } from "./model";

export const NO_CROP: Crop = { l: 0, t: 0, r: 0, b: 0 };

// Crop that fills `box` with the photo without stretching it (centred, like "cover").
export function coverCrop(naturalW: number, naturalH: number, box: { w: number; h: number }): Crop {
    const img = naturalW / naturalH, target = box.w / box.h;
    if (!Number.isFinite(img) || !Number.isFinite(target) || img <= 0 || target <= 0) return NO_CROP;
    if (img > target) {
        const cut = (1 - target / img) / 2;
        return { l: cut, r: cut, t: 0, b: 0 };
    }
    const cut = (1 - img / target) / 2;
    return { l: 0, r: 0, t: cut, b: cut };
}

// Largest rect with the photo's ratio that fits inside `box`, centred.
export function fitRect(naturalW: number, naturalH: number, box: Rect): Rect {
    const ratio = naturalH / naturalW;
    if (!Number.isFinite(ratio) || ratio <= 0) return box;
    let w = box.w, h = w * ratio;
    if (h > box.h) { h = box.h; w = h / ratio; }
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

export function newImageElement(p: { uri: string; naturalW: number; naturalH: number }, rect: Rect, z: number): ImageElement {
    return { id: newId(), kind: "image", uri: p.uri, naturalW: p.naturalW, naturalH: p.naturalH, crop: NO_CROP, flipH: false, flipV: false, ...rect, rotation: 0, z, style: {} };
}
