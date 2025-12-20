import { system, world } from "@minecraft/server";
import { cache } from "./cache";
import { StormAI } from "./stormAI.js";
import { Config } from "../customComponents/config.js";

const overworld = world.getDimension("overworld");

// ---------- tiny utils ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (k, d) => { const v = Config.get(k, d); const x = typeof v === "number" ? v : Number(v); return Number.isFinite(x) ? x : d; };
const int = (k, d) => Math.floor(num(k, d));
const bool = (k, d) => { const v = Config.get(k, d); return v === undefined ? !!d : (v !== false && v !== 0 && v !== "false"); };
const distSq3 = (a, b) => { const dx=a.x-b.x, dy=a.y-b.y, dz=a.z-b.z; return dx*dx+dy*dy+dz*dz; };
const distSqXZ = (a, b) => { const dx=a.x-b.x, dz=a.z-b.z; return dx*dx+dz*dz; };
const hash01 = (s) => { let h=0; for (let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))|0; return ((h>>>0)/0xffffffff); };
const yawTo = (f, t) => (Math.atan2(-(t.x-f.x), (t.z-f.z)) * 180) / Math.PI;
const wrapDiff = (t, c) => ((t - c + 540) % 360) - 180;
const stepYaw = (c, t, s) => { const d=wrapDiff(t,c), k=Math.abs(d)<s?d:Math.sign(d)*s; return (c+k+360)%360; };
const pick = (arr) => arr[(Math.random()*arr.length)|0];

// ---------- defaults ----------
const DEF = {
  refresh: 40,
  enabled: true,

  side: { enabled:true, tick:2, ax:10, ay:3.5, az:10, fxB:0.006, fxR:0.006, fyB:0.004, fyR:0.004, fzB:0.006, fzR:0.006, imp:true, sp:0.6, gain:0.25, cap:0.12 },

  wave: { enabled:true, stretch:6, time:0.5, immune:400, yawDrift:0.0004 },

  pursue: {
    enabled:true, tick:2, cache:20,
    max:90, stop:30, cmdStop:12,
    roamR:44, roamS:0.22, roamCorr:0.03,
    move:0.66, rot:0.10,
    rageStop:100, force:120,
    hoverA:12, hoverG:0.05, hoverC:0.4
  },

  group: { enabled:true, r:120, near:60, cohW:1.5, min:2 },

  stalk: {
    enabled:true, each:10, maxD:80, msgD:60, cd:80,
    headY:5, tgtY:1, turn:0.15,
    pow:4, breaks:true,
    snd:"mob.wither_storm.evolve_important",
    hold:true
  },

  ai: { enabled:true, bias:1.0, alert:1.5 },

  // Commanded follow
  cmd: { enabled:true, gate:true, min:10, max:1000, followMinMark:10, followMax:40, followMove:0.4, followRot:0.25 },


  helpers: { enabled:true, tick:4, side:55, down:13, dirF:40, dirUp:8, faceFar:500 }
};

