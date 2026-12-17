// Interaction tests for the advanced lesson visuals (buttons, steppers, presets) in jsdom.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AttentionDial, BackpropChain, ConvWindow, DiffusionGrid, EmbedPlane, RagMap } from './advancedVisuals';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const btn = (text: string) => {
  const b = [...host.querySelectorAll('button')].find((el) => el.textContent?.includes(text));
  if (!b) throw new Error(`no button with text ${text}`);
  return b as HTMLButtonElement;
};
const click = (text: string) => act(() => btn(text).click());
const text = () => host.textContent ?? '';

describe('BackpropChain interactions', () => {
  it('Apply step moves w up (gradient is negative) and lowers the loss; Reset restores w = 0.5', async () => {
    await act(async () => root.render(<BackpropChain />));
    expect(text()).toContain('−0.212');
    expect(text()).toContain('0.0723');
    await click('Apply step');
    // w = 0.5 − 0.5 × (−0.2115) = 0.6058 (shown as 0.606 at 3 decimals); loss drops to 0.0526
    expect(text()).toContain('× w = 0.606');
    expect(text()).toContain('0.0526');
    expect(text()).toContain('gradient < 0');
    await click('Reset');
    expect(text()).toContain('0.0723');
    expect(text()).toContain('Apply step');
  });
});

describe('EmbedPlane interactions', () => {
  it('×2 length leaves the cosine unchanged; selecting banana shows cos ≈ −0.729', async () => {
    await act(async () => root.render(<EmbedPlane />));
    expect(text()).toContain('0.990');
    await click('×2 length');
    expect(text()).toContain('2·queen');
    expect(text()).toContain('0.990');
    expect(text()).toContain('Doubling the length changes both the dot product');
    await click('banana');
    expect(text()).toContain('−0.729');
    await click('↻ +15°');
    expect(text()).toContain('angle');
  });

  it('×2 length doubles whichever vector is selected (banana too), matching the cosine readout', async () => {
    await act(async () => root.render(<EmbedPlane />));
    await click('banana');
    await click('×2 length');
    expect(text()).toContain('2·banana');
    expect(text()).toContain('cos(king, 2·banana)');
    // cosine is scale-invariant: 2·banana still scores −0.729 against king
    expect(text()).toContain('−0.729');
  });
});

describe('AttentionDial interactions', () => {
  it('presets change scores and weights, which always sum to 1.000', async () => {
    await act(async () => root.render(<AttentionDial />));
    expect(text()).toContain('0.5636');
    expect(text()).toContain('Σ weights = 1.000');
    await click('q = [0, 1]');
    // q·street = 1 → street has the largest weight now
    expect(text()).toContain('Σ weights = 1.000');
    const rowText = host.querySelector('.att-rows')?.textContent ?? '';
    const weights = [...host.querySelectorAll('.att-weight')].map((el) => Number(el.textContent));
    expect(weights).toHaveLength(3);
    expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 3);
    expect(weights[1]).toBeGreaterThan(weights[0]);
    expect(rowText).toContain('street');
  });
});

describe('ConvWindow interactions', () => {
  it('Next position moves the window and updates the output cell; Vertical edge gives −3', async () => {
    await act(async () => root.render(<ConvWindow />));
    expect(text()).toContain('out[0][0]');
    expect(text()).toContain('cross-correlation (no kernel flip)');
    await click('Next position');
    expect(text()).toContain('out[0][1]');
    // 2×1 + 3×0 + 5×0 + 6×(−1) = −4
    expect(text()).toContain('2×1');
    await click('Vertical edge');
    // out[0][1] = 2×1 + 6×(−1) = −4; move back to [0][0] = 1 − 4 = −3
    await click('Prev position');
    expect(text()).toContain('1×1');
    expect(text()).toContain('−3');
    await click('Blur');
    expect(text()).toContain('1×0.25 + 2×0.25');
    // in-cell product label (compact so it never overflows its 45px cell)
    expect(text()).toContain('= 0.25');
  });
});

describe('DiffusionGrid interactions', () => {
  it('Denoise plays alpha from 0 to 1; Add noise plays it back to 0', async () => {
    vi.useFakeTimers();
    await act(async () => root.render(<DiffusionGrid />));
    expect(text()).toContain('signal α = 0.50');
    await act(async () => {
      btn('Denoise').click();
    });
    expect(text()).toContain('Denoising');
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(text()).toContain('signal α = 1.00');
    expect(text()).toContain('noise 1−α = 0.00');
    await act(async () => {
      btn('Add noise').click();
    });
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(text()).toContain('signal α = 0.00');
    expect(text()).toContain('noise 1−α = 1.00');
  });
});

describe('RagMap interactions', () => {
  it('preset query "I forgot my login" ranks C1 first with no shared words; top-k stepper adds chunks', async () => {
    await act(async () => root.render(<RagMap />));
    expect(text()).toContain('+0.993');
    expect(text()).toContain('top-k = 3');
    await click('I forgot my login');
    const rows = [...host.querySelectorAll('.rag-row')].map((r) => r.textContent ?? '');
    expect(rows[0]).toContain('C1');
    expect(rows[0]).toContain('+0.989');
    expect(rows[1]).toContain('C2');
    expect(host.querySelector('.rag-answer')?.textContent).not.toContain('Shipping takes 3 days');
    const inc = host.querySelector('button[aria-label="Increase top-k"]') as HTMLButtonElement;
    await act(async () => inc.click());
    expect(text()).toContain('top-k = 4');
    expect(host.querySelector('.rag-answer')?.textContent).toContain('Shipping takes 3 days [4]');
    const dec = host.querySelector('button[aria-label="Decrease top-k"]') as HTMLButtonElement;
    await act(async () => dec.click());
    await act(async () => dec.click());
    await act(async () => dec.click());
    expect(text()).toContain('top-k = 1');
    expect(host.querySelector('.rag-answer')?.textContent).toContain('Open Settings › Security and choose Reset password [1].');
  });

  it('a query that lands on a chunk rings the chunk instead of covering it', async () => {
    await act(async () => root.render(<RagMap />));
    await click('I want a refund');
    // default query sits off the chunks: amber dot with the letter inside
    const ringAfter = host.querySelector('.adv-svg circle[stroke="#F5A524"][fill="none"]');
    expect(ringAfter).not.toBeNull();
    const rows = [...host.querySelectorAll('.rag-row')].map((r) => r.textContent ?? '');
    expect(rows[0]).toContain('C3');
    expect(rows[0]).toContain('+1.000');
    expect(rows[0]).toContain('[1]');
    // the chunk label stays visible under the ring
    expect(host.querySelector('.adv-svg')?.textContent).toContain('C3');
  });
});
