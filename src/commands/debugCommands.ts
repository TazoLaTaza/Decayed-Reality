import { system } from "@minecraft/server";
import { ADMIN, commandGroup } from "./common.js";
import { fail, getStorms, ok, sourcePlayer } from "../systems/commandHelpers.js";
import { clearStormDebugMode, setStormDebugOverlay } from "../systems/stormHunt.js";
import { previewTentacleIndependence } from "../systems/tentacleControl.js";

const preview=(ctx:Parameters<typeof sourcePlayer>[0],pair:boolean)=>{
 const player=sourcePlayer(ctx);
 if(!player)return fail("Debug commands require a player origin.");
 const storm=getStorms().filter(e=>e.typeId==="minecraft:ender_dragon"&&e.dimension.id===player.dimension.id&&(e.getComponent("minecraft:skin_id")?.value===1||(e.getComponent("minecraft:skin_id")?.value===3&&(e.getComponent("minecraft:variant")?.value??0)>=16))).sort((a,b)=>Math.hypot(a.location.x-player.location.x,a.location.y-player.location.y,a.location.z-player.location.z)-Math.hypot(b.location.x-player.location.x,b.location.y-player.location.y,b.location.z-player.location.z))[0];
 if(!storm)return fail("No active Destroyer or Devour Storm in this dimension.");
 return ok(`Tentacle preview: ${previewTentacleIndependence(storm,pair)} for 200 ticks. Other channels retain phase idle and damage behavior.`);
};

export default commandGroup({
  group: "stormdebug",
  description: "Wither Storm overlay controls",
  permissionLevel: ADMIN,
  parameters: [],
  commands: {
    tentacle: {description:"Preview one independent tentacle for 200 ticks",run:ctx=>preview(ctx.origin,false)},
    tentacle_pair: {description:"Preview two independent tentacles for 200 ticks",run:ctx=>preview(ctx.origin,true)},
    on: {
      description: "Enable the Wither Storm debug overlay",
      run(ctx) {
        const p = sourcePlayer(ctx.origin);
        if (!p) return fail("§cDebug commands require a player origin.");
        return ok(`§aStorm debug overlay ${setStormDebugOverlay(p, true) ? "ON" : "OFF"}.`);
      },
    },
    off: {
      description: "Disable the Wither Storm debug overlay",
      run(ctx) {
        const p = sourcePlayer(ctx.origin);
        if (!p) return fail("§cDebug commands require a player origin.");
        return ok(`§aStorm debug overlay ${setStormDebugOverlay(p, false) ? "ON" : "OFF"}.`);
      },
    },
    toggle: {
      description: "Toggle the Wither Storm debug overlay",
      run(ctx) {
        const p = sourcePlayer(ctx.origin);
        if (!p) return fail("§cDebug commands require a player origin.");
        return ok(`§aStorm debug overlay ${setStormDebugOverlay(p, !p.hasTag("storm_debug_overlay")) ? "ON" : "OFF"}.`);
      },
    },
    clear: {
      description: "Clear forced debug modes",
      run(ctx) {
        const p = sourcePlayer(ctx.origin);
        if (!p) return fail("§cDebug commands require a player origin.");
        const count = clearStormDebugMode(p);
        setStormDebugOverlay(p, false);
        return ok(`§aCleared debug mode on ${count} storm(s) and disabled overlay.`);
      },
    },
    performance: {
      description: "Print a small storm performance summary",
      run() {
        return ok(`§7[StormPerf] storms=${getStorms().length} tick=${system.currentTick}`);
      },
    },
  },
});