let _cfg=null, _cfgTick=-999999;
const cfg = () => {
  const now = system.currentTick;
  if (_cfg && now - _cfgTick < DEF.refresh) return _cfg;
  _cfgTick = now;

  const c = {
    enabled: bool("stormBehavior.enabled", DEF.enabled),

    side: {
      enabled: bool("stormBehavior.side.enabled", DEF.side.enabled),
      tick: clamp(int("stormBehavior.side.tick_interval", DEF.side.tick), 1, 80),
      ax: num("stormBehavior.side.amp_x", DEF.side.ax),
      ay: num("stormBehavior.side.amp_y", DEF.side.ay),
      az: num("stormBehavior.side.amp_z", DEF.side.az),
      fxB: num("stormBehavior.side.fx_base", DEF.side.fxB), fxR: Math.max(0, num("stormBehavior.side.fx_range", DEF.side.fxR)),
      fyB: num("stormBehavior.side.fy_base", DEF.side.fyB), fyR: Math.max(0, num("stormBehavior.side.fy_range", DEF.side.fyR)),
      fzB: num("stormBehavior.side.fz_base", DEF.side.fzB), fzR: Math.max(0, num("stormBehavior.side.fz_range", DEF.side.fzR)),
      imp: bool("stormBehavior.side.use_impulse", DEF.side.imp),
      sp: num("stormBehavior.side.impulse_speed", DEF.side.sp),
      gain: num("stormBehavior.side.impulse_gain", DEF.side.gain),
      cap: Math.max(0.001, num("stormBehavior.side.impulse_cap", DEF.side.cap)),
    },

    wave: {
      enabled: bool("stormBehavior.wave.enabled", DEF.wave.enabled),
      stretch: clamp(int("stormBehavior.wave.stretch", DEF.wave.stretch), 1, 40),
      time: num("stormBehavior.wave.time_scale", DEF.wave.time),
      immune: clamp(int("stormBehavior.wave.immune_ticks", DEF.wave.immune), 0, 2400),
      yawDrift: num("stormBehavior.wave.yaw_drift_scale", DEF.wave.yawDrift),
    },

    pursue: {
      enabled: bool("stormBehavior.pursue.enabled", DEF.pursue.enabled),
      tick: clamp(int("stormBehavior.pursue.tick_interval", DEF.pursue.tick), 1, 80),
      cache: clamp(int("stormBehavior.pursue.target_cache_ticks", DEF.pursue.cache), 1, 200),

      max: num("stormBehavior.pursue.max_distance", DEF.pursue.max),
      stop: num("stormBehavior.pursue.stop_distance", DEF.pursue.stop),
      cmdStop: num("stormBehavior.pursue.commanded_stop_distance", DEF.pursue.cmdStop),

      roamR: num("stormBehavior.pursue.roam_radius", DEF.pursue.roamR),
      roamS: num("stormBehavior.pursue.roam_speed", DEF.pursue.roamS),
      roamCorr: num("stormBehavior.pursue.roam_radial_corr", DEF.pursue.roamCorr),

      move: num("stormBehavior.pursue.move_amount", DEF.pursue.move),
      rot: num("stormBehavior.pursue.rotation_speed", DEF.pursue.rot),

      rageStop: num("stormBehavior.pursue.rage_stop_distance", DEF.pursue.rageStop),
      force: num("stormBehavior.pursue.force_chase_distance", DEF.pursue.force),

      hoverA: num("stormBehavior.pursue.hover_above", DEF.pursue.hoverA),
      hoverG: num("stormBehavior.pursue.hover_gain", DEF.pursue.hoverG),
      hoverC: num("stormBehavior.pursue.hover_clamp", DEF.pursue.hoverC),
    },

    group: {
      enabled: bool("stormBehavior.group.enabled", DEF.group.enabled),
      r: clamp(num("stormBehavior.group.radius", DEF.group.r), 8, 400),
      near: Math.max(1, num("stormBehavior.group.near_scale", DEF.group.near)),
      cohW: num("stormBehavior.group.cohesion_weight", DEF.group.cohW),
      min: clamp(int("stormBehavior.group.min_size", DEF.group.min), 1, 64),
    },

    stalk: {
      enabled: bool("stormBehavior.stalk.enabled", DEF.stalk.enabled),
      each: clamp(int("stormBehavior.stalk.check_every_ticks", DEF.stalk.each), 1, 60),
      maxD: num("stormBehavior.stalk.max_check_distance", DEF.stalk.maxD),
      msgD: num("stormBehavior.stalk.message_distance", DEF.stalk.msgD),
      cd: clamp(int("stormBehavior.stalk.cooldown_ticks", DEF.stalk.cd), 0, 9999),
      headY: num("stormBehavior.stalk.head_y_offset", DEF.stalk.headY),
      tgtY: num("stormBehavior.stalk.target_y_offset", DEF.stalk.tgtY),
      turn: num("stormBehavior.stalk.turn_speed", DEF.stalk.turn),
      pow: num("stormBehavior.stalk.explosion_power", DEF.stalk.pow),
      breaks: bool("stormBehavior.stalk.breaks_blocks", DEF.stalk.breaks),
      snd: String(Config.get("stormBehavior.stalk.sound", DEF.stalk.snd) ?? DEF.stalk.snd),
      hold: bool("stormBehavior.stalk.hold_while_drilling", DEF.stalk.hold),
    },

    ai: {
      enabled: bool("stormBehavior.ai.enabled", DEF.ai.enabled),
      bias: num("stormBehavior.ai.rotation_bias_scale", DEF.ai.bias),
      alert: num("stormBehavior.ai.alertness_scale", DEF.ai.alert),
    },

    cmd: {
      enabled: bool("stormBehavior.commanded.enabled", DEF.cmd.enabled),
      gate: bool("stormBehavior.commanded.use_mark_gate", DEF.cmd.gate),
      min: clamp(int("stormBehavior.commanded.mark_min", DEF.cmd.min), 0, 999),
      max: clamp(int("stormBehavior.commanded.mark_max", DEF.cmd.max), 0, 999),
      followMinMark: clamp(int("stormBehavior.commanded.follow_min_mark", DEF.cmd.followMinMark), 0, 999),
      followMax: num("stormBehavior.commanded.follow_max_distance", DEF.cmd.followMax),
      followMove: num("stormBehavior.commanded.follow_move_amount", DEF.cmd.followMove),
      followRot: num("stormBehavior.commanded.follow_rotation_speed", DEF.cmd.followRot),
    },

    helpers: {
      enabled: bool("stormBehavior.helpers.enabled", DEF.helpers.enabled),
      tick: clamp(int("stormBehavior.helpers.tick_interval", DEF.helpers.tick), 1, 80),
      side: num("stormBehavior.helpers.side_offset", DEF.helpers.side),
      down: num("stormBehavior.helpers.down_offset", DEF.helpers.down),
      dirF: num("stormBehavior.helpers.direction_forward", DEF.helpers.dirF),
      dirUp: num("stormBehavior.helpers.direction_up", DEF.helpers.dirUp),
      faceFar: Math.max(64, num("stormBehavior.helpers.face_far", DEF.helpers.faceFar)),
    },
  };

  return (_cfg = c);
};

