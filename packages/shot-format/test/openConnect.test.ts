import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  isShotMessage,
  openConnectToShot,
  parseOpenConnectMessage,
  resolveSpin,
  validateShot,
  SHOT_SCHEMA,
} from '@cloudlinks/shot-format';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/open-connect/${name}`, import.meta.url), 'utf8'));

describe('parseOpenConnectMessage', () => {
  it('accepts the spec example', () => {
    const r = parseOpenConnectMessage(fixture('spec-example-driver.json'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(isShotMessage(r.value)).toBe(true);
  });

  it('accepts a heartbeat without ball data and does not treat it as a shot', () => {
    const r = parseOpenConnectMessage(fixture('heartbeat.json'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(isShotMessage(r.value)).toBe(false);
  });

  it('rejects a shot with missing required ball fields', () => {
    const r = parseOpenConnectMessage({
      DeviceID: 'x',
      ShotNumber: 1,
      APIversion: '1',
      BallData: { Speed: 100 },
      ShotDataOptions: { ContainsBallData: true, ContainsClubData: false },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors).toContain('BallData.VLA is required');
      expect(r.errors).toContain('BallData needs TotalSpin, or BackSpin and SideSpin');
    }
  });

  it('rejects non-objects', () => {
    expect(parseOpenConnectMessage('hello').ok).toBe(false);
    expect(parseOpenConnectMessage([1, 2]).ok).toBe(false);
  });
});

describe('resolveSpin', () => {
  it('splits total spin by spin axis', () => {
    const s = resolveSpin({ Speed: 0, HLA: 0, VLA: 0, TotalSpin: 3000, SpinAxis: 10 });
    expect(s.backSpinRpm).toBeCloseTo(2954.4, 1);
    expect(s.sideSpinRpm).toBeCloseTo(520.9, 1);
  });

  it('derives total spin and axis from back and side spin when total is 0', () => {
    const s = resolveSpin({ Speed: 0, HLA: 0, VLA: 0, TotalSpin: 0, SpinAxis: 0, BackSpin: 7000, SideSpin: 500 });
    expect(s.totalSpinRpm).toBeCloseTo(7017.8, 1);
    expect(s.spinAxisDeg).toBeCloseTo(4.09, 2);
    expect(s.backSpinRpm).toBeCloseTo(7000, 0);
  });
});

describe('openConnectToShot', () => {
  it('converts the spec example to SI units', () => {
    const r = parseOpenConnectMessage(fixture('spec-example-driver.json'));
    if (!r.ok) throw new Error('fixture invalid');
    const shot = openConnectToShot(r.value, { id: 'shot-1', capturedAt: new Date('2026-12-08T00:00:00Z') });
    expect(shot).toMatchObject({
      schema: SHOT_SCHEMA,
      id: 'shot-1',
      capturedAt: '2026-12-08T00:00:00.000Z',
      source: { kind: 'open-connect', deviceId: 'GSPro LM 1.1', shotNumber: 13 },
      ball: { launchAngleDeg: 14.3, launchDirectionDeg: 2.3, totalSpinRpm: 3250, spinAxisDeg: -13.2 },
    });
    expect(shot.ball.speedMps).toBeCloseTo(65.938, 3);
    expect(shot.ball.monitorCarryM).toBeCloseTo(234.54, 2);
    // ContainsClubData is false, so the zeroed club block is ignored.
    expect(shot.club).toBeUndefined();
    expect(validateShot(shot).ok).toBe(true);
  });

  it('keeps club data when the monitor says it contains club data', () => {
    const r = parseOpenConnectMessage(fixture('backspin-sidespin-7iron.json'));
    if (!r.ok) throw new Error('fixture invalid');
    const shot = openConnectToShot(r.value, { id: 'shot-2' });
    expect(shot.club?.speedMps).toBeCloseTo(40.234, 3);
    expect(shot.club?.angleOfAttackDeg).toBe(-4.5);
    expect(shot.ball.monitorCarryM).toBeUndefined();
    expect(validateShot(shot).ok).toBe(true);
  });

  it('reads carry as metres when Units is Meters', () => {
    const r = parseOpenConnectMessage({ ...(fixture('spec-example-driver.json') as object), Units: 'Meters' });
    if (!r.ok) throw new Error('fixture invalid');
    expect(openConnectToShot(r.value, { id: 'x' }).ball.monitorCarryM).toBe(256.5);
  });
});

describe('validateShot', () => {
  it('rejects out-of-range values and wrong schema', () => {
    const r = validateShot({
      schema: 'cloudlinks.shot/0',
      id: 'a',
      capturedAt: 'not a date',
      source: { kind: 'open-connect', deviceId: 'x', shotNumber: 1 },
      ball: {
        speedMps: 500,
        launchAngleDeg: 10,
        launchDirectionDeg: 0,
        totalSpinRpm: 3000,
        spinAxisDeg: 0,
        backSpinRpm: 3000,
        sideSpinRpm: 0,
      },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors).toEqual([
        'schema must be "cloudlinks.shot/1"',
        'capturedAt must be an ISO 8601 date',
        'ball.speedMps must be between 0 and 120',
      ]);
    }
  });
});
