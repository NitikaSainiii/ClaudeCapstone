import { describe, expect, it } from 'vitest';
import {
  CONTENT_SECURITY_POLICY,
  htmlHeaders,
  jsonHeaders,
  textHeaders,
} from '../../src/headers.js';

const EXPECTED_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

function hasCorsHeader(headers: Record<string, string>): boolean {
  return Object.keys(headers).some((name) => name.toLowerCase().startsWith('access-control-'));
}

describe('headers', () => {
  it('TC-31: HTML headers have exact CSP and nosniff', () => {
    const headers = htmlHeaders();
    expect(CONTENT_SECURITY_POLICY).toBe(EXPECTED_CSP);
    expect(headers['Content-Security-Policy']).toBe(EXPECTED_CSP);
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Content-Type']).toBe('text/html; charset=utf-8');
    expect(EXPECTED_CSP).not.toContain('unsafe-inline');
  });

  it('TC-32: JSON and plain-text header sets', () => {
    const json = jsonHeaders();
    const text = textHeaders();
    expect(json['Content-Type']).toBe('application/json; charset=utf-8');
    expect(text['Content-Type']).toBe('text/plain; charset=utf-8');
    expect(json['X-Content-Type-Options']).toBe('nosniff');
    expect(text['X-Content-Type-Options']).toBe('nosniff');
    expect(text['Content-Disposition']).toBeUndefined();
    for (const headers of [htmlHeaders(), json, text]) {
      expect(hasCorsHeader(headers)).toBe(false);
    }
    json['X-Extra'] = 'mutated';
    expect(jsonHeaders()['X-Extra']).toBeUndefined();
  });
});
