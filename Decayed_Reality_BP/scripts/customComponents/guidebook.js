import { world, Player } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData } from "@minecraft/server-ui";
import { Config } from "./config.js";

// -------------------- OPEN BOOK --------------------
world.afterEvents.itemUse.subscribe((ev) => {
  const p = ev.source, it = ev.itemStack;
  if (!(p instanceof Player) || !it) return;
  if (it.typeId === "decayed:ivor_guide_book") FormMain(p);
});

// -------------------- UI HELPERS --------------------
const icon=(p)=>p,backHint=()=>"§8(Back returns to the previous page.)§r";
const boolMark=(c)=>c?"§aCUSTOM§r":"§7default§r";
const num=(k,d)=>{const v=Config.get(k,d),n=typeof v==="number"?v:Number(v);return Number.isFinite(n)?n:d;};
const int=(k,d)=>Math.floor(num(k,d));
const has=(k)=>Config.has?.(k)===true;

// -------------------- BEAM SUMMARY --------------------
function beamSummaryLines(){
  const DEF={maxDistance:60,tickInterval:2,coneDeg:15,shortTicks:4,longTicks:6,baseRadius:1,soundRadius:40,pullAgg:0.7,pullDef:-0.8,pullSiege:0.4,siegeRadius:2};
  const read=(k,d)=>Config.get(k,d),mark=(k)=>boolMark(has(k));
  return[
    `§fMax Distance§r: ${read("beam.max_distance",DEF.maxDistance)}  ${mark("beam.max_distance")}`,
    `§fTick Interval§r: ${read("beam.tick_interval",DEF.tickInterval)}  ${mark("beam.tick_interval")}`,
    `§fCone Angle§r: ${read("beam.cone_deg",DEF.coneDeg)}°  ${mark("beam.cone_deg")}`,
    `§fBreak (single)§r: ${read("beam.short_ticks",DEF.shortTicks)} ticks  ${mark("beam.short_ticks")}`,
    `§fBreak (cluster)§r: ${read("beam.long_ticks",DEF.longTicks)} ticks  ${mark("beam.long_ticks")}`,
    `§fBase Destroy Radius§r: ${read("beam.base_radius",DEF.baseRadius)}  ${mark("beam.base_radius")}`,
    `§fSound Radius§r: ${read("beam.sound_radius",DEF.soundRadius)}  ${mark("beam.sound_radius")}`,"",
    `§7(AI) Aggressive Pull§r: ${read("beam.pull_aggressive",DEF.pullAgg)}  ${mark("beam.pull_aggressive")}`,
    `§7(AI) Defensive Repulse§r: ${read("beam.pull_defensive",DEF.pullDef)}  ${mark("beam.pull_defensive")}`,
    `§7(AI) Siege Pull§r: ${read("beam.pull_siege",DEF.pullSiege)}  ${mark("beam.pull_siege")}`,
    `§7(AI) Siege Destroy Radius§r: ${read("beam.siege_radius",DEF.siegeRadius)}  ${mark("beam.siege_radius")}`
  ].join("\n");
}

// -------------------- CLUSTER PULL SUMMARY --------------------
function clusterPullSummaryLines(){
  const mark=(k)=>boolMark(has(k)),f2=(v)=>Number(v).toFixed(2);
  return[
    `§fMax Distance§r: ${int("clusterPull.max_distance",140)}  ${mark("clusterPull.max_distance")}`,
    `§fPull Base/Max§r: ${f2(num("clusterPull.base_pull",0.6))} / ${f2(num("clusterPull.max_pull",0.8))}  ${mark("clusterPull.base_pull")}`,
    `§fBeam Pull§r: ${f2(num("clusterPull.beam_pull",0.09))}  ${mark("clusterPull.beam_pull")}`,
    `§fFar / Inner§r: ${num("clusterPull.far_radius",5)} / ${num("clusterPull.inner_radius",2)}  ${mark("clusterPull.far_radius")}`,
    `§fCollapse R / Range§r: ${num("clusterPull.collapse_radius",3)} / ${int("clusterPull.collapse_range",10)}  ${mark("clusterPull.collapse_radius")}`,
    `§fVertical Base§r: ${f2(num("clusterPull.vertical_base",0.05))}  ${mark("clusterPull.vertical_base")}`,
    `§fEvent Horizon§r: ${num("clusterPull.event_horizon",2.5).toFixed(1)}  ${mark("clusterPull.event_horizon")}`,
    `§fIntervals§r: cache ${int("clusterPull.cache_interval",8)}t  main ${int("clusterPull.main_interval",3)}t  ${mark("clusterPull.cache_interval")}`
  ].join("\n");
}

