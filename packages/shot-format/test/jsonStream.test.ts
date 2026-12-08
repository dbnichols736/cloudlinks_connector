import { describe, expect, it } from 'vitest';
import { JsonObjectSplitter } from '@cloudlinks/shot-format';

describe('JsonObjectSplitter', () => {
  it('splits back-to-back objects in one chunk', () => {
    const s = new JsonObjectSplitter();
    expect(s.push('{"a":1}{"b":2}\n{"c":3}')).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
  });

  it('joins an object split across chunks', () => {
    const s = new JsonObjectSplitter();
    expect(s.push('{"a":{"b"')).toEqual([]);
    expect(s.push(':1}')).toEqual([]);
    expect(s.push('}{"x"')).toEqual(['{"a":{"b":1}}']);
    expect(s.push(':2}')).toEqual(['{"x":2}']);
  });

  it('ignores braces and escaped quotes inside strings', () => {
    const s = new JsonObjectSplitter();
    const text = '{"DeviceID":"we\\"ird {name}"}';
    expect(s.push(text)).toEqual([text]);
    expect(JSON.parse(text)).toEqual({ DeviceID: 'we"ird {name}' });
  });

  it('skips stray bytes between objects', () => {
    const s = new JsonObjectSplitter();
    expect(s.push('\r\n garbage {"a":1} ,')).toEqual(['{"a":1}']);
  });

  it('throws and recovers when an object is too large', () => {
    const s = new JsonObjectSplitter(20);
    expect(() => s.push('{"a":"' + 'x'.repeat(40))).toThrow(/exceeds 20/);
    expect(s.push('{"ok":true}')).toEqual(['{"ok":true}']);
  });
});
