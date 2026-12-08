import { describe, expect, it } from 'vitest';
import { CLUBS, createRng, findClub, generateShot } from '@cloudlinks/simulator';
import { isShotMessage, openConnectToShot, parseOpenConnectMessage, validateShot } from '@cloudlinks/shot-format';

describe('generateShot', () => {
  it('is repeatable for the same seed', () => {
    const a = generateShot({ club: findClub('7I')!, shotNumber: 1, rng: createRng(42) });
    const b = generateShot({ club: findClub('7I')!, shotNumber: 1, rng: createRng(42) });
    expect(a).toEqual(b);
  });

  it('produces valid Open Connect shots that convert to valid v1 shots for every club and skill', () => {
    const rng = createRng(7);
    for (const club of CLUBS) {
      for (const skill of ['tour', 'scratch', 'average', 'beginner'] as const) {
        for (let i = 0; i < 20; i++) {
          const msg = generateShot({ club, shotNumber: i + 1, skill, shape: 'random', rng });
          const parsed = parseOpenConnectMessage(msg);
          expect(parsed.ok).toBe(true);
          if (!parsed.ok) continue;
          expect(isShotMessage(parsed.value)).toBe(true);
          const v = validateShot(openConnectToShot(parsed.value, { id: 'x', sourceKind: 'simulator' }));
          expect(v.ok, JSON.stringify(v)).toBe(true);
        }
      }
    }
  });

  it('keeps numbers near the club profile', () => {
    const rng = createRng(3);
    const dr = findClub('driver')!;
    const speeds = Array.from({ length: 200 }, (_, i) =>
      generateShot({ club: dr, shotNumber: i, skill: 'tour', rng }).BallData!.Speed,
    );
    const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
    expect(mean).toBeGreaterThan(dr.ballSpeedMph * 0.97);
    expect(mean).toBeLessThan(dr.ballSpeedMph * 1.03);
  });

  it('curves draws left and fades right for a right-handed player, mirrored for left-handed', () => {
    const avgAxis = (shape: 'draw' | 'fade', handed: 'RH' | 'LH'): number => {
      const rng = createRng(9);
      let sum = 0;
      for (let i = 0; i < 100; i++) sum += generateShot({ club: findClub('7I')!, shotNumber: i, shape, handed, rng }).BallData!.SpinAxis;
      return sum / 100;
    };
    expect(avgAxis('draw', 'RH')).toBeLessThan(-3);
    expect(avgAxis('fade', 'RH')).toBeGreaterThan(3);
    expect(avgAxis('draw', 'LH')).toBeGreaterThan(3);
  });

  it('makes putts slow, low and without side spin', () => {
    const msg = generateShot({ club: findClub('PT')!, shotNumber: 1, puttSpeedMph: 6, rng: createRng(1) });
    expect(msg.BallData!.Speed).toBeLessThan(8);
    expect(msg.BallData!.VLA).toBeLessThan(5);
    expect(msg.BallData!.SpinAxis).toBe(0);
  });

  it('finds clubs by common names', () => {
    expect(findClub('7i')?.code).toBe('I7');
    expect(findClub('Driver')?.code).toBe('DR');
    expect(findClub('putter')?.code).toBe('PT');
    expect(findClub('11i')).toBeUndefined();
  });
});
