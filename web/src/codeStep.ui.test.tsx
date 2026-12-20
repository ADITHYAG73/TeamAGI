// Code-step integration: LessonPlayer renders PySandbox, gates Continue on all tests passing,
// persists a free_text attempt with the code, and never calls the Coach.
import { act, useMemo, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PyRunResult, PythonRuntime } from './pyodide';

vi.mock('./pyodide', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./pyodide')>();
  return { ...actual, loadPyodideRuntime: vi.fn() };
});

import { LESSON_BY_ID } from './content';
import { LessonPlayer } from './LessonPlayer';
import { sessionReducer, startSession, type SessionEvent } from './machine';
import { loadPyodideRuntime } from './pyodide';
import { Store } from './storage';
import type { AttemptRecord } from './types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const loader = vi.mocked(loadPyodideRuntime);
const PASS_MARK = 'gap * gap';

function fakeRuntime(): PythonRuntime {
  return {
    version: 'fake',
    async run(code: string): Promise<PyRunResult> {
      // ONLY_TWO makes the third test (the symmetry check) fail so the run is partial (2 of 3).
      if (code.includes('ONLY_TWO') && code.includes('mean_squared_error([2, 4]')) return { ok: false, stdout: '', stderr: '', error: 'AssertionError' };
      if (code.includes(PASS_MARK)) return { ok: true, stdout: '', stderr: '' };
      return {
        ok: false,
        stdout: '',
        stderr: '',
        error: 'Traceback (most recent call last):\n  File "<exec>", line 5, in <module>\nAssertionError',
      };
    },
  };
}

let host: HTMLDivElement;
let root: Root;
let attempts: AttemptRecord[];
let events: SessionEvent[];
let fetchSpy: ReturnType<typeof vi.fn>;

