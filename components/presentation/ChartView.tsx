import { seriesColor } from "@/lib/presentation/chart-link";
import { barTargetLabelSpecs, calloutColor, chartGeometry, cleanBaseColor, cleanGridColor, formatValue, highlightColor, isBestPoint, labelPlan, stepDecimals, targetColor, textWidth, valueFormat } from "@/lib/presentation/chart-style";
import { SLIDE_H, type ChartElement } from "@/lib/presentation/model";
import { roleColor, type Theme } from "@/lib/presentation/themes";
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
// Beautified charts (el.clean / highlightBest / targetLine, see chart-style.ts) get a fainter grid, a legend with
// several series, value labels thinned so none overlap, the best point highlighted with a callout and the target
// as one dashed line; pptx-chart.ts writes the same into the PowerPoint chart.
export const ChartView = memo(function ChartView({ el, theme, width, height, scale }: { el: ChartElement; theme: Theme; width: number; height: number; scale: number }) {
    // second value axis (el.secondAxis, plain bar charts): the last series on its own scale, labelled on the right;
    // the plot leaves a gutter for those labels and the left axis follows the other series
    const two = !!el.secondAxis && el.chartType === "bar" && el.series.length >= 2 && !el.clean && !el.highlightBest;
    const px = (el.style.fontSize ?? DEFAULT_CHART_PT) * (SLIDE_H / 540) * scale;
    const gutter = two ? (40 * px) / 9 : 0;
    const g = useMemo(() => chartGeometry(two ? { ...el, series: el.series.slice(0, -1) } : el, width - gutter, height, px), [el, width, height, px, two, gutter]);
    const plan = useMemo(() => (el.clean || el.highlightBest ? labelPlan(el) : null), [el]);
    const fmt = useMemo(() => valueFormat(el), [el]);
    const { fs, fontScale, padL, padR, n, slot, ticks, axis, y } = g;
    const y0 = y(0);
    const top2 = two ? Math.max(1, ...el.series[el.series.length - 1].values.filter((v): v is number => v != null && Number.isFinite(v))) * 1.1 : 1;
    const y2 = (v: number) => g.padT + g.plotH - (v / top2) * g.plotH;
    const yS = (si: number, v: number) => (two && si === el.series.length - 1 ? y2(v) : y(v));
    const ticks2 = two ? [0, 0.25, 0.5, 0.75, 1].map((f) => (top2 / 1.1) * f) : [];
    const color = (i: number) => seriesColor(el, i, theme.chartColors);
    // a colour per bar (one-series charts with pointColors), else the series colour
    const barColor = (si: number, i: number) => (el.series.length === 1 && el.pointColors?.[i] ? roleColor(theme, el.pointColors[i]) ?? color(si) : color(si));
    const clean = !!el.clean;
    const best = plan?.best ?? null;
    const hl = best ? highlightColor(el, theme) : undefined;
    const label = (v: number) => (clean ? formatValue(v, fmt) : el.valueLabels?.thousands && Number.isInteger(v) ? v.toLocaleString("en-US") : formatChartValue(v));
    const lfs = plan ? fs * (plan.pt / (el.style.fontSize ?? DEFAULT_CHART_PT)) : el.valueLabels?.size ? fs * (el.valueLabels.size / (el.style.fontSize ?? DEFAULT_CHART_PT)) : fs;
    const vw = el.valueLabels?.bold ? "700" : "400";
    const shown = (si: number, i: number) => !plan || !!plan.show[si]?.[i];
    const boxed = !!plan && el.chartType === "barTarget" && !!el.targetLine;

    const barIdx = el.chartType === "line" ? [] : el.chartType === "barTarget" ? [0] : el.series.map((_, i) => i);
    const lineIdx = el.chartType === "line" ? el.series.map((_, i) => i) : el.chartType === "barTarget" ? el.series.map((_, i) => i).slice(1) : [];
    const barW = (slot * 0.6) / Math.max(1, barIdx.length);
    const cx = (i: number) => padL + i * slot + slot / 2;
    const bx = (bi: number, i: number) => padL + i * slot + slot * 0.2 + bi * barW;
    const valid = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
    const isBest = (si: number, i: number) => isBestPoint(best, si, i);
    const hasCallout = (si: number, i: number) => !!best && best.series === si && best.index === i;
    const gridColor = clean ? cleanGridColor(theme) : theme.gridColor;
    const legend = g.legend ? el.series.map((s, i) => ({ name: s.name, color: color(i), line: lineIdx.includes(i) })) : [];
    // label positions: bars above the bar end, line points above the point
    const labelY = (si: number, v: number) => (barIdx.includes(si) ? Math.min(yS(si, v), y0) - 3 * fontScale : y(v) - 4 * fontScale);

    return (
        <Svg width={width} height={height}>
            {ticks.map((t, i) => (
                <Line key={`g${i}`} x1={padL} x2={width - gutter - padR} y1={y(t)} y2={y(t)} stroke={clean && i === 0 ? cleanBaseColor(theme) : gridColor} strokeWidth={clean ? 0.75 * fontScale : 1} />
            ))}
            {ticks.map((t, i) => (
                <SvgText key={`gl${i}`} x={padL - 4 * fontScale} y={y(t) + fs / 3} fontSize={fs * (clean ? 0.85 : 0.9)} fill={clean ? theme.mutedColor : theme.bodyColor} textAnchor="end">
                    {axis ? formatValue(t, { decimals: stepDecimals(axis.step) }) : formatChartValue(Math.round(t * 100) / 100)}
                </SvgText>
            ))}
            {ticks2.map((t, i) => (
                <SvgText key={`g2${i}`} x={width - gutter + 2 * fontScale} y={y2(t) + fs / 3} fontSize={fs * 0.9} fill={theme.bodyColor} textAnchor="start">
                    {formatChartValue(Math.round(t * 100) / 100)}
                </SvgText>
            ))}
            {legend.map((l, i) => {
                // centred row of swatch + name at the top
                const widths = legend.map((x) => fs * 1.6 + x.name.length * fs * 0.55 + fs * 1.2);
                const total = widths.reduce((a, b) => a + b, 0);
                const x0 = (width - total) / 2 + widths.slice(0, i).reduce((a, b) => a + b, 0);
                const ly = 9 * fontScale;
                return [
                    l.line
                        ? <Line key={`lg${i}`} x1={x0} x2={x0 + fs * 1.1} y1={ly} y2={ly} stroke={l.color} strokeWidth={2 * fontScale} />
                        : <Rect key={`lg${i}`} x={x0} y={ly - fs * 0.4} width={fs * 1.1} height={fs * 0.8} rx={fs * 0.15} fill={l.color} />,
                    <SvgText key={`lt${i}`} x={x0 + fs * 1.5} y={ly + fs * 0.33} fontSize={fs * 0.95} fill={theme.bodyColor}>{l.name}</SvgText>,
                ];
            })}
            {barIdx.map((si, bi) =>
                el.series[si].values.slice(0, n).map((v, i) =>
                    !valid(v) ? null : (
                        <Rect key={`b${si}-${i}`} x={bx(bi, i)} y={Math.min(yS(si, v), y0)} width={barW}
                            height={Math.abs(y0 - yS(si, v))} fill={isBest(si, i) ? hl : barColor(si, i)} />
                    ),
                ),
            )}
            {lineIdx.map((si) => {
                const s = el.series[si];
                if (el.chartType === "barTarget" && el.targetLine) {
                    // the target as one thick dashed line through the category centres, labelled "Target" at its end
                    const tc = targetColor(el, theme);
                    const pts = s.values.slice(0, n).map((v, i) => (valid(v) ? { x: cx(i), y: y(v) } : null));
                    const segs: { x: number; y: number }[][] = [[]];
                    pts.forEach((p) => (p ? segs[segs.length - 1].push(p) : segs[segs.length - 1].length && segs.push([])));
                    const last = [...pts].reverse().find(Boolean);
                    return [
                        ...segs.filter((sg) => sg.length).map((sg, k) => sg.length === 1
                            ? <Line key={`tl${si}-${k}`} x1={sg[0].x - slot * 0.35} x2={sg[0].x + slot * 0.35} y1={sg[0].y} y2={sg[0].y} stroke={tc} strokeWidth={2.5 * fontScale} strokeDasharray={`${6 * fontScale},${4 * fontScale}`} />
                            : <Polyline key={`tl${si}-${k}`} fill="none" stroke={tc} strokeWidth={2.5 * fontScale} strokeDasharray={`${6 * fontScale},${4 * fontScale}`} strokeLinejoin="round"
                                points={sg.map((p) => `${p.x},${p.y}`).join(" ")} />),
                        last ? <SvgText key={`tlab${si}`} x={last.x + 5 * fontScale} y={last.y + fs / 3} fontSize={lfs} fontWeight="700" fill={tc} textAnchor="start">Target</SvgText> : null,
                    ];
                }
                return el.chartType === "barTarget"
                    ? s.values.slice(0, n).map((v, i) =>
                        !valid(v) ? null : (
                            <Line key={`t${si}-${i}`} x1={padL + i * slot + slot * 0.12} x2={padL + (i + 1) * slot - slot * 0.12} y1={y(v)} y2={y(v)}
                                stroke={color(si)} strokeWidth={3 * fontScale} />
                        ),
                    )
                    : [
                        <Polyline key={`l${si}`} fill="none" stroke={color(si)} strokeWidth={2 * fontScale}
                            points={s.values.slice(0, n).map((v, i) => (valid(v) ? `${cx(i)},${y(v)}` : null)).filter(Boolean).join(" ")} />,
                        ...s.values.slice(0, n).map((v, i) => (!valid(v) ? null : isBest(si, i)
                            ? <Circle key={`p${si}-${i}`} cx={cx(i)} cy={y(v)} r={4.5 * fontScale} fill={hl} stroke={theme.background} strokeWidth={1.5 * fontScale} />
                            : <Circle key={`p${si}-${i}`} cx={cx(i)} cy={y(v)} r={2.5 * fontScale} fill={color(si)} />)),
                    ];
            })}
            {el.showValues && el.chartType !== "barTarget" &&
                barIdx.map((si, bi) =>
                    el.series[si].values.slice(0, n).map((v, i) =>
                        !valid(v) || !shown(si, i) ? null : [
                            // with a target line the label sits on a box in the slide colour, so the line passes behind it
                            boxed ? <Rect key={`bb${si}-${i}`} x={bx(bi, i) + barW / 2 - (textWidth(label(v), plan!.pt) * scale) / 2 - 2 * fontScale}
                                y={labelY(si, v) - lfs * (hasCallout(si, i) ? 2.2 : 1) - fontScale} width={Math.max(textWidth(label(v), plan!.pt), hasCallout(si, i) ? textWidth(best!.label, plan!.pt) : 0) * scale + 4 * fontScale}
                                height={lfs * (hasCallout(si, i) ? 2.2 : 1.1) + 2 * fontScale} fill={theme.background} /> : null,
                            <SvgText key={`bv${si}-${i}`} x={bx(bi, i) + barW / 2} y={plan ? labelY(si, v) : Math.min(yS(si, v), y0) - 3}
                                fontSize={lfs} fontWeight={isBest(si, i) ? "700" : vw} fill={theme.bodyColor} textAnchor="middle">{label(v)}</SvgText>,
                        ],
                    ),
                )}
            {el.showValues && el.chartType === "line" &&
                lineIdx.map((si) =>
                    el.series[si].values.slice(0, n).map((v, i) =>
                        !valid(v) || !shown(si, i) ? null : (
                            <SvgText key={`lv${si}-${i}`} x={cx(i)} y={y(v) - 4 * fontScale} fontSize={lfs} fontWeight={isBest(si, i) ? "700" : vw} fill={theme.bodyColor} textAnchor="middle">{label(v)}</SvgText>
                        ),
                    ),
                )}
            {/* bar + target: values inside the bars, clear of the target line (chart-style.ts barTargetLabelSpecs) */}
            {el.chartType === "barTarget" && el.series.length >= 2 && barTargetLabelSpecs(el, theme, g).map((l) => [
                l.box ? <Rect key={`${l.key}b`} x={l.box.x} y={l.box.y} width={l.box.w} height={l.box.h} fill={l.box.fill} /> : null,
                l.swatch ? <Line key={`${l.key}s`} x1={l.swatch.x1} x2={l.swatch.x2} y1={l.swatch.y} y2={l.swatch.y} stroke={l.color} strokeWidth={2.5 * fontScale} strokeDasharray={`${4 * fontScale},${3 * fontScale}`} /> : null,
                <SvgText key={l.key} x={l.x} y={l.y} fontSize={l.size} fontWeight={l.bold ? "700" : "400"} fill={l.color} textAnchor={l.anchor}>{l.text}</SvgText>,
            ])}
            {best && (() => {
                // the callout sits one line above the best value (or where the value would be)
                const bi = barIdx.indexOf(best.series);
                const x0 = bi >= 0 ? bx(bi, best.index) + barW / 2 : cx(best.index);
                // kept inside the chart: a long callout ("Best: Sep–Dec") on the last month would run off the right edge
                const half = (textWidth(best.label, plan!.pt) * scale) / 2;
                const x = Math.max(padL + half, Math.min(width - 2 * fontScale - half, x0));
                const base = labelY(best.series, best.value) - (el.showValues ? lfs * 1.2 : 0);
                return <SvgText x={x} y={base} fontSize={lfs} fontWeight="700" fill={calloutColor(el, theme)} textAnchor="middle">{best.label}</SvgText>;
            })()}
            {el.categories.map((c, i) => (plan && i % plan.catEvery !== 0 ? null :
                <SvgText key={`c${i}`} x={cx(i)} y={height - 6 * fontScale} fontSize={fs} fill={theme.bodyColor} textAnchor="middle">{c}</SvgText>
            ))}
        </Svg>
    );
});
