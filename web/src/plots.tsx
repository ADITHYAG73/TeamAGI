// The two canvases of the spine, built on the one shared ScatterPlot.
//   CupsPlot  — x = temperature (amber), y = cups sold (blue). Lessons 1 & 4.
//   PlanePlot — x = price, y = temperature (higher = hotter), blue = sold out. Lessons 2 & 3.
import type { ReactNode } from 'react';
import { DAYS, DAY_11, DOMAINS } from './content';
import { boundaryProbability } from './math';
import { ScatterPlot, type HalfPlane, type Handle, type Scale, type ScatterPoint } from './visuals';

export const HANDLE_X = { cups: [18, 33] as const, plane: [1.75, 4.25] as const };

export function CupsPlot(props: {
  line?: { slope: number; intercept: number } | null;
  residuals?: boolean;
  probe?: { tempC: number; showPrediction?: boolean } | null;
  handles?: boolean;
  onHandleMove?: (id: string, y: number) => void;
  summary?: string;
  height?: number;
  children?: (s: Scale) => ReactNode;
}) {
  const { line } = props;
  const yAt = (t: number) => (line ? line.slope * t + line.intercept : 0);
  const handles: Handle[] | undefined =
    props.handles && line
      ? HANDLE_X.cups.map((x, i) => ({ id: i === 0 ? 'left' : 'right', x, y: yAt(x), label: `Line height at ${x} °C (cups)` }))
      : undefined;
  return (
    <ScatterPlot
      ariaLabel="Scatter plot of cups sold against temperature for ten days"
      summary={props.summary}
      xDomain={DOMAINS.cups.x}
      yDomain={DOMAINS.cups.y}
      xLabel="temperature °C →"
      yLabel="cups sold"
      xTicks={[15, 20, 25, 30, 35]}
      yTicks={[0, 10, 20, 30, 40, 50]}
      points={DAYS.map((d) => ({
        id: d.day,
        x: d.tempC,
        y: d.cups,
        tone: 'pos' as const,
        ring: d.day === 7 && props.residuals ? ('focus' as const) : undefined,
        label: d.day === 7 && props.residuals ? 'day 7' : undefined,
      }))}
      line={line ? { a: line.slope, b: -1, c: line.intercept } : null}
      residuals={props.residuals && line ? DAYS.map((d) => ({ x: d.tempC, y: d.cups, yHat: yAt(d.tempC) })) : undefined}
      probe={
        props.probe
          ? {
              x: props.probe.tempC,
              label: props.probe.showPrediction && line ? `${props.probe.tempC} °C → ${Math.round(yAt(props.probe.tempC))} cups` : `${props.probe.tempC} °C ?`,
              y: props.probe.showPrediction && line ? yAt(props.probe.tempC) : undefined,
            }
          : null
      }
      handles={handles}
      handleStep={0.5}
      onHandleMove={props.onHandleMove}
      height={props.height}
    >
      {props.children}
    </ScatterPlot>
  );
}

/** Boundary as a half-plane on the (price, temp) plane. */
export const boundaryHalfPlane = (slope: number, intercept: number): HalfPlane => ({ a: -slope, b: 1, c: -intercept });
export const neuronHalfPlane = (w: { wTemp: number; wPrice: number; bias: number }): HalfPlane => ({ a: w.wPrice, b: w.wTemp, c: w.bias });
const onSide = (h: HalfPlane, d: { price: number; tempC: number }) => h.a * d.price + h.b * d.tempC + h.c > 0;

export function PlanePlot(props: {
  region: HalfPlane[];
  /** Draw the model line (single-boundary case). */
  line?: HalfPlane | null;
  newDay?: { tempC: number; price: number; label?: string } | null;
  showErrors?: boolean;
  handles?: Handle[];
  onHandleMove?: (id: string, y: number) => void;
  onPointTap?: (id: number | string) => void;
  selected?: number | null;
  summary?: string;
  height?: number;
}) {
  const predict = (d: { price: number; tempC: number }) => props.region.length > 0 && props.region.every((h) => onSide(h, d));
  const pts: ScatterPoint[] = DAYS.map((d) => {
    const wrong = props.showErrors && predict(d) !== d.soldOut;
    return {
      id: d.day,
      x: d.price,
      y: d.tempC,
      tone: d.soldOut ? 'pos' : 'neg',
      ring: wrong ? 'error' : props.selected === d.day ? 'focus' : undefined,
      label: d.day === 7 || props.selected === d.day ? `day ${d.day}` : undefined,
    };
  });
  if (props.newDay) {
    pts.push({ id: 'new', x: props.newDay.price, y: props.newDay.tempC, tone: 'unknown', label: props.newDay.label ?? '?' });
  }
  return (
    <ScatterPlot
      ariaLabel="Ten days plotted by price (across) and temperature (up). Blue dots sold out; the shaded side is where the model predicts sold out."
      summary={props.summary}
      xDomain={DOMAINS.plane.x}
      yDomain={DOMAINS.plane.y}
      xLabel="price $ →"
      yLabel="temperature °C"
      xTicks={[2, 3, 4]}
      yTicks={[20, 25, 30, 35]}
      formatX={(v) => `$${v}`}
      points={pts}
      shade={props.region}
      line={props.line}
      handles={props.handles}
      handleStep={0.25}
      onHandleMove={props.onHandleMove}
      onPointTap={props.onPointTap}
      height={props.height}
    />
  );
}

/** Probability shown on the L2 "day 11 · N%" label: always the shared DAY_11 point (26 °C, $2.50). */
export function day11Probability(slope: number, intercept: number) {
  return boundaryProbability(DAY_11, slope, intercept);
}
