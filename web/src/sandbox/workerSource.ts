// Source of the module Web Worker that hosts Pyodide. It is shipped as a string and started from a
// Blob URL so that (a) the worker can dynamically import the pinned CDN ES module build of Pyodide
// (pyodide.mjs — works in module workers, unlike the classic importScripts build which some
// browsers/extensions block), and (b) a runaway learner loop can be killed with
// `worker.terminate()` without freezing the page.
//
// Protocol (main -> worker):  {type:'init', indexURL}  |  {type:'run', id, code}
// Protocol (worker -> main):  {type:'ready', version} | {type:'load-error', message}
//                             {type:'running', id}    | {type:'result', id, ok, stdout, stderr, error?}
// 'running' is sent after package loading so the main thread's timeout only covers execution.
export const PYODIDE_WORKER_SOURCE = String.raw`
let py = null;
self.onmessage = async (e) => {
  const m = e.data || {};
  if (m.type === 'init') {
    try {
      const mod = await import(m.indexURL + 'pyodide.mjs');
      py = await mod.loadPyodide({ indexURL: m.indexURL });
      self.postMessage({ type: 'ready', version: py.version });
    } catch (err) {
      self.postMessage({ type: 'load-error', message: String((err && err.message) || err) });
    }
    return;
  }
  if (m.type === 'run') {
    const out = [];
    const errOut = [];
    let globals = null;
    try {
      // Pull pure-Python / wasm packages the snippet imports (e.g. numpy) from the same CDN build.
      await py.loadPackagesFromImports(m.code, { messageCallback: () => {}, errorCallback: (s) => errOut.push(s) });
    } catch (err) {
      self.postMessage({ type: 'result', id: m.id, ok: false, stdout: '', stderr: errOut.join('\n'),
        error: 'Could not load a package this code imports: ' + String((err && err.message) || err) });
      return;
    }
    self.postMessage({ type: 'running', id: m.id });
    py.setStdout({ batched: (s) => out.push(s) });
    py.setStderr({ batched: (s) => errOut.push(s) });
    try {
      // A fresh globals dict per run: no state leaks between tests or between runs.
      globals = py.globals.get('dict')();
      await py.runPythonAsync(m.code, { globals });
      self.postMessage({ type: 'result', id: m.id, ok: true, stdout: out.join('\n'), stderr: errOut.join('\n') });
    } catch (err) {
      self.postMessage({ type: 'result', id: m.id, ok: false, stdout: out.join('\n'), stderr: errOut.join('\n'),
        error: String((err && err.message) || err) });
    } finally {
      if (globals) globals.destroy();
    }
  }
};
`;
