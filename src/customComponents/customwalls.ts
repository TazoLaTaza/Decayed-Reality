import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";

import { Block, Dimension, world, system } from "@minecraft/server";

const WALL_TAG = "block:wall";

const STATES = {
  connectionNorth: "minecraft:connection_north",
  connectionSouth: "minecraft:connection_south",
  connectionEast: "minecraft:connection_east",
  connectionWest: "minecraft:connection_west",

  center: "connection:wall_center_above",
  north: "connection:wall_north_above",
  south: "connection:wall_south_above",
  east: "connection:wall_east_above",
  west: "connection:wall_west_above"
} as const;

type DirectionName = "north" | "south" | "east" | "west";

interface Cardinal {
  name: DirectionName;
  state: (typeof STATES)[keyof typeof STATES];
  x: number;
  y: number;
  z: number;
}

const CARDINALS: Cardinal[] = [
  { name: "north", state: STATES.connectionNorth, x: 0, y: 0, z: -1 },
  { name: "south", state: STATES.connectionSouth, x: 0, y: 0, z: 1 },
  { name: "east", state: STATES.connectionEast, x: 1, y: 0, z: 0 },
  { name: "west", state: STATES.connectionWest, x: -1, y: 0, z: 0 }
];

function getBlockSafe(dimension: Dimension, x: number, y: number, z: number): Block | undefined {
  try {
    return dimension.getBlock({ x, y, z });
  } catch(error){reportCaughtError("customComponents/customwalls","return dimension.getBlock({ x, y, z }); at source line 29",error);
    return undefined;
  }
}

function getId(block: Block | undefined): string {
  try {
    return String(block?.typeId ?? "").toLowerCase();
  } catch(error){reportCaughtError("customComponents/customwalls","return String(block?.typeId ?? \"\").toLowerCase(); at source line 37",error);
    return "";
  }
}

function isCustomWall(block: Block | undefined): block is Block {
  try {
    return block?.hasTag?.(WALL_TAG) ?? false;
  } catch(error){reportCaughtError("customComponents/customwalls","return block?.hasTag?.(WALL_TAG) ?? false; at source line 45",error);
    return false;
  }
}

function isAir(block: Block | undefined): boolean {
  try {
    return !block || block.isAir;
  } catch(error){reportCaughtError("customComponents/customwalls","return !block || block.isAir; at source line 53",error);
    return true;
  }
}

function isLiquid(block: Block | undefined): boolean {
  try {
    return !!block?.isLiquid;
  } catch(error){reportCaughtError("customComponents/customwalls","return !!block?.isLiquid; at source line 61",error);
    return false;
  }
}

function isNonAir(block: Block | undefined): boolean {
  return !!block && !isAir(block);
}

function isFence(block: Block | undefined): boolean {
  const id = getId(block);
  return id.includes("fence");
}

function isWallOrStairs(block: Block | undefined): boolean {
  const id = getId(block);
  return id.includes("wall") || id.includes("stairs") || id.includes("glass_pane") || id.includes("iron_bars");
}

function isClearlyNonFullBlock(block: Block | undefined): boolean {
  const id = getId(block);

  if (!id) return true;

  return (
    id.includes("slab") ||
    id.includes("pane") ||
    id.includes("door") ||
    id.includes("trapdoor") ||
    id.includes("button") ||
    id.includes("pressure_plate") ||
    id.includes("torch") ||
    id.includes("lantern") ||
    id.includes("chain") ||
    id.includes("ladder") ||
    id.includes("vine") ||
    id.includes("rail") ||
    id.includes("carpet") ||
    id.includes("sapling") ||
    id.includes("flower") ||
    id.includes("tallgrass") ||
    id.includes("grass") ||
    id.includes("fern") ||
    id.includes("deadbush") ||
    id.includes("crop") ||
    id.includes("seagrass") ||
    id.includes("kelp") ||
    id.includes("candle") ||
    id.includes("skull") ||
    id.includes("head") ||
    id.includes("banner") ||
    id.includes("sign") ||
    id.includes("cake") ||
    id.includes("bed") ||
    id.includes("scaffolding") ||
    id.includes("pointed_dripstone") ||
    id.includes("amethyst_cluster") ||
    id.includes("rod") ||
    id.includes("lever")
  );
}

function isConnectable(block: Block | undefined): boolean {
  try {
    if (!block) return false;
    if (isAir(block)) return false;
    if (isLiquid(block)) return false;

    // blacklist prioritaire
    if (isFence(block)) return false;

    // whitelist prioritaire
    if (isWallOrStairs(block)) return true;

    // blocks "pas pleins" connus
    if (isClearlyNonFullBlock(block)) return false;

    // si Bedrock le considère solide, on accepte
    try {
      if ((block as any).isSolid) return true;
    } catch(error){reportCaughtError("customComponents/customwalls","if (block.isSolid) return true; at source line 141",error);}

    // fallback permissif : non-air + non-liquid + pas blacklisté + pas non-full connu
    return true;
  } catch(error){reportCaughtError("customComponents/customwalls","if (!block) return false; if (isAir(block)) return false; if (isLiquid(block)) return false; // blacklist prioritaire if (isFence(block)) re at source line 145",error);
    return false;
  }
}

function computeConnectionStates(block: Block): Record<DirectionName, boolean> {
  const result: Record<DirectionName, boolean> = {
    north: false,
    south: false,
    east: false,
    west: false
  };

  if (!isCustomWall(block)) return result;

  const { x, y, z } = block.location;
  const dimension = block.dimension;

  for (const dir of CARDINALS) {
    const neighbor = getBlockSafe(
      dimension,
      x + dir.x,
      y + dir.y,
      z + dir.z
    );

    result[dir.name] = isConnectable(neighbor);
  }

  return result;
}