// -------------------- TENTACLES SUMMARY --------------------
function tentacleSummaryLines(){
  const mark=(k)=>boolMark(has(k)),onOff=(b)=>b?"§aON§r":"§cOFF§r";
  const enabled=Config.get("tentacles.enabled",true)!==false;
  return[
    `§fEnabled§r: ${onOff(enabled)}  ${mark("tentacles.enabled")}`,
    `§fCheck Interval§r: ${int("tentacles.check_interval",6)} ticks  ${mark("tentacles.check_interval")}`,
    `§fReset to 0 after§r: ${num("tentacles.reset_seconds",5).toFixed(1)}s  ${mark("tentacles.reset_seconds")}`,
    `§fA1/A2 Cooldown§r: ${num("tentacles.cooldown_a12",4).toFixed(1)}s  ${mark("tentacles.cooldown_a12")}`,
    `§fGlobal Cooldown§r: ${num("tentacles.cooldown_global",6).toFixed(1)}s  ${mark("tentacles.cooldown_global")}`,
    `§fB1/B2 Cooldown§r: ${num("tentacles.cooldown_b",15).toFixed(1)}s  ${mark("tentacles.cooldown_b")}`,
    `§fMax repeat streak§r: ${int("tentacles.max_repeat_streak",2)}  ${mark("tentacles.max_repeat_streak")}`,"",
    `§7A center / radii§r: cR ${num("tentacles.a_center_radius",22)}  main ${num("tentacles.a_radius_main",26)}  bottom ${num("tentacles.a_radius_bottom",25)}`,
    `§7Below bonus (A1/A2)§r: +${num("tentacles.a_below_bonus",14)}  ${mark("tentacles.a_below_bonus")}`,
    `§7B center / radius§r: cR ${num("tentacles.b_center_radius",28)}  r ${num("tentacles.b_radius",90)}`,
    `§7Vertical gate§r: below ${num("tentacles.max_below",110)} / above ${num("tentacles.max_above",180)}`
  ].join("\n");
}

// -------------------- MAIN --------------------
function FormMain(player){
  const form=new ActionFormData().title("§6Decayed Reality V2§r\n§7Guide Book§r").body(
    "§fWelcome.§r\nThis book explains Decayed Reality systems and lets you tune gameplay settings.\n\n"+
    "§8Tip: Config values are overrides. If you never change something, code defaults are used.§r\n\n"+backHint()
  ).button("§fInfo / Lore§r",icon("textures/blocks/bookshelf"))
   .button("§fGameplay Basics§r",icon("textures/blocks/stonebrick"))
   .button("§eConfig / Tuning§r",icon("textures/blocks/redstone_block"))
   .button("§7Credits§r",icon("textures/blocks/quartz_block"));
  form.show(player).then(r=>{
    if(r.canceled)return;
    if(r.selection===0)return FormInfo(player);
    if(r.selection===1)return FormGameplay(player);
    if(r.selection===2)return FormConfigMain(player);
    if(r.selection===3)return FormCredits(player);
  }).catch(()=>{});
}

// -------------------- INFO / LORE --------------------
function FormInfo(player){
  const form=new ActionFormData().title("§6Decayed Reality V2§r\n§7Info§r").body(
    "§fDecayed Reality§r is a Minecraft Story Mode AU add-on by the Decayed Team.\n\n"+
    "Expect lore, secrets, structures, and (of course) the Wither Storm!\n\n"+backHint()
  ).button("§fStructures§r",icon("textures/blocks/ender_chest"))
   .button("§fWither Storm§r",icon("textures/blocks/command_block"))
   .button("§fDecayed Team§r",icon("textures/blocks/amethyst_block"))
   .button("§7Back§r",icon("textures/blocks/barrier"));
  form.show(player).then(r=>{
    if(r.canceled||r.selection===3)return FormMain(player);
    if(r.selection===0)return FormStructures(player);
    if(r.selection===1)return FormWS(player);
    if(r.selection===2)return FormCredits(player);
  }).catch(()=>{});
}

function FormGameplay(player){
  const form=new ActionFormData().title("§6Gameplay Basics§r").body(
    "Quick topics:\n• Surviving storm phases\n• Structures & loot\n• Combat behaviors\n\n"+
    "§8(We’ll expand this later. Right now, configs are the priority.)§r\n\n"+backHint()
  ).button("§7Back§r",icon("textures/blocks/barrier"));
  form.show(player).then(r=>{if(!r.canceled)FormMain(player);}).catch(()=>{});
}

