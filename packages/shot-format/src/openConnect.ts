/**
 * GSPro Open Connect v1 message types and conversion to the CloudLinks shot.
 *
 * Spec: https://gsprogolf.com/GSProConnectV1.html
 * Speeds are miles per hour. Distances follow the Units field (yards by default).
 */
import { SHOT_SCHEMA, type Shot, type ClubDelivery, type ValidationResult } from './shot.js';
import { degToRad, mphToMps, radToDeg, round, yardsToMetres } from './units.js';

export const OPEN_CONNECT_DEFAULT_PORT = 921;

export interface OpenConnectBallData {
  Speed: number;
  SpinAxis: number;
  TotalSpin?: number;
  BackSpin?: number;
  SideSpin?: number;
  HLA: number;
  VLA: number;
  CarryDistance?: number;
}

export interface OpenConnectClubData {
  Speed?: number;
  AngleOfAttack?: number;
  FaceToTarget?: number;
  Lie?: number;
  Loft?: number;
  Path?: number;
  SpeedAtImpact?: number;
  VerticalFaceImpact?: number;
  HorizontalFaceImpact?: number;
  ClosureRate?: number;
}

export interface OpenConnectShotDataOptions {
  ContainsBallData: boolean;
  ContainsClubData: boolean;
  LaunchMonitorIsReady?: boolean;
  LaunchMonitorBallDetected?: boolean;
  IsHeartBeat?: boolean;
}

export interface OpenConnectMessage {
  DeviceID: string;
  Units?: string;
  ShotNumber: number;
  APIversion: string;
  BallData?: OpenConnectBallData;
  ClubData?: OpenConnectClubData;
  ShotDataOptions: OpenConnectShotDataOptions;
}

export type Handedness = 'RH' | 'LH';