function computeAboveStates(block: Block): Record<"center" | DirectionName, boolean> {
  const result: Record<"center" | DirectionName, boolean> = {
    center: false,
    north: false,
    south: false,
    east: false,
    west: false
  };

  if (!isCustomWall(block)) return result;

  const { x, y, z } = block.location;
  const dimension = block.dimension;

  const above = getBlockSafe(dimension, x, y + 1, z);

  if (!isNonAir(above)) {
    return result;
  }

  result.center = true;

  for (const dir of CARDINALS) {
    const sideOfAbove = getBlockSafe(
      dimension,
      x + dir.x,
      y + 1,
      z + dir.z
    );

    if (isNonAir(sideOfAbove)) {
      result[dir.name] = true;
    }
  }

  return result;
}

function updateWallStates(block: Block): void {
  if (!isCustomWall(block)) return;

  try {
    const connectionValues = computeConnectionStates(block);
    const aboveValues = computeAboveStates(block);

    let perm = block.permutation;
    let changed = false;

    for (const dir of CARDINALS) {
      const current = (perm as any).getState(dir.state);
      const next = connectionValues[dir.name];

      if (current !== next) {
        perm = (perm as any).withState(dir.state, next);
        changed = true;
      }
    }

    const currentCenter = (perm as any).getState(STATES.center);
    const nextCenter = aboveValues.center;

    if (currentCenter !== nextCenter) {
      perm = (perm as any).withState(STATES.center, nextCenter);
      changed = true;
    }

    for (const dir of CARDINALS) {
      const stateId = STATES[dir.name];
      const current = (perm as any).getState(stateId);
      const next = aboveValues[dir.name];

      if (current !== next) {
        perm = (perm as any).withState(stateId, next);
        changed = true;
      }
    }

    if (changed) {
      block.setPermutation(perm);
    }
  } catch(error){reportCaughtError("customComponents/customwalls","const connectionValues = computeConnectionStates(block); const aboveValues = computeAboveStates(block); let perm = block.permutation; let ch at source line 257",error);}
}

function updateRelevantWalls(block: Block | undefined): void {
  if (!block) return;

  const { dimension } = block;
  const { x, y, z } = block.location;

  const targets = [
    getBlockSafe(dimension, x, y, z),

    getBlockSafe(dimension, x, y - 1, z),
    getBlockSafe(dimension, x, y + 1, z),

    getBlockSafe(dimension, x, y, z - 1),
    getBlockSafe(dimension, x, y, z + 1),
    getBlockSafe(dimension, x - 1, y, z),
    getBlockSafe(dimension, x + 1, y, z),

    getBlockSafe(dimension, x, y - 1, z - 1),
    getBlockSafe(dimension, x, y - 1, z + 1),
    getBlockSafe(dimension, x - 1, y - 1, z),
    getBlockSafe(dimension, x + 1, y - 1, z),

    getBlockSafe(dimension, x, y + 1, z - 1),
    getBlockSafe(dimension, x, y + 1, z + 1),
    getBlockSafe(dimension, x - 1, y + 1, z),
    getBlockSafe(dimension, x + 1, y + 1, z)
  ];

  for (const b of targets) {
    if (isCustomWall(b)) {
      updateWallStates(b);
    }
  }
}

world.afterEvents.playerPlaceBlock.subscribe(profileCallback("customComponents/customwalls/event:PlayerPlaceBlockAfterEventSignal",(ev) => {
  deferNextTick("customComponents/customwalls","gameplay",() => {
    try {
      updateRelevantWalls(ev.block);
    } catch(error){reportCaughtError("customComponents/customwalls","updateRelevantWalls(ev.block); at source line 299",error);}
  });
}));

world.afterEvents.playerBreakBlock.subscribe(profileCallback("customComponents/customwalls/event:PlayerBreakBlockAfterEventSignal",(ev) => {
  deferNextTick("customComponents/customwalls","gameplay",() => {
    try {
      const { dimension, block } = ev;
      const { x, y, z } = block.location;

      const targets = [
        getBlockSafe(dimension, x, y - 1, z),
        getBlockSafe(dimension, x, y + 1, z),

        getBlockSafe(dimension, x, y, z - 1),
        getBlockSafe(dimension, x, y, z + 1),
        getBlockSafe(dimension, x - 1, y, z),
        getBlockSafe(dimension, x + 1, y, z),

        getBlockSafe(dimension, x, y - 1, z - 1),
        getBlockSafe(dimension, x, y - 1, z + 1),
        getBlockSafe(dimension, x - 1, y - 1, z),
        getBlockSafe(dimension, x + 1, y - 1, z),

        getBlockSafe(dimension, x, y + 1, z - 1),
        getBlockSafe(dimension, x, y + 1, z + 1),
        getBlockSafe(dimension, x - 1, y + 1, z),
        getBlockSafe(dimension, x + 1, y + 1, z)
      ];

      for (const b of targets) {
        if (isCustomWall(b)) {
          updateWallStates(b);
        }
      }
    } catch(error){reportCaughtError("customComponents/customwalls","const { dimension, block } = ev; const { x, y, z } = block.location; const targets = [ getBlockSafe(dimension, x, y - 1, z), getBlockSafe(di at source line 334",error);}
  });
}));
