export type StormTentaclePose = { yaw: number; pitch: number; curl: number; extension: number };
export const STORM_POSE_PROPERTIES = [
  "decayed:tentacle_pose_0",
  "decayed:tentacle_pose_1",
  "decayed:tentacle_pose_2",
] as const;
export const STORM_POSE_MAX = 16777215;
export const STORM_POSE_REST: StormTentaclePose = { yaw: 0, pitch: 0, curl: 0, extension: 1 };
const fields = [
  { key: "yaw", min: -90, max: 90, steps: 63, factor: 8 },
  { key: "pitch", min: -90, max: 90, steps: 63, factor: 512 },
  { key: "curl", min: 0, max: 1, steps: 31, factor: 32768 },
  { key: "extension", min: 0, max: 1, steps: 15, factor: 1048576 },
] as const;
export const encodeStormPose = (owner: number, pose: StormTentaclePose): number => {
  if (
    !Number.isInteger(owner) ||
    owner < 1 ||
    owner > 5 ||
    !fields.every((f) => Number.isFinite(pose[f.key]))
  )
    throw new RangeError("Expected owner 1 through 5 and finite pose controls.");
  return fields.reduce(
    (packed, f) =>
      packed +
      Math.round(Math.max(0, Math.min(1, (pose[f.key] - f.min) / (f.max - f.min))) * f.steps) * f.factor,
    owner,
  );
};
export const decodeStormPose = (packed: number): { owner: number; pose: StormTentaclePose } | undefined => {
  if (!Number.isInteger(packed) || packed < 0 || packed > STORM_POSE_MAX)
    throw new RangeError("Packed Storm pose exceeds the exact 24-bit integer range.");
  const owner = packed % 8;
  if (owner < 1 || owner > 5) return;
  return {
    owner,
    pose: Object.fromEntries(
      fields.map((f) => [
        f.key,
        f.min + ((Math.floor(packed / f.factor) % (f.steps + 1)) / f.steps) * (f.max - f.min),
      ]),
    ) as StormTentaclePose,
  };
};
export const stormPoseMolang = (packed: string) =>
  Object.fromEntries(
    fields.map((f) => [
      f.key,
      `math.clamp(${f.min}.0 + math.mod(math.floor(${packed} / ${f.factor}.0), ${f.steps + 1}.0) / ${f.steps}.0 * ${f.max - f.min}.0, ${f.min}.0, ${f.max}.0)`,
    ]),
  ) as Record<keyof StormTentaclePose, string>;

export const encodeStormA1Effects = (stretch: number, tick: number, distalScale: number, holding = false) => {
  if (![stretch, tick, distalScale].every(Number.isFinite))
    throw new RangeError("Expected finite A1 metadata.");
  return (
    (holding ? 7 : 6) +
    Math.round(Math.max(0, Math.min(1, (stretch - 1) / 0.2)) * 15) * 8 +
    (((Math.floor(tick) % 7200) + 7200) % 7200) * 128 +
    Math.round(Math.max(0, Math.min(1, 1 - distalScale)) * 15) * 1048576
  );
};
export const decodeStormA1Effects = (packed: number) => ({
  stretch: 1 + ((Math.floor(packed / 8) % 16) / 15) * 0.2,
  time: (Math.floor(packed / 128) % 8192) / 20,
  distalScale: 1 - Math.floor(packed / 1048576) / 15,
});
