import { createRef, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { insertAtCaret, SqlEditor, SYMBOLS } from './SqlEditor';

describe('insertAtCaret', () => {
  it('types at the caret and replaces a selection', () => {
    const el = document.createElement('textarea');
    el.value = 'SELECT  FROM t';
    el.setSelectionRange(7, 7);
    const onChange = vi.fn();
    insertAtCaret(el, '*', onChange);
    expect(onChange).toHaveBeenCalledWith('SELECT * FROM t');
    el.setSelectionRange(0, 6);
    insertAtCaret(el, 'select', onChange);
    expect(onChange).toHaveBeenLastCalledWith('select  FROM t');
  });
});

function Harness({ onRun }: { onRun: () => void }) {
  const [v, setV] = useState('SELECT ');
  return <SqlEditor filename="query.sql" value={v} onChange={setV} onRun={onRun} editorRef={createRef()} />;
}

describe('SqlEditor', () => {
  it('shows the symbol row and types symbols into the editor', () => {
    render(<Harness onRun={() => {}} />);
    const box = screen.getByRole('textbox', { name: 'עורך SQL' }) as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(7, 7);
    fireEvent.click(screen.getByRole('button', { name: '*' }));
    expect(box.value).toBe('SELECT *');
    expect(screen.getAllByRole('button').filter((b) => SYMBOLS.includes(b.textContent as (typeof SYMBOLS)[number])).length).toBe(SYMBOLS.length);
  });

  it('runs on Ctrl+Enter and leaves the editor on Escape', () => {
    const onRun = vi.fn();
    render(<Harness onRun={onRun} />);
    const box = screen.getByRole('textbox', { name: 'עורך SQL' });
    box.focus();
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });
    expect(onRun).toHaveBeenCalledOnce();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(document.activeElement).not.toBe(box);
  });

  it('keeps the symbol buttons from stealing focus (so the phone keyboard stays open)', () => {
    render(<Harness onRun={() => {}} />);
    const btn = screen.getByRole('button', { name: ',' });
    const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    btn.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });
});
