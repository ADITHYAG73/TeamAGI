// In-browser Python code lab for lesson code steps: read the pseudocode, write code, run the
// step's tests (each test = learner code + a Python snippet with asserts), and pass them.
// Python comes from Pyodide, loaded lazily on mount via ./pyodide (never in the initial bundle).
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react';
import { loadPyodideRuntime, type PythonRuntime } from './pyodide';
import { InlineCode } from './inlineCode';
import { describeFailure } from './sandbox/describeFailure';
import { PYSANDBOX_CSS } from './sandbox/styles';

export interface CodeTest {
  name: string;
  /** Python snippet with assert(s), run after the learner's code in the same namespace. */
  code: string;
}

export interface SandboxResult {
  passed: number;
  total: number;
  allPassed: boolean;
}

export interface PySandboxProps {
  pseudocode: string[];
  starter: string;
  tests: CodeTest[];
  solution?: string;
  hints?: string[];
  /** Fires after every completed run. */
  onResult?: (r: SandboxResult) => void;
  /** Optional second listener with the same payload as onResult. */
  onRun?: (r: SandboxResult) => void;
  /** Fires whenever the editor text changes (including the initial starter code). */
  onCodeChange?: (code: string) => void;
}

type RowState = 'pending' | 'pass' | 'fail';
interface TestRow {
  name: string;
  state: RowState;
  message?: string;
  stdout?: string;
}
type LoadStatus = 'loading' | 'ready' | 'error';

const INDENT = '    ';
/** Failed runs before the "Show solution" option appears. */
const SOLUTION_AFTER_FAILED_RUNS = 2;
const IMPLICIT_TEST: CodeTest = { name: 'Code runs without errors', code: '' };