// ---------- vectors ----------
const vlen = (v) => Math.sqrt(v.x*v.x + v.y*v.y + v.z*v.z);
const vnorm = (v) => { const L=vlen(v); return L>1e-6 ? {x:v.x/L, y:v.y/L, z:v.z/L} : {x:0,y:0,z:1}; };
const vadd = (a,b) => ({x:a.x+b.x, y:a.y+b.y, z:a.z+b.z});
const vscale = (v,s) => ({x:v.x*s, y:v.y*s, z:v.z*s});

// Stable XZ basis from forward (ignores pitch => no sky-launch offsets)
const axesFromForwardXZ = (f) => {
  let fx=f.x, fz=f.z; const L=Math.hypot(fx,fz);
  if (L < 1e-6) { fx=0; fz=1; } else { fx/=L; fz/=L; }
  const forward = {x:fx, y:0, z:fz};
  const right   = vnorm({x:fz, y:0, z:-fx});
  const up      = {x:0, y:1, z:0};
  return { forward, right, up };
};

// Smooth steering impulse toward a target point (used for severeds)
const steerImpulse = (e, tgt, c, faceLoc) => {
  const l = e.location;
  let dx = tgt.x - l.x, dy = tgt.y - l.y, dz = tgt.z - l.z;
  const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
  if (dist < 0.05) return;

  dx /= dist; dy /= dist; dz /= dist;

  let v = { x:0, y:0, z:0 };
  try { v = e.getVelocity(); } catch {}

  const maxSp = Math.max(0.01, c.sp ?? 0.6);
  const sp = Math.min(maxSp, dist * 0.20); // distance-proportional speed -> less overshoot near target
  const des = { x: dx * sp, y: dy * sp, z: dz * sp };

  const k = clamp(c.gain ?? 0.25, 0.01, 2);
  let imp = { x: (des.x - v.x) * k, y: (des.y - v.y) * k, z: (des.z - v.z) * k };

  const cap = Math.max(0.001, c.cap ?? 0.12);
  const il = Math.sqrt(imp.x*imp.x + imp.y*imp.y + imp.z*imp.z);
  if (il > cap) { const s = cap / il; imp = { x: imp.x*s, y: imp.y*s, z: imp.z*s }; }

  try { e.applyImpulse(imp); } catch {}

  // keep yaw pointed (helps animation look less random)
  try {
    const r = e.getRotation();
    e.setRotation({ x: r.x, y: yawTo(l, faceLoc ?? tgt) });
  } catch {}
};



