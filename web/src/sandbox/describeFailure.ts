import { summarizePythonError } from '../pyodide';

/**
 * Turn a raw Python failure for `learnerCode + "\n" + testCode` into one short, learner-facing line.
 * Line numbers in the traceback refer to the combined source, so map them back to "your code" or
 * to the failing test line (a bare `AssertionError` then shows the assert that failed).
 */
export function describeFailure(rawError: string, learnerCode: string, testCode: string): string {
  const { summary, line } = summarizePythonError(rawError);
  if (!line) return summary;
  const learnerLines = learnerCode.split('\n').length;
  if (line <= learnerLines) return `${summary} (line ${line} of your code)`;
  const testLine = testCode.split('\n')[line - learnerLines - 1]?.trim();
  if (!testLine) return summary;
  if (summary === 'AssertionError') return `Assertion failed: ${testLine}`;
  return `${summary} — at: ${testLine}`;
}
