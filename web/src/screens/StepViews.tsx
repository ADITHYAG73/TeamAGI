// Renders one step's interaction from content data, composing primitives + shared visuals.
import { useMemo, useState } from 'react';
import { DAY_11, DAYS, STACK_TWO } from '../content';
import {
  DIVERGE_LOSS,
  fitLine,
  gdStep,
  isDiverged,
  runGd,
  trainLoss,
  trainToLine,
  TRAIN_CENTER,
  TRAIN_SCALE,
  type TrainPoint,
  type Weights,
} from '../math';
import { CupsPlot, PlanePlot, boundaryHalfPlane, day11Probability, neuronHalfPlane } from '../plots';
import {
  Explain,
  GEN_SEEDS,
  PickOne,
  PlotParamBoundary,
  PlotParamLine,
  PlotParamWeights,
  ScrubSteps,
  TapToPredict,
  TINY_LM,
  TokenReveal,
} from '../primitives';
import { generate } from '../math';
import { haptic, playTap } from '../feedbackFx';
import type { AnswerPayload, Session, Step, Visual } from '../types';

/** Tactile tap feedback for option picks (sound + haptic, both user-toggleable). */
export function tapFeedback(): void {
  playTap();
  haptic('tap');
}
import { LossCurve, LossSurface, ProbabilityBars, TokenStrip, type HalfPlane } from '../visuals';
import { AttentionDial, BackpropChain, ConvWindow, DiffusionGrid, EmbedPlane, RagMap } from '../advancedVisuals';

// ------------------------------------------------------------------ initial answers

export function initialAnswer(step: Step): AnswerPayload | null {
  const it = step.interaction;
  switch (it.type) {
    case 'plot_line':
      return { kind: 'line', ...it.initial };
    case 'plot_boundary':
      return { kind: 'boundary', ...it.initial };
    case 'neuron':
      return { kind: 'weights', ...it.initial };
    case 'train':
      return { kind: 'training', lrsTried: [], bestLoss: trainLoss(0, 0, DAYS), diverged: false, steps: 0 };
    case 'token_reveal':
      return { kind: 'tokens', tokens: [], temperatures: [] };
    case 'explain':
      return { kind: 'free_text', text: '' };
    default:
      return null;
  }
}

export function canSubmit(a: AnswerPayload | null): boolean {
  if (!a) return false;
  if (a.kind === 'free_text') return a.text.trim().length >= 3;
  return true;
}

// ------------------------------------------------------------------ visuals referenced by content

const DEFAULT_BOUNDARY = { slope: 0, intercept: 23.5 };

function carriedBoundary(carried: Session['carried']) {
  const b = carried['classification.explore'];
  return b && b.kind === 'boundary' ? { slope: b.slope, intercept: b.intercept } : DEFAULT_BOUNDARY;
}

function carriedWeights(carried: Session['carried']): Weights {
  const w = carried['neuron.explore'];
  return w && w.kind === 'weights' ? { wTemp: w.wTemp, wPrice: w.wPrice, bias: w.bias } : { wTemp: 1, wPrice: 0, bias: -23.5 };
}

/** "Many neurons": tangent half-planes of a convex curve temp > 23.5 + 4·max(0, price − 3)². */
function manyNeuronRegion(): HalfPlane[] {
  const g = (p: number) => 23.5 + 4 * Math.max(0, p - 3) ** 2;
  const dg = (p: number) => 8 * Math.max(0, p - 3);
  const planes: HalfPlane[] = [{ a: 0, b: 1, c: -23.5 }];
  for (let p0 = 3.1; p0 <= 4.6; p0 += 0.15) planes.push({ a: -dg(p0), b: 1, c: -(g(p0) - dg(p0) * p0) });
  return planes;
}
const MANY = manyNeuronRegion();
const regionCorrect = (region: HalfPlane[]) =>
  DAYS.filter((d) => region.every((h) => h.a * d.price + h.b * d.tempC + h.c > 0) === d.soldOut).length;

