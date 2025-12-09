// -------------------- Commanded Wither Dash + Combat --------------------
import { system, world } from "@minecraft/server";
import { Vec3 } from "../utils/Vec3.js";

export const overworld = world.getDimension("overworld");

export const cache = {
  players: [],
  dragons: [],
  commandedWithers: [],
  s_r2: [],
  s_l2: [],
  directionHelpers: []
};

const DASH_MIN_DELAY = 40;
const DASH_MAX_DELAY = 200;
const DASH_MIN_DURATION = 18;
const DASH_MAX_DURATION = 26;

const DASH_FORCE = 4.2;        // main impulse strength
const SIDE_FORCE = 5.4;        // side dash strength
const UP_FORCE = 0.22;         // slight lift to avoid ground snag

const activeWithers = new Set();
const dashState = new Map();

// Cubic ease-in-out for smooth dash acceleration / deceleration
function easeInOut(t) {
  return t < 0.5
    ? 4 * t * t * t
    : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// Track when commanded withers have a target (Molangi → script events)
system.afterEvents.scriptEventReceive.subscribe(ev => {
  const src = ev.sourceEntity;
  if (!src || !src.isValid?.()) return;

  if (ev.id === "decayed:wither_has_target") {
    activeWithers.add(src.id);
  } else if (ev.id === "decayed:wither_lost_target") {
    activeWithers.delete(src.id);
  }
});

// ------------------------- DASH LOOP -------------------------
system.runInterval(() => {
  const withers = cache.commandedWithers;
  if (!withers.length) return;

  for (const w of withers) {
    if (!w || !w.isValid?.()) continue;

    const id = w.id;

    // ------------------------- UPDATE ACTIVE DASH -------------------------
    if (dashState.has(id)) {
      const info = dashState.get(id);
      const elapsed = system.currentTick - info.startTick;
      const t = elapsed / info.duration;

      if (t >= 1) {
        dashState.delete(id);
        continue;
      }

      const eased = easeInOut(t);
      const fwd = w.getViewDirection();

      // Compute dash direction
      let dir;
      if (info.type === "forward") {
        dir = { x: fwd.x, y: fwd.y + UP_FORCE, z: fwd.z };
      } else if (info.type === "left") {
        dir = { x: -fwd.z, y: 0.15, z: fwd.x };
      } else {
        dir = { x: fwd.z, y: 0.15, z: -fwd.x };
      }

      const mag = (info.type === "forward" ? DASH_FORCE : SIDE_FORCE) * eased;

      try {
        w.applyImpulse({
          x: dir.x * mag,
          y: dir.y * mag,
          z: dir.z * mag
        });
      } catch {}

      continue;
    }

    // ------------------------- NO DASH ACTIVE → TRY START ONE -------------------------
    if (!activeWithers.has(id)) continue;

    if (!w.__nextDash) {
      w.__nextDash =
        system.currentTick +
        (Math.floor(Math.random() * (DASH_MAX_DELAY - DASH_MIN_DELAY)) + DASH_MIN_DELAY);
      continue;
    }

    if (system.currentTick < w.__nextDash) continue;

    // Find nearest valid dash target
    let others = [];
    try {
      others = [
        ...overworld.getEntities({
          location: w.location,
          maxDistance: 20,
          excludeTypes: ["decayed:commanded_wither"]
        })
      ].filter(e => {
        try {
          const fam = e.getComponent("minecraft:type_family");
          return fam && (fam.hasTypeFamily("mob") || fam.hasTypeFamily("player"));
        } catch {
          return false;
        }
      });
    } catch {}

    if (!others.length) {
      w.__nextDash = system.currentTick + 40;
      continue;
    }

    const selfPos = new Vec3(w.location);
    const nearest = others.sort(
      (a, b) => selfPos.distanceTo(a.location) - selfPos.distanceTo(b.location)
    )[0];

    // Determine dash type (forward / left / right) based on target direction
    const view = w.getViewDirection();
    const rel = {
      x: nearest.location.x - w.location.x,
      y: nearest.location.y - w.location.y,
      z: nearest.location.z - w.location.z
    };

    const dot = view.x * rel.x + view.z * rel.z;
    const cross = view.x * rel.z - view.z * rel.x;

    let dashType = "forward";
    if (dot < 0.2) {
      dashType = cross > 0 ? "left" : "right";
    }

    // Play matching dash animation
    try {
      if (dashType === "forward") {
        w.runCommand(
          "playanimation @e[type=decayed:commanded_wither,c=1] animation.wither_admin.glide_forward"
        );
      } else if (dashType === "left") {
        w.runCommand(
          "playanimation @e[type=decayed:commanded_wither,c=1] animation.wither_admin.glide_left"
        );
      } else {
        w.runCommand(
          "playanimation @e[type=decayed:commanded_wither,c=1] animation.wither_admin.glide_right"
        );
      }
    } catch {}

    // Start dash task
    dashState.set(id, {
      startTick: system.currentTick,
      duration:
        Math.floor(Math.random() * (DASH_MAX_DURATION - DASH_MIN_DURATION)) +
        DASH_MIN_DURATION,
      type: dashType
    });

    w.__nextDash =
      system.currentTick +
      (Math.floor(Math.random() * (DASH_MAX_DELAY - DASH_MIN_DELAY)) + DASH_MIN_DELAY);
  }
}, 2);

// =====================================================================
//                       WITHER SKULL SHOOTING
// =====================================================================

// Storm head fires a tormented flaming skull when hurt
system.afterEvents.scriptEventReceive.subscribe(ev => {
  const { id, sourceEntity } = ev;
  if (id !== "decayed:wither_hurt_shoot_skull") return;
  if (!sourceEntity || !sourceEntity.isValid?.()) return;
  if (sourceEntity.typeId !== "decayed:storm_head") return;

  const dim = sourceEntity.dimension;
  if (!dim) return;

  const random = Math.random();
  const angle = random * Math.PI * 2;
  const angleY = random * 45 + 45;

  let skull;
  try {
    skull = dim.spawnEntity(
      "decayed:flaming_wither_skull_tormented",
      sourceEntity.getHeadLocation()
    );
  } catch {
    return;
  }

  const projComp = skull.getComponent("projectile");
  if (!projComp) return;

  const shoot = {
    x: Math.cos(angle) * 0.3,
    y: -angleY * Math.PI / 180 * 0.3,
    z: Math.sin(angle) * 0.3
  };

  projComp.owner = sourceEntity;

  try {
    projComp.shoot(shoot);
  } catch {}
});

// =====================================================================
//                       SKULL EXPLOSION FIRE
// =====================================================================

world.beforeEvents.explosion.subscribe(({ source }) => {
  if (!source || !source.isValid?.()) return;

  const dimension = source.dimension;
  const location = source.location;
  if (!dimension || !location) return;

  let fireType;

  // Choose fire type based on skull variant
  const id = source.typeId;
  if (id.endsWith("tormented")) {
    fireType = "decayed:stormed_fire";
  } else if (id.endsWith("warrior")) {
    fireType = "decayed:warrior_fire";
  } else if (id.endsWith("rogue")) {
    fireType = "decayed:rogue_fire";
  } else if (id.endsWith("engineer")) {
    fireType = "decayed:engineer_fire";
  } else if (id.endsWith("architect")) {
    fireType = "decayed:architect_fire";
  } else {
    return; // Not one of our custom skulls
  }

  system.run(() => {
    try {
      dimension.runCommand(
        `fill ${location.x - 6} ${location.y - 6} ${location.z - 6} ` +
        `${location.x + 6} ${location.y + 6} ${location.z + 6} ` +
        `${fireType} replace fire`
      );
    } catch {}
  });
});