const nearestStorm = (storms, loc) => {
  let best = null, b = Infinity;
  for (const s of storms) {
    if (!s || !s.isValid?.()) continue;
    // skip helper entities and severed variants inadvertently marked as storms
    try {
      const nm = s.nameTag ?? "";
      if (nm === "s_l" || nm === "s_r" || nm === "s_l2" || nm === "s_r2") continue;
      const vComp = s.getComponent?.("minecraft:variant");
      const v = vComp?.value;
      if (typeof v === "number" && (v === 14 || v === 15)) continue;
    } catch {}
    const l = s.location;
    const dx = l.x - loc.x, dy = l.y - loc.y, dz = l.z - loc.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < b) { b = d2; best = s; }
  }
  return best;
};

// ---------- helpers (s_l / s_r / direction) anchored to FAMILY main_wither_storm ----------
const tickHelpers = (h) => {
  // Use secondary severed anchors (s_l2, s_r2) for helpers
  const left = cache.s_l2 || [];
  const right = cache.s_r2 || [];
  const dir = cache.directionHelpers || [];
  if (!left.length && !right.length && !dir.length) return;

  let storms=[];
  try { storms = overworld.getEntities({ families:["main_wither_storm"] }); } catch { storms=[]; }
  if (!storms.length) return;

  // Prefer dragons if multiple family members exist
  const dragons = storms.filter(e => e?.isValid?.() && e.typeId === "minecraft:ender_dragon");
  if (dragons.length) storms = dragons;

  const place = (e, kind) => {
    if (!e || !e.isValid?.()) return;
    const s = nearestStorm(storms, e.location);
    if (!s) return;

    const loc = s.location;
    const axes = axesFromForwardXZ(s.getViewDirection());
    const face = vadd(loc, vscale(axes.forward, h.faceFar));

    let dest;
    if (kind === "L") dest = vadd(loc, vadd(vscale(axes.right, -h.side), vscale(axes.up, -h.down)));
    else if (kind === "R") dest = vadd(loc, vadd(vscale(axes.right, h.side), vscale(axes.up, -h.down)));
    else dest = vadd(loc, vadd(vscale(axes.forward, h.dirF), vscale(axes.up, h.dirUp)));

    try { e.teleport(dest, { facingLocation: face, keepVelocity: true }); } catch {}
  };

  for (const e of left) place(e, "L");
  for (const e of right) place(e, "R");
  for (const e of dir) place(e, "D");
};

// ---------- side orbit for s_l / s_r ----------
const sideOrbitState = new WeakMap();
const sideState = (d, c) => {
  let st = sideOrbitState.get(d);
  if (st) return st;
  const r=hash01(d.id+"_side"), r2=hash01(d.id+"_side2"), r3=hash01(d.id+"_side3");
  st = { px:r*10, py:r2*10, pz:r3*10, fx:c.fxB+r*c.fxR, fy:c.fyB+r2*c.fyR, fz:c.fzB+r3*c.fzR };
  sideOrbitState.set(d, st);
  return st;
};