export interface OpenConnectResponse {
  Code: number;
  Message: string;
  Player?: { Handed: Handedness; Club: string };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Checks the fields the spec marks as required. Extra fields are allowed and ignored. */
export function parseOpenConnectMessage(input: unknown): ValidationResult<OpenConnectMessage> {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['message must be a JSON object'] };
  if (typeof input.DeviceID !== 'string') errors.push('DeviceID is required');
  if (!isNum(input.ShotNumber)) errors.push('ShotNumber is required');
  if (input.APIversion !== undefined && typeof input.APIversion !== 'string' && !isNum(input.APIversion)) {
    errors.push('APIversion must be a string');
  }
  const opts = input.ShotDataOptions;
  if (!isRecord(opts)) {
    errors.push('ShotDataOptions is required');
  } else if (opts.ContainsBallData === true && !opts.IsHeartBeat) {
    const ball = input.BallData;
    if (!isRecord(ball)) errors.push('BallData is required when ContainsBallData is true');
    else {
      for (const k of ['Speed', 'SpinAxis', 'HLA', 'VLA'] as const) {
        if (!isNum(ball[k])) errors.push(`BallData.${k} is required`);
      }
      const hasTotal = isNum(ball.TotalSpin);
      const hasParts = isNum(ball.BackSpin) && isNum(ball.SideSpin);
      if (!hasTotal && !hasParts) errors.push('BallData needs TotalSpin, or BackSpin and SideSpin');
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  const msg = input as unknown as OpenConnectMessage;
  return { ok: true, value: { ...msg, APIversion: String(input.APIversion ?? '1') } };
}

/** True when the message carries a shot to play (not a heartbeat or a status update). */
export function isShotMessage(msg: OpenConnectMessage): boolean {
  return msg.ShotDataOptions.ContainsBallData === true && msg.ShotDataOptions.IsHeartBeat !== true && !!msg.BallData;
}

function distanceToMetres(value: number, units: string | undefined): number {
  return units && /^met/i.test(units) ? value : yardsToMetres(value);
}

/** Resolves total spin and spin axis into back and side spin, whichever pair the monitor sent. */
export function resolveSpin(ball: OpenConnectBallData): {
  totalSpinRpm: number;
  spinAxisDeg: number;
  backSpinRpm: number;
  sideSpinRpm: number;
} {
  let total = ball.TotalSpin;
  let axis = ball.SpinAxis;
  // Some monitors send TotalSpin 0 with back and side spin filled in.
  if ((!isNum(total) || total === 0) && isNum(ball.BackSpin) && isNum(ball.SideSpin)) {
    total = Math.hypot(ball.BackSpin, ball.SideSpin);
    if (!isNum(axis) || axis === 0) axis = radToDeg(Math.atan2(ball.SideSpin, ball.BackSpin));
  }
  const t = total ?? 0;
  const a = axis ?? 0;
  return {
    totalSpinRpm: round(t, 1),
    spinAxisDeg: round(a, 2),
    backSpinRpm: round(t * Math.cos(degToRad(a)), 1),
    sideSpinRpm: round(t * Math.sin(degToRad(a)), 1),
  };
}

export interface ToShotOptions {
  id: string;
  capturedAt?: Date;
  sourceKind?: Shot['source']['kind'];
}

/** Converts an Open Connect shot message into a CloudLinks v1 shot. */
export function openConnectToShot(msg: OpenConnectMessage, options: ToShotOptions): Shot {
  if (!msg.BallData) throw new Error('Open Connect message has no BallData');
  const b = msg.BallData;
  const spin = resolveSpin(b);
  const shot: Shot = {
    schema: SHOT_SCHEMA,
    id: options.id,
    capturedAt: (options.capturedAt ?? new Date()).toISOString(),
    source: {
      kind: options.sourceKind ?? 'open-connect',
      deviceId: msg.DeviceID,
      shotNumber: msg.ShotNumber,
    },
    ball: {
      speedMps: round(mphToMps(b.Speed), 3),
      launchAngleDeg: round(b.VLA, 2),
      launchDirectionDeg: round(b.HLA, 2),
      ...spin,
    },
  };
  if (isNum(b.CarryDistance) && b.CarryDistance > 0) {
    shot.ball.monitorCarryM = round(distanceToMetres(b.CarryDistance, msg.Units), 2);
  }
  if (msg.ShotDataOptions.ContainsClubData && msg.ClubData) {
    const c = msg.ClubData;
    const club: ClubDelivery = {};
    if (isNum(c.Speed) && c.Speed > 0) club.speedMps = round(mphToMps(c.Speed), 3);
    if (isNum(c.SpeedAtImpact) && c.SpeedAtImpact > 0) club.speedAtImpactMps = round(mphToMps(c.SpeedAtImpact), 3);
    if (isNum(c.AngleOfAttack)) club.angleOfAttackDeg = c.AngleOfAttack;
    if (isNum(c.FaceToTarget)) club.faceToTargetDeg = c.FaceToTarget;
    if (isNum(c.Path)) club.pathDeg = c.Path;
    if (isNum(c.Loft)) club.loftDeg = c.Loft;
    if (isNum(c.Lie)) club.lieDeg = c.Lie;
    if (isNum(c.ClosureRate)) club.closureRateDegPerS = c.ClosureRate;
    if (isNum(c.HorizontalFaceImpact)) club.horizontalFaceImpact = c.HorizontalFaceImpact;
    if (isNum(c.VerticalFaceImpact)) club.verticalFaceImpact = c.VerticalFaceImpact;
    shot.club = club;
  }
  return shot;
}

export const openConnectResponses = {
  shotReceived: (): OpenConnectResponse => ({ Code: 200, Message: 'Shot received successfully' }),
  ok: (): OpenConnectResponse => ({ Code: 200, Message: 'OK' }),
  player: (handed: Handedness, club: string): OpenConnectResponse => ({
    Code: 201,
    Message: 'GSPro Player Information',
    Player: { Handed: handed, Club: club },
  }),
  error: (message: string, code = 501): OpenConnectResponse => ({ Code: code, Message: message }),
};
