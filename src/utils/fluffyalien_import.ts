// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
//THIS ENTIRE SCRIPT WAS MADE BY FLUFFYALIEN
//FLUFFTALIEN, IF YOU SEE DECAYED INSTEAD OF YOUR NAMESPACE IT'S BECAUSE I NEEDED TO REPLACE IT FOR MULTIPLE PURPOSES (mainly to be compatible)
///////////////////////////////////////////////////////////////////////////////////////////////////////////
import { ItemTypes as e, system as t } from "@minecraft/server";
import { world as n } from "@minecraft/server";
var i = "0.2.0";
function r(e) { return { dimension: e.dimension.id, x: e.x, y: e.y, z: e.z }; }
function o(e) { return { dimension: n.getDimension(e.dimension), x: e.x, y: e.y, z: e.z }; }
function a(e) { return e.dimension.id + Math.floor(e.x).toString() + Math.floor(e.y).toString() + Math.floor(e.z).toString(); }
function c(e) {
    const t = `decayed:storage${e}`;
    return n.scoreboard.getObjective(t);
}
function s(e, t) { if (e.hasParticipant(t))
    return e.getScore(t); }
function l(e, t) { return `[Bedrock Energistics Core API v${i}] ${e} ${t}`; }
function f(e) { return l("ERROR", e); }
import { system as m, world as u } from "@minecraft/server";
var g = 428, d = 30, _ = 70, p = d + 5, y, b = new Map, h = new Map, k = new Map;
deferNextTick("utils/fluffyalien_import","gameplay",() => { y = u.getDimension("overworld"); });
function w(e) { return b.has(e) || h.has(e) || k.has(e); }
function I(e, t) {
    if (w(e))
        throw new Error(`can't register script event handler for event '${e}': a listener, stream listener, or handler for this event has already been registered`);
    if (e.length > _)
        throw new Error(`can't register handler for event '${e}': '${e}' is longer than ${_.toString()}`);
    k.set(e, t);
}
function v(e, t) { y.runCommand(`scriptevent ${e} ${t}`); }
function x(e, t, n = !1) {
    const i = JSON.stringify(t);
    if (!n) {
        if (e.length > _)
            throw new Error(`can't dispatch script event for event '${e}' as the event ID is more than ${_.toString()}`);
        if (i.length > g)
            throw new Error(`can't dispatch script event with a message longer than ${g.toString()} characters`);
    }
    v(e, i);
}
var S = 0;
var E, z = new Map;
function B() { E || function (e) { throw new Error(f(e)); }("Library not initialized: Ensure you call the 'init' function"); }
m.afterEvents.scriptEventReceive.subscribe((e => {
    const t = b.get(e.id);
    if (t)
        return void t(JSON.parse(e.message));
    const n = k.get(e.id);
    if (n) {
        const t = JSON.parse(e.message), i = n(t.pl);
        x(t.re, i);
    }
    if (h.has(e.id)) {
        const [t, n] = e.message.split(/ (.*)/), [i, r] = n.split(/ (.*)/), o = "t" === i, a = z.get(t) ?? "";
        if (o) {
            z.delete(t);
            h.get(e.id)(JSON.parse(a + r));
        }
        else
            z.set(t, a + r);
    }
}));
function C(e, n, i = !0) {
    B();
    const r = n ?? e.description.id;
    let a, c, s;
    if (e.handlers?.updateUi) {
        a = r + "__h0";
        const t = e.handlers.updateUi.bind(null);
        I(a, (e => t({ blockLocation: o(e) })));
    }
    if (e.handlers?.receive) {
        c = r + "__h1";
        const t = e.handlers.receive.bind(null);
        I(c, (e => t({ blockLocation: o(e.a), receiveType: e.b, receiveAmount: e.c }) ?? e.c));
    }
    if (e.events?.onButtonPressed) {
        s = r + "__e0";
        const t = e.events.onButtonPressed.bind(null);
        !function (e, t) {
            if (w(e))
                throw new Error(`can't register script event listener for event '${e}': a listener, stream listener, or handler for this event has already been registered`);
            if (e.length > _)
                throw new Error(`can't register listener for event '${e}': '${e}' is longer than ${_.toString()}`);
            b.set(e, t);
        }(s, (e => { t({ blockLocation: o(e.a), playerId: e.b, entityId: e.c, elementId: e.d }); }));
    }
    const m = { a: e.description.id, b: e.description.persistentEntity, c: e.description.ui?.elements, d: a, e: e.description.entityId, f: c, g: e.description.maxStorage, h: s };
    try {
        x("decayed:ipc.registerMachine", m);
    }
    catch (n) {
        const r = `caught error when trying to register machine '${e.description.id}': ${n instanceof Error || "string" == typeof n ? n.toString() : "unknown error"}`;
        if (!i)
            throw new Error(f(`${r}. falling back to streaming is disabled`));
        return u = `${r}. falling back to streaming`, console.info(l("INFO", u)), void t.runJob(function* (e, t, n, i = !1) {
            if (!i && t.length > d)
                throw new Error(`can't stream script event '${e}' using namespace '${t}': '${t}' is longer than ${d.toString()} characters`);
            const r = t + S.toString();
            S++;
            const o = [JSON.stringify(n)], a = g - p;
            for (;;) {
                const e = o.at(-1);
                if (e.length <= a)
                    break;
                const t = e.slice(0, a), n = e.slice(a);
                o[o.length - 1] = t, n.length && o.push(n);
            }
            for (let t = 0; t < o.length; t++) {
                const n = o[t];
                v(e, `${r} ${t >= o.length - 1 ? "t" : "f"} ${n}`), yield;
            }
        }("decayed:ipc.stream.registerMachine", (B(), E.namespace), m));
    }
    var u;
}
function M(e) {
    if (B(), e.id.startsWith("_") || e.category.startsWith("_"))
        throw new Error(`can't register storage type '${e.id}' (category: '${e.category}'): storage type IDs and categories cannot start with '_'`);
    x("decayed:ipc.registerStorageType", { id: e.id, category: e.category, color: e.color, name: e.name });
}
function $(e) { x("decayed:ipc.updateMachineConnectableNetworks", r(e)); }
function T(e, t) {
    const n = c(t);
    if (!n)
        throw new Error(f(`trying to get machine storage of type '${t}' but that storage type does not exist`));
    return s(n, a(e)) ?? 0;
}
function P(e, t, n) {
    if (!e.isValid)
        throw new Error(f("trying to set machine storage but the block is not valid"));
    if (n < 0)
        throw new Error(f(`trying to set machine storage of type '${t}' to ${n.toString()} which is less than the minimum value (0)`));
    const i = c(t);
    if (!i)
        throw new Error(f(`trying to set machine storage of type '${t}' but that storage type does not exist`));
    i.setScore(a(e), n);
}
function R(e, t) {
    const i = a(e), r = s(function (e) {
        const t = `decayed:itemtype${e.toString()}`;
        return n.scoreboard.getObjective(t) ?? n.scoreboard.addObjective(t);
    }(t), i);
    if (void 0 === r)
        return;
    const o = s(function (e) {
        const t = `decayed:itemcount${e.toString()}`;
        return n.scoreboard.getObjective(t) ?? n.scoreboard.addObjective(t);
    }(t), i);
    return o ? { typeIndex: r, count: o } : void 0;
}
function N(e, t, n) { x("decayed:ipc.setMachineSlot", { loc: r(e), slot: t, item: n }); }
function A(e, t, n) {
    const i = T(e, t) + n;
    i <= 0 || function (e, t, n) { x("decayed:ipc.queueSend", { loc: r(e), type: t, amount: n }); }(e, t, i);
}
function O(e) {
    !function (e) { x("decayed:ipc.updateMachineNetworks", r(e)); }(e), t.run((() => {
        !function (e) {
            const t = a(e);
            for (const e of n.scoreboard.getObjectives())
                e.removeParticipant(t);
        }(e);
    }));
}
import { world as q } from "@minecraft/server";
import { BlockPermutation as j, EquipmentSlot as L, GameMode as G, ItemStack as U } from "@minecraft/server";
import { Direction as F } from "@minecraft/server";
var D = ["north", "east", "south", "west", "up", "down"];
function J(e, t) {
    switch (t) {
        case "north":
        case F.North: return e.north();
        case "east":
        case F.East: return e.east();
        case "south":
        case F.South: return e.south();
        case "west":
        case F.West: return e.west();
        case "up":
        case F.Up: return e.above();
        case "down":
        case F.Down: return e.below();
    }
}
function V(e, t) { return e.getComponent(t); }
function W(e, t) { return e.getComponent(t); }
function X(e, t, n) {
    let i = e.permutation, r = !1;
    for (const o of t) {
        const t = J(e, o);
        if (!t)
            continue;
        const a = `decayed:${o}`, c = n(t, o);
        i.getState(a) !== c && (i = i.withState(a, c), r = !0);
    }
    r && e.setPermutation(i);
}
function H(e) {
    const t = e.below();
    if ("minecraft:hopper" === t?.typeId)
        return t;
}
function K(e, t) {
    const n = H(e);
    if (!n)
        return !1;
    return !V(n, "inventory").container.addItem(t);
}
function Q(e, t) {
    for (let n = 0; n < e.size; n++) {
        const i = e.getSlot(n);
        if (i.hasItem() && (!t || t.includes(i.typeId)))
            return i;
    }
}
function Y(e, t) {
    const n = function (e) {
        const t = [];
        {
            const n = e.north();
            "minecraft:hopper" !== n?.typeId || n.getRedstonePower() || 3 !== n.permutation.getState("facing_direction") || t.push(n);
        }
        {
            const n = e.east();
            "minecraft:hopper" !== n?.typeId || n.getRedstonePower() || 4 !== n.permutation.getState("facing_direction") || t.push(n);
        }
        {
            const n = e.south();
            "minecraft:hopper" !== n?.typeId || n.getRedstonePower() || 2 !== n.permutation.getState("facing_direction") || t.push(n);
        }
        {
            const n = e.west();
            "minecraft:hopper" !== n?.typeId || n.getRedstonePower() || 5 !== n.permutation.getState("facing_direction") || t.push(n);
        }
        {
            const n = e.above();
            "minecraft:hopper" !== n?.typeId || n.getRedstonePower() || 0 !== n.permutation.getState("facing_direction") || t.push(n);
        }
        return t;
    }(e);
    for (const e of n) {
        const n = Q(V(e, "inventory").container, t);
        if (n)
            return n;
    }
}
var Z = class {
    constructor(e, t) { this.block = e, this.stateId = t; }
    get() { return void 0 === this.cachedValue && (this.cachedValue = this.block.permutation.getState(this.stateId)), this.cachedValue; }
    set(e) { this.get() !== e && (this.cachedValue = e, this.block.setPermutation(this.block.permutation.withState(this.stateId, e))); }
};
import { GameMode as ee } from "@minecraft/server";
function te(e, t = 1) {
    const n = e.amount - t;
    n <= 0 ? e.setItem() : e.amount = n;
}
function ne(e, t, n = 1) { e.getGameMode() !== ee.Creative && te(t, n); }
var ie = {
    onTick({ block: e }) { X(e, D, (e => e.hasTag("decayed:io.energy"))); }, onPlayerInteract(e) {
        const t = e.player, n = W(t, "equippable").getEquipmentSlot(L.Mainhand);
        if (n.hasItem())
            switch (n.typeId) {
                case "decayed:fluid_conduit":
                    e.block.setPermutation(j.resolve("decayed:multi_conduit", { "decayed:energy": !0, "decayed:fluid": !0 })), ne(t, n);
                    break;
                case "decayed:gas_conduit": e.block.setPermutation(j.resolve("decayed:multi_conduit", { "decayed:energy": !0, "decayed:gas": !0 })), ne(t, n);
            }
    }
}, re = {
    onTick({ block: e }) { X(e, D, (e => e.hasTag("decayed:io.fluid"))); }, onPlayerInteract(e) {
        const t = e.player, n = W(t, "equippable").getEquipmentSlot(L.Mainhand);
        if (n.hasItem())
            switch (n.typeId) {
                case "decayed:energy_conduit":
                    e.block.setPermutation(j.resolve("decayed:multi_conduit", { "decayed:fluid": !0, "decayed:energy": !0 })), ne(t, n);
                    break;
                case "decayed:gas_conduit": e.block.setPermutation(j.resolve("decayed:multi_conduit", { "decayed:fluid": !0, "decayed:gas": !0 })), ne(t, n);
            }
    }
}, oe = {
    onTick({ block: e }) { X(e, D, (e => e.hasTag("decayed:io.gas"))); }, onPlayerInteract(e) {
        const t = e.player, n = W(t, "equippable").getEquipmentSlot(L.Mainhand);
        if (n.hasItem())
            switch (n.typeId) {
                case "decayed:fluid_conduit":
                    e.block.setPermutation(j.resolve("decayed:multi_conduit", { "decayed:gas": !0, "decayed:fluid": !0 })), ne(t, n);
                    break;
                case "decayed:energy_conduit": e.block.setPermutation(j.resolve("decayed:multi_conduit", { "decayed:gas": !0, "decayed:energy": !0 })), ne(t, n);
            }
    }
}, ae = {
    onTick({ block: e }) {
        const t = e.hasTag("decayed:io.energy"), n = e.hasTag("decayed:io.fluid"), i = e.hasTag("decayed:io.gas");
        X(e, D, (e => {
            const r = e.hasTag("decayed:io.energy"), o = e.hasTag("decayed:io.fluid"), a = e.hasTag("decayed:io.gas");
            if (!(t && r || n && o || i && a))
                return "none";
            if ("decayed:multi_conduit" === e.typeId) {
                return t === r && n === o && i === a ? "connect" : "border";
            }
            return "border";
        }));
    }, onPlayerInteract(e) {
        const t = e.player, n = W(t, "equippable").getEquipmentSlot(L.Mainhand);
        if (n.hasItem())
            switch (n.typeId) {
                case "decayed:energy_conduit":
                    if (e.block.permutation.getState("decayed:energy"))
                        break;
                    e.block.setPermutation(e.block.permutation.withState("decayed:energy", !0)), $(e.block), ne(t, n);
                    break;
                case "decayed:fluid_conduit":
                    if (e.block.permutation.getState("decayed:fluid"))
                        break;
                    e.block.setPermutation(e.block.permutation.withState("decayed:fluid", !0)), $(e.block), ne(t, n);
                    break;
                case "decayed:gas_conduit":
                    if (e.block.permutation.getState("decayed:gas"))
                        break;
                    e.block.setPermutation(e.block.permutation.withState("decayed:gas", !0)), $(e.block), ne(t, n);
            }
    }, onPlayerBreak(e) {
        if (e.player.getGameMode() === G.Creative)
            return;
        const t = e.block.center();
        e.brokenBlockPermutation.getState("decayed:energy") && e.dimension.spawnItem(new U("decayed:energy_conduit"), t), e.brokenBlockPermutation.getState("decayed:fluid") && e.dimension.spawnItem(new U("decayed:fluid_conduit"), t), e.brokenBlockPermutation.getState("decayed:gas") && e.dimension.spawnItem(new U("decayed:gas_conduit"), t);
    }
};
function ce(e, t, n) { return Math.min(Math.max(e, t), n); }
var se = class e {
    static equals(e, t) { return e.x === t.x && e.y === t.y && e.z === t.z; }
    static add(e, t) { return { x: e.x + t.x, y: e.y + t.y, z: e.z + t.z }; }
    static subtract(e, t) { return { x: e.x - t.x, y: e.y - t.y, z: e.z - t.z }; }
    static scale(e, t) { return { x: e.x * t, y: e.y * t, z: e.z * t }; }
    static dot(e, t) { return e.x * t.x + e.y * t.y + e.z * t.z; }
    static cross(e, t) { return { x: e.y * t.z - e.z * t.y, y: e.z * t.x - e.x * t.z, z: e.x * t.y - e.y * t.x }; }
    static magnitude(e) { return Math.sqrt(e.x ** 2 + e.y ** 2 + e.z ** 2); }
    static distance(t, n) { return e.magnitude(e.subtract(t, n)); }
    static normalize(t) {
        const n = e.magnitude(t);
        return { x: t.x / n, y: t.y / n, z: t.z / n };
    }
    static floor(e) { return { x: Math.floor(e.x), y: Math.floor(e.y), z: Math.floor(e.z) }; }
    static toString(e, t) {
        const n = t?.decimals ?? 2;
        return [e.x.toFixed(n), e.y.toFixed(n), e.z.toFixed(n)].join(t?.delimiter ?? ", ");
    }
    static clamp(e, t) { return { x: ce(e.x, t?.min?.x ?? Number.MIN_SAFE_INTEGER, t?.max?.x ?? Number.MAX_SAFE_INTEGER), y: ce(e.y, t?.min?.y ?? Number.MIN_SAFE_INTEGER, t?.max?.y ?? Number.MAX_SAFE_INTEGER), z: ce(e.z, t?.min?.z ?? Number.MIN_SAFE_INTEGER, t?.max?.z ?? Number.MAX_SAFE_INTEGER) }; }
    static lerp(e, t, n) { return { x: e.x + (t.x - e.x) * n, y: e.y + (t.y - e.y) * n, z: e.z + (t.z - e.z) * n }; }
    static slerp(t, n, i) {
        const r = Math.acos(e.dot(t, n)), o = Math.sin(r), a = Math.sin((1 - i) * r) / o, c = Math.sin(i * r) / o;
        return e.add(e.scale(t, a), e.scale(n, c));
    }
}, le = { x: 0, y: 1, z: 0 };
import { world as fe } from "@minecraft/server";
var me = 10, ue = 6400;
function ge(e) { return "minecraft:overworld" !== e.dimension.id || e.dimension.getBlockFromRay(se.add(e, le), le, { includeLiquidBlocks: !0 }) || fe.getTimeOfDay() > 12e3 ? 0 : 5; }
var de = { description: { id: "decayed:solar_panel", ui: { elements: { energyBar: { type: "storageBar", startIndex: 0 } } } }, handlers: { updateUi: ({ blockLocation: e }) => ({ storageBars: { energyBar: { type: "energy", change: ge(e) / me } } }) } }, _e = { onTick({ block: e }) { A(e, "energy", ge(e)); } };
function pe(e) { return e.dimension.id + e.x.toString() + e.y.toString() + e.z.toString(); }
function ye(e, t) { return e.dimension.getEntitiesAtBlockLocation(e).find((e => e.typeId === t)); }
import { ItemStack as be } from "@minecraft/server";
var he = ["minecraft:stone", "minecraft:cobblestone", "minecraft:gravel"], ke = ["minecraft:cobblestone", "minecraft:gravel", "minecraft:sand"], we = new Map, Ie = {
    description: { id: "decayed:crusher", ui: { elements: { energyBar: { type: "storageBar", startIndex: 0 }, inputSlot: { type: "itemSlot", index: 4, slotId: 0, allowedItems: he }, outputSlot: { type: "itemSlot", index: 5, slotId: 1, allowedItems: ke }, progressIndicator: { type: "progressIndicator", indicator: "arrow", index: 6 } } } }, handlers: {
        updateUi({ blockLocation: e }) {
            const t = pe(e);
            return { storageBars: { energyBar: { type: "energy", change: we.has(t) ? -1 : 0 } }, progressIndicators: { progressIndicator: we.get(t) ?? 0 } };
        }
    }
}, ve = {
    onTick(e) {
        const t = pe(e.block), n = new Z(e.block, "decayed:working");
        let i = R(e.block, 1);
        if (i && H(e.block)) {
            const t = new be(ke[i.typeIndex]);
            K(e.block, t) && (i.count--, i.count > 0 ? N(e.block, 1, i) : (N(e.block, 1), i = void 0));
        }
        let r = R(e.block, 0);
        if (r) {
            const t = he[r.typeIndex];
            if (r.count < new be(t).maxAmount) {
                const n = Y(e.block, [t]);
                n && (r.count++, N(e.block, 0, r), te(n));
            }
        }
        else {
            const i = Y(e.block, he);
            if (!i)
                return we.delete(t), void n.set(!1);
            r = { typeIndex: he.indexOf(i.typeId), count: 1 }, N(e.block, 0, r), te(i);
        }
        if (i && (i.typeIndex !== r.typeIndex || i.count >= new be(ke[i.typeIndex]).maxAmount))
            return we.delete(t), void n.set(!1);
        const o = we.get(t) ?? 0, a = T(e.block, "energy");
        return a < 10 * (16 - o) ? (we.delete(t), void n.set(!1)) : o >= 16 ? (r.count--, N(e.block, 0, r.count > 0 ? r : void 0), N(e.block, 1, { typeIndex: r.typeIndex, count: (i?.count ?? 0) + 1 }), void we.delete(t)) : (we.set(t, o + 1), P(e.block, "energy", a - 10), void n.set(!0));
    }
}, xe = {
    description: { id: "decayed:oil_extractor", ui: { elements: { energyBar: { type: "storageBar", startIndex: 0 }, oilBar: { type: "storageBar", startIndex: 4 } } } }, handlers: {
        updateUi({ blockLocation: e }) {
            const t = e.dimension.getBlock(e), n = t?.permutation.getState("decayed:working");
            return { storageBars: { energyBar: { type: "energy", change: n ? -1 : 0 }, oilBar: { type: "oil", change: n ? .5 : 0 } } };
        }
    }
}, Se = {
    onTick(e) {
        const t = new Z(e.block, "decayed:working"), n = T(e.block, "energy"), i = T(e.block, "oil");
        if (n < 10 || i >= ue)
            return A(e.block, "oil", 0), void t.set(!1);
        P(e.block, "energy", n - 10), A(e.block, "oil", 5), t.set(!0);
    }
}, Ee = {
    description: { id: "decayed:oil_generator", ui: { elements: { oilBar: { type: "storageBar", startIndex: 0 }, energyBar: { type: "storageBar", startIndex: 4 } } } }, handlers: {
        updateUi({ blockLocation: e }) {
            const t = e.dimension.getBlock(e), n = t?.permutation.getState("decayed:working");
            return { storageBars: { energyBar: { type: "energy", change: n ? 2 : 0 }, oilBar: { type: "oil", change: n ? -.2 : 0 } } };
        }
    }
}, ze = {
    onTick(e) {
        const t = new Z(e.block, "decayed:working"), n = T(e.block, "oil"), i = T(e.block, "energy");
        if (n < 2 || i >= ue)
            return A(e.block, "energy", 0), void t.set(!1);
        P(e.block, "oil", n - 2), A(e.block, "energy", 20), t.set(!0);
    }
}, Be = { "minecraft:overworld": "nitrogen", "minecraft:nether": "carbon", "minecraft:the_end": "hydrogen" }, Ce = {
    description: { id: "decayed:atmospheric_condenser", ui: { elements: { energyBar: { type: "storageBar", startIndex: 0 }, outputGasBar: { type: "storageBar", startIndex: 4 } } } }, handlers: {
        updateUi({ blockLocation: e }) {
            const t = "none" !== (e.dimension.getBlock(e)?.permutation.getState("decayed:gas") ?? "none");
            return { storageBars: { energyBar: { type: "energy", change: t ? -10 : 0 }, outputGasBar: { type: Be[e.dimension.id], change: t ? .2 : 0 } } };
        }
    }
}, Me = {
    onTick(e) {
        const t = new Z(e.block, "decayed:gas"), n = Be[e.dimension.id], i = T(e.block, "energy"), r = T(e.block, n);
        if (i < 100 || r + 2 >= ue)
            return A(e.block, n, 0), void t.set("none");
        P(e.block, "energy", i - 100), A(e.block, n, 2), t.set(n);
    }
};
import { ItemStack as $e } from "@minecraft/server";
var Te = { "minecraft:deepslate_bricks": { item: "minecraft:cracked_deepslate_bricks", count: 1 }, "minecraft:deepslate_tiles": { item: "minecraft:cracked_deepslate_tiles", count: 1 }, "minecraft:cobbled_deepslate": { item: "minecraft:deepslate", count: 1 }, "minecraft:acacia_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:ancient_debris": { item: "minecraft:netherite_scrap", count: 1 }, "minecraft:beef": { item: "minecraft:cooked_beef", count: 1 }, "minecraft:birch_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:cactus": { item: "minecraft:green_dye", count: 1 }, "minecraft:chainmail_boots": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:chainmail_chestplate": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:chainmail_helmet": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:chainmail_leggings": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:chicken": { item: "minecraft:cooked_chicken", count: 1 }, "minecraft:chorus_fruit": { item: "minecraft:chorus_fruit_popped", count: 1 }, "minecraft:clay": { item: "minecraft:hardened_clay", count: 1 }, "minecraft:clay_ball": { item: "minecraft:brick", count: 1 }, "minecraft:coal_ore": { item: "minecraft:coal", count: 1 }, "minecraft:cobblestone": { item: "minecraft:stone", count: 1 }, "minecraft:raw_copper": { item: "minecraft:copper_ingot", count: 1 }, "minecraft:copper_ore": { item: "minecraft:copper_ingot", count: 1 }, "minecraft:nether_brick": { item: "minecraft:cracked_nether_bricks", count: 1 }, "minecraft:polished_blackstone_bricks": { item: "minecraft:cracked_polished_blackstone_bricks", count: 1 }, "minecraft:dark_oak_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:deepslate_coal_ore": { item: "minecraft:coal", count: 1 }, "minecraft:deepslate_copper_ore": { item: "minecraft:copper_ingot", count: 1 }, "minecraft:deepslate_diamond_ore": { item: "minecraft:diamond", count: 1 }, "minecraft:deepslate_emerald_ore": { item: "minecraft:emerald", count: 1 }, "minecraft:deepslate_gold_ore": { item: "minecraft:gold_ingot", count: 1 }, "minecraft:deepslate_iron_ore": { item: "minecraft:iron_ingot", count: 1 }, "minecraft:deepslate_lapis_ore": { item: "minecraft:lapis_lazuli", count: 1 }, "minecraft:deepslate_redstone_ore": { item: "minecraft:redstone", count: 1 }, "minecraft:diamond_ore": { item: "minecraft:diamond", count: 1 }, "minecraft:emerald_ore": { item: "minecraft:emerald", count: 1 }, "minecraft:cod": { item: "minecraft:cooked_cod", count: 1 }, "minecraft:raw_gold": { item: "minecraft:gold_ingot", count: 1 }, "minecraft:golden_axe": { item: "minecraft:gold_nugget", count: 1 }, "minecraft:golden_boots": { item: "minecraft:gold_nugget", count: 1 }, "minecraft:golden_chestplate": { item: "minecraft:gold_nugget", count: 1 }, "minecraft:golden_helmet": { item: "minecraft:gold_nugget", count: 1 }, "minecraft:golden_hoe": { item: "minecraft:gold_nugget", count: 1 }, "minecraft:golden_leggings": { item: "minecraft:gold_nugget", count: 1 }, "minecraft:golden_pickaxe": { item: "minecraft:gold_nugget", count: 1 }, "minecraft:golden_shovel": { item: "minecraft:gold_nugget", count: 1 }, "minecraft:golden_sword": { item: "minecraft:gold_nugget", count: 1 }, "minecraft:gold_ore": { item: "minecraft:gold_ingot", count: 1 }, "minecraft:golden_horse_armor": { item: "minecraft:gold_nugget", count: 1 }, "minecraft:iron_horse_armor": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:raw_iron": { item: "minecraft:iron_ingot", count: 1 }, "minecraft:iron_axe": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:iron_boots": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:iron_chestplate": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:iron_helmet": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:iron_hoe": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:iron_leggings": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:iron_ore": { item: "minecraft:iron_ingot", count: 1 }, "minecraft:iron_pickaxe": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:iron_shovel": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:iron_sword": { item: "minecraft:iron_nugget", count: 1 }, "minecraft:jungle_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:kelp": { item: "minecraft:dried_kelp", count: 1 }, "minecraft:lapis_ore": { item: "minecraft:lapis_lazuli", count: 1 }, "minecraft:acacia_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:dark_oak_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:birch_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:jungle_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:mangrove_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:oak_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:spruce_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:mangrove_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:mutton": { item: "minecraft:cooked_mutton", count: 1 }, "minecraft:netherrack": { item: "minecraft:netherbrick", count: 1 }, "minecraft:nether_gold_ore": { item: "minecraft:gold_ingot", count: 1 }, "minecraft:oak_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:porkchop": { item: "minecraft:cooked_porkchop", count: 1 }, "minecraft:potato": { item: "minecraft:baked_potato", count: 1 }, "minecraft:quartz_block": { item: "minecraft:smooth_quartz", count: 1 }, "minecraft:quartz_ore": { item: "minecraft:quartz", count: 1 }, "minecraft:rabbit": { item: "minecraft:cooked_rabbit", count: 1 }, "minecraft:redstone_ore": { item: "minecraft:redstone", count: 1 }, "minecraft:red_sand": { item: "minecraft:glass", count: 1 }, "minecraft:salmon": { item: "minecraft:cooked_salmon", count: 1 }, "minecraft:sea_pickle": { item: "minecraft:lime_dye", count: 1 }, "minecraft:basalt": { item: "minecraft:smooth_basalt", count: 1 }, "minecraft:wet_sponge": { item: "minecraft:sponge", count: 1 }, "minecraft:spruce_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:white_terracotta": { item: "minecraft:white_glazed_terracotta", count: 1 }, "minecraft:orange_terracotta": { item: "minecraft:orange_glazed_terracotta", count: 1 }, "minecraft:purple_terracotta": { item: "minecraft:purple_glazed_terracotta", count: 1 }, "minecraft:blue_terracotta": { item: "minecraft:blue_glazed_terracotta", count: 1 }, "minecraft:brown_terracotta": { item: "minecraft:brown_glazed_terracotta", count: 1 }, "minecraft:green_terracotta": { item: "minecraft:green_glazed_terracotta", count: 1 }, "minecraft:red_terracotta": { item: "minecraft:red_glazed_terracotta", count: 1 }, "minecraft:black_terracotta": { item: "minecraft:black_glazed_terracotta", count: 1 }, "minecraft:magenta_terracotta": { item: "minecraft:magenta_glazed_terracotta", count: 1 }, "minecraft:light_blue_terracotta": { item: "minecraft:light_blue_glazed_terracotta", count: 1 }, "minecraft:yellow_terracotta": { item: "minecraft:yellow_glazed_terracotta", count: 1 }, "minecraft:lime_terracotta": { item: "minecraft:lime_glazed_terracotta", count: 1 }, "minecraft:pink_terracotta": { item: "minecraft:pink_glazed_terracotta", count: 1 }, "minecraft:gray_terracotta": { item: "minecraft:gray_glazed_terracotta", count: 1 }, "minecraft:light_gray_terracotta": { item: "minecraft:silver_glazed_terracotta", count: 1 }, "minecraft:cyan_terracotta": { item: "minecraft:cyan_glazed_terracotta", count: 1 }, "minecraft:stone": { item: "minecraft:smooth_stone", count: 1 }, "minecraft:stone_bricks": { item: "minecraft:cracked_stone_bricks", count: 1 }, "minecraft:stripped_acacia_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_acacia_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_birch_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_birch_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_dark_oak_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_dark_oak_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_jungle_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_jungle_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_mangrove_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_mangrove_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_oak_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_oak_wood": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_spruce_log": { item: "minecraft:charcoal", count: 1 }, "minecraft:stripped_spurce_wood": { item: "minecraft:charcoal", count: 1 } }, Pe = new Map, Re = {
    description: { id: "decayed:powered_furnace", persistentEntity: !0, ui: { elements: { energyBar: { type: "storageBar", startIndex: 0 }, progressIndicator: { type: "progressIndicator", indicator: "arrow", index: 6 } } } }, handlers: {
        updateUi({ blockLocation: e }) {
            const t = pe(e);
            return { storageBars: { energyBar: { type: "energy", change: Pe.has(t) ? -.5 : 0 } }, progressIndicators: { progressIndicator: Pe.get(t) ?? 0 } };
        }
    }
}, Ne = {
    onTick(e) {
        const t = ye(e.block, "decayed:powered_furnace");
        if (!t)
            return;
        const n = pe(e.block), i = new Z(e.block, "decayed:working"), r = W(t, "inventory").container, o = r.getSlot(5);
        if (o.hasItem() && H(e.block)) {
            const t = o.getItem();
            K(e.block, t) && te(o);
        }
        const a = r.getSlot(4);
        if (a.hasItem()) {
            const t = a.getItem();
            if (t.amount < t.maxAmount) {
                const n = Y(e.block, [t.typeId]);
                n && (a.amount++, te(n));
            }
        }
        else {
            const t = Y(e.block);
            if (!t)
                return Pe.delete(n), void i.set(!1);
            {
                const e = t.getItem();
                e.amount = 1, a.setItem(e), te(t);
            }
        }
        if (!(a.typeId in Te))
            return Pe.delete(n), void i.set(!1);
        const c = Te[a.typeId], s = new $e(c.item, c.count);
        if (o.hasItem() && (!o.isStackableWith(s) || o.amount + c.count >= o.maxAmount))
            return Pe.delete(n), void i.set(!1);
        const l = Pe.get(n) ?? 0, f = T(e.block, "energy");
        return f < 5 * (16 - l) ? (Pe.delete(n), void i.set(!1)) : l >= 16 ? (te(a), o.hasItem() ? o.amount += c.count : o.setItem(s), void Pe.delete(n)) : (Pe.set(n, l + 1), P(e.block, "energy", f - 5), void i.set(!0));
    }
};
import { ItemStack as Ae } from "@minecraft/server";
var Oe = ["minecraft:coal"], qe = new Map, je = {
    description: { id: "decayed:coal_generator", ui: { elements: { energyBar: { type: "storageBar", startIndex: 0 }, fuelSlot: { type: "itemSlot", index: 4, slotId: 0, allowedItems: Oe }, flameIndicator: { type: "progressIndicator", index: 5, indicator: "flame" } } } }, handlers: {
        updateUi({ blockLocation: e }) {
            const t = pe(e), n = qe.get(t) ?? 0;
            return { storageBars: { energyBar: { type: "energy", change: n ? 1.4 : 0 } }, progressIndicators: { flameIndicator: Math.floor(n / 4) } };
        }
    }
}, Le = {
    onTick(e) {
        let t = R(e.block, 0);
        if (t) {
            const n = Oe[t.typeIndex];
            if (t.count < new Ae(n).maxAmount) {
                const i = Y(e.block, [n]);
                i && (t.count++, N(e.block, 0, t), te(i));
            }
        }
        else {
            const n = Y(e.block, Oe);
            n && (t = { typeIndex: Oe.indexOf(n.typeId), count: 1 }, N(e.block, 0, t), te(n));
        }
        const n = pe(e.block), i = new Z(e.block, "decayed:working"), r = qe.get(n) ?? 0;
        if (r > 0)
            return A(e.block, "energy", 14), qe.set(n, r - 1), void i.set(!0);
        const o = T(e.block, "energy");
        if (!t || o + 728 >= ue)
            return qe.delete(n), i.set(!1), void A(e.block, "energy", 0);
        qe.set(n, 52), t.count--, N(e.block, 0, t.count > 0 ? t : void 0);
    }
};
import { ItemStack as Ge } from "@minecraft/server";
function Ue(e) {
    const t = Object.keys(e), n = Object.values(e);
    for (let e = 1; e < n.length; e++)
        n[e] += n[e - 1];
    const i = Math.random() * n[n.length - 1];
    for (let e = 0; e < n.length; e++)
        if (n[e] > i)
            return t[e];
    return t[0];
}
var Fe = ["minecraft:beetroot_seeds", "minecraft:melon_seeds", "minecraft:pumpkin_seeds", "minecraft:torchflower_seeds", "minecraft:wheat_seeds", "minecraft:oak_sapling", "minecraft:acacia_sapling", "minecraft:birch_sapling", "minecraft:cherry_sapling", "minecraft:dark_oak_sapling", "minecraft:jungle_sapling", "minecraft:spruce_sapling", "minecraft:diamond", "minecraft:emerald", "minecraft:prismarine_shard", "minecraft:prismarine_crystals", "minecraft:heart_of_the_sea", "minecraft:iron_nugget", "minecraft:gold_nugget", "minecraft:nautilus_shell", "minecraft:clay_ball", "minecraft:turtle_scute", "minecraft:amethyst_shard", "minecraft:coal", "minecraft:flint", "minecraft:blaze_powder", "minecraft:nether_wart", "minecraft:ghast_tear", "minecraft:quartz"], De = ["minecraft:dirt", "minecraft:gravel", "minecraft:sand", "minecraft:soul_sand"], Je = ["dirt", "gravel", "sand", "soul_sand"], Ve = [{ "minecraft:beetroot_seeds": 1, "minecraft:melon_seeds": 1, "minecraft:pumpkin_seeds": 1, "minecraft:torchflower_seeds": 1, "minecraft:wheat_seeds": 1, "minecraft:oak_sapling": 1, "minecraft:acacia_sapling": 1, "minecraft:birch_sapling": 1, "minecraft:cherry_sapling": 1, "minecraft:dark_oak_sapling": 1, "minecraft:jungle_sapling": 1, "minecraft:spruce_sapling": 1 }, { "minecraft:diamond": 1, "minecraft:emerald": 1, "minecraft:amethyst_shard": 2, "minecraft:iron_nugget": 4, "minecraft:gold_nugget": 4, "minecraft:coal": 5, "minecraft:flint": 6 }, { "minecraft:diamond": 1, "minecraft:emerald": 1, "minecraft:heart_of_the_sea": 1, "minecraft:prismarine_shard": 3, "minecraft:prismarine_crystals": 3, "minecraft:iron_nugget": 5, "minecraft:gold_nugget": 5, "minecraft:nautilus_shell": 6, "minecraft:clay_ball": 6, "minecraft:turtle_scute": 6 }, { "minecraft:blaze_powder": 1, "minecraft:nether_wart": 1, "minecraft:ghast_tear": 2, "minecraft:quartz": 3 }], We = new Map, Xe = {
    description: { id: "decayed:centrifuge", ui: { elements: { energyBar: { type: "storageBar", startIndex: 0 }, inputSlot: { type: "itemSlot", index: 4, slotId: 0, allowedItems: De }, arrowIndicator: { type: "progressIndicator", index: 9, indicator: "arrow" }, outputSlot0: { type: "itemSlot", index: 5, slotId: 1, allowedItems: Fe }, outputSlot1: { type: "itemSlot", index: 6, slotId: 2, allowedItems: Fe }, outputSlot2: { type: "itemSlot", index: 7, slotId: 3, allowedItems: Fe }, outputSlot3: { type: "itemSlot", index: 8, slotId: 4, allowedItems: Fe } } } }, handlers: {
        updateUi({ blockLocation: e }) {
            const t = pe(e);
            return { storageBars: { energyBar: { type: "energy", change: We.has(t) ? -2 : 0 } }, progressIndicators: { arrowIndicator: Math.floor((We.get(t) ?? 0) / 2) } };
        }
    }
}, He = {
    onTick(e) {
        const t = pe(e.block), n = new Z(e.block, "decayed:input"), i = H(e.block);
        let r = !1;
        for (let o = 0; o < 4; o++) {
            const a = o + 1, c = R(e.block, a);
            if (!c)
                continue;
            if (!i) {
                We.delete(t), n.set("none"), r = !0;
                break;
            }
            const s = new Ge(Fe[c.typeIndex]);
            if (!K(e.block, s)) {
                We.delete(t), n.set("none"), r = !0;
                break;
            }
            if (c.count--, c.count > 0) {
                N(e.block, a, c), We.delete(t), n.set("none"), r = !0;
                break;
            }
            N(e.block, a), r = !0;
            break;
        }
        let o = R(e.block, 0);
        if (o) {
            const t = De[o.typeIndex];
            if (o.count < new Ge(t).maxAmount) {
                const n = Y(e.block, [t]);
                n && (o.count++, N(e.block, 0, o), te(n));
            }
        }
        else {
            const t = Y(e.block, De);
            t && (o = { typeIndex: De.indexOf(t.typeId), count: 1 }, N(e.block, 0, o), te(t));
        }
        if (!o || r)
            return We.delete(t), void n.set("none");
        const a = We.get(t) ?? 0, c = T(e.block, "energy");
        if (c < 20 * (32 - a))
            return We.delete(t), void n.set("none");
        if (a >= 32) {
            o.count--, N(e.block, 0, o.count > 0 ? o : void 0);
            for (let t = 0; t < 4; t++) {
                const n = Ue(Ve[o.typeIndex]), i = Fe.indexOf(n), r = t + 1;
                N(e.block, r, { typeIndex: i, count: 1 });
            }
            We.delete(t);
        }
        else
            We.set(t, a + 1), P(e.block, "energy", c - 20), n.set(Je[o.typeIndex]);
    }
};
import { ItemStack as Ke } from "@minecraft/server";
var Qe = ["minecraft:beetroot_seeds", "minecraft:melon_seeds", "minecraft:pumpkin_seeds", "minecraft:torchflower_seeds", "minecraft:wheat_seeds", "minecraft:oak_sapling", "minecraft:acacia_sapling", "minecraft:birch_sapling", "minecraft:cherry_sapling", "minecraft:dark_oak_sapling", "minecraft:jungle_sapling", "minecraft:spruce_sapling"], Ye = [26, 26, 26, 26, 26, 38, 38, 38, 38, 38, 38, 38], Ze = new Map, et = {
    description: { id: "decayed:organic_generator", ui: { elements: { energyBar: { type: "storageBar", startIndex: 0 }, fuelSlot: { type: "itemSlot", index: 4, slotId: 0, allowedItems: Qe }, flameIndicator: { type: "progressIndicator", index: 5, indicator: "flame" } } } }, handlers: {
        updateUi({ blockLocation: e }) {
            const t = pe(e), n = Ze.get(t) ?? 0, i = R(e, 0);
            return { storageBars: { energyBar: { type: "energy", change: n ? 1 : 0 } }, progressIndicators: { flameIndicator: i ? Math.floor(n / Ye[i.typeIndex] * 13) : 0 } };
        }
    }
}, tt = {
    onTick(e) {
        const t = pe(e.block);
        let n = R(e.block, 0);
        if (n) {
            const t = Qe[n.typeIndex];
            if (n.count < new Ke(t).maxAmount) {
                const i = Y(e.block, [t]);
                i && (n.count++, N(e.block, 0, n), te(i));
            }
        }
        else {
            const t = Y(e.block, Qe);
            t && (n = { typeIndex: Qe.indexOf(t.typeId), count: 1 }, N(e.block, 0, n), te(t));
        }
        const i = new Z(e.block, "decayed:working"), r = Ze.get(t) ?? 0;
        if (r > 0)
            return A(e.block, "energy", 10), Ze.set(t, r - 1), void i.set(!0);
        const o = T(e.block, "energy");
        if (!n || o + 10 * Ye[n.typeIndex] >= ue)
            return Ze.delete(t), i.set(!1), void A(e.block, "energy", 0);
        Ze.set(t, Ye[n.typeIndex]), n.count--, N(e.block, 0, n.count > 0 ? n : void 0);
    }
}, nt = { description: { id: "decayed:block_breaker", ui: { elements: { energyBar: { type: "storageBar", startIndex: 0, defaults: { type: "energy" } } } } } }, it = {
    onTick(e) {
        const t = new Z(e.block, "decayed:working"), n = T(e.block, "energy");
        if (n < 5)
            return void t.set(!1);
        t.set(!0);
        const i = e.block.permutation.getState("minecraft:facing_direction"), r = J(e.block, i);
        !r || r.isAir || r.isLiquid || (P(e.block, "energy", n - 5), r.dimension.runCommand(`setblock ${r.x.toString()} ${r.y.toString()} ${r.z.toString()} air destroy`));
    }
};
import { BlockTypes as rt } from "@minecraft/server";
var ot = { description: { id: "decayed:block_placer", persistentEntity: !0, ui: { elements: { energyBar: { type: "storageBar", startIndex: 0, defaults: { type: "energy" } } } } } }, at = {
    onTick(e) {
        const t = ye(e.block, "decayed:block_placer");
        if (!t)
            return;
        const n = new Z(e.block, "decayed:working"), i = W(t, "inventory").container.getSlot(4);
        if (i.hasItem()) {
            const t = i.getItem();
            if (t.amount < t.maxAmount) {
                const n = Y(e.block, [t.typeId]);
                n && (i.amount++, te(n));
            }
        }
        else {
            const t = Y(e.block);
            if (!t)
                return void n.set(!1);
            {
                const e = t.getItem();
                e.amount = 1, i.setItem(e), te(t);
            }
        }
        const r = rt.get(i.typeId);
        if (!r)
            return void n.set(!1);
        const o = T(e.block, "energy");
        if (o < 5)
            return void n.set(!1);
        n.set(!0);
        const a = e.block.permutation.getState("minecraft:facing_direction"), c = J(e.block, a);
        c?.isAir && (te(i), P(e.block, "energy", o - 5), c.setType(r));
    }
};
t.beforeEvents.startup.subscribe((e => { e.blockComponentRegistry.registerCustomComponent("decayed:energy_conduit", ie), e.blockComponentRegistry.registerCustomComponent("decayed:fluid_conduit", re), e.blockComponentRegistry.registerCustomComponent("decayed:gas_conduit", oe), e.blockComponentRegistry.registerCustomComponent("decayed:multi_conduit", ae), e.blockComponentRegistry.registerCustomComponent("decayed:solar_panel", _e), e.blockComponentRegistry.registerCustomComponent("decayed:crusher", ve), e.blockComponentRegistry.registerCustomComponent("decayed:oil_extractor", Se), e.blockComponentRegistry.registerCustomComponent("decayed:oil_generator", ze), e.blockComponentRegistry.registerCustomComponent("decayed:atmospheric_condenser", Me), e.blockComponentRegistry.registerCustomComponent("decayed:powered_furnace", Ne), e.blockComponentRegistry.registerCustomComponent("decayed:coal_generator", Le), e.blockComponentRegistry.registerCustomComponent("decayed:centrifuge", He), e.blockComponentRegistry.registerCustomComponent("decayed:organic_generator", tt), e.blockComponentRegistry.registerCustomComponent("decayed:block_breaker", it), e.blockComponentRegistry.registerCustomComponent("decayed:block_placer", at); }));
import { ItemStack as ct, Player as st, world as lt } from "@minecraft/server";
lt.afterEvents.entityHitEntity.subscribe((e => {
    if (!(e.damagingEntity instanceof st))
        return;
    if ("decayed:powered_furnace" === e.hitEntity.typeId) {
        e.hitEntity.dimension.spawnItem(new ct("decayed:powered_furnace"), e.hitEntity.location);
        const t = W(e.hitEntity, "inventory").container, n = t.getItem(4);
        n && e.hitEntity.dimension.spawnItem(n, e.hitEntity.location);
        const i = t.getItem(5);
        i && e.hitEntity.dimension.spawnItem(i, e.hitEntity.location);
    }
    else {
        if ("decayed:block_placer" !== e.hitEntity.typeId)
            return;
        {
            e.hitEntity.dimension.spawnItem(new ct("decayed:block_placer"), e.hitEntity.location);
            const t = W(e.hitEntity, "inventory").container.getItem(4);
            t && e.hitEntity.dimension.spawnItem(t, e.hitEntity.location);
        }
    }
    const t = se.floor(e.hitEntity.location);
    O({ dimension: e.hitEntity.dimension, ...t }), e.hitEntity.dimension.setBlockType(t, "air"), e.hitEntity.remove();
}));
import { world as ft } from "@minecraft/server";
ft.afterEvents.worldLoad.subscribe((() => { M({ id: "oil", category: "fluid", color: "black", name: "oil" }), M({ id: "hydrogen", category: "gas", color: "pink", name: "hydrogen" }), M({ id: "carbon", category: "gas", color: "red", name: "carbon" }), M({ id: "nitrogen", category: "gas", color: "purple", name: "nitrogen" }), C(de), C(Ie), C(xe), C(Ee), C(Ce), C(Re), C(je), C(Xe), C(et), C(nt), C(ot); }));
import { ItemStack as mt, world as ut } from "@minecraft/server";
import { ActionFormData as gt } from "@minecraft/server-ui";
var dt = "decayed:not_first_join", _t = [{ id: "networks", bullets: 3, icon: "textures/fluffyalien/energistics/ui/tutorial_book/networks_icon" }, { id: "conduits", bullets: 2, icon: "textures/fluffyalien/energistics/ui/tutorial_book/networks_icon" }, { id: "generators", bullets: 5, icon: "textures/fluffyalien/energistics/ui/tutorial_book/generic_icon" }, { id: "consumers", bullets: 3, icon: "textures/fluffyalien/energistics/ui/tutorial_book/generic_icon" }, { id: "atmosphericCondenser", bullets: 2, icon: "textures/fluffyalien/energistics/ui/tutorial_book/atmospheric_condenser_icon" }, { id: "blockBreaker", bullets: 2, icon: "textures/fluffyalien/energistics/ui/tutorial_book/block_breaker_icon" }, { id: "blockPlacer", bullets: 3, icon: "textures/fluffyalien/energistics/ui/tutorial_book/block_placer_icon" }, { id: "centrifuge", bullets: 3, icon: "textures/fluffyalien/energistics/ui/tutorial_book/centrifuge_icon" }, { id: "coalGenerator", bullets: 3, icon: "textures/fluffyalien/energistics/ui/tutorial_book/coal_generator_icon" }, { id: "crusher", bullets: 3, icon: "textures/fluffyalien/energistics/ui/tutorial_book/crusher_icon" }, { id: "oilExtractor", bullets: 2, icon: "textures/fluffyalien/energistics/ui/tutorial_book/oil_extractor_icon" }, { id: "oilGenerator", bullets: 1, icon: "textures/fluffyalien/energistics/ui/tutorial_book/oil_generator_icon" }, { id: "organicGenerator", bullets: 3, icon: "textures/fluffyalien/energistics/ui/tutorial_book/organic_generator_icon" }, { id: "solarPanel", bullets: 4, icon: "textures/fluffyalien/energistics/ui/tutorial_book/solar_panel_icon" }, { id: "poweredFurnace", bullets: 3, icon: "textures/fluffyalien/energistics/ui/tutorial_book/powered_furnace_icon" }];
async function pt(e) {
    const t = new gt;
    t.title({ translate: "item.decayed:tutorial_book" });
    for (const e of _t)
        t.button({ translate: `decayed.ui.tutorialBook.entry.${e.id}.title` }, e.icon);
    const n = await t.show(e);
    if (void 0 === n.selection)
        return;
    !async function (e, t) {
        const n = [{ text: "§l§e" }, { translate: `decayed.ui.tutorialBook.entry.${t.id}.title` }];
        for (let e = 0; e < t.bullets; e++)
            n.push({ text: "\n\n§l§e-§r " }), n.push({ translate: `decayed.ui.tutorialBook.entry.${t.id}.bullet${e.toString()}` });
        const i = (new gt).title({ translate: "item.decayed:tutorial_book" }).body({ rawtext: n }).button({ translate: "decayed.ui.common.back" });
        await i.show(e), pt(e);
    }(e, _t[n.selection]);
}
ut.afterEvents.playerSpawn.subscribe((e => {
    if (!e.initialSpawn || e.player.getDynamicProperty(dt))
        return;
    e.player.setDynamicProperty(dt, !0);
    const t = new mt("decayed:tutorial_book");
    e.player.dimension.spawnItem(t, e.player.location);
})), ut.afterEvents.itemUse.subscribe((e => { "decayed:tutorial_book" === e.itemStack.typeId && pt(e.source); })), function (e) {
    if (E)
        throw new Error(f("'init' has already been called"));
    E = e;
}({ namespace: "decayed" });
