import { describe, expect, it } from 'vitest';
import { escapeHtml, escapeMarkdown } from '../../src/escape.js';

describe('escape', () => {
  it('TC-7: escapeHtml maps all five characters', () => {
    expect(escapeHtml('& < > " \'')).toBe('&amp; &lt; &gt; &quot; &#39;');
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });

  it('TC-8: escapeHtml neutralises an image tag', () => {
    expect(escapeHtml('<img src=x onerror=alert(1)>')).toBe('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('TC-9: escapeMarkdown escapes the special set', () => {
    expect(escapeMarkdown('**x**')).toBe('\\*\\*x\\*\\*');
    expect(escapeMarkdown('a|b')).toBe('a\\|b');
    expect(escapeMarkdown('`code`')).toBe('\\`code\\`');
    expect(escapeMarkdown('a_b')).toBe('a\\_b');
    expect(escapeMarkdown('[x]')).toBe('\\[x\\]');
    expect(escapeMarkdown('# h')).toBe('\\# h');
    expect(escapeMarkdown('a-b')).toBe('a\\-b');
    expect(escapeMarkdown('v1.5')).toBe('v1\\.5');
    for (const character of '\\`*_{}[]()<>#+-.!|~&') {
      expect(escapeMarkdown(character)).toBe(`\\${character}`);
    }
    expect(escapeMarkdown('**x** | <b>Fern</b>')).toBe('\\*\\*x\\*\\* \\| \\<b\\>Fern\\</b\\>');
  });

  it('TC-10: escapeMarkdown leaves plain text alone', () => {
    expect(escapeMarkdown('Monstera')).toBe('Monstera');
    expect(escapeMarkdown('')).toBe('');
  });
});
