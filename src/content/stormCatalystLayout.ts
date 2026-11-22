export const CATALYST_BLOCK = "decayed:super_beacon", CATALYST_COLLISION = "decayed:storm_catalyst_collision", CATALYST_ENTITY = "decayed:super_beacon_inventory";
export const catalystPartStates = (index: number) => ({ "decayed:part": index % 16, "decayed:upper_part": index >= 16 });
export type CatalystCell = { x: number; y: number; z: number; origin: number[]; size: number[] };
export const CATALYST_CELLS: CatalystCell[] = [{ x: 0, y: 0, z: 0, origin: [-8, 0, -8], size: [16, 16, 16] }];
for (let y = 0; y < 2; y++)for (let x = -1; x <= 1; x++)for (let z = -1; z <= 1; z++)if (x || y || z) CATALYST_CELLS.push({ x, y, z, origin: [x > 0 ? 0 : -8, 0, z < 0 ? 0 : -8], size: [x ? 8 : 16, y && (!x && !z) ? 16 : y ? 8 : 16, z ? 8 : 16] });
CATALYST_CELLS.push({ x: 0, y: 2, z: 0, origin: [-8, 0, -8], size: [16, 16, 16] }, { x: 0, y: 3, z: 0, origin: [-3, 0, -3], size: [6, 1, 6] });
