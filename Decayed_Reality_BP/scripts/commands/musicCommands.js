import { world } from "@minecraft/server";
import { ADMIN, commandGroup, enumParam, floatParam, playerParam } from "./common.js";
import { fail, normalizeMany, ok, sourcePlayer } from "../systems/commandHelpers.js";
import { forceStormMusic, getStormMusicDebug, stopStormMusic } from "../world_mechanics/music_themes.js";
const TRACKS = ["classic_near", "classic_far", "huge_near", "huge_far", "devour_near", "devour_far", "critical", "commanded", "blackhole", "cave", "night", "twisted"];
const TRACK_ID = Object.freeze({
    classic_near: "music.wither_storm_theme",
    classic_far: "music.far_wither_storm_theme",
    huge_near: "music.huge_wither_storm_theme",
    huge_far: "music.far_huge_wither_storm_theme",
    devour_near: "music.devour_wither_storm_theme",
    devour_far: "music.far_devour_wither_storm_theme",
    critical: "music.critical_storm_theme",
    commanded: "music.commanded_loop_theme",
    blackhole: "music.tension_far_blackhole",
    cave: "music.tension_far_cave",
    night: "music.tension_far_night",
    twisted: "music.tension_far_twisted_order",
});
function targets(origin, selector) {
    const picked = normalizeMany(selector);
    if (picked.length)
        return picked;
    const p = sourcePlayer(origin);
    return p ? [p] : world.getPlayers();
}
export default commandGroup({
    group: "stormmusic",
    description: "Storm music controls",
    permissionLevel: ADMIN,
    parameters: [
        enumParam("track", "decayed:music_track", TRACKS, true),
        playerParam("players", true),
        floatParam("volume", true),
    ],
    commands: {
        play: {
            description: "Force a storm music track",
            run(ctx) {
                const track = String(ctx.args.track ?? "classic_near");
                const id = TRACK_ID[track];
                if (!id)
                    return fail("§cUnknown storm music track.");
                const ps = targets(ctx.origin, ctx.args.players);
                const volume = Math.max(0, Math.min(1, Number(ctx.args.volume ?? 1)));
                return ok(`§aPlaying ${track} for ${forceStormMusic(ps, id, volume, 0, "loop")} player(s).`);
            },
        },
        stop: {
            description: "Stop storm music",
            run(ctx) {
                const ps = targets(ctx.origin, ctx.args.players);
                return ok(`§aStopped storm music for ${stopStormMusic(ps, 1)} player(s).`);
            },
        },
        debug: {
            description: "Print active music state",
            run(ctx) {
                const ps = targets(ctx.origin, ctx.args.players);
                return ok(`§7[StormMusic] ${ps.map((p) => `${p.name}:${getStormMusicDebug(p)}`).join(", ") || getStormMusicDebug()}`);
            },
        },
    },
});
