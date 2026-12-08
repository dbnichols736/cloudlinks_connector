import type { OpenConnectMessage } from '@cloudlinks/shot-format';
import { SKILLS, type ClubProfile, type SkillLevel } from './clubs.js';

export const SIMULATOR_DEVICE_ID = 'CloudLinks Shot Simulator 0.1';

export type ShotShape = 'straight' | 'draw' | 'fade' | 'hook' | 'slice' | 'random';

/** Spin axis (degrees, + curves right) and start direction for each shape, right-handed. */
const SHAPES: Record<Exclude<ShotShape, 'random'>, { axis: number; start: number }> = {
  straight: { axis: 0, start: 0 },
  draw: { axis: -6, start: 2 },
  fade: { axis: 6, start: -2 },
  hook: { axis: -18, start: 1 },
  slice: { axis: 20, start: -1 },
};

/** Small, fast, seedable PRNG (mulberry32) so test runs are repeatable. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal sample (Box-Muller). */
function gaussian(rng: () => number): number {
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

export interface GenerateOptions {
  club: ClubProfile;
  shotNumber: number;
  skill?: SkillLevel;
  shape?: ShotShape;
  handed?: 'RH' | 'LH';
  /** For putts: target ball speed in mph (default from the club profile). */
  puttSpeedMph?: number;
  rng: () => number;
}

/** Generates one realistic Open Connect v1 shot message. */
export function generateShot(opts: GenerateOptions): OpenConnectMessage {
  const { club, rng } = opts;
  const skill = SKILLS[opts.skill ?? 'scratch'];
  const n = (sd: number): number => gaussian(rng) * sd * skill.scatter;
  const isPutt = club.code === 'PT';

  let shapeName = opts.shape ?? 'straight';
  if (shapeName === 'random') {
    const names = Object.keys(SHAPES) as Array<keyof typeof SHAPES>;
    shapeName = names[Math.floor(rng() * names.length)] ?? 'straight';
  }
  const shape = SHAPES[shapeName];
  // Left-handed players curve the other way for the same named shape.
  const mirror = opts.handed === 'LH' ? -1 : 1;

  const speedScale = isPutt ? 1 : skill.speedScale;
  const strike = 1 + n(0.02); // centre-ness of contact; affects speed and spin together
  const ballSpeed = isPutt
    ? Math.max(1, (opts.puttSpeedMph ?? club.ballSpeedMph) * (1 + n(0.04)))
    : club.ballSpeedMph * speedScale * strike;
  const clubSpeed = isPutt ? ballSpeed / 1.35 : club.clubSpeedMph * speedScale * (1 + n(0.01));
  const launch = Math.max(isPutt ? 0.5 : 1, club.launchDeg + (isPutt ? n(0.4) : n(1.2)));
  const spin = Math.max(isPutt ? 0 : 500, club.spinRpm * (isPutt ? 1 : speedScale ** 0.5) * (1 + n(0.08)));
  const axis = isPutt ? 0 : mirror * (shape.axis + n(4));
  const hla = isPutt ? n(0.8) : mirror * (shape.start + n(1.8));
  const face = isPutt ? hla : hla * 0.85;
  const path = isPutt ? 0 : face - axis / 2.5;

  return {
    DeviceID: SIMULATOR_DEVICE_ID,
    Units: 'Yards',
    ShotNumber: opts.shotNumber,
    APIversion: '1',
    BallData: {
      Speed: r1(ballSpeed),
      SpinAxis: r1(axis),
      TotalSpin: Math.round(spin),
      HLA: r1(hla),
      VLA: r1(launch),
    },
    ClubData: {
      Speed: r1(clubSpeed),
      AngleOfAttack: r1(club.angleOfAttackDeg + n(0.8)),
      FaceToTarget: r1(face),
      Path: r1(path),
      Loft: r1(club.loftDeg),
    },
    ShotDataOptions: {
      ContainsBallData: true,
      ContainsClubData: true,
      LaunchMonitorIsReady: true,
      LaunchMonitorBallDetected: true,
      IsHeartBeat: false,
    },
  };
}

export function heartbeatMessage(shotNumber: number, ready = true, ballDetected = true): OpenConnectMessage {
  return {
    DeviceID: SIMULATOR_DEVICE_ID,
    Units: 'Yards',
    ShotNumber: shotNumber,
    APIversion: '1',
    ShotDataOptions: {
      ContainsBallData: false,
      ContainsClubData: false,
      LaunchMonitorIsReady: ready,
      LaunchMonitorBallDetected: ballDetected,
      IsHeartBeat: true,
    },
  };
}
