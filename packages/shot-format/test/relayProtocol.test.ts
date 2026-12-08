import { describe, expect, it } from 'vitest';
import { isPairingCode, normalizePairingCode } from '@cloudlinks/shot-format';

describe('pairing codes', () => {
  it('accepts six characters from the unambiguous alphabet', () => {
    expect(isPairingCode('K7M2QX')).toBe(true);
  });

  it('rejects look-alike characters and wrong lengths', () => {
    expect(isPairingCode('K7M2Q0')).toBe(false);
    expect(isPairingCode('K7M2QI')).toBe(false);
    expect(isPairingCode('K7M2Q')).toBe(false);
    expect(isPairingCode(123456)).toBe(false);
  });

  it('normalizes what a person types', () => {
    expect(normalizePairingCode(' k7m-2qx ')).toBe('K7M2QX');
  });
});
