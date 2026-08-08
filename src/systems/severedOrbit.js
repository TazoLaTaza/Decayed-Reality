import { system, world } from "@minecraft/server";
import { STORM_MOTION_OWNER, claimStormMotionOwner, isSideStormBody } from "./stormMotionOwnership.js";

const SIDE_TICK_INTERVAL = 1;
const SIDE_AMP = { x: 26, y: 12, z: 25 };
const SIDE_BIAS = -14;
const SIDE_POS_SMOOTH = 0.18;
const SIDE_POS_EPS_D2 = 0.0002;

const sideOrbitState = new WeakMap();
const sidePosState = new WeakMap();
const clamp=(value,min,max)=>value<min?min:value>max?max:value;

const getSkinId = (entity) => {
  try {
    return entity.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
};

const hasTag = (entity, tag) => {
  if (!entity?.isValid || !tag) return false;
  try {
    const tags = entity.getTags?.() ?? [];
    for (let i = 0; i < tags.length; i++) if (tags[i] === tag) return true;
  } catch {}
  return false;
};

function hash01(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return (h >>> 0) / 0xffffffff;
}

function loadedDims() {
  const out = [];
  const seen = new Set();
  for (const id of ["overworld", "nether", "the_end"]) {
    try {
      const d = world.getDimension(id);
      if (d && !seen.has(d.id)) {
        seen.add(d.id);
        out.push(d);
      }
    } catch {}
  }
  try {
    for (const p of world.getAllPlayers()) {
      try {
        const d = p.dimension;
        if (d && !seen.has(d.id)) {
          seen.add(d.id);
          out.push(d);
        }
      } catch {}
    }
  } catch {}
  return out;
}

function getSideOrbitState(dragon) {
  let st = sideOrbitState.get(dragon);
  if (st) return st;

  const r = hash01(`${dragon.id}_side`);
  const r2 = hash01(`${dragon.id}_side2`);
  const r3 = hash01(`${dragon.id}_side3`);

  st = {
    px: r * 10,
    py: r2 * 10,
    pz: r3 * 10,
    fx: 0.0018 + r * 0.0018,
    fy: 0.0012 + r2 * 0.0012,
    fz: 0.0018 + r3 * 0.0018,
  };

  sideOrbitState.set(dragon, st);
  return st;
}

function smoothSidePos(dragon, target) {
  let st = sidePosState.get(dragon);
  if (!st) {
    st = { x: target.x, y: target.y, z: target.z };
    sidePosState.set(dragon, st);
    return st;
  }

  const dx = target.x - st.x;
  const dy = target.y - st.y;
  const dz = target.z - st.z;
  const d2 = dx * dx + dy * dy + dz * dz;

  if (d2 < SIDE_POS_EPS_D2) return st;

  const dist = Math.sqrt(d2);
  const t = clamp(SIDE_POS_SMOOTH + Math.min(dist * 0.01, 0.12), SIDE_POS_SMOOTH, 0.3);
  st.x += dx * t;
  st.y += dy * t;
  st.z += dz * t;
  return st;
}

system.runInterval(() => {
  const dims = loadedDims();
  if (!dims.length) return;

  for (const dim of dims) {
    let rightBase = null;
    let leftBase = null;
    let facingEnt = null;
    try {
      rightBase = dim.getEntities({ tags: ["s_r2"] })?.[0] ?? null;
      leftBase = dim.getEntities({ tags: ["s_l2"] })?.[0] ?? null;
      facingEnt = dim.getEntities({ tags: ["direction"] })?.[0] ?? null;
    } catch {}
    if (!rightBase && !leftBase) continue;

    let dragons = [];
    try {
      dragons = dim.getEntities({ type: "minecraft:ender_dragon" }) || [];
    } catch {
      dragons = [];
    }

    for (const dragon of dragons) {
    if (!dragon?.isValid || dragon.typeId !== "minecraft:ender_dragon") continue;
    if (getSkinId(dragon) === 10) continue;
    if (!isSideStormBody(dragon)) continue;

    const isRight = hasTag(dragon, "s_r");
    const isLeft = hasTag(dragon, "s_l");
    if (!isRight && !isLeft) continue;
    if (hasTag(dragon, "devour") || hasTag(dragon, "splitted") || hasTag(dragon, "rage")) continue;

    const originEnt = isRight ? leftBase : rightBase;
    if (!originEnt?.isValid) continue;
    if (originEnt.dimension.id !== dragon.dimension.id) continue;

    const state = getSideOrbitState(dragon);
    const ox = Math.sin(state.px) * SIDE_AMP.x;
    const oy = Math.sin(state.py) * SIDE_AMP.y;
    const oz = Math.sin(state.pz) * SIDE_AMP.z;

    let lateralX = SIDE_BIAS * (isRight ? 1 : -1);
    let lateralZ = 0;

    try {
      if (facingEnt?.isValid && facingEnt.dimension.id === dragon.dimension.id) {
        const face = facingEnt.location;
        const origin = originEnt.location;
        const vx = face.x - origin.x;
        const vz = face.z - origin.z;
        const len = Math.hypot(vx, vz) || 1;
        const nx = vx / len;
        const nz = vz / len;
        lateralX = -nz * SIDE_BIAS * (isRight ? 1 : -1);
        lateralZ = nx * SIDE_BIAS * (isRight ? 1 : -1);
      }
    } catch {}

    const origin = originEnt.location;
    const targetPos = {
      x: origin.x + ox + lateralX,
      y: origin.y + oy,
      z: origin.z + oz + lateralZ,
    };

    const smoothed = smoothSidePos(dragon, targetPos);
    if (!claimStormMotionOwner(dragon, STORM_MOTION_OWNER.SIDE, system.currentTick)) continue;

    try {
      if (facingEnt?.isValid && facingEnt.dimension.id === dragon.dimension.id) {
        dragon.teleport(smoothed, { facingLocation: facingEnt.location, keepVelocity: false });
      } else {
        dragon.teleport(smoothed, { keepVelocity: false });
      }
    } catch {
      sideOrbitState.delete(dragon);
      sidePosState.delete(dragon);
      continue;
    }

    state.px += state.fx;
    state.py += state.fy;
    state.pz += state.fz;
    }
  }
}, SIDE_TICK_INTERVAL);
