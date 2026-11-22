type Point = { x: number; y: number; z: number };
const handlers = new Set<(dimension: string, point: Point) => void>();
export const onFallingTerrainChanged = (handler: (dimension: string, point: Point) => void): void => {
  handlers.add(handler);
};
export const fallingTerrainChanged = (dimension: string, point: Point): void => {
  for (const handler of handlers) handler(dimension, point);
};
