// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { BookGump } from '../src/ui/gumps/book-gump.js';
import { mergeBookPages } from '../src/ui/gumps/book-page-data.js';

function editorAt(page) {
  const editor = document.createElement('textarea');
  editor.dataset.bookPage = String(page);
  return editor;
}

describe('book page data', () => {
  it('merges numbered partial updates without moving other pages', () => {
    const info = { pageCount: 4 };
    const lines = ['Third page'];
    mergeBookPages(info, [{ num: 3, lines }, { num: 1, lines: ['First page'] }]);
    lines[0] = 'Changed packet';
    const changed = mergeBookPages(info, [
      { num: 2, lines: ['Second page'] },
      { num: 0, lines: ['Invalid page number'] },
      { num: 5, lines: ['Beyond the book'] },
    ]);
    expect(changed).toEqual(new Set([1]));
    expect(info.pages).toEqual([['First page'], ['Second page'], ['Third page']]);
  });

  it('applies late pages while preserving the visible editors and local edits', () => {
    const left = editorAt(0);
    const right = editorAt(1);
    const book = Object.assign(Object.create(BookGump.prototype), {
      info: { pageCount: 4, pages: [], writable: true },
      _domEditors: [left, right],
      _editedPages: new Set(),
    });
    book.applyPages([{ num: 1, lines: ['First page'] }, { num: 2, lines: ['Second page'] }]);
    expect(book._domEditors).toEqual([left, right]);
    expect(left.value).toBe('First page');
    expect(right.value).toBe('Second page');

    left.value = 'Local correction';
    book.applyPages([{ num: 1, lines: ['Stale first page'] }, { num: 2, lines: ['Updated second page'] }]);
    expect(left.value).toBe('Local correction');
    expect(right.value).toBe('Updated second page');

    book._domEditors = [editorAt(2), editorAt(3)];
    book.applyPages([{ num: 1, lines: ['Stale off-screen page'] }, { num: 3, lines: ['Third page'] }]);
    expect(book._domEditors[0].value).toBe('Third page');
    expect(book.info.pages).toEqual([['Local correction'], ['Updated second page'], ['Third page']]);
  });
});
