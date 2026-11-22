export const HEADACHE_WINDOWS = {
  low: [
    [0, 8, 0.05],
    [12, 16, 0.05],
  ],
  high: [
    [0, 4, 0.05],
    [24, 32, 0.065],
    [42, 54, 0.08],
    [58, 78, 0.1],
  ],
} as const;
export const headacheWindow = (severity: 1 | 2, age: number) =>
  HEADACHE_WINDOWS[severity === 2 ? "high" : "low"].findIndex(([start, end]) => age >= start && age < end);
export const sicknessScreenStrength = (stage: number, progress: number): number =>
  stage <= 0
    ? 0
    : 0.035 + 0.565 * Math.min(1, Math.max(0, (stage - 1 + Math.min(1, Math.max(0, progress))) / 4));
export const devourScreenFalloff = (distance: number): number => Math.max(0, 1 - Math.max(0, distance) / 200);
export const DEVOUR_SCREEN_FLASH_TICKS = 100;
export const screenFlashEnvelope = (age: number): number =>
  age < 0 || age >= DEVOUR_SCREEN_FLASH_TICKS
    ? 0
    : age < 10
      ? (age / 10) ** 2 * (3 - (2 * age) / 10)
      : (1 - (age - 10) / (DEVOUR_SCREEN_FLASH_TICKS - 10)) ** 2;