function FormStructures(player){
  const form=new ActionFormData().title("§6Structures§r").body("§fTwo major structures:§r\n• EnderTown\n• SkyCity\n\n"+backHint())
    .button("§fEnderTown§r",icon("textures/blocks/purpur_block"))
    .button("§fSkyCity§r",icon("textures/blocks/quartz_pillar"))
    .button("§7Back§r",icon("textures/blocks/barrier"));
  form.show(player).then(r=>{
    if(r.canceled||r.selection===2)return FormInfo(player);
    if(r.selection===0)return FormEndertown(player);
    if(r.selection===1)return FormSkyCity(player);
  }).catch(()=>{});
}

function FormEndertown(player){
  new MessageFormData().title("§6EnderTown§r")
    .body("A civil town in peace: shops, houses, loot, secrets.\n\n§7Located around: X -500, Z -500§r")
    .button1("Close").button2("Back")
    .show(player).then(r=>{if(!r.canceled&&r.selection===1)FormStructures(player);}).catch(()=>{});
}
function FormSkyCity(player){
  new MessageFormData().title("§6SkyCity§r")
    .body("A paradise beyond the clouds.\n\nBuild a portal out of Quartz & Gold.\nLight it with an Enchanted Flint & Steel (Diamond Blocks + Flint & Steel).")
    .button1("Close").button2("Back")
    .show(player).then(r=>{if(!r.canceled&&r.selection===1)FormStructures(player);}).catch(()=>{});
}
function FormWS(player){
  new MessageFormData().title("§6Wither Storm§r")
    .body("The Wither Storm is the main beast of Decayed Reality.\nIt begins as a Wither with a Command Block, then grows by consuming land and structures.\n\nAs it evolves, it gains tentacles and Tractor Beams that abduct mobs/players.")
    .button1("Close").button2("Back")
    .show(player).then(r=>{if(!r.canceled&&r.selection===1)FormInfo(player);}).catch(()=>{});
}
function FormCredits(player){
  new MessageFormData().title("§6Decayed Team§r").body("Created by the Decayed Team.\n\n§7discord....?§r")
    .button1("Close").button2("Back")
    .show(player).then(r=>{if(!r.canceled&&r.selection===1)FormMain(player);}).catch(()=>{});
}

// -------------------- CONFIG MAIN --------------------
function FormConfigMain(player){
  const form=new ActionFormData().title("§eConfig / Tuning§r").body(
    "These settings override script defaults.\nIf you reset, you go back to whatever the code’s default currently is.\n\n"+backHint()
  ).button("§bBeam (Tractor Beam)§r",icon("textures/blocks/beacon"))
.button("§dCluster Pull (Vortex)§r",icon("textures/blocks/end_portal_frame"))
.button("§cTentacles (Shockwaves)§r",icon("textures/blocks/sculk"))
.button("§9Movement / Flight§r",icon("textures/blocks/crying_obsidian"))
.button("§7Back§r",icon("textures/blocks/barrier"));
  form.show(player).then(r=>{
if(r.selection===0)return FormBeamConfigHub(player);
if(r.selection===1)return FormClusterPullHub(player);
if(r.selection===2)return FormTentacleConfigHub(player);
if(r.selection===3)return FormFlightConfigHub(player);
if(r.canceled||r.selection===4)return FormMain(player);
  }).catch(()=>{});
}

// -------------------- BEAM --------------------
function FormBeamConfigHub(player){
  const form=new ActionFormData().title("§bBeam (Tractor Beam)§r").body(
    "§fWhat it does§r\nPulls entities in a cone in front of the Storm Head / Commanded Wither.\nIt can also break blocks and convert them into floating chunks.\n\n"+
    "§fAI Modes§r\n• Aggressive: stronger pull\n• Defensive: repulsor (push away)\n• Siege: bigger destruction radius\n\n"+
    "§fCurrent values§r\n"+beamSummaryLines()+"\n\n"+backHint()
  ).button("§fEdit: Basic§r",icon("textures/blocks/redstone_lamp"))
   .button("§7Edit: Advanced (AI)§r",icon("textures/blocks/observer"))
   .button("§cReset Beam Overrides§r",icon("textures/blocks/tnt"))
   .button("§7Back§r",icon("textures/blocks/barrier"));
  form.show(player).then(r=>{
    if(r.canceled||r.selection===3)return FormConfigMain(player);
    if(r.selection===0)return FormBeamBasic(player);
    if(r.selection===1)return FormBeamAdvanced(player);
    if(r.selection===2){Config.resetPrefix("beam.");return FormBeamConfigHub(player);}
  }).catch(()=>{});
}

