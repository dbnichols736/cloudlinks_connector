export const MPS_PER_MPH = 0.44704;
export const METRES_PER_YARD = 0.9144;

export const mphToMps = (mph: number): number => mph * MPS_PER_MPH;
export const mpsToMph = (mps: number): number => mps / MPS_PER_MPH;
export const yardsToMetres = (yd: number): number => yd * METRES_PER_YARD;
export const metresToYards = (m: number): number => m / METRES_PER_YARD;

export const degToRad = (deg: number): number => (deg * Math.PI) / 180;
export const radToDeg = (rad: number): number => (rad * 180) / Math.PI;

/** Rounds to a fixed number of decimals, to keep messages small and stable in tests. */
export const round = (v: number, decimals = 2): number => {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
};