export function PySandbox(props: PySandboxProps): JSX.Element {
  const { pseudocode, starter, tests, solution, hints = [], onResult, onRun, onCodeChange } = props;
  const uid = useId();
  const [code, setCode] = useState(starter);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [running, setRunning] = useState(false);
  const [rows, setRows] = useState<TestRow[] | null>(null);
  const [summary, setSummary] = useState<SandboxResult | null>(null);
  const [failedRuns, setFailedRuns] = useState(0);
  const [hintsShown, setHintsShown] = useState(0);
  const [solutionOpen, setSolutionOpen] = useState(false);

  const runtimeRef = useRef<PythonRuntime | null>(null);
  const mounted = useRef(true);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const escArmed = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Lazy-load Python when the lab mounts (and again on Retry).
  useEffect(() => {
    let alive = true;
    setStatus('loading');
    loadPyodideRuntime().then(
      (rt) => {
        if (!alive) return;
        runtimeRef.current = rt;
        setStatus('ready');
      },
      (err: unknown) => {
        if (!alive) return;
        console.warn('[PySandbox] Python failed to load:', err);
        setStatus('error');
      },
    );
    return () => {
      alive = false;
    };
  }, [loadAttempt]);

  // Report the current editor text so a parent can persist the submitted code.
  useEffect(() => {
    onCodeChange?.(code);
  }, [code, onCodeChange]);

  // Restore the caret after a programmatic edit (Tab indent).
  useLayoutEffect(() => {
    if (pendingCaret.current !== null && editorRef.current) {
      editorRef.current.selectionStart = editorRef.current.selectionEnd = pendingCaret.current;
      pendingCaret.current = null;
    }
  }, [code]);

  const run = useCallback(async () => {
    const rt = runtimeRef.current;
    if (!rt || running) return;
    setRunning(true);
    const learner = code;
    const suite = tests.length ? tests : [IMPLICIT_TEST];
    const next: TestRow[] = suite.map((t) => ({ name: t.name, state: 'pending' }));
    setRows([...next]);
    setSummary(null);
    let timedOut = false;
    for (let i = 0; i < suite.length; i++) {
      const t = suite[i];
      if (timedOut) {
        next[i] = { name: t.name, state: 'fail', message: 'Skipped: an earlier test timed out.' };
        continue;
      }
      const r = await rt.run(t.code ? `${learner}\n${t.code}` : learner);
      if (r.ok) {
        next[i] = { name: t.name, state: 'pass', stdout: r.stdout || undefined };
      } else {
        timedOut = Boolean(r.timedOut);
        const message = r.timedOut ? (r.error ?? 'Timed out') : describeFailure(r.error ?? 'Unknown error', learner, t.code);
        next[i] = { name: t.name, state: 'fail', message, stdout: r.stdout || undefined };
      }
      if (!mounted.current) return;
      setRows([...next]);
    }
    if (!mounted.current) return;
    const passed = next.filter((r) => r.state === 'pass').length;
    const result: SandboxResult = { passed, total: next.length, allPassed: passed === next.length };
    setRows([...next]);
    setSummary(result);
    if (!result.allPassed) setFailedRuns((n) => n + 1);
    setRunning(false);
    onResult?.(result);
    onRun?.(result);
  }, [code, tests, running, onResult, onRun]);

  const onEditorKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void run();
      return;
    }
    if (e.key === 'Escape') {
      escArmed.current = true; // Esc, then Tab, leaves the editor (keyboard-trap escape hatch)
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && !escArmed.current && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const el = e.currentTarget;
      const { selectionStart: s, selectionEnd: end, value } = el;
      pendingCaret.current = s + INDENT.length;
      setCode(value.slice(0, s) + INDENT + value.slice(end));
    }
    escArmed.current = false;
  };

  const reset = () => {
    setCode(starter);
    setRows(null);
    setSummary(null);
    editorRef.current?.focus();
  };

  const lineCount = code.split('\n').length;
  const canShowSolution = Boolean(solution) && (failedRuns >= SOLUTION_AFTER_FAILED_RUNS || status === 'error');
  const statusText =
    status === 'loading' ? 'Loading Python…' : status === 'error' ? 'Python unavailable' : running ? 'Running tests…' : 'Python ready';
  const ids = { pseudo: `${uid}-pseudo`, editor: `${uid}-editor`, help: `${uid}-help`, hints: `${uid}-hints`, sol: `${uid}-sol` };

  return (
    <section className="pysb" aria-label="Python code lab">
      <style href="teamagi-pysandbox" precedence="default">
        {PYSANDBOX_CSS}
      </style>

      <div className="pysb-panel">
        <h3 className="pysb-h" id={ids.pseudo}>
          Pseudocode
        </h3>
        <ol className="pysb-pseudo" aria-labelledby={ids.pseudo}>
          {pseudocode.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      </div>

      <div className="pysb-panel">
        <label className="pysb-h" htmlFor={ids.editor} style={{ display: 'block' }}>
          Your Python
        </label>
        <textarea
          id={ids.editor}
          ref={editorRef}
          className="pysb-editor"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={onEditorKey}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          rows={Math.min(Math.max(lineCount + 1, 8), 20)}
          aria-describedby={ids.help}
          data-testid="pysb-editor"
        />
        <div className="pysb-meta">
          <span>
            {lineCount} {lineCount === 1 ? 'line' : 'lines'} · <span data-testid="pysb-status">{statusText}</span>
          </span>
          <span id={ids.help}>Ctrl/⌘+Enter runs · Tab indents (Esc then Tab to leave)</span>
        </div>
      </div>

      {status === 'error' && (
        <div className="pysb-panel pysb-error" role="alert">
          <p>Code lab couldn't load Python (offline or CDN blocked). You can still read the pseudocode and try the solution.</p>
          <button type="button" className="pysb-btn" onClick={() => setLoadAttempt((n) => n + 1)}>
            Retry loading Python
          </button>
        </div>
      )}

      <div className="pysb-actions">
        <button
          type="button"
          className="pysb-btn pysb-btn-primary"
          onClick={() => void run()}
          disabled={status !== 'ready' || running}
          aria-busy={running || status === 'loading'}
        >
          {status === 'loading' ? 'Loading Python…' : running ? 'Running…' : 'Run tests'}
        </button>
        <button type="button" className="pysb-btn" onClick={reset} disabled={running}>
          Reset to starter
        </button>
        {hints.length > 0 && (
          <button
            type="button"
            className="pysb-btn"
            onClick={() => setHintsShown((n) => Math.min(n + 1, hints.length))}
            disabled={hintsShown >= hints.length}
            aria-controls={ids.hints}
          >
            {hintsShown >= hints.length ? 'No more hints' : `Hint (${hints.length - hintsShown} left)`}
          </button>
        )}
        {canShowSolution && (
          <button
            type="button"
            className="pysb-btn"
            onClick={() => setSolutionOpen((o) => !o)}
            aria-expanded={solutionOpen}
            aria-controls={ids.sol}
          >
            {solutionOpen ? 'Hide solution' : 'Show solution'}
          </button>
        )}
      </div>

      {hintsShown > 0 && (
        <div className="pysb-panel" id={ids.hints} aria-live="polite">
          <h3 className="pysb-h">Hints</h3>
          <ol className="pysb-hints">
            {hints.slice(0, hintsShown).map((h, i) => (
              <li key={i}>
                <InlineCode text={h} />
              </li>
            ))}
          </ol>
        </div>
      )}

      {canShowSolution && solutionOpen && solution && (
        <div className="pysb-panel" id={ids.sol}>
          <h3 className="pysb-h">Solution</h3>
          <pre className="pysb-solution" data-testid="pysb-solution">
            {solution}
          </pre>
          <button type="button" className="pysb-btn" onClick={() => setCode(solution)} disabled={running}>
            Copy into editor
          </button>
        </div>
      )}

      <div className="pysb-panel" role="status" aria-live="polite" aria-atomic="false">
        <h3 className="pysb-h">Tests</h3>
        {rows === null ? (
          <p className="pysb-status">
            {tests.length
              ? `${tests.length} ${tests.length === 1 ? 'test' : 'tests'} will check your code.`
              : 'Run your code to check it executes.'}
          </p>
        ) : (
          <ul className="pysb-results">
            {rows.map((r, i) => (
              <li key={i} className={`pysb-row pysb-${r.state}`} data-testid="pysb-row" data-state={r.state}>
                <span className="pysb-icon" aria-hidden="true">
                  {r.state === 'pass' ? '✓' : r.state === 'fail' ? '✗' : '…'}
                </span>
                <span>
                  <span className="sr-only" style={visuallyHidden}>
                    {r.state === 'pass' ? 'Passed: ' : r.state === 'fail' ? 'Failed: ' : 'Running: '}
                  </span>
                  {r.name}
                  {r.message && <span className="pysb-msg">{r.message}</span>}
                  {r.stdout && <pre className="pysb-out" aria-label="Printed output">{r.stdout}</pre>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {summary && (
          <p className={`pysb-summary${summary.allPassed ? ' pysb-allpass' : ''}`} data-testid="pysb-summary">
            {summary.allPassed
              ? `All tests passed! (${summary.passed} / ${summary.total})`
              : `${summary.passed} / ${summary.total} tests passed`}
          </p>
        )}
      </div>
    </section>
  );
}

const visuallyHidden = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const;