function FormBeamBasic(player){
  const DEF={maxDistance:60,tickInterval:2,coneDeg:15,shortTicks:4,longTicks:6,baseRadius:1,soundRadius:40};
  new ModalFormData().title("§bBeam Config — Basic§r")
    .slider("Max Beam Distance (blocks)",10,140,1,num("beam.max_distance",DEF.maxDistance))
    .slider("Tick Interval (lower=faster, heavier)",1,10,1,num("beam.tick_interval",DEF.tickInterval))
    .slider("Cone Angle (degrees)",5,45,1,num("beam.cone_deg",DEF.coneDeg))
    .slider("Break Block After (single) ticks",2,10,1,num("beam.short_ticks",DEF.shortTicks))
    .slider("Break Cluster After ticks",3,18,1,num("beam.long_ticks",DEF.longTicks))
    .slider("Base Destroy Radius",0,3,1,num("beam.base_radius",DEF.baseRadius))
    .slider("Activation Sound Radius",5,120,1,num("beam.sound_radius",DEF.soundRadius))
    .show(player).then(r=>{
      if(r.canceled)return FormBeamConfigHub(player);
      const v=r.formValues;
      Config.set("beam.max_distance",Math.floor(v[0]));
      Config.set("beam.tick_interval",Math.floor(v[1]));
      Config.set("beam.cone_deg",Math.floor(v[2]));
      Config.set("beam.short_ticks",Math.floor(v[3]));
      Config.set("beam.long_ticks",Math.floor(v[4]));
      Config.set("beam.base_radius",Math.floor(v[5]));
      Config.set("beam.sound_radius",Math.floor(v[6]));
      FormBeamConfigHub(player);
    }).catch(()=>FormBeamConfigHub(player));
}

function FormBeamAdvanced(player){
  const DEF={pullAgg:0.7,pullDef:-0.8,pullSiege:0.4,siegeRadius:2};
  new ModalFormData().title("§bBeam Config — Advanced (AI)§r")
    .slider("Aggressive Pull Strength",0.1,1.5,0.05,num("beam.pull_aggressive",DEF.pullAgg))
    .slider("Defensive Repulse Strength (negative pushes away)",-1.5,-0.1,0.05,num("beam.pull_defensive",DEF.pullDef))
    .slider("Siege Pull Strength",0.1,1.2,0.05,num("beam.pull_siege",DEF.pullSiege))
    .slider("Siege Destroy Radius",1,4,1,num("beam.siege_radius",DEF.siegeRadius))
    .show(player).then(r=>{
      if(r.canceled)return FormBeamConfigHub(player);
      const v=r.formValues;
      Config.set("beam.pull_aggressive",Number(v[0]));
      Config.set("beam.pull_defensive",Number(v[1]));
      Config.set("beam.pull_siege",Number(v[2]));
      Config.set("beam.siege_radius",Math.floor(v[3]));
      FormBeamConfigHub(player);
    }).catch(()=>FormBeamConfigHub(player));
}

// -------------------- CLUSTER PULL --------------------
function FormClusterPullHub(player){
  const form=new ActionFormData().title("§dCluster Pull (Vortex)§r").body(
    "§fWhat it does§r\nPulls §esheared clusters§r into the storm core with a spiral + collapse.\nNear the core it switches to a singularity:\n• very close = eaten (remove)\n• close = hyper-gravity (hard collapse)\n\n"+
    "§fCurrent values§r\n"+clusterPullSummaryLines()+"\n\n"+backHint()
  ).button("§fEdit: Basic§r",icon("textures/blocks/redstone_lamp"))
   .button("§7Edit: Advanced§r",icon("textures/blocks/observer"))
   .button("§cReset ClusterPull Overrides§r",icon("textures/blocks/tnt"))
   .button("§7Back§r",icon("textures/blocks/barrier"));
  form.show(player).then(r=>{
    if(r.canceled||r.selection===3)return FormConfigMain(player);
    if(r.selection===0)return FormClusterPullBasic(player);
    if(r.selection===1)return FormClusterPullAdvanced(player);
    if(r.selection===2){Config.resetPrefix("clusterPull.");return FormClusterPullHub(player);}
  }).catch(()=>{});
}

