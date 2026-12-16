// Lazy, cached Pyodide runtime for the in-browser code lab.
//
// Pyodide is never part of the app bundle: nothing is fetched until a PySandbox mounts and calls
// loadPyodideRuntime(). Python runs inside a dedicated Web Worker (see sandbox/workerSource.ts) so a
// learner's infinite loop cannot freeze the page: each run has a timeout, after which the worker is
// terminated and transparently respawned on the next run.
//
// Pinned build: the version the official docs list as stable
// (https://pyodide.org/en/stable/usage/downloading-and-deploying.html -> cdn.jsdelivr.net/pyodide/v314.0.8/full/).
import { PYODIDE_WORKER_SOURCE } from './sandbox/workerSource';

export const PYODIDE_VERSION = '314.0.8';
export const PYODIDE_INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
const LOAD_TIMEOUT_MS = 60_000;
const DEFAULT_RUN_TIMEOUT_MS = 10_000;

export type PyodideLoadFailure = 'offline' | 'network' | 'timeout' | 'unsupported';

/** Thrown (as a rejected promise) when the Python runtime cannot be started. */
export class PyodideLoadError extends Error {
  readonly reason: PyodideLoadFailure;
  constructor(reason: PyodideLoadFailure, message: string) {
    super(message);
    this.name = 'PyodideLoadError';
    this.reason = reason;
  }
}

export interface PyRunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  /** Raw Python error text (usually a full traceback) when ok is false. */
  error?: string;
  timedOut?: boolean;
}

export interface PythonRuntime {
  /** Pyodide version string reported by the runtime. */
  readonly version: string;
  /** Execute code in a fresh globals namespace. Never rejects for Python errors; see PyRunResult. */
  run(code: string, opts?: { timeoutMs?: number }): Promise<PyRunResult>;
}

type WorkerMsg =
  | { type: 'ready'; version: string }
  | { type: 'load-error'; message: string }
  | { type: 'running'; id: number }
  | { type: 'result'; id: number; ok: boolean; stdout: string; stderr: string; error?: string };

/** PythonRuntime backed by a Pyodide Web Worker; owns the worker's lifecycle. */
class WorkerPythonRuntime implements PythonRuntime {
  version = PYODIDE_VERSION;
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private nextId = 1;

  constructor(
    private readonly indexURL: string,
    private readonly loadTimeoutMs: number,
  ) {}

  /** Spawn the worker (if needed) and resolve once Pyodide has booted inside it. */
  ensureReady(): Promise<void> {
    if (this.ready) return this.ready;
    const started = performance.now();
    const url = URL.createObjectURL(new Blob([PYODIDE_WORKER_SOURCE], { type: 'text/javascript' }));
    const worker = new Worker(url, { type: 'module' });
    URL.revokeObjectURL(url);
    this.worker = worker;
    this.ready = new Promise<void>((resolve, reject) => {
      const fail = (err: PyodideLoadError) => {
        clearTimeout(timer);
        worker.removeEventListener('message', onMsg);
        this.kill();
        reject(err);
      };
      const timer = setTimeout(
        () => fail(new PyodideLoadError('timeout', `Python took longer than ${this.loadTimeoutMs / 1000}s to load.`)),
        this.loadTimeoutMs,
      );
      const onMsg = (e: MessageEvent<WorkerMsg>) => {
        const m = e.data;
        if (m.type === 'ready') {
          clearTimeout(timer);
          worker.removeEventListener('message', onMsg);
          this.version = m.version;
          console.info(`[pyodide] v${m.version} ready in ${Math.round(performance.now() - started)}ms`);
          resolve();
        } else if (m.type === 'load-error') {
          console.warn('[pyodide] load failed:', m.message);
          fail(new PyodideLoadError('network', `Could not load Python from the CDN: ${m.message}`));
        }
      };
      worker.addEventListener('message', onMsg);
      worker.addEventListener(
        'error',
        (ev) => fail(new PyodideLoadError('network', `Python worker failed to start: ${ev.message || 'unknown error'}`)),
        { once: true },
      );
      worker.postMessage({ type: 'init', indexURL: this.indexURL });
    });
    return this.ready;
  }

  run(code: string, opts: { timeoutMs?: number } = {}): Promise<PyRunResult> {
    // Serialise runs: one worker, one interpreter, stdout capture is global inside it.
    const p = this.queue.then(() => this.runNow(code, opts.timeoutMs ?? DEFAULT_RUN_TIMEOUT_MS));
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async runNow(code: string, timeoutMs: number): Promise<PyRunResult> {
    try {
      await this.ensureReady();
    } catch (err) {
      return { ok: false, stdout: '', stderr: '', error: err instanceof Error ? err.message : String(err) };
    }
    const worker = this.worker!;
    const id = this.nextId++;
    return new Promise<PyRunResult>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        worker.removeEventListener('message', onMsg);
        worker.removeEventListener('error', onErr);
      };
      const onMsg = (e: MessageEvent<WorkerMsg>) => {
        const m = e.data;
        if (!('id' in m) || m.id !== id) return;
        if (m.type === 'running') {
          timer = setTimeout(() => {
            cleanup();
            this.kill(); // the only way to stop a busy interpreter; respawned lazily on next run
            resolve({
              ok: false,
              stdout: '',
              stderr: '',
              timedOut: true,
              error: `TimeoutError: stopped after ${timeoutMs / 1000}s (is there an infinite loop?)`,
            });
          }, timeoutMs);
        } else if (m.type === 'result') {
          cleanup();
          resolve({ ok: m.ok, stdout: m.stdout, stderr: m.stderr, error: m.error });
        }
      };
      const onErr = (ev: ErrorEvent) => {
        cleanup();
        this.kill();
        resolve({ ok: false, stdout: '', stderr: '', error: `Python worker crashed: ${ev.message || 'unknown error'}` });
      };
      worker.addEventListener('message', onMsg);
      worker.addEventListener('error', onErr);
      worker.postMessage({ type: 'run', id, code });
    });
  }

  private kill() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }
}

let cached: Promise<PythonRuntime> | null = null;

/**
 * Load (once) and return the shared Python runtime. Rejects with PyodideLoadError on failure and
 * clears the cache, so calling it again is a real retry.
 */
export async function loadPyodideRuntime(): Promise<PythonRuntime> {
  if (!cached) {
    cached = (async () => {
      if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL.createObjectURL !== 'function') {
        throw new PyodideLoadError('unsupported', 'This browser cannot run Python in a background worker.');
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new PyodideLoadError('offline', 'You appear to be offline.');
      }
      const rt = new WorkerPythonRuntime(PYODIDE_INDEX_URL, LOAD_TIMEOUT_MS);
      await rt.ensureReady();
      return rt;
    })();
    cached.catch(() => {
      cached = null;
    });
  }
  return cached;
}

export interface PythonErrorSummary {
  /** Last meaningful line, e.g. "NameError: name 'x' is not defined". */
  summary: string;
  /** 1-based line in the executed source where the error was raised, if the traceback names one. */
  line?: number;
}

/** Reduce a Pyodide PythonError message (a full traceback) to one readable line + source line. */
export function summarizePythonError(raw: string): PythonErrorSummary {
  const lines = raw.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() !== '');
  let line: number | undefined;
  for (const l of lines) {
    // Frames for the executed snippet are reported as File "<exec>", line N.
    const m = /File "<exec>", line (\d+)/.exec(l);
    if (m) line = Number(m[1]);
  }
  const last = lines.length ? lines[lines.length - 1].trim() : 'Unknown error';
  return { summary: last, line };
}
