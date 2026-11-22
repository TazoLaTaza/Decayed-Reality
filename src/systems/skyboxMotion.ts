import type {Vector3} from "@minecraft/server";
export const skyboxFollowPosition = (
  position: Vector3,
  previous: Vector3 | undefined,
  gap: number,
): Vector3 => {
  const delta = previous
      ? { x: position.x - previous.x, y: position.y - previous.y, z: position.z - previous.z }
      : { x: 0, y: 0, z: 0 },
    distance = Math.hypot(delta.x, delta.y, delta.z);
  const prediction =
    gap > 0 && gap <= 4 && distance < 16 ? Math.min(1 / gap, 2 / Math.max(distance, 0.001)) : 0;
  return {
    x: position.x + delta.x * prediction,
    y: position.y + 1 + delta.y * prediction,
    z: position.z + delta.z * prediction,
  };
};
