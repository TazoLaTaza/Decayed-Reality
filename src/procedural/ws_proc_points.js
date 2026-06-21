import { world, system } from "@minecraft/server";
import { sbGet, sbSet } from "../core/world.js";

const O_PP = "ws_pp", O_PR = "ws_pr";
const MAX_SCALE = 1073741823;
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h | 0; };
const ok = e => { try { return !!(e && e.isValid && e.isValid); } catch { return false; } };
const hasFamily = (e, f) => { try { return e.getComponent("minecraft:type_family")?.hasTypeFamily(f) ?? false; } catch { return false; } };
const d2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return dx * dx + dy * dy + dz * dz; };
const cmd = (e, s) => { try { return e.runCommand ? e.runCommand(s) : e.runCommand(s); } catch {} };
const tell = (p, msg) => cmd(p, `tellraw @s ${JSON.stringify({ rawtext: [{ text: msg }] })}`);
const setActive = (storm, on) => { try { storm.setProperty("decayed:proc_active", !!on); } catch {} };

function findStormNear(src, maxDist = 1000) {
  if (!ok(src)) return null;
  const dim = src.dimension, pos = src.location;
  if (!dim || !pos) return null;
  const maxD = maxDist * maxDist;
  let best = null, bestD = maxD;
  let list = [];
  try { list = [...dim.getEntities({ type: "minecraft:ender_dragon", location: pos, maxDistance: maxDist }), ...dim.getEntities({ type: "decayed:wither_storm_entity", location: pos, maxDistance: maxDist })]; } catch {}
  for (const e of list) {
    if (!ok(e) || !hasFamily(e, "main_wither_storm")) continue;
    const d = d2(pos, e.location);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

function procReset(storm) {
  if (!ok(storm)) return;
  try {
    storm.setProperty("decayed:proc_scale_x", 0);
    storm.setProperty("decayed:proc_scale_y", 0);
    storm.setProperty("decayed:proc_scale_z", 0);
  } catch {}
  sbSet(storm, O_PP, 0);
  sbSet(storm, O_PR, 0);
  try { storm.setDynamicProperty("decayed:mass", 0); } catch {}
  setActive(storm, false);
}

function procAdd(storm, pts, bypassTag = false) {
  if (!ok(storm)) return;
  pts |= 0;
  if (pts <= 0) return;
  if (!bypassTag && !(storm.hasTag?.("infinite_growth"))) return;

  let r = sbGet(storm, O_PR) | 0;
  if (!r) {
    r = (hash(storm.id) ^ system.currentTick) | 0;
    if (!r) r = 123456789;
    sbSet(storm, O_PR, r);
  }

  let p = sbGet(storm, O_PP) | 0;
  let x = 0, y = 0, z = 0;
  try {
    x = (storm.getProperty("decayed:proc_scale_x") ?? 0) | 0;
    y = (storm.getProperty("decayed:proc_scale_y") ?? 0) | 0;
    z = (storm.getProperty("decayed:proc_scale_z") ?? 0) | 0;
  } catch {}

  for (let i = 0; i < pts; i++) {
    r ^= r << 13; r ^= r >>> 17; r ^= r << 5; r |= 0;
    const u = (r >>> 0) / 4294967296;
    let mask = 0;
    if (u < 0.55) mask = 1 << ((r >>> 24) % 3);
    else if (u < 0.9) {
      const a = (r >>> 24) % 3, b = (r >>> 16) % 3;
      mask = (1 << a) | (1 << b);
      if (mask === (1 << a)) mask |= 1 << ((a + 1) % 3);
    } else mask = 7;
    if (mask & 1) x = Math.min(MAX_SCALE, x + 1);
    if (mask & 2) y = Math.min(MAX_SCALE, y + 1);
    if (mask & 4) z = Math.min(MAX_SCALE, z + 1);
    p++;
  }

  sbSet(storm, O_PP, p);
  sbSet(storm, O_PR, r);
  try { storm.setDynamicProperty("decayed:mass", p); } catch {}
  try {
    storm.setProperty("decayed:proc_scale_x", x);
    storm.setProperty("decayed:proc_scale_y", y);
    storm.setProperty("decayed:proc_scale_z", z);
  } catch {}
  setActive(storm, true);
}

function procSet(storm, total, bypassTag = false) {
  total |= 0;
  if (total < 0) total = 0;
  procReset(storm);
  if (total > 0) procAdd(storm, total, bypassTag);
}

export { procAdd as addProceduralGrowth, procReset as resetProceduralGrowth, procSet as setProceduralGrowth };

function runPointCmd(player, mode, amt) {
  const storm = findStormNear(player, 9999);
  if (!storm) { tell(player, "§cNo Wither Storm found nearby."); return; }
  amt |= 0;
  if (mode === "start") { setActive(storm, true); if (sbGet(storm, O_PP) === 0) procAdd(storm, 1, true); tell(player, "§aProc growth started."); return; }
  if (mode === "reset") { procSet(storm, 0, true); tell(player, "§aProc growth reset."); return; }
  if (mode === "set") { if (amt > 5000) amt = 5000; procSet(storm, amt, true); tell(player, `§aProc points set to ${amt}.`); return; }
  if (mode === "add") { if (amt < 1) amt = 1; if (amt > 99900) amt = 99900; procAdd(storm, amt, true); tell(player, `§aAdded ${amt} proc point${amt === 1 ? "" : "s"}.`); return; }
}

function parseMsg(msg) {
  msg = (msg ?? "").trim();
  if (!msg) return { mode: "add", amt: 1 };
  const a = msg.split(/\s+/g);
  const m = (a[0] || "").toLowerCase();
  const n = parseInt(a[1] || "1", 10);
  if (m === "start") return { mode: "start", amt: 1 };
  if (m === "reset" || m === "off" || m === "stop") return { mode: "reset", amt: 0 };
  if (m === "set") return { mode: "set", amt: isNaN(n) ? 0 : n };
  if (m === "add") return { mode: "add", amt: isNaN(n) ? 1 : n };
  const k = parseInt(a[0], 10);
  return { mode: "add", amt: isNaN(k) ? 1 : k };
}

function hookScriptEvents() {
  let bus = null;
  try { bus = world.afterEvents?.scriptEventReceive; } catch {}
  if (!bus) try { bus = world.beforeEvents?.scriptEventReceive; } catch {}
  if (!bus) try { bus = system.afterEvents?.scriptEventReceive; } catch {}
  if (!bus) try { bus = system.beforeEvents?.scriptEventReceive; } catch {}
  if (bus && typeof bus.subscribe === "function") {
    bus.subscribe(ev => {
      if (ev.id !== "decayed_storm:procedural_growth") return;
      const src = ev.sourceEntity;
      if (!ok(src) || src.typeId !== "minecraft:player") return;
      const { mode, amt } = parseMsg(ev.message);
      runPointCmd(src, mode, amt);
    });
    return true;
  }
  return false;
}

function hookTagFallback() {
  const PFX = "ws_proc_";
  system.runInterval(() => {
    for (const p of world.getPlayers()) {
      let tags = [];
      try { tags = p.getTags(); } catch {}
      for (const t of tags) {
        if (!t.startsWith(PFX)) continue;
        let mode = null, amt = 0;
        if (t === "ws_proc_start") { mode = "start"; amt = 1; }
        else if (t === "ws_proc_reset") { mode = "reset"; amt = 0; }
        else if (t.startsWith("ws_proc_add_")) { mode = "add"; amt = parseInt(t.substring(12), 10); }
        else if (t.startsWith("ws_proc_set_")) { mode = "set"; amt = parseInt(t.substring(12), 10); }
        else continue;
        try { p.removeTag(t); } catch {}
        runPointCmd(p, mode, amt);
      }
    }
  }, 2);
}

if (!hookScriptEvents()) hookTagFallback();
