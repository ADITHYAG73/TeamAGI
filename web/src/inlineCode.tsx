// Renders lesson copy that marks code with Markdown-style backticks (e.g. "Write `f(x)`") as
// text plus <code> spans, instead of showing the backtick characters literally.
import { Fragment, type JSX } from 'react';

/** Split text on paired backticks: odd segments are code. An unpaired backtick stays literal. */
export function splitInlineCode(text: string): { code: boolean; text: string }[] {
  const parts = text.split('`');
  if (parts.length < 3) return [{ code: false, text }];
  const out: { code: boolean; text: string }[] = [];
  // With an even number of backticks every odd part is code; otherwise the last backtick is unpaired.
  const paired = parts.length % 2 === 1 ? parts.length : parts.length - 1;
  for (let i = 0; i < paired; i++) {
    if (parts[i] !== '') out.push({ code: i % 2 === 1, text: parts[i] });
  }
  if (paired < parts.length) {
    const tail = '`' + parts.slice(paired).join('`');
    const last = out[out.length - 1];
    if (last && !last.code) last.text += tail;
    else out.push({ code: false, text: tail });
  }
  return out;
}

export function InlineCode({ text }: { text: string }): JSX.Element {
  return (
    <>
      {splitInlineCode(text).map((p, i) => (p.code ? <code key={i}>{p.text}</code> : <Fragment key={i}>{p.text}</Fragment>))}
    </>
  );
}
