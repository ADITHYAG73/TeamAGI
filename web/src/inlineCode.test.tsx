import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { InlineCode, splitInlineCode } from './inlineCode';
import { LESSONS } from './content';

describe('inline code in lesson copy', () => {
  it('turns paired backticks into code spans and keeps plain text as-is', () => {
    expect(splitInlineCode('no code here')).toEqual([{ code: false, text: 'no code here' }]);
    expect(splitInlineCode('Write `f(x)` now')).toEqual([
      { code: false, text: 'Write ' },
      { code: true, text: 'f(x)' },
      { code: false, text: ' now' },
    ]);
    // An unpaired backtick stays literal.
    expect(splitInlineCode('a `b` c `d')).toEqual([
      { code: false, text: 'a ' },
      { code: true, text: 'b' },
      { code: false, text: ' c `d' },
    ]);
  });

  it('renders every code-step prompt without literal backticks', () => {
    const prompts = LESSONS.flatMap((l) => l.steps.filter((s) => s.kind === 'code').map((s) => s.prompt));
    expect(prompts.length).toBe(11);
    for (const p of prompts) {
      const html = renderToStaticMarkup(<InlineCode text={p} />);
      expect(html).not.toContain('`');
      if (p.includes('`')) expect(html).toContain('<code>');
    }
  });
});
