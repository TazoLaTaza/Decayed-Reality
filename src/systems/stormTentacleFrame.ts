import type { StormTentaclePose } from "./stormTentaclePose.js";
export const STORM_FRAME_BITS = [24, 24, 24, 6, 6, 6, 6, 12] as const;
const fields = [
  { key: "yaw", min: -90, max: 90, steps: 62, factor: 1 },
  { key: "pitch", min: -90, max: 90, steps: 62, factor: 64 },
  { key: "curl", min: 0, max: 1, steps: 15, factor: 4096 },
  { key: "extension", min: 0, max: 1, steps: 4, factor: 65536 },
] as const;
const poseFields = fields.slice(0, 3);
export type StormFramePose = {
  pose: StormTentaclePose;
  stretch: number;
  distalScale: number;
  disabled: boolean;
};
export const encodeStormFramePose = (value: StormFramePose) => {
  if (![...Object.values(value.pose), value.stretch, value.distalScale].every(Number.isFinite))
    throw new RangeError("Expected finite tentacle pose and effects.");
  const pose = value.disabled ? { ...value.pose, curl: value.distalScale } : value.pose;
  const code = value.disabled
    ? value.distalScale === 0
      ? 6
      : 7
    : value.stretch >= 1.1
      ? 5
      : Math.round(Math.max(0, Math.min(1, pose.extension)) * 4);
  return poseFields.reduce(
    (packed, f) =>
      packed +
      Math.round(Math.max(0, Math.min(1, (pose[f.key] - f.min) / (f.max - f.min))) * f.steps) * f.factor,
    code * 65536,
  );
};
export const decodeStormFramePose = (packed: number): StormFramePose => {
  if (!Number.isInteger(packed) || packed < 0 || packed >= 524288)
    throw new RangeError("Expected an exact 19-bit pose.");
  const code = Math.floor(packed / 65536),
    disabled = code >= 6,
    pose = Object.fromEntries(
      poseFields.map((f) => [
        f.key,
        f.min +
          ((Math.floor(packed / f.factor) % (f.key === "yaw" || f.key === "pitch" ? 64 : 16)) / f.steps) *
            (f.max - f.min),
      ]),
    ) as StormTentaclePose;
  const distalScale = code === 6 ? 0 : code === 7 ? pose.curl : 1;
  pose.extension = code >= 5 ? 1 : code / 4;
  if (disabled) pose.curl = 1;
  return { pose, stretch: code === 5 ? 1.2 : 1, disabled, distalScale };
};
export const stormFrameSlices = (
  offset: number,
  width: number,
  sizes: readonly number[] = STORM_FRAME_BITS,
) => {
  const pieces: { bank: number; shift: number; bits: number; factor: number }[] = [];
  let start = 0,
    done = 0;
  for (const [bank, size] of sizes.entries()) {
    const low = Math.max(offset, start),
      high = Math.min(offset + width, start + size);
    if (high > low) {
      pieces.push({ bank, shift: low - start, bits: high - low, factor: 2 ** done });
      done += high - low;
    }
    start += size;
  }
  return pieces;
};
const sliceCache = new Map<string, ReturnType<typeof stormFrameSlices>>();
const compiledSlices = (offset: number, width: number, sizes: readonly number[]) => {
  const key = offset + ":" + width + ":" + sizes.join(",");
  let slices = sliceCache.get(key);
  if (!slices) {
    slices = stormFrameSlices(offset, width, sizes);
    if (sliceCache.size >= 32) sliceCache.delete(sliceCache.keys().next().value!);
    sliceCache.set(key, slices);
  }
  return slices;
};
export const readStormFrameBits = (
  banks: readonly number[],
  offset: number,
  width: number,
  sizes: readonly number[] = STORM_FRAME_BITS,
) =>
  compiledSlices(offset, width, sizes).reduce(
    (sum, p) => sum + (Math.floor(banks[p.bank] / 2 ** p.shift) % 2 ** p.bits) * p.factor,
    0,
  );
export const writeStormFrameBits = (
  banks: number[],
  offset: number,
  width: number,
  value: number,
  sizes: readonly number[] = STORM_FRAME_BITS,
) => {
  for (const p of compiledSlices(offset, width, sizes)) {
    const factor = 2 ** p.shift,
      old = Math.floor(banks[p.bank] / factor) % 2 ** p.bits,
      next = Math.floor(value / p.factor) % 2 ** p.bits;
    banks[p.bank] += (next - old) * factor;
  }
};
export const encodeStormFrame = (poses: readonly StormFramePose[], tick: number) => {
  if (poses.length !== 5 || !Number.isFinite(tick))
    throw new RangeError("Expected five independent poses and finite tick.");
  const banks = Array(8).fill(0);
  poses.forEach((pose, index) => writeStormFrameBits(banks, index * 19, 19, encodeStormFramePose(pose)));
  writeStormFrameBits(banks, 95, 13, ((Math.floor(tick) % 7200) + 7200) % 7200);
  return banks;
};
export const decodeStormFrame = (banks: readonly number[]) => {
  if (
    banks.length !== 8 ||
    banks.some((v, i) => !Number.isInteger(v) || v < 0 || v >= 2 ** STORM_FRAME_BITS[i])
  )
    throw new RangeError("Invalid exact Storm frame banks.");
  return {
    poses: Array.from({ length: 5 }, (_, i) => decodeStormFramePose(readStormFrameBits(banks, i * 19, 19))),
    time: readStormFrameBits(banks, 95, 13) / 20,
  };
};
export const stormFrameMolang = (
  banks: readonly string[],
  offset: number,
  width: number,
  sizes: readonly number[] = STORM_FRAME_BITS,
) =>
  stormFrameSlices(offset, width, sizes)
    .map(
      (p) => `math.mod(math.floor(${banks[p.bank]} / ${2 ** p.shift}.0), ${2 ** p.bits}.0) * ${p.factor}.0`,
    )
    .join(" + ");
const extensionMolang = (packed: string) => `math.clamp(math.floor(${packed} / 65536.0), 0.0, 4.0) / 4.0`;
export const stormFramePoseMolang = (packed: string) =>
  Object.fromEntries(
    fields.map((f) => [
      f.key,
      f.key === "extension"
        ? extensionMolang(packed)
        : `${f.min}.0 + math.mod(math.floor(${packed} / ${f.factor}.0), ${f.key === "yaw" || f.key === "pitch" ? 64 : f.steps + 1}.0) / ${f.steps}.0 * ${f.max - f.min}.0`,
    ]),
  ) as Record<keyof StormTentaclePose, string>;
