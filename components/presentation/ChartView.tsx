import { seriesColor } from "@/lib/presentation/chart-link";
import { SLIDE_H, type ChartElement } from "@/lib/presentation/model";
import type { Theme } from "@/lib/presentation/themes";
import { memo, useMemo } from "react";
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";

// Integers as-is, decimals to at most 2 places (trailing zeros dropped).
export function formatChartValue(v: number): string {
    if (Number.isInteger(v)) return String(v);
    return String(Number(v.toFixed(2)));
}

// Text size follows el.style.fontSize (points, default 10), drawn like all slide text:
// px = pt * (720 / 540) * scale (see "Coordinate and unit rules" in the phase-1 plan).
const DEFAULT_CHART_PT = 10;

// Memoized: slides are immutable, so an unchanged chart keeps its `el` and is not redrawn when another
// element on the slide changes. The scales are derived from el and the size only.
export const ChartView = memo(function ChartView({ el, theme, width, height, scale }: { el: ChartElement; theme: Theme; width: number; height: number; scale: number }) {
    const { fs, fontScale, padL, padR, padT, n, slot, top, bottom, range, plotH } = useMemo(() => {
        const fs = (el.style.fontSize ?? DEFAULT_CHART_PT) * (SLIDE_H / 540) * scale;
        // Padding, offsets and stroke widths stay proportional to the text size (9 px of text per unit).
        const fontScale = fs / 9;
        const padL = 40 * fontScale, padB = 24 * fontScale, padT = 18 * fontScale, padR = 8 * fontScale;
        const plotW = Math.max(1, width - padL - padR), plotH = Math.max(1, height - padT - padB);
        const all = el.series.flatMap((s) => s.values.filter((v): v is number => v != null && Number.isFinite(v)));
        const top = Math.max(1, ...all) * 1.1;
        const bottom = Math.min(0, ...all) * 1.1;
        const range = top - bottom || 1;
        const n = Math.max(1, el.categories.length);
        const slot = plotW / n;
        return { fs, fontScale, padL, padR, padT, n, slot, top, bottom, range, plotH };
    }, [el, width, height, scale]);
    const y = (v: number) => padT + plotH - ((v - bottom) / range) * plotH;
    const y0 = y(0);
    const color = (i: number) => seriesColor(el, i, theme.chartColors);

    const bars = el.chartType === "line" ? [] : el.chartType === "barTarget" ? el.series.slice(0, 1) : el.series;
    const lines = el.chartType === "line" ? el.series : el.chartType === "barTarget" ? el.series.slice(1) : [];
    const barW = (slot * 0.6) / Math.max(1, bars.length);
    // Grid from the data floor (0 or the lowest negative) to the data ceiling, leaving the 10% headroom free for labels.
    const lo = bottom / 1.1, hi = top / 1.1;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + (hi - lo) * f);
    const cx = (i: number) => padL + i * slot + slot / 2;
    const valid = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

    return (
        <Svg width={width} height={height}>
            {ticks.map((t, i) => (
                <Line key={`g${i}`} x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke={theme.gridColor} strokeWidth={1} />
            ))}
            {ticks.map((t, i) => (
                <SvgText key={`gl${i}`} x={padL - 4 * fontScale} y={y(t) + fs / 3} fontSize={fs * 0.9} fill={theme.bodyColor} textAnchor="end">
                    {formatChartValue(Math.round(t * 100) / 100)}
                </SvgText>
            ))}
            {bars.map((s, si) =>
                s.values.slice(0, n).map((v, i) =>
                    !valid(v) ? null : (
                        <Rect key={`b${si}-${i}`} x={padL + i * slot + slot * 0.2 + si * barW} y={Math.min(y(v), y0)} width={barW}
                            height={Math.abs(y0 - y(v))} fill={color(si)} />
                    ),
                ),
            )}
            {lines.map((s, si) =>
                el.chartType === "barTarget"
                    ? s.values.slice(0, n).map((v, i) =>
                        !valid(v) ? null : (
                            <Line key={`t${si}-${i}`} x1={padL + i * slot + slot * 0.12} x2={padL + (i + 1) * slot - slot * 0.12} y1={y(v)} y2={y(v)}
                                stroke={color(si + 1)} strokeWidth={3 * fontScale} />
                        ),
                    )
                    : [
                        <Polyline key={`l${si}`} fill="none" stroke={color(si)} strokeWidth={2 * fontScale}
                            points={s.values.slice(0, n).map((v, i) => (valid(v) ? `${cx(i)},${y(v)}` : null)).filter(Boolean).join(" ")} />,
                        ...s.values.slice(0, n).map((v, i) => (!valid(v) ? null : <Circle key={`p${si}-${i}`} cx={cx(i)} cy={y(v)} r={2.5 * fontScale} fill={color(si)} />)),
                    ],
            )}
            {el.showValues &&
                bars.map((s, si) =>
                    s.values.slice(0, n).map((v, i) =>
                        !valid(v) ? null : (
                            <SvgText key={`bv${si}-${i}`} x={padL + i * slot + slot * 0.2 + si * barW + barW / 2} y={Math.min(y(v), y0) - 3}
                                fontSize={fs} fill={theme.bodyColor} textAnchor="middle">{formatChartValue(v)}</SvgText>
                        ),
                    ),
                )}
            {el.showValues &&
                lines.map((s, si) =>
                    s.values.slice(0, n).map((v, i) =>
                        !valid(v) ? null : (
                            <SvgText key={`lv${si}-${i}`} x={cx(i)} y={y(v) - 4 * fontScale} fontSize={fs} fill={theme.bodyColor} textAnchor="middle">{formatChartValue(v)}</SvgText>
                        ),
                    ),
                )}
            {el.categories.map((c, i) => (
                <SvgText key={`c${i}`} x={cx(i)} y={height - 6 * fontScale} fontSize={fs} fill={theme.bodyColor} textAnchor="middle">{c}</SvgText>
            ))}
        </Svg>
    );
});