function FormClusterPullBasic(player){
  new ModalFormData().title("§dCluster Pull — Basic§r")
    .slider("Max pull distance",16,400,1,num("clusterPull.max_distance",140))
    .slider("Base pull",0.05,3.0,0.05,num("clusterPull.base_pull",0.6))
    .slider("Max pull clamp",0.05,4.0,0.05,num("clusterPull.max_pull",0.8))
    .slider("Beam pull (tag: beam)",0.0,4.0,0.01,num("clusterPull.beam_pull",0.09))
    .slider("Dragon mult (skin 1/3)",0.1,10.0,0.1,num("clusterPull.dragon_mult",4.0))
    .slider("Default mult",0.1,10.0,0.1,num("clusterPull.default_mult",1.0))
    .slider("Cache interval (ticks)",1,80,1,num("clusterPull.cache_interval",8))
    .slider("Main interval (ticks)",1,20,1,num("clusterPull.main_interval",3))
    .slider("Event horizon dist (remove)",0.5,10.0,0.1,num("clusterPull.event_horizon",2.5))
    .show(player).then(r=>{
      if(r.canceled)return FormClusterPullHub(player);
      const v=r.formValues;
      Config.set("clusterPull.max_distance",Math.floor(v[0]));
      Config.set("clusterPull.base_pull",Number(v[1]));
      Config.set("clusterPull.max_pull",Number(v[2]));
      Config.set("clusterPull.beam_pull",Number(v[3]));
      Config.set("clusterPull.dragon_mult",Number(v[4]));
      Config.set("clusterPull.default_mult",Number(v[5]));
      Config.set("clusterPull.cache_interval",Math.floor(v[6]));
      Config.set("clusterPull.main_interval",Math.floor(v[7]));
      Config.set("clusterPull.event_horizon",Number(v[8]));
      FormClusterPullHub(player);
    }).catch(()=>FormClusterPullHub(player));
}

function FormClusterPullAdvanced(player){
  new ModalFormData().title("§dCluster Pull — Advanced§r")
    .slider("Far radius (wide orbit)",1,60,0.5,num("clusterPull.far_radius",5))
    .slider("Inner radius",0.5,40,0.5,num("clusterPull.inner_radius",2))
    .slider("Collapse radius",0.5,40,0.5,num("clusterPull.collapse_radius",3))
    .slider("Collapse range",1,120,1,num("clusterPull.collapse_range",10))
    .slider("Vertical base",0.0,1.0,0.01,num("clusterPull.vertical_base",0.05))
    .slider("Vertical max UP",-2.0,2.0,0.01,num("clusterPull.vert_max_up",0.05))
    .slider("Vertical max DOWN",-6.0,1.0,0.01,num("clusterPull.vert_max_down",-0.22))
    .slider("Vertical smoothing",0.0,1.0,0.01,num("clusterPull.vert_smooth",0.12))
    .slider("Hyper start (boost begins)",1.0,40.0,0.5,num("clusterPull.hyper_start",8))
    .slider("Hyper orbit-kill (straight in)",0.5,30.0,0.5,num("clusterPull.hyper_orbit_kill",5))
    .slider("Hyper pull mult",0.1,10.0,0.1,num("clusterPull.hyper_pull_mult",1.5))
    .slider("Hyper vertical mult",0.1,10.0,0.1,num("clusterPull.hyper_vert_mult",1.5))
    .slider("Hyper extra pull mult (very close)",0.1,12.0,0.1,num("clusterPull.hyper_extra_pull_mult",1.8))
    .show(player).then(r=>{
      if(r.canceled)return FormClusterPullHub(player);
      const v=r.formValues,maxUp=Number(v[5]);
      let maxDown=Number(v[6]); if(maxDown>maxUp)maxDown=maxUp-0.01;
      Config.set("clusterPull.far_radius",Number(v[0]));
      Config.set("clusterPull.inner_radius",Number(v[1]));
      Config.set("clusterPull.collapse_radius",Number(v[2]));
      Config.set("clusterPull.collapse_range",Math.floor(v[3]));
      Config.set("clusterPull.vertical_base",Number(v[4]));
      Config.set("clusterPull.vert_max_up",maxUp);
      Config.set("clusterPull.vert_max_down",maxDown);
      Config.set("clusterPull.vert_smooth",Number(v[7]));
      Config.set("clusterPull.hyper_start",Number(v[8]));
      Config.set("clusterPull.hyper_orbit_kill",Number(v[9]));
      Config.set("clusterPull.hyper_pull_mult",Number(v[10]));
      Config.set("clusterPull.hyper_vert_mult",Number(v[11]));
      Config.set("clusterPull.hyper_extra_pull_mult",Number(v[12]));
      FormClusterPullHub(player);
    }).catch(()=>FormClusterPullHub(player));
}

