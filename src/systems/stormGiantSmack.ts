export const giantSmackTiming = (seconds: number, windup = 30, follow = 12) => {
  const duration = Math.max(windup + follow + 1, Math.ceil(seconds * 20));
  return { duration, windup, strikeEnd: duration - follow, follow };
};
export const giantSmackBlendTicks = (seconds: number) => Math.max(3, Math.ceil(seconds * 20 * 0.05));
export const giantSmackPlayback = (age: number, seconds: number, blend = giantSmackBlendTicks(seconds)) => ({
  smackTime: Math.max(0, Math.min(seconds, age / 20)),
  smackWeight: age < 0 ? 0 : Math.max(0, Math.min(1, age / blend, (Math.ceil(seconds * 20) - age) / blend)),
});
