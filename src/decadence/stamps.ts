import type {Position} from "./network.js";
export type StampKind = "vein" | "field" | "gap" | "junction" | "feeding" | "starter" | "surge";
export type PatchWait = "veins" | "ecology" | "foliage" | "prerequisites" | "unloaded" | "budget";
export type CorruptionStamp = {
  radial?: true;
  rooted?: boolean;
  underground?: true;
  outbreak?: number;
  detailCursor?: number;
  queuedAt?: number;
  colony: number;
  center: Position;
  heading: Position;
  width: number;
  seed: number;
  kind: StampKind;
  cursor: number;
  node: number;
  front?: number;
  route?: number;
  end?: Position;
  length?: number;
  bend?: number;
  visible?: Position;
  blocked?: boolean;
  covered?: number;
  pending?: number[];
  retryNext?: boolean;
  retryAt?: number;
  lastAdvance?: number;
  lastConversion?: number;
  waiting?: PatchWait;
};
export const corruptionHash = (x: number, y: number, z: number, seed = 0): number =>
  (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(seed, 2654435761)) >>>
  0;
const fieldSize = (stamp: CorruptionStamp) => {
  const radius = Math.ceil(stamp.width / 2),
    length = stamp.kind === "field" || stamp.kind === "gap" ? (stamp.length ?? 0) : 0,
    bend = stamp.kind === "field" || stamp.kind === "gap" ? (stamp.bend ?? 0) : 0;
  return { radius, length, bend, along: length + radius * 2 + 1, across: radius * 2 + Math.abs(bend) + 1 };
};
const ringOffset = (cursor: number): [number, number] => {
  if (!cursor) return [0, 0];
  const radius = Math.ceil((Math.sqrt(cursor + 1) - 1) / 2),
    slot = (cursor - (2 * radius - 1) ** 2 + radius) % (radius * 8),
    side = 2 * radius;
  return slot < side
    ? [radius, -radius + slot]
    : slot < side * 2
      ? [radius - (slot - side), radius]
      : slot < side * 3
        ? [-radius, radius - (slot - side * 2)]
        : [-radius + (slot - side * 3), -radius];
};
const radialOrders = new Map<number, number[]>();
const radialOffset = (extent: number, cursor: number): [number, number] => {
  const side = extent * 2 + 1;
  let order = radialOrders.get(extent);
  if (!order) {
    order = Array.from({ length: side * side }, (_, i) => i).sort(
      (a, b) =>
        ((a % side) - extent) ** 2 +
          (Math.floor(a / side) - extent) ** 2 -
          (((b % side) - extent) ** 2 + (Math.floor(b / side) - extent) ** 2) ||
        corruptionHash(a, 0, extent) - corruptionHash(b, 0, extent),
    );
    if (radialOrders.size >= 55) radialOrders.delete(radialOrders.keys().next().value!);
    radialOrders.set(extent, order);
  }
  const index = order[cursor];
  return [(index % side) - extent, Math.floor(index / side) - extent];
};
export const stampArea = (stamp: CorruptionStamp): number => {
  if (stamp.kind === "vein") return (stamp.length ?? 4) * (Math.floor(stamp.width / 2) * 2 + 1);
  const size = fieldSize(stamp);
  return (2 * (size.radius + Math.max(size.length, Math.abs(size.bend))) + 1) ** 2;
};
export const stampOffset = (stamp: CorruptionStamp, cursor: number): Position | undefined => {
  if (stamp.kind === "vein") {
    const radius = Math.floor(stamp.width / 2),
      width = radius * 2 + 1,
      step = Math.floor(cursor / width) + 1,
      slot = cursor % width,
      side = slot === 0 ? 0 : Math.ceil(slot / 2) * (slot % 2 ? 1 : -1),
      shift = Math.round(((stamp.bend ?? 0) * step) / (stamp.length ?? 4)),
      previousShift = Math.round(((stamp.bend ?? 0) * (step - 1)) / (stamp.length ?? 4)),
      x = stamp.center.x + stamp.heading.x * step - stamp.heading.z * (side + shift),
      z = stamp.center.z + stamp.heading.z * step + stamp.heading.x * (side + shift);
    if (radius >= 2) {
      const edge =
        (corruptionHash(
          stamp.center.x + stamp.heading.x * step,
          0,
          stamp.center.z + stamp.heading.z * step,
          stamp.seed,
        ) %
          3) -
        1;
      if (edge && side === edge * radius) return;
    } else if (side && side !== previousShift - shift && corruptionHash(x, 0, z, stamp.seed) % 17 === 0)
      return;
    return { x, y: stamp.visible?.y ?? stamp.center.y, z };
  }
  const size = fieldSize(stamp),
    [along, side] = stamp.radial
      ? radialOffset(size.radius + Math.max(size.length, Math.abs(size.bend)), cursor)
      : ringOffset(cursor),
    line = Math.max(0, Math.min(size.length, along)),
    offset = size.length ? (size.bend * line) / size.length : 0,
    dx = along - line,
    dz = side - offset,
    angle = Math.atan2(dz, dx),
    phase = ((stamp.seed % 1024) / 1024) * Math.PI * 2,
    edge =
      (stamp.width / 2) *
      (0.83 +
        0.12 * Math.sin(angle * 3 + phase) +
        0.08 * Math.sin(angle * 7 - phase) +
        0.07 * Math.sin(angle * 11 + phase * 2));
  if (Math.hypot(dx, dz) > edge) return;
  return {
    x: stamp.center.x + stamp.heading.x * along - stamp.heading.z * side,
    y: stamp.center.y,
    z: stamp.center.z + stamp.heading.z * along + stamp.heading.x * side,
  };
};
