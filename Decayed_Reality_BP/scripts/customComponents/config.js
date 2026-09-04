import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
const OWNER_TAG = "decayed:config_owner";
const PREFIX = "dr_cfg";
const META = "dr_cfgn:";
const CHUNK = 220;
const MAX_PARTS = 60;
let mem = null, dirty = false;
let ownerRef = null;
let lastScan = -999999;
function getPlayers() { try {
    return world.getAllPlayers();
}
catch (error) {
    reportCaughtError("customComponents/config", "return world.getAllPlayers(); at source line 15", error);
    return [];
} }
function isValid(e) { return e && e.isValid; }
function findOwnerOnline() {
    const players = getPlayers();
    for (const p of players) {
        try {
            if (p.hasTag(OWNER_TAG))
                return p;
        }
        catch (error) {
            reportCaughtError("customComponents/config", "if(p.hasTag(OWNER_TAG)) return p; at source line 21", error);
        }
    }
    return null;
}
function ensureOwner(player) {
    ownerRef = findOwnerOnline();
    if (ownerRef)
        return ownerRef;
    if (player && isValid(player)) {
        try {
            player.addTag(OWNER_TAG);
        }
        catch (error) {
            reportCaughtError("customComponents/config", "player.addTag(OWNER_TAG); at source line 30", error);
        }
        ownerRef = player;
        mem = readConfigFromOwner(ownerRef);
        return ownerRef;
    }
    return null;
}
function readConfigFromOwner(owner) {
    if (!isValid(owner))
        return {};
    let tags = [];
    try {
        tags = owner.getTags();
    }
    catch (error) {
        reportCaughtError("customComponents/config", "tags=owner.getTags(); at source line 42", error);
        return {};
    }
    let expected = 0;
    for (const t of tags) {
        if (t.startsWith(META)) {
            const n = Number(t.slice(META.length));
            if (Number.isFinite(n) && n > 0)
                expected = n;
            break;
        }
    }
    const parts = [];
    for (const t of tags) {
        if (!t.startsWith(PREFIX))
            continue;
        if (t.startsWith(META))
            continue;
        const sep = t.indexOf(":");
        if (sep < 0)
            continue;
        const head = t.slice(0, sep);
        const idxStr = head.slice(PREFIX.length);
        const idx = Number(idxStr);
        if (!Number.isFinite(idx))
            continue;
        parts.push([idx, t.slice(sep + 1)]);
    }
    if (!parts.length)
        return {};
    parts.sort((a, b) => a[0] - b[0]);
    if (expected > 0)
        parts.length = Math.min(parts.length, expected);
    const raw = parts.map(p => p[1]).join("");
    try {
        const obj = JSON.parse(raw);
        return (obj && typeof obj === "object") ? obj : {};
    }
    catch (error) {
        reportCaughtError("customComponents/config", "const obj=JSON.parse(raw); return (obj && typeof obj===\"object\") ? obj : {}; at source line 75", error);
        return {};
    }
}
function clearOldTags(owner) {
    let tags = [];
    try {
        tags = owner.getTags();
    }
    catch (error) {
        reportCaughtError("customComponents/config", "tags=owner.getTags(); at source line 80", error);
        return;
    }
    for (const t of tags) {
        if (t.startsWith(PREFIX)) {
            try {
                owner.removeTag(t);
            }
            catch (error) {
                reportCaughtError("customComponents/config", "owner.removeTag(t); at source line 82", error);
            }
        }
    }
}
function writeConfigToOwner(owner, obj) {
    if (!isValid(owner))
        return;
    let raw = "{}";
    try {
        raw = JSON.stringify(obj ?? {});
    }
    catch (error) {
        reportCaughtError("customComponents/config", "raw=JSON.stringify(obj??{}); at source line 89", error);
        raw = "{}";
    }
    clearOldTags(owner);
    const parts = Math.min(MAX_PARTS, Math.ceil(raw.length / CHUNK));
    try {
        owner.addTag(`${META}${parts}`);
    }
    catch (error) {
        reportCaughtError("customComponents/config", "owner.addTag(`${META}${parts}`); at source line 94", error);
    }
    for (let i = 0; i < parts; i++) {
        const chunk = raw.slice(i * CHUNK, (i + 1) * CHUNK);
        try {
            owner.addTag(`${PREFIX}${i}:${chunk}`);
        }
        catch (error) {
            reportCaughtError("customComponents/config", "owner.addTag(`${PREFIX}${i}:${chunk}`); at source line 98", error);
        }
    }
}
function load() {
    if (mem)
        return mem;
    ownerRef = findOwnerOnline();
    mem = ownerRef ? readConfigFromOwner(ownerRef) : {};
    return mem;
}
function trySave() {
    if (!dirty)
        return;
    ownerRef = (ownerRef && isValid(ownerRef)) ? ownerRef : findOwnerOnline();
    if (!ownerRef)
        return;
    writeConfigToOwner(ownerRef, mem ?? {});
    dirty = false;
}
scheduleInterval("customComponents/config", "critical", () => {
    const t = system.currentTick;
    if (t - lastScan > 40) {
        lastScan = t;
        ownerRef = (ownerRef && isValid(ownerRef)) ? ownerRef : findOwnerOnline();
        if (ownerRef && !mem)
            mem = readConfigFromOwner(ownerRef);
    }
    trySave();
}, 20);
export const Config = {
    ensureOwner,
    isOwner(player) { try {
        return !!player?.hasTag?.(OWNER_TAG);
    }
    catch (error) {
        reportCaughtError("customComponents/config", "return !!player?.hasTag?.(OWNER_TAG); at source line 131", error);
        return false;
    } },
    get(k, f) { const o = load(); return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : f; },
    has(k) { const o = load(); return Object.prototype.hasOwnProperty.call(o, k); },
    set(k, v) {
        const o = load();
        o[k] = v;
        mem = o;
        dirty = true;
    },
    reload() {
        mem = null;
        ownerRef = null;
        dirty = false;
        return load();
    },
    keys() { return Object.keys(load()); },
    entries() { return Object.entries(load()); },
    resetPrefix(prefix) {
        const o = load();
        let changed = false;
        for (const k of Object.keys(o)) {
            if (k.startsWith(prefix)) {
                delete o[k];
                changed = true;
            }
        }
        if (changed) {
            mem = o;
            dirty = true;
        }
    }
};