const tickSide = (c) => {
  const ds = cache.dragons || [];
  if (!ds.length) return;

  // Use s_r2 and s_l2 helpers as orbit anchors
  const baseR = (cache.s_r2 && cache.s_r2[0]) ? cache.s_r2[0] : null;
  const baseL = (cache.s_l2 && cache.s_l2[0]) ? cache.s_l2[0] : null;
  const face = (cache.directionHelpers && cache.directionHelpers[0]) ? cache.directionHelpers[0] : null;

  for (const d of ds) {
    if (!d || !d.isValid?.()) continue;
    const isR = (d.hasTag?.("s_r") || d.nameTag === "s_r");
    const isL = (d.hasTag?.("s_l") || d.nameTag === "s_l");
    if (!isR && !isL) continue;
    if (d.hasTag("devour") || d.hasTag("splitted") || d.hasTag("rage")) continue;

    const base = isR ? baseR : baseL;
    if (!base || !base.isValid?.()) continue;

    const st = sideState(d, c);
    const o = base.location;
    const pos = { x:o.x + Math.sin(st.px)*c.ax, y:o.y + Math.sin(st.py)*c.ay, z:o.z + Math.sin(st.pz)*c.az };

    try {
      const faceLoc = (face && face.isValid?.()) ? face.location : null;
      if (c.imp) steerImpulse(d, pos, c, faceLoc);
      else if (faceLoc) d.teleport(pos, { facingLocation: faceLoc, keepVelocity: true });
      else d.teleport(pos, { keepVelocity: true });
    } catch { sideOrbitState.delete(d); continue; }

    st.px += st.fx; st.py += st.fy; st.pz += st.fz;
  }
};

// ---------- targets (amulet player -> amulet item -> group -> nearest) ----------
const targetCache = new Map();
const stalkCD = new Map();
const obstruct = new Map();
const spawnTimes = new WeakMap();

const hasAmulet = (p) => {
  try {
    const c = p.getComponent("inventory")?.container;
    if (!c) return false;
    for (let k=0;k<(c.size??0);k++) {
      const it = c.getItem(k);
      if (it?.typeId === "decayed:amulet") return true;
    }
  } catch {}
  return false;
};

const isAmuletItem = (e) => {
  if (!e || !e.isValid?.()) return false;
  try { if (e.getComponent("item")?.itemStack?.typeId === "decayed:amulet") return true; } catch {}
  try { const t=e.getComponent("nameable")?.nameTag; if (t && t.trim()==="Amulet") return true; } catch {}
  return false;
};

const nearest = (ent, ps) => {
  if (!ps.length) return null;
  const loc = ent.location;
  let best=null, b=Infinity;
  for (const p of ps) {
    if (!p || !p.isValid?.()) continue;
    const d2 = distSq3(loc, p.location);
    if (d2 < b) { b=d2; best=p; }
  }
  return best ? { entity: best, distSq: b } : null;
};

const cached = (m, ttl, resolver) => {
  const now = system.currentTick, id=m.id, c=targetCache.get(id);
  if (c && now - c.tick < ttl) {
    const cand = c.result;
    if (cand?.entity?.isValid?.()) return cand;
  }
  const r = resolver(m);
  targetCache.set(id, { tick: now, result: r });
  return r;
};

const bestGroup = (storm, ps, g) => {
  if (!g.enabled || ps.length < g.min) return null;
  const r=g.r, r2=r*r, sLoc=storm.location;
  let best=null;

  for (const seed of ps) {
    if (!seed || !seed.isValid?.()) continue;
    const s=seed.location;

    let mem=[], cx=0, cy=0, cz=0;
    for (const p of ps) {
      if (!p || !p.isValid?.()) continue;
      if (distSq3(s, p.location) <= r2) {
        mem.push(p);
        const l=p.location; cx+=l.x; cy+=l.y; cz+=l.z;
      }
    }
    const m=mem.length;
    if (m < g.min) continue;

    cx/=m; cy/=m; cz/=m;

    let sum=0;
    for (const p of mem) {
      const l=p.location, dx=l.x-cx, dy=l.y-cy, dz=l.z-cz;
      sum += Math.sqrt(dx*dx+dy*dy+dz*dz);
    }
    const coh = clamp(1 - (sum/m)/r, 0, 1);

    const dx=cx-sLoc.x, dy=cy-sLoc.y, dz=cz-sLoc.z;
    const dStorm = Math.sqrt(dx*dx+dy*dy+dz*dz);
    const score = m*(1 + g.cohW*coh)*(1/(1 + dStorm/g.near));

    if (best && score <= best.score) continue;

    // representative = closest to centroid
    let rep=mem[0], repD=Infinity;
    for (const p of mem) {
      const l=p.location; const dd=(l.x-cx)**2 + (l.y-cy)**2 + (l.z-cz)**2;
      if (dd < repD) { repD=dd; rep=p; }
    }
    best = { entity: rep, groupLoc:{x:cx,y:cy,z:cz}, distSq: dx*dx+dy*dy+dz*dz, score };
  }
  return best;
};

