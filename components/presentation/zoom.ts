// Pinch-zoom maths shared by the slide editor and the presenter. The view is described by a zoom factor
// and a translation (px) of the content's centre from the viewport's centre; a content point at offset p
// from its centre (at zoom 1) is drawn at viewportCentre + t + zoom * p. All helpers run on the UI thread.

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
export const FIT_MS = 220;

export function clampZoom(z: number): number {
    "worklet";
    return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

// Translation allowed along one axis: content of `size` px at zoom 1 plus `extra` unscaled px (handle
// padding) may be panned until its edge meets the viewport edge, and is centred while it fits.
export function clampPan(t: number, zoom: number, size: number, extra: number, avail: number): number {
    "worklet";
    const lim = Math.max(0, (zoom * size + extra - avail) / 2);
    return Math.min(lim, Math.max(-lim, t));
}

// New translation after multiplying the zoom by `ratio` around `focal` (px from the viewport centre), so the
// content point under the focal point stays under it.
export function zoomAbout(t: number, focal: number, ratio: number): number {
    "worklet";
    return focal - (focal - t) * ratio;
}
