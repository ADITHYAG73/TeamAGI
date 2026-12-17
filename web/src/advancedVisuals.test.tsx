import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AttentionDial, BackpropChain, ConvWindow, DiffusionGrid, EmbedPlane, RagMap } from './advancedVisuals';
import { LESSON_BY_ID } from './content';

const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe('advanced lesson visuals render with the right numbers', () => {
  it('backprop chain: default w = 0.5 shows the chain-rule product and loss', () => {
    const out = html(<BackpropChain />);
    expect(out).toContain('role="img"');
    expect(out).toContain('dL/dw = 2(a−y) · a(1−a) · x');
    expect(out).toContain('−0.212');
    expect(out).toContain('0.0723');
    expect(out).toContain('0.731');
    expect(out).toContain('Apply step');
  });

  it('embedding plane: default king vs queen shows cos ≈ 0.990', () => {
    const out = html(<EmbedPlane />);
    expect(out).toContain('cos(king, queen)');
    expect(out).toContain('0.990');
    expect(out).toContain('×2 length');
    expect(out).toContain('cos = dot / (‖a‖·‖b‖)');
  });

  it('attention dial: q = [1, 0] shows scores and softmax weights summing to 1', () => {
    const out = html(<AttentionDial />);
    expect(out).toContain('0.5636');
    expect(out).toContain('0.2073');
    expect(out).toContain('0.2291');
    expect(out).toContain('Σ weights = 1.000');
    expect(out).toContain('score = q·k');
  });

  it('convolution window: top-left patch gives running sum −4 and the cross-correlation note', () => {
    const out = html(<ConvWindow />);
    // full expansion lives in the equation line; cells show compact product labels ("= −5")
    expect(out).toContain('out[0][0] = 1×1 + 2×0 + 4×0 + 5×(−1)');
    expect(out).toContain('= 1</text>');
    expect(out).toContain('= −5</text>');
    expect(out).toContain('cross-correlation (no kernel flip)');
    expect(out).toContain('out[0][0]');
    expect(out).toContain('−4');
  });

  it('diffusion grid: shows the forward formula and both signal and noise bars', () => {
    const out = html(<DiffusionGrid />);
    expect(out).toContain('x_t = √α·x₀ + √(1−α)·ε');
    expect(out).toContain('signal α');
    expect(out).toContain('noise 1−α');
    expect(out).toContain('Denoise');
    expect(out).toContain('Add noise');
  });

  it('RAG map: default password query ranks C1 first, top-3 context, cited answer', () => {
    const out = html(<RagMap />);
    expect(out).toContain('How do I reset my password?');
    expect(out).toContain('+0.993');
    expect(out).toContain('top-k = 3');
    expect(out).toContain('context sent to the model (top-3)');
    expect(out).toContain('Open Settings › Security and choose Reset password [1].');
    expect(out).toContain('Your new password must be at least 12 characters [2].');
    expect(out).not.toContain('Shipping takes 3 days [4]');
  });
});

describe('advanced lessons are wired to their visuals', () => {
  const expected: Record<string, string> = {
    backprop: 'backprop_chain',
    embeddings: 'embed_plane',
    attention: 'attention_dial',
    convolution: 'conv_window',
    diffusion: 'diffusion_grid',
    rag: 'rag_map',
  };

  it('each advanced lesson explore step is a pick_one with its visual', () => {
    for (const [lessonId, visualType] of Object.entries(expected)) {
      const lesson = LESSON_BY_ID[lessonId as keyof typeof LESSON_BY_ID];
      expect(lesson, lessonId).toBeDefined();
      const explore = lesson.steps.find((s) => s.kind === 'explore');
      expect(explore, `${lessonId}.explore`).toBeDefined();
      expect(explore?.interaction.type).toBe('pick_one');
      if (explore?.interaction.type === 'pick_one') {
        expect(explore.interaction.visual).toEqual({ type: visualType });
      }
    }
  });

  it('the new RAG lesson is lesson 11 with four steps and a stretch', () => {
    const rag = LESSON_BY_ID.rag;
    expect(rag.number).toBe(11);
    expect(rag.title).toBe('Retrieval & RAG');
    expect(rag.concept).toBe('Vector databases');
    expect(rag.steps.map((s) => s.kind)).toEqual(['hook', 'explore', 'check', 'code']);
    expect(rag.stretch?.id).toBe('rag.stretch');
    expect(rag.steps.flatMap((s) => s.conceptIds)).toEqual(expect.arrayContaining(['rag.embed', 'rag.retrieve', 'rag.ground']));
  });
});
