/**
 * CloudLinks internal shot record, version 1.
 *
 * Every input (GSPro Open Connect today, other monitor formats later) is
 * converted into this one record. All values are SI units (metres, metres per
 * second, degrees, rpm) so the game and server never deal with unit flags.
 *
 * Sign conventions are for a view from behind the ball, looking at the target:
 * - launchDirectionDeg: positive = starts right of the target line
 * - spinAxisDeg: positive = axis tilted right, ball curves right
 * - sideSpinRpm: positive = curves right
 */
export const SHOT_SCHEMA = 'cloudlinks.shot/1' as const;
export type ShotSchema = typeof SHOT_SCHEMA;

export type ShotSourceKind = 'open-connect' | 'simulator';

export interface ShotSource {
  kind: ShotSourceKind;
  /** Device identifier reported by the monitor (Open Connect DeviceID). */
  deviceId: string;
  /** Shot counter reported by the monitor. */
  shotNumber: number;
}

export interface BallLaunch {
  speedMps: number;
  /** Vertical launch angle. */
  launchAngleDeg: number;
  /** Horizontal launch angle. */
  launchDirectionDeg: number;
  totalSpinRpm: number;
  spinAxisDeg: number;
  backSpinRpm: number;
  sideSpinRpm: number;
  /** Carry reported by the monitor, if it sent one. Not our own model's carry. */
  monitorCarryM?: number;
}

export interface ClubDelivery {
  speedMps?: number;
  speedAtImpactMps?: number;
  angleOfAttackDeg?: number;
  faceToTargetDeg?: number;
  pathDeg?: number;
  loftDeg?: number;
  lieDeg?: number;
  closureRateDegPerS?: number;
  /** Impact location on the face, as the monitor reports it. */
  horizontalFaceImpact?: number;
  verticalFaceImpact?: number;
}

export interface Shot {
  schema: ShotSchema;
  /** Unique id assigned by the bridge. */
  id: string;
  /** When the bridge received the shot (ISO 8601). */
  capturedAt: string;
  source: ShotSource;
  ball: BallLaunch;
  club?: ClubDelivery;
}

const BALL_LIMITS: Record<keyof Omit<BallLaunch, 'monitorCarryM'>, [number, number]> = {
  speedMps: [0, 120],
  launchAngleDeg: [-30, 90],
  launchDirectionDeg: [-90, 90],
  totalSpinRpm: [0, 20000],
  spinAxisDeg: [-90, 90],
  backSpinRpm: [-20000, 20000],
  sideSpinRpm: [-20000, 20000],
};

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

/** Checks that an unknown value is a well-formed v1 shot (used by the relay and the game). */
export function validateShot(input: unknown): ValidationResult<Shot> {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['shot must be an object'] };
  if (input.schema !== SHOT_SCHEMA) errors.push(`schema must be "${SHOT_SCHEMA}"`);
  if (typeof input.id !== 'string' || input.id.length === 0 || input.id.length > 64) {
    errors.push('id must be a non-empty string of at most 64 characters');
  }
  if (typeof input.capturedAt !== 'string' || Number.isNaN(Date.parse(input.capturedAt))) {
    errors.push('capturedAt must be an ISO 8601 date');
  }

  const source = input.source;
  if (!isRecord(source)) {
    errors.push('source must be an object');
  } else {
    if (source.kind !== 'open-connect' && source.kind !== 'simulator') errors.push('source.kind is invalid');
    if (typeof source.deviceId !== 'string' || source.deviceId.length > 128) {
      errors.push('source.deviceId must be a string of at most 128 characters');
    }
    if (!isFiniteNumber(source.shotNumber)) errors.push('source.shotNumber must be a number');
  }

  const ball = input.ball;
  if (!isRecord(ball)) {
    errors.push('ball must be an object');
  } else {
    for (const [key, [min, max]] of Object.entries(BALL_LIMITS)) {
      const v = ball[key];
      if (!isFiniteNumber(v)) errors.push(`ball.${key} must be a number`);
      else if (v < min || v > max) errors.push(`ball.${key} must be between ${min} and ${max}`);
    }
    if (ball.monitorCarryM !== undefined && !isFiniteNumber(ball.monitorCarryM)) {
      errors.push('ball.monitorCarryM must be a number');
    }
  }

  if (input.club !== undefined) {
    if (!isRecord(input.club)) errors.push('club must be an object');
    else {
      for (const [key, v] of Object.entries(input.club)) {
        if (v !== undefined && !isFiniteNumber(v)) errors.push(`club.${key} must be a number`);
      }
    }
  }

  return errors.length === 0 ? { ok: true, value: input as unknown as Shot } : { ok: false, errors };
}
