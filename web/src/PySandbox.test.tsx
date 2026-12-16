// PySandbox UI tests. Pyodide is never loaded: ./pyodide's loadPyodideRuntime is mocked with a fake
// runtime whose run() "evaluates" a handful of known snippets, so these tests need no network.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PyRunResult, PythonRuntime } from './pyodide';

vi.mock('./pyodide', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./pyodide')>();
  return { ...actual, loadPyodideRuntime: vi.fn() };
});

import { loadPyodideRuntime, PyodideLoadError, summarizePythonError } from './pyodide';
import { PySandbox, type CodeTest, type PySandboxProps } from './PySandbox';
import { describeFailure } from './sandbox/describeFailure';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const loader = vi.mocked(loadPyodideRuntime);

const STARTER = 'def add(a, b):\n    pass';
const GOOD = 'def add(a, b):\n    return a + b';
const tests: CodeTest[] = [
  { name: 'adds small numbers', code: 'assert add(2, 3) == 5' },
  { name: 'adds negatives', code: 'assert add(-1, -1) == -2' },
  { name: 'adds zero', code: 'assert add(0, 7) == 7' },
];

/** Fake interpreter: a correct `add` passes everything; anything else fails the asserts. */
function fakeRuntime(): PythonRuntime & { calls: string[] } {
  const calls: string[] = [];
  return {
    version: 'fake',
    calls,
    async run(code: string): Promise<PyRunResult> {
      calls.push(code);
      if (code.includes('return a + b')) return { ok: true, stdout: '', stderr: '' };
      const lines = code.split('\n');
      const assertLine = lines.findIndex((l) => l.startsWith('assert')) + 1;
      return {
        ok: false,
        stdout: '',
        stderr: '',
        error: `Traceback (most recent call last):\n  File "<exec>", line ${assertLine}, in <module>\nAssertionError`,
      };
    },
  };
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  loader.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function render(props: Partial<PySandboxProps> = {}) {
  await act(async () => {
    root.render(<PySandbox pseudocode={['take a and b', 'return their sum']} starter={STARTER} tests={tests} {...props} />);
  });
}

const flush = () => act(async () => {});
const button = (label: string | RegExp) => {
  const b = [...host.querySelectorAll('button')].find((el) =>
    typeof label === 'string' ? el.textContent === label : label.test(el.textContent ?? ''),
  );
  if (!b) throw new Error(`button not found: ${label}`);
  return b as HTMLButtonElement;
};
const editor = () => host.querySelector('textarea') as HTMLTextAreaElement;
const rows = () => [...host.querySelectorAll('[data-testid="pysb-row"]')];
const summary = () => host.querySelector('[data-testid="pysb-summary"]')?.textContent ?? null;

function typeCode(value: string) {
  const el = editor();
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function click(b: HTMLButtonElement) {
  await act(async () => {
    b.click();
  });
  await flush();
}

describe('PySandbox', () => {
  it('renders numbered pseudocode and the starter code', async () => {
    loader.mockResolvedValue(fakeRuntime());
    await render();
    const items = [...host.querySelectorAll('.pysb-pseudo li')].map((li) => li.textContent);
    expect(items).toEqual(['take a and b', 'return their sum']);
    expect(editor().value).toBe(STARTER);
    expect(host.querySelector('label')?.getAttribute('for')).toBe(editor().id);
    expect(host.textContent).toContain('3 tests will check your code.');
  });

  it('shows a loading state and disables Run until Python is ready', async () => {
    let resolve!: (rt: PythonRuntime) => void;
    loader.mockReturnValue(new Promise((r) => (resolve = r)));
    await render();
    expect(button('Loading Python…').disabled).toBe(true);
    expect(host.querySelector('[data-testid="pysb-status"]')?.textContent).toBe('Loading Python…');
    await act(async () => resolve(fakeRuntime()));
    expect(button('Run tests').disabled).toBe(false);
    expect(host.querySelector('[data-testid="pysb-status"]')?.textContent).toBe('Python ready');
  });

  it('runs every test against learner code and reports all passed', async () => {
    const rt = fakeRuntime();
    loader.mockResolvedValue(rt);
    const onResult = vi.fn();
    const onRun = vi.fn();
    await render({ onResult, onRun });
    typeCode(GOOD);
    await click(button('Run tests'));
    expect(rt.calls).toEqual(tests.map((t) => `${GOOD}\n${t.code}`));
    expect(rows().map((r) => r.getAttribute('data-state'))).toEqual(['pass', 'pass', 'pass']);
    expect(summary()).toBe('All tests passed! (3 / 3)');
    expect(onResult).toHaveBeenCalledWith({ passed: 3, total: 3, allPassed: true });
    expect(onRun).toHaveBeenCalledWith({ passed: 3, total: 3, allPassed: true });
  });

  it('shows the failing assert and reports allPassed=false', async () => {
    loader.mockResolvedValue(fakeRuntime());
    const onResult = vi.fn();
    await render({ onResult });
    await click(button('Run tests'));
    expect(rows().map((r) => r.getAttribute('data-state'))).toEqual(['fail', 'fail', 'fail']);
    expect(rows()[0].textContent).toContain('Assertion failed: assert add(2, 3) == 5');
    expect(summary()).toBe('0 / 3 tests passed');
    expect(onResult).toHaveBeenLastCalledWith({ passed: 0, total: 3, allPassed: false });
  });

  it('runs on Ctrl+Enter from the editor', async () => {
    loader.mockResolvedValue(fakeRuntime());
    const onResult = vi.fn();
    await render({ onResult });
    await act(async () => {
      editor().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    });
    await flush();
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it('reset restores the starter code and clears results', async () => {
    loader.mockResolvedValue(fakeRuntime());
    await render();
    typeCode(GOOD);
    await click(button('Run tests'));
    expect(rows()).toHaveLength(3);
    await click(button('Reset to starter'));
    expect(editor().value).toBe(STARTER);
    expect(rows()).toHaveLength(0);
  });

  it('offers the solution after two failed runs and reveals hints progressively', async () => {
    loader.mockResolvedValue(fakeRuntime());
    await render({ solution: GOOD, hints: ['Use +', 'Return it'] });
    expect(() => button('Show solution')).toThrow();
    await click(button('Run tests'));
    expect(() => button('Show solution')).toThrow();
    await click(button('Run tests'));
    await click(button('Show solution'));
    expect(host.querySelector('[data-testid="pysb-solution"]')?.textContent).toBe(GOOD);
    await click(button('Copy into editor'));
    expect(editor().value).toBe(GOOD);

    await click(button('Hint (2 left)'));
    expect(host.textContent).toContain('Use +');
    expect(host.textContent).not.toContain('Return it');
    await click(button('Hint (1 left)'));
    expect(host.textContent).toContain('Return it');
    expect(button('No more hints').disabled).toBe(true);
  });

  it('shows a clear message when Python fails to load, and Retry works', async () => {
    loader.mockRejectedValueOnce(new PyodideLoadError('offline', 'You appear to be offline.'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await render({ solution: GOOD });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "Code lab couldn't load Python (offline or CDN blocked). You can still read the pseudocode and try the solution.",
    );
    expect(button('Run tests').disabled).toBe(true);
    expect(button('Show solution')).toBeTruthy(); // solution reachable without Python
    loader.mockResolvedValueOnce(fakeRuntime());
    await click(button('Retry loading Python'));
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(button('Run tests').disabled).toBe(false);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('skips remaining tests after a timeout', async () => {
    loader.mockResolvedValue({
      version: 'fake',
      run: async () => ({ ok: false, stdout: '', stderr: '', timedOut: true, error: 'TimeoutError: stopped after 10s (is there an infinite loop?)' }),
    });
    const onResult = vi.fn();
    await render({ onResult });
    await click(button('Run tests'));
    expect(rows()[0].textContent).toContain('infinite loop');
    expect(rows()[2].textContent).toContain('Skipped');
    expect(onResult).toHaveBeenCalledWith({ passed: 0, total: 3, allPassed: false });
  });
});

describe('error summaries', () => {
  const tb = (n: number, last: string) => `Traceback (most recent call last):\n  File "<exec>", line ${n}, in <module>\n${last}\n`;

  it('extracts the final line and the <exec> line number', () => {
    expect(summarizePythonError(tb(4, "NameError: name 'x' is not defined"))).toEqual({
      summary: "NameError: name 'x' is not defined",
      line: 4,
    });
  });

  it('maps line numbers back to learner code or the test line', () => {
    const learner = 'def f():\n    return y';
    expect(describeFailure(tb(2, "NameError: name 'y' is not defined"), learner, 'assert f() == 1')).toBe(
      "NameError: name 'y' is not defined (line 2 of your code)",
    );
    expect(describeFailure(tb(3, 'AssertionError'), learner, 'assert f() == 1')).toBe('Assertion failed: assert f() == 1');
    expect(describeFailure(tb(3, 'AssertionError: wrong'), learner, 'assert f() == 1, "wrong"')).toBe(
      'AssertionError: wrong — at: assert f() == 1, "wrong"',
    );
  });
});