// -------------------- TENTACLES --------------------
function FormTentacleConfigHub(player){
  const form=new ActionFormData().title("§cTentacles (Shockwaves)§r").body(
    "§fWhat it does§r\nCreates rotating attack zones around the Wither Storm and triggers a tentacle shockwave when a player enters a zone.\n\n"+
    "§fRules§r\n• After a trigger, the property resets to 0 after a few seconds.\n• A1/A2 are tuned to be easier when players are below the storm.\n• Variants 7–12 switch to B1/B2 (big zones) with a longer cooldown.\n\n"+
    "§fCurrent values§r\n"+tentacleSummaryLines()+"\n\n"+backHint()
  ).button("§fEdit: Basic§r",icon("textures/blocks/redstone_lamp"))
   .button("§7Edit: Advanced (Areas)§r",icon("textures/blocks/observer"))
   .button("§cReset Tentacle Overrides§r",icon("textures/blocks/tnt"))
   .button("§7Back§r",icon("textures/blocks/barrier"));
  form.show(player).then(r=>{
    if(r.canceled||r.selection===3)return FormConfigMain(player);
    if(r.selection===0)return FormTentacleBasic(player);
    if(r.selection===1)return FormTentacleAdvanced(player);
    if(r.selection===2){Config.resetPrefix("tentacles.");return FormTentacleConfigHub(player);}
  }).catch(()=>{});
}

function FormTentacleBasic(player){
  const enabled=Config.get("tentacles.enabled",true)!==false;
  new ModalFormData().title("§cTentacles — Basic§r")
    .toggle("Enable tentacle attacks",enabled)
    .slider("Check interval (ticks)",1,30,1,num("tentacles.check_interval",6))
    .slider("Reset-to-0 after (seconds)",1,12,0.5,num("tentacles.reset_seconds",5))
    .slider("A1/A2 cooldown (seconds)",0.5,12,0.5,num("tentacles.cooldown_a12",4))
    .slider("Global cooldown (seconds)",1,20,0.5,num("tentacles.cooldown_global",6))
    .slider("B1/B2 cooldown (seconds)",5,60,1,num("tentacles.cooldown_b",15))
    .slider("Max same-tentacle streak",1,6,1,num("tentacles.max_repeat_streak",2))
    .show(player).then(r=>{
      if(r.canceled)return FormTentacleConfigHub(player);
      const v=r.formValues;
      Config.set("tentacles.enabled",v[0]===true);
      Config.set("tentacles.check_interval",Math.floor(v[1]));
      Config.set("tentacles.reset_seconds",Number(v[2]));
      Config.set("tentacles.cooldown_a12",Number(v[3]));
      Config.set("tentacles.cooldown_global",Number(v[4]));
      Config.set("tentacles.cooldown_b",Number(v[5]));
      Config.set("tentacles.max_repeat_streak",Math.floor(v[6]));
      FormTentacleConfigHub(player);
    }).catch(()=>FormTentacleConfigHub(player));
}