const stormTarget = (storm, c) => {
  const ps = cache.players || [];
  if (!ps.length) return null;

  const dLoc=storm.location, dim=storm.dimension;
  if (!dim) return null;

  let best=null;

  for (const p of ps) {
    if (!p || !p.isValid?.()) continue;
    if (!hasAmulet(p)) continue;
    const d2 = distSq3(dLoc, p.location);
    if (!best || d2 < best.distSq) best = { entity:p, distSq:d2 };
  }

  if (!best) {
    try {
      for (const it of dim.getEntities({ type:"item", location:dLoc, maxDistance:160 })) {
        if (!it || !it.isValid?.()) continue;
        if (!isAmuletItem(it)) continue;
        const d2 = distSq3(dLoc, it.location);
        if (!best || d2 < best.distSq) best = { entity:it, distSq:d2 };
      }
    } catch {}
  }

  if (best) return best;

  return bestGroup(storm, ps, c.group) || nearest(storm, ps);
};

// ---------- main loop ----------
const MSG = {
  A: [
    "§eIt's furious — get ready!",
    "§eIt's targeting someone!",
    "§eIt's charging!",
    "§eThat roar was close.",
    "§eDon't let it corner you.",
    "§eWatch out — it's trying to eat anything nearby!",
    "§eIt's tearing things apart!",
    "§eWe need to bring it down!"
  ],
  D: [
    "§eIt's watching us.",
    "§eLooks cautious — wait for a move.",
    "§eIt's surveying the area.",
    "§eSeems hungry, but hesitant.",
    "§eHold back, don't rush in.",
    "§eIt's predictable if you bait it.",
    "§eKeep your distance and observe."
  ],
  S: [
    "§eHold position.",
    "§eThey spotted someone hiding.",
    "§eGet over here!",
    "§eBlocked — clear the way.",
    "§eSmash their cover!",
    "§eIt seems confused.",
    "§eIt locked a target!",
    "§eFocus fire on the monster.",
    "§eThat didn't go well.",
    "§eIt's not impressed.",
    "§eIt's disappointed.",
    "§eIt's not satisfied yet.",
    "§eIt's not gonna devour this.",
    "§eWe can't hold back now."
  ]
};

let t = 0;