function NeuronStack({ carried }: { carried: Session['carried'] }) {
  const [n, setN] = useState(0);
  const one = neuronHalfPlane(carriedWeights(carried));
  const regions = [[one], STACK_TWO.map(neuronHalfPlane), MANY];
  const region = regions[n];
  const right = regionCorrect(region);
  return (
    <div className="explore">
      <PlanePlot region={region} line={n === 0 ? one : null} showErrors height={200} summary={`${['1 neuron', '2 neurons', 'many neurons'][n]}: ${right} of 10 right.`} />
      <div className="metric-row">
        <span className="metric">
          {['1 neuron: a straight line', '2 neurons: a corner', 'many: a curve'][n]}
        </span>
        <span className="metric">
          <strong className={right === 10 ? 'ok' : ''}>{right}/10</strong>
        </span>
      </div>
      <ScrubSteps label="Neurons" value={n} max={2} onChange={setN} format={(v) => ['1', '2', 'many'][v]} ticks={['1', '2', 'many']} />
    </div>
  );
}

function LossCompare() {
  const fit = fitLine(DAYS);
  const slow = useMemo(() => runGd({ w: 0, b: 0 }, 0.3, 25, DAYS), []);
  const fast = useMemo(() => runGd({ w: 0, b: 0 }, 2, 25, DAYS), []);
  return (
    <div className="explore">
      <LossSurface
        ariaLabel="Loss surface over weight and bias with two training paths: learning rate 0.3 reaches the bottom, 2.0 zig-zags outward"
        lossAt={(w, b) => trainLoss(w, b, DAYS)}
        wDomain={[-5, 30]}
        bDomain={[-10, 60]}
        minimum={{ w: fit.slope * TRAIN_SCALE, b: fit.slope * TRAIN_CENTER + fit.intercept }}
        paths={[
          { label: 'lr 0.3', tone: 'blue', points: slow },
          { label: 'lr 2.0', tone: 'red', points: fast },
        ]}
        height={170}
      />
      <LossCurve
        ariaLabel="Loss per step for learning rates 0.3 and 2.0"
        maxSteps={25}
        series={[
          { label: 'lr 0.3', tone: 'blue', values: slow.map((p) => p.loss) },
          { label: 'lr 2.0', tone: 'red', values: fast.map((p) => p.loss) },
        ]}
        height={96}
      />
      <p className="legend">
        <span className="key key-blue" /> lr 0.3 <span className="key key-red" /> lr 2.0
      </p>
    </div>
  );
}

