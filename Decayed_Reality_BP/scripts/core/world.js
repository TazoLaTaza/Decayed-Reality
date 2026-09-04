import { reportCaughtError } from "./diagnostics.js";
import { world, system } from "@minecraft/server";
let _sb = null;
export function scoreboard() {
    if (!_sb)
        try {
            _sb = world.scoreboard;
        }
        catch (error) {
            reportCaughtError("core/world", "_sb = world.scoreboard; at source line 16", error);
        }
    return _sb;
}
export function sbObj(name) {
    const sb = scoreboard();
    if (!sb)
        return null;
    let o = sb.getObjective(name);
    if (!o)
        try {
            o = sb.addObjective(name, name);
        }
        catch (error) {
            reportCaughtError("core/world", "o = sb.addObjective(name, name); at source line 25", error);
        }
    return o;
}
export function sbGet(entity, name) {
    const o = sbObj(name);
    if (!o || !entity)
        return 0;
    try {
        return (o.getScore(entity) ?? 0) | 0;
    }
    catch (error) {
        reportCaughtError("core/world", "return (o.getScore(entity) ?? 0) | 0; at source line 33", error);
        return 0;
    }
}
export function sbSet(entity, name, value) {
    const o = sbObj(name);
    if (!o || !entity)
        return;
    try {
        o.setScore(entity, value | 0);
    }
    catch (error) {
        reportCaughtError("core/world", "o.setScore(entity, value | 0); at source line 40", error);
    }
}
export function sbAdd(entity, name, delta) {
    sbSet(entity, name, sbGet(entity, name) + (delta | 0));
}
let _dimsCache = null;
let _dimsCacheTick = -1;
export function dimensions() {
    const tick = system.currentTick;
    if (_dimsCache && tick - _dimsCacheTick < 40)
        return _dimsCache;
    const seen = new Set();
    const dims = [];
    for (const id of ["overworld", "nether", "the_end"]) {
        try {
            const d = world.getDimension(id);
            if (d) {
                seen.add(d.id);
                dims.push(d);
            }
        }
        catch (error) {
            reportCaughtError("core/world", "const d = world.getDimension(id); if (d) { seen.add(d.id); dims.push(d); } at source line 69", error);
        }
    }
    try {
        for (const p of world.getAllPlayers()) {
            try {
                const d = p.dimension;
                if (d && !seen.has(d.id)) {
                    seen.add(d.id);
                    dims.push(d);
                }
            }
            catch (error) {
                reportCaughtError("core/world", "const d = p.dimension; if (d && !seen.has(d.id)) { seen.add(d.id); dims.push(d); } at source line 77", error);
            }
        }
    }
    catch (error) {
        reportCaughtError("core/world", "for (const p of world.getAllPlayers()) { try { const d = p.dimension; if (d && !seen.has(d.id)) { seen.add(d.id); dims.push(d); } } catch {} at source line 79", error);
    }
    _dimsCache = dims;
    _dimsCacheTick = tick;
    return dims;
}
let _playerDimsCache = null;
let _playerDimsCacheTick = -1;
export function playerDimensions() {
    const tick = system.currentTick;
    if (_playerDimsCache && tick - _playerDimsCacheTick < 20)
        return _playerDimsCache;
    const seen = new Set();
    const dims = [];
    try {
        for (const p of world.getAllPlayers()) {
            try {
                const d = p.dimension;
                if (d && !seen.has(d.id)) {
                    seen.add(d.id);
                    dims.push(d);
                }
            }
            catch (error) {
                reportCaughtError("core/world", "const d = p.dimension; if (d && !seen.has(d.id)) { seen.add(d.id); dims.push(d); } at source line 100", error);
            }
        }
    }
    catch (error) {
        reportCaughtError("core/world", "for (const p of world.getAllPlayers()) { try { const d = p.dimension; if (d && !seen.has(d.id)) { seen.add(d.id); dims.push(d); } } catch {} at source line 102", error);
    }
    _playerDimsCache = dims;
    _playerDimsCacheTick = tick;
    return dims;
}
let _ow = null;
export function overworld() {
    if (!_ow)
        try {
            _ow = world.getDimension("overworld");
        }
        catch (error) {
            reportCaughtError("core/world", "_ow = world.getDimension(\"overworld\"); at source line 113", error);
        }
    return _ow;
}