function FormTentacleAdvanced(player){
  new ModalFormData().title("§cTentacles — Advanced (Areas)§r")
    .slider("A center radius (blocks)",1,80,1,num("tentacles.a_center_radius",22))
    .slider("A radius (main) blocks",1,120,1,num("tentacles.a_radius_main",26))
    .slider("A radius (bottom) blocks",1,120,1,num("tentacles.a_radius_bottom",25))
    .slider("Below bonus (A1/A2)",0,80,1,num("tentacles.a_below_bonus",14))
    .slider("B center radius (blocks)",1,120,1,num("tentacles.b_center_radius",28))
    .slider("B radius (blocks)",5,200,1,num("tentacles.b_radius",90))
    .slider("Max below (vertical gate)",0,256,1,num("tentacles.max_below",110))
    .slider("Max above (vertical gate)",0,256,1,num("tentacles.max_above",180))
    .slider("Anchor offset deg (model fix)",0,360,45,num("tentacles.anchor_offset_deg",0))
    .show(player).then(r=>{
      if(r.canceled)return FormTentacleConfigHub(player);
      const v=r.formValues;
      Config.set("tentacles.a_center_radius",Math.floor(v[0]));
      Config.set("tentacles.a_radius_main",Math.floor(v[1]));
      Config.set("tentacles.a_radius_bottom",Math.floor(v[2]));
      Config.set("tentacles.a_below_bonus",Math.floor(v[3]));
      Config.set("tentacles.b_center_radius",Math.floor(v[4]));
      Config.set("tentacles.b_radius",Math.floor(v[5]));
      Config.set("tentacles.max_below",Math.floor(v[6]));
      Config.set("tentacles.max_above",Math.floor(v[7]));
      Config.set("tentacles.anchor_offset_deg",Math.floor(v[8])%360);
      FormTentacleConfigHub(player);
    }).catch(()=>FormTentacleConfigHub(player));
}
function flightSummaryLines(){
  const mark=(k)=>boolMark(has(k)),onOff=(b)=>b?"§aON§r":"§cOFF§r";
  const enabled=Config.get("flight.enabled",true)!==false;
  const aiEnabled=Config.get("flight.ai.enabled",true)!==false;

  return [
    `§fEnabled§r: ${onOff(enabled)}  ${mark("flight.enabled")}`,
    `§fTick Interval§r: ${int("flight.tick_interval",2)}  ${mark("flight.tick_interval")}`,
    `§fTerrain Scan Interval§r: ${int("flight.terrain_scan_interval",6)}  ${mark("flight.terrain_scan_interval")}`,
    `§fGround Scan Radius§r: ${int("flight.ground_scan_radius",8)}  ${mark("flight.ground_scan_radius")}`,
    `§fHover Period (ticks)§r: ${int("flight.hover_period_ticks",70)}  ${mark("flight.hover_period_ticks")}`,
    `§fHover Base Amp§r: ${num("flight.hover_base_amp",1.23).toFixed(2)}  ${mark("flight.hover_base_amp")}`,
    `§fHover Extra Amp§r: ${num("flight.hover_extra_amp",0.52).toFixed(2)}  ${mark("flight.hover_extra_amp")}`,
    `§fSide Sway Amp§r: ${num("flight.side_sway_amp",2.0).toFixed(2)}  ${mark("flight.side_sway_amp")}`,
    "",
    `§7Lift Near/Mid/Far§r: ${num("flight.lift_near",0.5).toFixed(2)} / ${num("flight.lift_mid",0.3).toFixed(2)} / ${num("flight.lift_far",0.1).toFixed(2)}`,
    `§7Drop Deep/Mid/Shallow§r: ${num("flight.drop_deep",-0.5).toFixed(2)} / ${num("flight.drop_mid",-0.3).toFixed(2)} / ${num("flight.drop_shallow",-0.1).toFixed(2)}`,
    `§7Huge Bias§r: ${num("flight.huge_bias",0.25).toFixed(2)}  ${mark("flight.huge_bias")}`,
    `§7Devour Bias§r: ${num("flight.devour_bias",0.25).toFixed(2)}  ${mark("flight.devour_bias")}`,
    "",
    `§fAI Biases Enabled§r: ${onOff(aiEnabled)}  ${mark("flight.ai.enabled")}`,
    `§7AI Aggressive Bias§r: ${num("flight.ai.aggressive_bias",-0.1).toFixed(2)}  ${mark("flight.ai.aggressive_bias")}`,
    `§7AI Defensive Bias§r: ${num("flight.ai.defensive_bias",0.08).toFixed(2)}  ${mark("flight.ai.defensive_bias")}`,
    `§7AI Siege Bias§r: ${num("flight.ai.siege_bias",0.04).toFixed(2)}  ${mark("flight.ai.siege_bias")}`,
  ].join("\n");
}

// -------------------- DYNAMIC FLIGHT (MENU) --------------------
function FormFlightConfigHub(player){
  const form=new ActionFormData().title("§9Movement / Flight§r").body(
    "§fWhat it does§r\n"+
    "Controls the Wither Storm's hovering/altitude adjustments and side sway.\n\n"+
    "§8Performance tip: higher tick intervals + scan intervals = less lag.§r\n\n"+
    "§fCurrent values§r\n"+flightSummaryLines()+"\n\n"+backHint()
  ).button("§fEdit: Basic§r",icon("textures/blocks/redstone_lamp"))
   .button("§7Edit: Advanced (Movement)§r",icon("textures/blocks/observer"))
   .button("§7Edit: AI Biases§r",icon("textures/blocks/repeater"))
   .button("§cReset Flight Overrides§r",icon("textures/blocks/tnt"))
   .button("§7Back§r",icon("textures/blocks/barrier"));

  form.show(player).then(r=>{
    if(r.canceled||r.selection===4)return FormConfigMain(player);
    if(r.selection===0)return FormFlightBasic(player);
    if(r.selection===1)return FormFlightAdvanced(player);
    if(r.selection===2)return FormFlightAI(player);
    if(r.selection===3){Config.resetPrefix("flight.");return FormFlightConfigHub(player);}
  }).catch(()=>{});
}

