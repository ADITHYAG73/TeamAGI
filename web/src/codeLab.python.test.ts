// Runs every lesson's Python solution against its own assert tests with the local python3
// (skipped when python3 is not installed). Guards that the code labs stay solvable and that the
// starter really fails, matching what learners see in the browser sandbox.
// @ts-ignore -- the web tsconfig has no @types/node; vitest runs this file in Node.
import { execFileSync, spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { LESSONS } from './content';

const hasPython = spawnSync('python3', ['--version']).status === 0;

describe.skipIf(!hasPython)('Python code labs (solutions pass, starters fail)', () => {
  for (const lesson of LESSONS) {
    const code = lesson.steps.find((s) => s.kind === 'code');
    if (!code || code.interaction.type !== 'code') continue;
    const { starter, solution, tests } = code.interaction;

    it(`${lesson.id}: solution passes all ${tests.length} tests`, () => {
      const program = [solution, ...tests.map((t) => t.code)].join('\n');
      execFileSync('python3', ['-I', '-c', program], { stdio: 'pipe', timeout: 10_000 });
    });

    it(`${lesson.id}: starter fails at least one test`, () => {
      const program = [starter, ...tests.map((t) => t.code)].join('\n');
      const res = spawnSync('python3', ['-I', '-c', program], { encoding: 'utf8', timeout: 10_000 });
      expect(res.status).not.toBe(0);
    });
  }
});
