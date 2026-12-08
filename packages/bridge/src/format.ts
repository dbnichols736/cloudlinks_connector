import { metresToYards, mpsToMph, type Shot } from '@cloudlinks/shot-format';

/** One-line, golfer-friendly summary of a shot for the console. */
export function describeShot(shot: Shot): string {
  const b = shot.ball;
  const parts = [
    `#${shot.source.shotNumber}`,
    `ball ${mpsToMph(b.speedMps).toFixed(1)} mph`,
    `launch ${b.launchAngleDeg.toFixed(1)}°`,
    `dir ${b.launchDirectionDeg >= 0 ? 'R' : 'L'}${Math.abs(b.launchDirectionDeg).toFixed(1)}°`,
    `spin ${Math.round(b.totalSpinRpm)} rpm`,
    `axis ${b.spinAxisDeg.toFixed(1)}°`,
  ];
  if (b.monitorCarryM !== undefined) parts.push(`carry ${metresToYards(b.monitorCarryM).toFixed(0)} yd`);
  return parts.join(' · ');
}
