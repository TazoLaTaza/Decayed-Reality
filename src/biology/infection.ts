export const infectionProgress = (age: number, duration: number): number =>
  Math.max(
    0,
    Math.min(
      1,
      (Number.isFinite(age) ? age : 0) /
        (Number.isFinite(duration) && duration > 0 ? duration : 6600),
    ),
  );
export const sickenedMobType = (type: string): string | undefined =>
  type.startsWith("decayed:sickened_")
    ? "minecraft:" + type.slice("decayed:sickened_".length)
    : undefined;

export const infectionMovement = (
  progress: number,
  early = 0.9,
  middle = 0.6,
  late = 0.25,
): number => {
  const p = Math.max(0, Math.min(1, progress));
  return p < 0.5
    ? early + (middle - early) * p * 2
    : middle + (late - middle) * (p - 0.5) * 2;
};
export const phaseReplacementChances = (
  phase: number,
): { sickened: number; withered: number } => {
  if (!Number.isFinite(phase) || phase < 4.2)
    return { sickened: 0, withered: 0 };
  const p = Math.min(1, (phase - 4.2) / 1.3);
  return { sickened: 0.1 + 0.15 * p, withered: 0.025 + 0.075 * p };
};