function Harness() {
  const lesson = LESSON_BY_ID.regression;
  const [session, setSession] = useState(() => startSession('regression', 3));
  const [localAttempts, setLocalAttempts] = useState<AttemptRecord[]>([]);
  const store = useMemo(() => Store.inMemory(), []);
  const dispatch = (e: SessionEvent) => {
    events.push(e);
    setSession((s) => sessionReducer(s, e));
  };
  return (
    <LessonPlayer
      lesson={lesson}
      session={session}
      learnerId="x"
      attempts={localAttempts}
      online={true}
      store={store}
      dispatch={dispatch}
      onAttempt={(a) => {
        attempts.push(a);
        setLocalAttempts((p) => [...p, a]);
      }}
      onExit={() => {}}
      onComplete={() => {}}
      nextLesson={LESSON_BY_ID.classification}
    />
  );
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  attempts = [];
  events = [];
  loader.mockReset();
  loader.mockResolvedValue(fakeRuntime());
  fetchSpy = vi.fn();
  globalThis.fetch = fetchSpy as unknown as typeof fetch;
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const flush = () => act(async () => {});
const footerButtons = () => [...host.querySelectorAll('.action-bar button')] as HTMLButtonElement[];
const buttonByText = (text: string) => {
  const b = [...host.querySelectorAll('button')].find((el) => el.textContent?.includes(text));
  if (!b) throw new Error(`no button with text ${text}`);
  return b as HTMLButtonElement;
};

async function waitFor<T>(fn: () => T | null | undefined | false, timeout = 2000): Promise<T> {
  const start = Date.now();
  for (;;) {
    let value: T | null | undefined | false = null;
    await act(async () => {
      value = fn();
    });
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error('waitFor timed out');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
}

function typeCode(value: string) {
  const el = host.querySelector('textarea') as HTMLTextAreaElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('LessonPlayer code step', () => {
  it('renders the Python sandbox, 4-step progress, and gates Continue until tests pass', async () => {
    await act(async () => root.render(<Harness />));
    await flush();
    await waitFor(() => host.querySelector('.pysb') && !buttonByText('Run tests').disabled);

    // Step chrome reflects 4-step lessons.
    expect(host.querySelector('.step-kind')?.textContent).toBe('Code');
    const seg = host.querySelector('.segments')!;
    expect(seg.getAttribute('aria-valuemax')).toBe('4');
    expect(seg.getAttribute('aria-valuenow')).toBe('4');
    expect(seg.getAttribute('aria-label')).toBe('Step 4 of 4');
    expect(host.querySelectorAll('.seg-bar')).toHaveLength(4);

    // No Hint/Check footer for code steps; Continue is disabled until all tests pass.
    expect(() => buttonByText('Check')).toThrow();
    expect(footerButtons().map((b) => b.textContent)).toEqual(['Continue']);
    expect(footerButtons()[0].disabled).toBe(true);
    expect(host.querySelector('.pysb-pseudo li')).toBeTruthy();
    expect(host.querySelector('textarea')?.value).toContain('mean_squared_error');
  });

  it('a failing run shows the oops verdict, Try again, and does not submit', async () => {
    await act(async () => root.render(<Harness />));
    await flush();
    await waitFor(() => !buttonByText('Run tests').disabled);

    await act(async () => buttonByText('Run tests').click());
    await waitFor(() => host.querySelector('.verdict-incorrect'));
    expect(host.querySelector('.verdict-incorrect')?.textContent).toContain('Not yet');
    expect(footerButtons().map((b) => b.textContent)).toEqual(['Try again', 'Continue']);
    expect(footerButtons()[1].disabled).toBe(true);
    expect(events.some((e) => e.type === 'SUBMITTED')).toBe(false);
    // The failed run is recorded so mastery reflects it.
    expect(attempts).toHaveLength(1);
    expect(attempts[0].outcome).toBe('incorrect');
  });

  it('a partial run (2 of 3 tests) shows the partial verdict and records a partial attempt', async () => {
    await act(async () => root.render(<Harness />));
    await flush();
    await waitFor(() => !buttonByText('Run tests').disabled);

    typeCode(`# ONLY_TWO\ndef mean_squared_error(pred, actual):\n    total = 0.0\n    for p, a in zip(pred, actual):\n        gap = p - a\n        total += gap * gap\n    return total / len(pred)`);
    await flush();
    await act(async () => buttonByText('Run tests').click());
    await waitFor(() => host.querySelector('.verdict-partial'));
    expect(host.querySelector('.verdict-partial')?.textContent).toContain('Almost — 2 of 3 tests passed');
    expect(host.querySelector('.verdict-partial')?.textContent).toContain('Some tests pass');
    expect(events.some((e) => e.type === 'SUBMITTED')).toBe(false);
    expect(footerButtons()[1].disabled).toBe(true);
    expect(attempts).toHaveLength(1);
    expect(attempts[0].outcome).toBe('partial');
    expect(attempts[0].score).toBe(0.5);
  });

  it('all tests passing submits the step, persists a free_text code attempt, shows the aha and Finish lesson', async () => {
    await act(async () => root.render(<Harness />));
    await flush();
    await waitFor(() => !buttonByText('Run tests').disabled);

    typeCode(`def mean_squared_error(pred, actual):\n    total = 0.0\n    for p, a in zip(pred, actual):\n        gap = p - a\n        total += gap * gap\n    return total / len(pred)`);
    await flush();
    await act(async () => buttonByText('Run tests').click());
    await waitFor(() => host.querySelector('.verdict-correct'));

    const submitted = events.find((e) => e.type === 'SUBMITTED');
    expect(submitted && submitted.type === 'SUBMITTED' && submitted.result.outcome).toBe('correct');
    expect(attempts).toHaveLength(1);
    expect(attempts[0].stepId).toBe('regression.code');
    expect(attempts[0].outcome).toBe('correct');
    expect(attempts[0].answer.kind).toBe('free_text');
    expect(attempts[0].answer.kind === 'free_text' && attempts[0].answer.text).toContain(PASS_MARK);

    // The code step is the last step of the lesson: aha shows here, footer says Finish lesson.
    expect(host.querySelector('.aha')?.textContent).toContain(LESSON_BY_ID.regression.aha);
    expect(footerButtons().map((b) => b.textContent)).toEqual(['Finish lesson']);
    expect(footerButtons()[0].disabled).toBe(false);
    // Code steps never call the Coach.
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
