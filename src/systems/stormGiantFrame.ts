import { readStormFrameBits, writeStormFrameBits, STORM_FRAME_BITS } from "./stormTentacleFrame.js";
export type GiantPose = { yaw: number; pitch: number; bend: number };
export const GIANT_LOWER_BEND_ACTIONS = [2, 3, 6, 1, 5, 7, 4] as const;
export const GIANT_LOWER_BEND_NAMES = [
  "combat",
  "grab",
  "windup",
  "reaching_mid",
  "reaching_curved",
  "holding",
  "closing",
] as const;
export const GIANT_REST: GiantPose = { yaw: 0, pitch: 0, bend: 0 };
export const GIANT_FRAME_OFFSETS = [0, 14, 28, 42, 56, 70, 84, 98] as const;
export const GIANT_FRAME_BITS = [...STORM_FRAME_BITS, 15];
export const quantizeGiantPose = (pose: GiantPose, side = false): GiantPose => {
  if (!Object.values(pose).every(Number.isFinite)) throw new RangeError("Expected finite giant pose");
  const angle = (n: number) => (Math.round((Math.max(-180, Math.min(180, n)) * 126) / 360) * 360) / 126;
  return {
    yaw: angle(pose.yaw),
    pitch: angle(pose.pitch),
    bend: Math.round(Math.max(0, Math.min(1, pose.bend)) * (side ? 1 : 6)) / (side ? 1 : 6),
  };
};
export const encodeGiantFrame = (
  poses: readonly GiantPose[],
  tick: number,
  devour = false,
  limitedDevour = false,
  lifting = false,
  holding = false,
) => {
  if (poses.length !== 8 || !Number.isFinite(tick))
    throw new RangeError("Expected eight poses and finite tick");
  const banks = Array(9).fill(0);
  poses.forEach((pose, i) => {
    const p = quantizeGiantPose(pose, i >= 6),
      packed = Math.round((p.yaw * 126) / 360 + 63) + Math.round((p.pitch * 126) / 360 + 63) * 128;
    writeStormFrameBits(banks, GIANT_FRAME_OFFSETS[i], 14, packed, GIANT_FRAME_BITS);
  });
  if ((limitedDevour && !devour) || ((lifting || holding) && !limitedDevour))
    throw new RangeError("Limited grab flags require a limited Devour frame");
  const period = devour ? 300 : 280;
  writeStormFrameBits(banks, 112, 9, ((Math.floor(tick) % period) + period) % period, GIANT_FRAME_BITS);
  writeStormFrameBits(banks, 121, 2, limitedDevour ? (lifting ? 2 : holding ? 3 : 1) : 0, GIANT_FRAME_BITS);
  return banks;
};
export const decodeGiantFrame = (
  banks: readonly number[],
  actions: readonly number[] = [],
  devour = false,
) => {
  if (
    banks.length !== 9 ||
    banks.some((v, i) => !Number.isInteger(v) || v < 0 || v >= 2 ** GIANT_FRAME_BITS[i])
  )
    throw new RangeError("Invalid giant frame");
  return {
    poses: GIANT_FRAME_OFFSETS.map((offset, i) => {
      const p = readStormFrameBits(banks, offset, 14, GIANT_FRAME_BITS),
        a = actions[i];
      return {
        yaw: (((p % 128) - 63) * 360) / 126,
        pitch: (((Math.floor(p / 128) % 128) - 63) * 360) / 126,
        bend:
          i >= 6
            ? [1, 4, 6].includes(a)
              ? 1
              : 0
            : Math.max(0, GIANT_LOWER_BEND_ACTIONS.indexOf(a as (typeof GIANT_LOWER_BEND_ACTIONS)[number])) /
              6,
      };
    }),
    time: readStormFrameBits(banks, 112, 9, GIANT_FRAME_BITS) / 20,
  };
};
