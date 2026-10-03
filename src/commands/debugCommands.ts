import { system } from "@minecraft/server";
import { ADMIN, commandGroup, floatParam, stringParam } from "./common.js";
import type { CommandContext } from "./common.js";
import { fail, getStorms, ok, sourcePlayer } from "../systems/commandHelpers.js";
import { clearStormDebugMode, setStormDebugOverlay } from "../systems/stormHunt.js";
import { previewTentacleIndependence } from "../systems/tentacleControl.js";
import { TENTACLE_CHANNELS } from "../systems/tentacleControl.js";
import type { TentacleChannel } from "../systems/tentacleControl.js";
import { contactForm, getContactTuning, setContactTuning } from "../systems/tentacleContactProfiles.js";
import { clearContactDebug, contactDebugReport, toggleContactDebug } from "../systems/tentacleContact.js";
import { runStormTiltControl } from "../storm_head/orientation.js";

const contactCommand=(ctx:CommandContext,key?:"scale"|"offset",report=false)=>{
 const player=sourcePlayer(ctx.origin);if(!player)return fail("Debug commands require a player origin.");
 const storm=getStorms().filter(e=>e.dimension.id===player.dimension.id&&contactForm(e)).sort((a,b)=>Math.hypot(a.location.x-player.location.x,a.location.y-player.location.y,a.location.z-player.location.z)-Math.hypot(b.location.x-player.location.x,b.location.y-player.location.y,b.location.z-player.location.z))[0];
 if(!storm)return fail("No active Destroyer or Devour Storm in this dimension.");
 const name=ctx.args.owner,owner=name as TentacleChannel|undefined;
 if(name!==undefined&&!TENTACLE_CHANNELS.includes(owner!))return fail(`Unknown owner. Use: ${TENTACLE_CHANNELS.join(", ")}`);
 if(report)return ok(contactDebugReport(storm));
 if(key){
  const value={x:ctx.args.x,y:ctx.args.y,z:ctx.args.z};
  if(!owner||!Object.values(value).every(n=>typeof n==="number"&&Number.isFinite(n)))return fail(`Usage: tentacle_${key} <owner> <x> <y> <z>`);
  if(!setContactTuning(storm.id,owner,key,value as {x:number;y:number;z:number}))return fail("Scale must be 0.1..4; offsets must be -256..256.");
  return ok(`${owner}: ${JSON.stringify(getContactTuning(storm.id,owner))}. Runtime only, scoped to Storm ${storm.id}.`);
 }
 return ok(`Contact particles ${toggleContactDebug(storm,owner)?"ON for 1200 ticks":"OFF"}: ${owner??"sampled owners"}${owner?` ${JSON.stringify(getContactTuning(storm.id,owner))}`:""}.`);
};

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
  parameters: [stringParam("owner",true),floatParam("x",true),floatParam("y",true),floatParam("z",true)],
  commands: {
    tilt: {description:"Tilt status, auto, hold <pitch> <roll>, target_on/off, or <setting> <value>",run:ctx=>{const command=String(ctx.args.owner??"status"),args=[ctx.args.x,ctx.args.y,ctx.args.z].filter(value=>value!==undefined);runStormTiltControl(`${args.length===1&&command!=="hold"?"set ":""}${command}${args.length?" "+args.join(" "):""}`,sourcePlayer(ctx.origin)??undefined,ctx.reply);}},
    tentacle_contact: {description:"Toggle terrain contact particles for the nearest Storm",run:ctx=>contactCommand(ctx)},
    tentacle_offset: {description:"Set one owner's local contact offset",run:ctx=>contactCommand(ctx,"offset")},
    tentacle_scale: {description:"Set one owner's physical contact scale",run:ctx=>contactCommand(ctx,"scale")},
    tentacle_contact_report: {description:"Report sampled owner contact statistics",run:ctx=>contactCommand(ctx,undefined,true)},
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
        for(const storm of getStorms())if(storm.dimension.id===p.dimension.id)clearContactDebug(storm);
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
        for(const storm of getStorms())if(storm.dimension.id===p.dimension.id)clearContactDebug(storm,true);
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
