/**
 * Typical launch conditions per club for a strong player (roughly published
 * tour averages). The simulator scales these by skill level. They are test
 * inputs, not ground truth for ball flight: never use them to tune physics.
 */
export interface ClubProfile {
  /** Open Connect club code. */
  code: string;
  name: string;
  clubSpeedMph: number;
  ballSpeedMph: number;
  launchDeg: number;
  spinRpm: number;
  angleOfAttackDeg: number;
  loftDeg: number;
}

export const CLUBS: readonly ClubProfile[] = [
  { code: 'DR', name: 'Driver', clubSpeedMph: 113, ballSpeedMph: 167, launchDeg: 10.9, spinRpm: 2686, angleOfAttackDeg: -1.3, loftDeg: 10.5 },
  { code: 'W3', name: '3 wood', clubSpeedMph: 107, ballSpeedMph: 158, launchDeg: 9.2, spinRpm: 3655, angleOfAttackDeg: -2.9, loftDeg: 15 },
  { code: 'W5', name: '5 wood', clubSpeedMph: 103, ballSpeedMph: 152, launchDeg: 9.4, spinRpm: 4350, angleOfAttackDeg: -3.3, loftDeg: 18 },
  { code: 'H4', name: '4 hybrid', clubSpeedMph: 100, ballSpeedMph: 146, launchDeg: 10.2, spinRpm: 4437, angleOfAttackDeg: -3.3, loftDeg: 22 },
  { code: 'I4', name: '4 iron', clubSpeedMph: 96, ballSpeedMph: 137, launchDeg: 11.0, spinRpm: 4836, angleOfAttackDeg: -3.4, loftDeg: 22 },
  { code: 'I5', name: '5 iron', clubSpeedMph: 94, ballSpeedMph: 132, launchDeg: 12.1, spinRpm: 5361, angleOfAttackDeg: -3.7, loftDeg: 25 },
  { code: 'I6', name: '6 iron', clubSpeedMph: 92, ballSpeedMph: 127, launchDeg: 14.1, spinRpm: 6231, angleOfAttackDeg: -4.1, loftDeg: 28 },
  { code: 'I7', name: '7 iron', clubSpeedMph: 90, ballSpeedMph: 120, launchDeg: 16.3, spinRpm: 7097, angleOfAttackDeg: -4.3, loftDeg: 32 },
  { code: 'I8', name: '8 iron', clubSpeedMph: 87, ballSpeedMph: 115, launchDeg: 18.1, spinRpm: 7998, angleOfAttackDeg: -4.5, loftDeg: 36 },
  { code: 'I9', name: '9 iron', clubSpeedMph: 85, ballSpeedMph: 109, launchDeg: 20.4, spinRpm: 8647, angleOfAttackDeg: -4.7, loftDeg: 40 },
  { code: 'PW', name: 'Pitching wedge', clubSpeedMph: 83, ballSpeedMph: 102, launchDeg: 24.2, spinRpm: 9304, angleOfAttackDeg: -5.0, loftDeg: 45 },
  { code: 'GW', name: 'Gap wedge', clubSpeedMph: 79, ballSpeedMph: 95, launchDeg: 27.0, spinRpm: 9600, angleOfAttackDeg: -5.0, loftDeg: 50 },
  { code: 'SW', name: 'Sand wedge', clubSpeedMph: 75, ballSpeedMph: 87, launchDeg: 30.0, spinRpm: 9900, angleOfAttackDeg: -5.0, loftDeg: 56 },
  { code: 'LW', name: 'Lob wedge', clubSpeedMph: 70, ballSpeedMph: 79, launchDeg: 33.0, spinRpm: 10100, angleOfAttackDeg: -5.0, loftDeg: 60 },
  { code: 'PT', name: 'Putter', clubSpeedMph: 5, ballSpeedMph: 7, launchDeg: 2.5, spinRpm: 60, angleOfAttackDeg: 2.0, loftDeg: 3 },
];

const ALIASES: Record<string, string> = {
  DRIVER: 'DR', D: 'DR', '1W': 'DR', '3W': 'W3', '5W': 'W5', HYBRID: 'H4', '4H': 'H4',
  '4I': 'I4', '5I': 'I5', '6I': 'I6', '7I': 'I7', '8I': 'I8', '9I': 'I9',
  P: 'PW', G: 'GW', AW: 'GW', S: 'SW', L: 'LW', PUTTER: 'PT', P1: 'PT',
};

export function findClub(input: string): ClubProfile | undefined {
  const key = input.trim().toUpperCase();
  const code = ALIASES[key] ?? key;
  return CLUBS.find((c) => c.code === code);
}

export type SkillLevel = 'tour' | 'scratch' | 'average' | 'beginner';

/** Speed scale and shot-to-shot scatter per skill level. */
export const SKILLS: Record<SkillLevel, { speedScale: number; scatter: number }> = {
  tour: { speedScale: 1.0, scatter: 0.6 },
  scratch: { speedScale: 0.93, scatter: 0.8 },
  average: { speedScale: 0.82, scatter: 1.2 },
  beginner: { speedScale: 0.7, scatter: 1.8 },
};
