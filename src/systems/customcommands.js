import { system, CommandPermissionLevel, CustomCommandParamType } from "@minecraft/server";

const GROUPS={
  decayed:{creativeOnly:true,cmds:{
    skybox_spawn:["summon decayed:skybox"],
    enderman_batch:["summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~"],
    give_all_blocks:["give @s dirt"],
   wither_beam_debug_on:["tag @e[type=decayed:commanded_wither] add beam_debug"],
   storm_head_debug_on:["tag @e[family=wither_storm_head] add beam_debug"],
     storm_head_debug_on_closest:["tag @e[family=wither_storm_head,c=1] add beam_debug"],
   storm_head_debug_off:["tag @e[family=wither_storm_head] remove beam_debug"],

   storm_head_spawn:["summon ender_dragon ~ ~ ~ ~ ~ decayed:storm_head_entity"],
   storm_head_spawn_devour:["summon ender_dragon ~ ~ ~ ~ ~ decayed:storm_head_entity_devour"]
  }},
  decayed_storm:{creativeOnly:true,cmds:{
    destroyer_spawn:["summon ender_dragon ~ ~ ~ ~ ~ decayed:wither_storm_entity"],
    play_dead_spawn:["summon ender_dragon ~ ~ ~ ~ ~ decayed:play_dead"],
    devour_spawn:["summon ender_dragon ~ ~ ~ ~ ~ decayed:decayed:devour_phase1"],

    phase4:["event entity @e[family=main_wither_storm,c=1] decayed:phase4"],
    phase4_1:["event entity @e[family=main_wither_storm,c=1] decayed:phase4.1"],
    phase4_2:["event entity @e[family=main_wither_storm,c=1] decayed:phase4.2"],
    phase4_3:["event entity @e[family=main_wither_storm,c=1] decayed:phase4.3"],
    phase4_4:["event entity @e[family=main_wither_storm,c=1] decayed:phase4.4"],
    phase4_5:["event entity @e[family=main_wither_storm,c=1] decayed:phase4.5"],   
    phase5:["event entity @e[family=main_wither_storm,c=1] decayed:phase5"],   
    phase5_1:["event entity @e[family=main_wither_storm,c=1] decayed:phase5.1"],  
    phase5_2:["event entity @e[family=main_wither_storm,c=1] decayed:phase5.2"],
    phase5_3:["event entity @e[family=main_wither_storm,c=1] decayed:phase5.3"],
    phase5_4:["event entity @e[family=main_wither_storm,c=1] decayed:phase5.4"],
    phase5_5:["event entity @e[family=main_wither_storm,c=1] decayed:phase5.5"],
    procedural_on:["event entity @e[family=main_wither_storm,c=1] decayed:procedural_evolve_on"],
    procedural_off:["event entity @e[family=main_wither_storm,c=1] decayed:procedural_evolve_off"],
    play_dead:["event entity @e[family=main_wither_storm,c=1] decayed:play_dead"],
    devour_phase1:["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase1"],
    devour_phase2:["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase2"],
    devour_phase3:["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase3"],
    devour_phase4:["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase4"],
    devour_phase5:["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase5"],
    devour_phase6:["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase6"],
    devour_phase7:["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase7"],
    vortex_off:["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level0"],
    vortex_level1:["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level1"],
    vortex_level2:["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level2"],
    vortex_level3:["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level3"],
    vortex_level4:["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level4"],
    vortex_level5:["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level5"]
  }}
};

const ok=e=>!!e?.isValid;

const fmt=(s,p,args)=>{
  const a=args||[],loc=p.location;
  return String(s)
    .replaceAll("{args}",a.join(" "))
    .replaceAll("{args0}",a[0]??"")
    .replaceAll("{player}",p.nameTag??p.name??"")
    .replaceAll("{x}",(loc.x|0)+"").replaceAll("{y}",(loc.y|0)+"").replaceAll("{z}",(loc.z|0)+"")
};

async function runOne(p,cmd){
  cmd=cmd.startsWith("/")?cmd.slice(1):cmd;
  try{
    if(p.runCommandAsync) return await p.runCommandAsync(cmd);
    return p.runCommand(cmd);
  }catch{}
  try{
    if(p.dimension.runCommandAsync) return await p.dimension.runCommandAsync(cmd);
    return p.dimension.runCommand(cmd);
  }catch{}
  return null;
}

// Register Custom Commands
system.beforeEvents.startup.subscribe((event) => {
    const registry = event.customCommandRegistry;

    for (const groupName in GROUPS) {
        const group = GROUPS[groupName];

        const config = {
            name: `decayed:${groupName}`, // Registered as /decayed and /decayed_storm
            description: `Run commands from the ${groupName} group`,
            permissionLevel: group.creativeOnly ? CommandPermissionLevel.GameDirectors : CommandPermissionLevel.Any,
            mandatoryParameters: [
                { name: "alias", type: CustomCommandParamType.String }
            ],
            optionalParameters: [
                { name: "args", type: CustomCommandParamType.String }
            ]
        };

        registry.registerCommand(config, async (origin, alias, argsStr) => {
            const p = origin.sourceEntity;
            if (!ok(p) || p.typeId !== "minecraft:player") return { status: 1, message: "Only players can run this command" };

            const args = argsStr ? argsStr.split(/\s+/).filter(Boolean) : [];
            const entry = group.cmds[alias];

            if (!entry) {
                try { p.sendMessage(`§cUnknown alias: §f${alias} §cin group §f${groupName}`); } catch {}
                return { status: 1, message: "Unknown alias" };
            }

            const list = Array.isArray(entry) ? entry : [entry];
            let okAny = false, ran = 0;

            for (const raw of list) {
                const cmd = fmt(raw, p, args);
                const res = await runOne(p, cmd);
                ran++;
                if ((res?.successCount ?? 0) > 0) okAny = true;
            }

            try {
                const status = okAny ? "§aExecuted successfully" : "§eExecuted (no output)";
                p.sendMessage(`${status} §7(${groupName}:${alias}, ${ran} cmd${ran === 1 ? "" : "s"})`);
            } catch {}

            return { status: 0, message: "Executed commands" };
        });
    }
});