function FormFlightBasic(player){
  const enabled=Config.get("flight.enabled",true)!==false;

  new ModalFormData().title("§9Flight — Basic§r")
    .toggle("Enable dynamic flight",enabled)
    .slider("Tick Interval (lower=faster, heavier)",1,40,1,num("flight.tick_interval",2))
    .slider("Terrain Scan Interval (ticks)",1,80,1,num("flight.terrain_scan_interval",6))
    .slider("Ground Scan Radius (blocks)",1,12,1,num("flight.ground_scan_radius",8))
    .slider("Hover Period (ticks)",10,800,5,num("flight.hover_period_ticks",70))
    .slider("Hover Base Amp",0,4,0.05,num("flight.hover_base_amp",1.23))
    .slider("Hover Extra Amp (bigger variants)",0,4,0.05,num("flight.hover_extra_amp",0.52))
    .slider("Side Sway Amp (devour variants)",0,10,0.1,num("flight.side_sway_amp",2.0))
    .show(player).then(r=>{
      if(r.canceled)return FormFlightConfigHub(player);
      const v=r.formValues;
      Config.set("flight.enabled",!!v[0]);
      Config.set("flight.tick_interval",Math.floor(v[1]));
      Config.set("flight.terrain_scan_interval",Math.floor(v[2]));
      Config.set("flight.ground_scan_radius",Math.floor(v[3]));
      Config.set("flight.hover_period_ticks",Math.floor(v[4]));
      Config.set("flight.hover_base_amp",Number(v[5]));
      Config.set("flight.hover_extra_amp",Number(v[6]));
      Config.set("flight.side_sway_amp",Number(v[7]));
      FormFlightConfigHub(player);
    }).catch(()=>FormFlightConfigHub(player));
}

function FormFlightAdvanced(player){
  new ModalFormData().title("§9Flight — Advanced (Movement)§r")
    .slider("Lift Near (solid under -15)",0,2,0.05,num("flight.lift_near",0.5))
    .slider("Lift Mid (solid under -28)",0,2,0.05,num("flight.lift_mid",0.3))
    .slider("Lift Far (solid under -35)",0,2,0.05,num("flight.lift_far",0.1))
    .slider("Drop Deep (no solid under -55)",-2,0,0.05,num("flight.drop_deep",-0.5))
    .slider("Drop Mid (no solid under -48)",-2,0,0.05,num("flight.drop_mid",-0.3))
    .slider("Drop Shallow (else)",-2,0,0.05,num("flight.drop_shallow",-0.1))
    .slider("Huge Variant Bias (extra lift)",-2,2,0.05,num("flight.huge_bias",0.25))
    .slider("Devour Variant Bias (extra lift)",-2,2,0.05,num("flight.devour_bias",0.25))
    .show(player).then(r=>{
      if(r.canceled)return FormFlightConfigHub(player);
      const v=r.formValues;
      Config.set("flight.lift_near",Number(v[0]));
      Config.set("flight.lift_mid",Number(v[1]));
      Config.set("flight.lift_far",Number(v[2]));
      Config.set("flight.drop_deep",Number(v[3]));
      Config.set("flight.drop_mid",Number(v[4]));
      Config.set("flight.drop_shallow",Number(v[5]));
      Config.set("flight.huge_bias",Number(v[6]));
      Config.set("flight.devour_bias",Number(v[7]));
      FormFlightConfigHub(player);
    }).catch(()=>FormFlightConfigHub(player));
}

function FormFlightAI(player){
  const aiEnabled=Config.get("flight.ai.enabled",true)!==false;

  new ModalFormData().title("§9Flight — AI Biases§r")
    .toggle("Enable AI-based altitude bias",aiEnabled)
    .slider("Aggressive Bias (add to Y delta)",-2,2,0.05,num("flight.ai.aggressive_bias",-0.1))
    .slider("Defensive Bias (add to Y delta)",-2,2,0.05,num("flight.ai.defensive_bias",0.08))
    .slider("Siege Bias (add to Y delta)",-2,2,0.05,num("flight.ai.siege_bias",0.04))
    .show(player).then(r=>{
      if(r.canceled)return FormFlightConfigHub(player);
      const v=r.formValues;
      Config.set("flight.ai.enabled",!!v[0]);
      Config.set("flight.ai.aggressive_bias",Number(v[1]));
      Config.set("flight.ai.defensive_bias",Number(v[2]));
      Config.set("flight.ai.siege_bias",Number(v[3]));
      FormFlightConfigHub(player);
    }).catch(()=>FormFlightConfigHub(player));
}