function TokenPrompt({ context }: { context: string[] }) {
  const rows = [0.2, 2].map((t) => ({ t, lines: GEN_SEEDS.map((s) => generate(TINY_LM, context, t, s)) }));
  return (
    <div className="gen-compare">
      {rows.map((r) => (
        <div key={r.t}>
          <h4>Temperature {r.t}</h4>
          <ol className="gen-list">
            {r.lines.map((l, i) => (
              <li key={i}>
                <span className="muted">{context.join(' ')}</span> {l.join(' ')}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

export function VisualView({ visual, carried, showBoundary }: { visual: Visual; carried: Session['carried']; showBoundary: boolean }) {
  switch (visual.type) {
    case 'cups_probe':
      return <CupsPlot probe={{ tempC: visual.probeTemp }} />;
    case 'boundary_day': {
      if (!showBoundary) return <PlanePlot region={[]} newDay={{ ...visual.newDay, label: 'day 11 ?' }} />;
      const b = carriedBoundary(carried);
      const hp = boundaryHalfPlane(b.slope, b.intercept);
      const p = day11Probability(b.slope, b.intercept);
      return (
        <PlanePlot
          region={[hp]}
          line={hp}
          newDay={{ ...visual.newDay, label: `day 11 · ${Math.round(p * 100)}%` }}
          summary={`Your boundary. Day 11 (${DAY_11.tempC} °C, $${DAY_11.price.toFixed(2)}) is ${p > 0.5 ? 'above' : 'below'} the line.`}
          height={210}
        />
      );
    }
    case 'neuron_stack':
      return <NeuronStack carried={carried} />;
    case 'loss_compare':
      return <LossCompare />;
    case 'token_prompt':
      return <TokenPrompt context={visual.context} />;
    case 'question_bars':
      return (
        <div className="explore">
          <TokenStrip tokens={[...visual.context.split(' '), 'ran']} fixed={visual.context.split(' ').length} ariaLabel="The generation in the question" />
          <ProbabilityBars ariaLabel={`Next-token bars after "${visual.context}"`} items={visual.bars} />
        </div>
      );
    case 'backprop_chain':
      return <BackpropChain />;
    case 'embed_plane':
      return <EmbedPlane />;
    case 'attention_dial':
      return <AttentionDial />;
    case 'conv_window':
      return <ConvWindow />;
    case 'diffusion_grid':
      return <DiffusionGrid />;
    case 'rag_map':
      return <RagMap />;
  }
}

// ------------------------------------------------------------------ Training explorer (L4)

const START = { w: 0, b: 0 };

function TrainExplorer(props: {
  lrChoices: number[];
  maxSteps: number;
  value: Extract<AnswerPayload, { kind: 'training' }>;
  onChange: (v: AnswerPayload) => void;
  locked?: boolean;
}) {
  const [lr, setLr] = useState(0.3);
  const [path, setPath] = useState<TrainPoint[]>(() => [{ ...START, loss: trainLoss(START.w, START.b, DAYS) }]);
  const [cursor, setCursor] = useState(0);
  const last = path[path.length - 1];
  const diverged = isDiverged(last.loss);
  const shown = path[Math.min(cursor, path.length - 1)];
  const line = trainToLine(shown.w, shown.b);

  const step = (k: number) => {
    if (props.locked || diverged) return;
    const next = [...path];
    for (let i = 0; i < k && next.length <= props.maxSteps; i++) {
      const p = gdStep(next[next.length - 1], lr, DAYS);
      next.push(p);
      if (isDiverged(p.loss)) break;
    }
    setPath(next);
    setCursor(next.length - 1);
    const losses = next.map((p) => p.loss).filter(Number.isFinite);
    props.onChange({
      kind: 'training',
      lrsTried: props.value.lrsTried.includes(lr) ? props.value.lrsTried : [...props.value.lrsTried, lr],
      bestLoss: Math.min(props.value.bestLoss, ...losses),
      diverged: props.value.diverged || isDiverged(next[next.length - 1].loss),
      steps: props.value.steps + (next.length - path.length),
    });
  };
  const reset = () => {
    setPath([{ ...START, loss: trainLoss(START.w, START.b, DAYS) }]);
    setCursor(0);
  };
  const lossText = isDiverged(shown.loss) ? 'exploded' : shown.loss >= 1000 ? `${(shown.loss / 1000).toFixed(1)}k` : shown.loss.toFixed(1);

  return (
    <div className="explore">
      <CupsPlot line={line} residuals height={190} summary={`Step ${cursor}: loss ${lossText}.`} />
      <div className="metric-row" aria-live="polite">
        <span className="metric">
          Step <strong>{cursor}</strong>
        </span>
        <span className="metric">
          Loss <strong className={isDiverged(shown.loss) || shown.loss > path[0].loss ? 'err' : shown.loss < 14 ? 'ok' : ''}>{lossText}</strong>
        </span>
      </div>
      <LossCurve ariaLabel="Loss over training steps" maxSteps={Math.max(10, path.length - 1)} series={[{ label: 'run', tone: diverged ? 'red' : 'blue', values: path.map((p) => p.loss) }]} cursor={cursor} height={90} />
      <div className="seg" role="radiogroup" aria-label="Learning rate">
        <span className="seg-label">Learning rate</span>
        {props.lrChoices.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={lr === c} className={'seg-btn' + (lr === c ? ' on' : '') + (c > 1 ? ' hot' : '')} onClick={() => setLr(c)} disabled={props.locked}>
            {c}
          </button>
        ))}
      </div>
      <div className="btn-row">
        <button type="button" className="btn secondary" onClick={() => step(1)} disabled={props.locked || diverged || path.length > props.maxSteps}>
          Take a step
        </button>
        <button type="button" className="btn secondary" onClick={() => step(10)} disabled={props.locked || diverged || path.length > props.maxSteps}>
          ×10
        </button>
        <button type="button" className="btn secondary" onClick={reset} disabled={props.locked}>
          Reset
        </button>
      </div>
      {diverged && <p className="caption err-text">Loss exploded past {DIVERGE_LOSS.toLocaleString()} — each step overshot the bottom. Reset and try a smaller rate.</p>}
      {path.length > 1 && <ScrubSteps label="Scrub steps" value={cursor} max={path.length - 1} onChange={setCursor} />}
    </div>
  );
}

// ------------------------------------------------------------------ StepBody

export function StepBody(props: {
  step: Step;
  answer: AnswerPayload | null;
  onAnswer: (a: AnswerPayload) => void;
  locked: boolean;
  verdict: 'correct' | 'incorrect' | null;
  carried: Session['carried'];
}) {
  const { step, answer, onAnswer, locked } = props;
  const it = step.interaction;
  const a = answer ?? initialAnswer(step);
  switch (it.type) {
    case 'pick_one':
      return (
        <>
          {it.visual && <VisualView visual={it.visual} carried={props.carried} showBoundary />}
          <PickOne
            name={step.id}
            options={it.options}
            value={a?.kind === 'choice' ? a.optionId : null}
            onChange={(optionId) => {
              tapFeedback();
              onAnswer({ kind: 'choice', optionId });
            }}
            locked={locked}
            verdict={props.verdict}
          />
        </>
      );
    case 'tap_to_predict':
      return (
        <TapToPredict
          visual={<VisualView visual={it.visual} carried={props.carried} showBoundary={false} />}
          options={it.options}
          value={a?.kind === 'choice' ? a.optionId : null}
          onChange={(optionId) => {
            tapFeedback();
            onAnswer({ kind: 'choice', optionId });
          }}
          locked={locked}
          verdict={props.verdict}
        />
      );
    case 'plot_line':
      if (a?.kind !== 'line') return null;
      return <PlotParamLine value={a} onChange={(v) => onAnswer({ kind: 'line', ...v })} locked={locked} />;
    case 'plot_boundary':
      if (a?.kind !== 'boundary') return null;
      return <PlotParamBoundary value={a} onChange={(v) => onAnswer({ kind: 'boundary', ...v })} locked={locked} />;
    case 'neuron':
      if (a?.kind !== 'weights') return null;
      return <PlotParamWeights value={a} onChange={(v) => onAnswer({ kind: 'weights', ...v })} locked={locked} />;
    case 'train':
      if (a?.kind !== 'training') return null;
      return <TrainExplorer lrChoices={it.lrChoices} maxSteps={it.maxSteps} value={a} onChange={onAnswer} locked={locked} />;
    case 'token_reveal':
      if (a?.kind !== 'tokens') return null;
      return <TokenReveal context={it.context} value={a} onChange={(v) => onAnswer({ kind: 'tokens', ...v })} locked={locked} />;
    case 'explain':
      return (
        <>
          {it.visual && <VisualView visual={it.visual} carried={props.carried} showBoundary />}
          <Explain
            label={step.prompt}
            value={a?.kind === 'free_text' ? a.text : ''}
            onChange={(text) => onAnswer({ kind: 'free_text', text })}
            placeholder={it.placeholder}
            maxChars={it.maxChars}
            locked={locked}
          />
        </>
      );
    case 'code':
      // Code steps are rendered by LessonPlayer via PySandbox (needs the sandbox lifecycle).
      return null;
  }
}