system.runInterval(() => {
  const c = cfg();
  const tick = system.currentTick;

  if (!c.enabled) { t += c.wave.time; return; }

  if (c.helpers.enabled && tick % c.helpers.tick === 0) tickHelpers(c.helpers);
  if (c.side.enabled && tick % c.side.tick === 0) tickSide(c.side);

  if (!c.pursue.enabled || (tick % c.pursue.tick) !== 0) { t += c.wave.time; return; }

  const ps = cache.players || [];
  if (!ps.length) { t += c.wave.time; return; }

  // build movers: main dragons except s_l/s_r; also commanded withers
  const movers = [];

  for (const e of (cache.dragons || [])) {
    if (!e || !e.isValid?.()) continue;
    if (e.hasTag?.("s_l") || e.hasTag?.("s_r")) continue;
    try {
      const v = e.getComponent("minecraft:variant")?.value;
      if (![0,13,14,15].includes(v)) movers.push(e);
    } catch {}
  }

  if (c.cmd.enabled) {
    for (const w of (cache.commandedWithers || [])) {
      if (!w || !w.isValid?.()) continue;
      let mv=0;
      try { mv = w.getComponent("minecraft:mark_variant")?.value ?? 0; } catch { continue; }
      if (mv < c.cmd.followMinMark) continue;
      if (c.cmd.gate && (mv < c.cmd.min || mv > c.cmd.max)) continue;
      movers.push(w);
    }
  }

  if (!movers.length) { t += c.wave.time; return; }

  // wave drift
  const S = c.wave.stretch, tt=t;
  const w1 = Math.sin(tt/(10*S + Math.sin(tt/(80*S))*(5*S))) * (10 + Math.sin(tt/(45*S))*8);
  const w2 = Math.sin(tt/(25*S + Math.sin(tt/(120*S))*(10*S))) * (20 + Math.sin(tt/(70*S))*12);
  const w3 = Math.sin(tt/(60*S + Math.sin(tt/(200*S))*(25*S))) * (15 + Math.sin(tt/(90*S))*6);
  const wave = w1 + w2 + w3;

  for (const m of movers) {
    if (!m || !m.isValid?.()) continue;

    if (!spawnTimes.has(m)) spawnTimes.set(m, tick);
    const waveOk = c.wave.enabled && (tick - (spawnTimes.get(m) ?? tick)) >= c.wave.immune;

    const isStorm = m.typeId === "minecraft:ender_dragon";
    const isCmd   = m.typeId === "decayed:commanded_wither";

    const info = (isStorm || isCmd)
      ? cached(m, c.pursue.cache, x => stormTarget(x, c))
      : cached(m, c.pursue.cache, x => nearest(x, ps));

    if (!info) continue;

    const target = info.entity;
    const mLoc = m.location;
    const tLoc = ((isStorm || isCmd) && info.groupLoc) ? info.groupLoc : target.location;

    const stop = isCmd ? c.pursue.cmdStop : c.pursue.stop;
    const maxD = isCmd ? c.cmd.followMax : c.pursue.max;
    const distXZ = Math.sqrt(distSqXZ(mLoc, tLoc));

    const rot = m.getRotation();
    const pitch = rot.x;
    const curYaw = rot.y;

    // stalk (storm only)
    let stalking = isStorm ? (obstruct.get(m.id) ?? false) : false;

    if (c.stalk.enabled && isStorm && (tick % c.stalk.each) === 0) {
      let newStalk = false;

      if (distXZ < c.stalk.maxD) {
        const head = { x:mLoc.x, y:mLoc.y + c.stalk.headY, z:mLoc.z };
        const tgt  = { x:tLoc.x, y:tLoc.y + c.stalk.tgtY,  z:tLoc.z };

        const dx=tgt.x-head.x, dy=tgt.y-head.y, dz=tgt.z-head.z;
        const L=Math.sqrt(dx*dx+dy*dy+dz*dz);

        if (L > 0) {
          try {
            const dir = { x:dx/L, y:dy/L, z:dz/L };
            const hit = m.dimension.getBlockFromRay(head, dir, { maxDistance:L, includeLiquidBlocks:false, includePassableBlocks:false });
            if (hit) {
              newStalk = true;
              const next = stalkCD.get(m.id) ?? 0;
              if (tick >= next) {
                try {
                  if (distXZ < c.stalk.msgD && target?.typeId === "minecraft:player") {
                    target.sendMessage(pick((m.getDynamicProperty("q_last_action") ?? 0) === 0 ? MSG.A : (m.getDynamicProperty("q_last_action") ?? 0) === 1 ? MSG.D : MSG.S));
                    if (c.stalk.snd) target.playSound(c.stalk.snd);
                  }
                } catch {}
                try { m.dimension.createExplosion(hit.block.location, c.stalk.pow, { breaksBlocks:c.stalk.breaks, source:m }); } catch {}
                stalkCD.set(m.id, tick + c.stalk.cd);
              }
            }
          } catch {}
        }
      }

      stalking = newStalk;
      obstruct.set(m.id, stalking);
    }

    // face yaw (+ optional AI bias)
    let faceYaw = yawTo(mLoc, tLoc);
    if (c.ai.enabled) faceYaw += (StormAI.currentRotationBias ?? 0) * c.ai.bias;

    // turn speed
    let turn = (isCmd ? c.cmd.followRot : c.pursue.rot);
    if (isCmd) turn *= 1; // commanded turning (no triple)
    turn += c.ai.enabled ? (StormAI.alertness ?? 0) * c.ai.alert : 0;
    turn = clamp(turn, 0.01, 6);
    if (stalking) turn = c.stalk.turn;

    const yaw = stepYaw(curYaw, faceYaw, turn);
    const yawF = waveOk ? (yaw + wave * c.wave.yawDrift) : yaw;

    // rage chase (storm only)
    if (isStorm && m.hasTag?.("rage") && distXZ > c.pursue.rageStop) {
      const r = (yawF * Math.PI) / 180;
      const dx = -Math.sin(r), dz = Math.cos(r);
      const mv = c.pursue.move * 1.3;
      try { m.teleport({ x:mLoc.x+dx*mv, y:mLoc.y, z:mLoc.z+dz*mv }, { rotation:{x:pitch,y:yawF}, keepVelocity:true }); } catch {}
      continue;
    }

    // move or roam
    if (distXZ > stop) {
      const force = distXZ > c.pursue.force;

      if (stalking && c.stalk.hold && !force) {
        try { m.teleport(mLoc, { rotation:{x:pitch,y:yawF}, keepVelocity:true }); } catch {}
        continue;
      }

      let sc = (distXZ - stop) / (maxD - stop);
      sc = clamp(sc, 0, 1);
      if (isCmd) sc = Math.sqrt(sc);

      const moveY = isStorm
        ? clamp((tLoc.y + c.pursue.hoverA - mLoc.y) * c.pursue.hoverG, -c.pursue.hoverC, c.pursue.hoverC)
        : 0;

      const baseMove = isCmd ? (c.cmd.followMove * 1) : c.pursue.move; // commanded movement (no triple)
      const mv = clamp(baseMove * sc, 0, 1.2);

      if (mv > 0.001 || Math.abs(moveY) > 0.01) {
        const r = (yawF * Math.PI) / 180;
        const dx = -Math.sin(r), dz = Math.cos(r);
        try {
          m.teleport({ x:mLoc.x+dx*mv, y:mLoc.y+moveY, z:mLoc.z+dz*mv }, { rotation:{x:pitch,y:yawF}, keepVelocity:true });
        } catch {}
      } else {
        try { m.setRotation({ x:pitch, y:yawF }); } catch {}
      }

      continue;
    }

    // close range:
    if (isCmd) {
      // commanded: NO "get away", just face
      try { m.teleport(mLoc, { rotation:{x:pitch,y:yawF}, keepVelocity:true }); } catch {}
      continue;
    }

    // storm roam orbit
    const rx = mLoc.x - tLoc.x, rz = mLoc.z - tLoc.z;
    const rL = Math.hypot(rx, rz) || 1;
    const rnx = rx / rL, rnz = rz / rL;
    const dirSign = (hash01(m.id+"_orbit") > 0.5) ? 1 : -1;
    const tx = -rnz * dirSign, tz = rnx * dirSign;
    const corr = clamp(-(distXZ - c.pursue.roamR) * c.pursue.roamCorr, -0.25, 0.25);
    const sx = tx * c.pursue.roamS + rnx * corr;
    const sz = tz * c.pursue.roamS + rnz * corr;

    try { m.teleport({ x:mLoc.x+sx, y:mLoc.y, z:mLoc.z+sz }, { rotation:{x:pitch,y:yawF}, keepVelocity:true }); } catch {}
  }

  if (targetCache.size > 256 && tick % 200 === 0) targetCache.clear();
  t += c.wave.time;
}, 1);