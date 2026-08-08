import { world, Player } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData } from "@minecraft/server-ui";
import { Config } from "../customComponents/config.js";

// -------------------- OPEN BOOK --------------------
world.afterEvents.itemUse.subscribe((ev) => {
  const p = ev.source, it = ev.itemStack;
  if (!(p instanceof Player) || !it) return;
  if (it.typeId === "decayed:unused_guidebook") {
    Config.ensureOwner(p); // <-- owner = the first player to open the book
    FormMain(p);
  }
});


// -------------------- UI HELPERS --------------------
const icon=(p)=>p,backHint=()=>"§8(Back returns to the previous page.)§r";
const boolMark=(c)=>c?"§aCUSTOM§r":"§fdefault§r";
const num=(k,d)=>{const v=Config.get(k,d),n=typeof v==="number"?v:Number(v);return Number.isFinite(n)?n:d;};
const int=(k,d)=>Math.floor(num(k,d));
const has=(k)=>Config.has?.(k)===true;

// Notify player that config was saved (actionbar)
function notifyPlayerSaved(player, text = "Config saved"){
  try{
    player.runCommand(`titleraw @s actionbar {"rawtext":[{"text":"§a${text}§r"}]}`);
  }catch{}
}



// -------------------- MAIN --------------------
function FormMain(player){
  const form=new ActionFormData().title("§6Decayed Reality V2§r\n§fGuide Book§r").body(
    "§fWelcome!§r\nThis book explains Decayed Reality systems and lets you tune gameplay settings.\n\n"+
    "§8Tip: Config values are overrides. If you never change something, code defaults are used.§r\n\n"+backHint()
  ).button("§fInfo / Lore§r",icon("textures/guide/info_lore"))
   .button("§fGameplay Basics§r",icon("textures/guide/gameplay"))
   .button("§eConfig / Tuning§r",icon("textures/guide/settings"))
   .button("§fCredits§r",icon("textures/guide/credits"));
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
  const form=new ActionFormData().title("§6Decayed Reality V2§r\n§fInfo§r").body(
    "§fDecayed Reality§r is a Minecraft Story Mode AU add-on by the Decayed Team, part of §eBroken Secrets\n\n"+
    "Expect lore, secrets, structures, and (of course) the Wither Storm!\n\n"+backHint()
  ).button("§fStructures§r",icon("textures/guide/decayed_structures"))
   .button("§fWither Storm§r",icon("textures/guide/decayed_ws"))
   .button("§fDecayed Team§r",icon("textures/guide/decayed_team"))
   .button("§fBack§r",icon("textures/guide/back"));
  form.show(player).then(r=>{
    if(r.canceled||r.selection===3)return FormMain(player);
    if(r.selection===0)return FormStructures(player);
    if(r.selection===1)return FormWS(player);
    if(r.selection===2)return FormCredits(player);
  }).catch(()=>{});
}

function FormGameplay(player){
  const form = new ActionFormData()
  .title("§6Gameplay Basics§r")
  .body(
    "§fThe Storm is an entity in constant evolution, actively adapting to your playstyle.§r\n" +
    "§7But how do you summon it?§r\n\n" +

    "§fIt resides in §6Endertown§f, a structure located at the very beginning of the world.§r\n" +
    "§7More precisely, at coordinates §eX: 0 §7and §eZ: 0§7.§r\n\n" +

    "§fAt first glance, Endertown is a peaceful village where calm reigns.§r\n" +
    "§cHowever, your purpose lies in its destruction.§r\n\n" +

    "§fAt the center of the village stands a §eyellow dome§f.§r\n" +
    "§fEnter it, descend into the basement, and activate the hidden lever.§r\n" +
    "§fThis reveals the §6Wither's Totem§f, the altar.§r\n" +
    "§fThere, you must place the §elast missing head§f to begin the ritual.§r\n\n" +

    "§fOnce summoned, you are given access to a §dpink elixir§f.§r\n" +
    "§fThis is an §eemergency item§f capable of defeating the Storm at any moment.§r\n" +
    "§fYou only need to aim it at the §6Command Block§f.§r\n\n" +

    "§cFailing to do so may allow the Storm to shield itself!§r\n" +
    "§fIf that happens, you will be forced to search far more dangerous methods.§r\n\n" +

    "§fThe §eFirst method§f involves explosives, but not just any kind.§r\n" +
    "§fYou must craft a §6Super TNT§f, empowered by relics of the §eOrder of the Stone§f.§r\n" +
    "§7A legendary group of heroes whose whereabouts are now unknown.§r\n\n" +

    "§fAfter crafting the Super TNT, it must be upgraded once more.§r\n" +
    "§fSurround it with gunpowder to create the §cFormidibomb§f.§r\n" +
    "§cThis Dynamite will place itself automatically due to its instability.§r\n" +
    "§cYou will have only §e10 seconds§c to escape the crafting site.§r\n\n" +

    "§4The resulting explosion is catastrophic.§r\n" +
    "§fPowerful enough to destroy the Storm itself.§r\n\n" +

    "§fAs a §esecond option§f, there are §5Endermen§f.§r\n" +
    "§fMysterious beings that originate from the End.§r\n" +
    "§fThey are capable of damaging the Storm's mass.§r\n" +
    "§fThis allows it to be worn down slowly over time.§r\n\n" +

    "§7Finding them, however, may not be as simple as it sounds.§r\n\n" +

    "§eClusters and Evolution§r\n" +
    "§fClusters are the Storm's fuel.§r\n" +
    "§fThey are blocks absorbed by the §6Command Block§f.§r\n" +
    "§fThis process strengthens the Storm and accelerates its evolution.§r\n\n" +

    "§cLeft unchecked, this growth becomes devastating in the long term.§r\n\n" +
    backHint()
  )
  .button("§fBack§r", icon("textures/guide/back"));

  form.show(player).then(r => {
    if(!r.canceled) FormMain(player);
  }).catch(()=>{});
}


function FormStructures(player){
  const form=new ActionFormData().title("§6Structures§r").body("§fTwo major structures:§r\n• EnderTown\n• SkyCity\n\n"+backHint())
    .button("§fEnderTown§r",icon("textures/guide/endertown"))
    .button("§fSkyCity§r",icon("textures/guide/skycity"))
    .button("§fBack§r",icon("textures/guide/back"));
  form.show(player).then(r=>{
    if(r.canceled||r.selection===2)return FormInfo(player);
    if(r.selection===0)return FormEndertown(player);
    if(r.selection===1)return FormSkyCity(player);
  }).catch(()=>{});
}

function FormEndertown(player){
  new MessageFormData()
    .title("§6EnderTown§r")
    .body(
      "§fEnderTown is a civil settlement where peace reigns.§r\n" +
      "§fShops, houses, hidden loot, and forgotten secrets lie within its streets.§r\n\n" +

      "§7At first glance, it appears calm and untouched.§r\n" +
      "§cBut beneath its silence, something waits.§r\n\n" +

      "§fLocated around §eX: 0 §fand §eZ: 0§f.§r"
    )
    .button1("§fClose§r")
    .button2("§fBack§r")
    .show(player)
    .then(r => {
      if(!r.canceled && r.selection === 1) FormStructures(player);
    })
    .catch(()=>{});
}

function FormSkyCity(player){
  new MessageFormData()
    .title("§6SkyCity§r")
    .body(
      "§fA paradise beyond the clouds.§r\n" +

      "§7Reaching it requires preparation and rare materials.§r\n\n" +

      "§fBuild a portal using §fQuartz§f and §6Gold§f.§r\n" +
      "§fIgnite it with an §dEnchanted Flint and Steel§f.§r\n" +
      "§7Crafted from §bDiamond Blocks§7 and §fFlint and Steel§7.§r\n\n" +

      "§8Coming in Version 3.§r"
    )
    .button1("§fClose§r")
    .button2("§fBack§r")
    .show(player)
    .then(r => {
      if(!r.canceled && r.selection === 1) FormStructures(player);
    })
    .catch(()=>{});
}

function FormWS(player){
  new MessageFormData()
    .title("§6Wither Storm§r")
    .body(
      "§fThe Wither Storm is the central threat of §6Decayed Reality§f.§r\n" +
      "§fIt is not a normal creature, but a force that reshapes the world.§r\n\n" +

      "§fIt begins as a §8Wither fused with a Command Block§f.§r\n" +
      "§fFrom there, it grows by consuming Blocks, Structures, and Mobs.§r\n\n" +

      "§cAs it evolves, it becomes more aggressive and destructive.§r\n" +
      "§fTentacles emerge, and powerful §eTractor Beams§f§r\n" +
      "§fThese beams are capable of abducting mobs and players.§r\n\n" +

      "§7Ignoring it only hastens the world's decay.§r"
    )
    .button1("§fClose§r")
    .button2("§fBack§r")
    .show(player)
    .then(r => {
      if(!r.canceled && r.selection === 1) FormInfo(player);
    })
    .catch(()=>{});
}

function FormCredits(player){
  new MessageFormData()
    .title("§6Decayed Team§r")
    .body(
      "§fWho is the Decayed Team?§r\n" +
      "§7We are a group of developers and friends dedicated to bringing\n" +
      "§7Minecraft Story Mode inspired content to Minecraft Bedrock!§r\n\n" +

      "§fOur projects primarily revolve around the §6Wither Storm§f,\n" +
      "§fwith multiple Add-Ons exploring its behavior, evolution, and impact.§r\n\n" +


      "§eDevelopment Team§r\n" +
      "§fCreator: §eTazo!§r\n" +
      "§fLead Developers: §eTazo! §fand §eArthurTheBg§r\n" +
      "§fMusic Remixing: §eKorkeus§f, §7formerly Amulet§r\n" +
      "§fCoders: §eArthurTheBg§f, §eTazo!§f, §eRefracted§f, §eMakerAdam§f, §ePersom§f, §eSpud!§r\n" +
      "§fModeling and Art: §eDoofus§f, §easdfg1114§f, §eMarioBigFan§f, §eTainted§f, §eSpud!§f, §ewitherstorm 0.0§f, §eTazo!§r\n" +
      "§fTexturing and Animation: §eArthurTheBg§f, §eNeonCactus§f, §ePandaboii§f, §eTainted§f, §eSpud§r\n\n" +

      "§7Former Previous Members§r\n" +
      "§7XDTS23, BibiBoy, FireSG, Shagster§r\n\n" +

      "§fWe have been developing since §e2022§f and we do not plan on stopping ;D§r\n\n" +

      "§dJoin our Discord§r\n" +
      "§fdiscord.gg/th5nJ2Q8Ve§r\n" +
      "§7News, community events, and development updates!§r\n\n" +

      "§8decayed-team.com§r"
    )
    .button1("§fClose§r")
    .button2("§fBack§r")
    .show(player)
    .then(r => {
      if(!r.canceled && r.selection === 1) FormMain(player);
    })
    .catch(()=>{});
}

// -------------------- CONFIG MAIN --------------------
function FormConfigMain(player){
  const form=new ActionFormData().title("§eConfig / Tuning§r").body(
    "These settings override script defaults.\nIf you reset, you go back to whatever the code's default currently is.\n\n"+backHint()
  )
  .button("§bBeam (Tractor Beam)§r",icon("textures/guide/beam"))
  .button("§dCluster Pull (Vortex)§r",icon("textures/guide/clusters"))
  .button("§cTentacles (Shockwaves)§r",icon("textures/guide/tentacles"))
  .button("§9Wither Storm Flight§r",icon("textures/guide/storm_flight"))
  .button("§cWither Storm Behavior§r",icon("textures/guide/storm_behavior"))
  .button("§dWither Storm Learning Ai§r", icon("textures/guide/storm_learning"))
  .button("§bMechanics§r", icon("textures/guide/mechanics"))
  .button("§fBack§r",icon("textures/guide/back"));
  form.show(player).then(r=>{
    if(r.canceled) return;
    if(r.selection===0)return FormBeamConfigHub(player);
    if(r.selection===1)return FormClusterPullHub(player);
    if(r.selection===2)return FormTentacleConfigHub(player);
    if(r.selection===3)return FormFlightConfigHub(player);
    if(r.selection===4)return FormWSBehaviorHub(player);
    if(r.selection===5)return FormStormLearningAIHub(player);
    if(r.selection===6)return FormMechanicsHub(player);
    if(r.selection===7)return FormMain(player);
  }).catch(()=>{});
}


function FormMechanicsHub(player){
  const form=new ActionFormData().title("§bMechanics§r").body(
    "Gameplay mechanics that are not part of the Wither Storm brain itself.\n\n"+backHint()
  )
  .button("§6Formidibomb§r", icon("textures/guide/formidibomb"))
  .button("§aWorld Tweaks§r", icon("textures/guide/world_tweaks"))
  .button("§fBack§r",icon("textures/guide/back"));

  form.show(player).then(r=>{
    if(r.canceled||r.selection===2) return FormConfigMain(player);
    if(r.selection===0) return FormFormidibombHub(player);
    if(r.selection===1) return FormWorldTweaksHub(player);
  }).catch(()=>{});
}


// ===================== World Tweaks (new section) =====================
// Paste this anywhere below Mechanics hub (for example, right after Formidibomb section).

function worldTweaksSummaryLines(){
  const mark=(k)=>boolMark(has(k)), onOff=(x)=>x?"§aON§r":"§cOFF§r";
  const en=Config.get("worldtweaks.enabled",true)!==false;
  const cacheT=num("worldtweaks.cache_refresh",20);

  const cbEn=Config.get("worldtweaks.command_block_visuals.enabled",true)!==false;
  const cbT=num("worldtweaks.command_block_visuals.interval",10);

  const btEn=Config.get("worldtweaks.build_target.enabled",true)!==false;
  const btT=num("worldtweaks.build_target.interval",10);
  const btSpawn=num("worldtweaks.build_target.spawn_interval",10);

  const pbEn=Config.get("worldtweaks.powered_beacon.enabled",true)!==false;
  const pbT=num("worldtweaks.powered_beacon.interval",20);

  const fdEn=Config.get("worldtweaks.flesh_deposit_impulse.enabled",true)!==false;
  const fdLat=num("worldtweaks.flesh_deposit_impulse.lateral",1.7);
  const fdUp=num("worldtweaks.flesh_deposit_impulse.upward",0.6);

  const psbEn=Config.get("worldtweaks.piston_stone_breaker.enabled",true)!==false;
  const psbT=num("worldtweaks.piston_stone_breaker.interval",10);
  const psbR=num("worldtweaks.piston_stone_breaker.radius",4);
  const psbY=num("worldtweaks.piston_stone_breaker.y_range",2);

  const jbEn=Config.get("worldtweaks.jukebox_replace.enabled",true)!==false;
  const jbT=num("worldtweaks.jukebox_replace.interval",20);

  return [
    `§fEnabled§r: ${onOff(en)}  ${mark("worldtweaks.enabled")}`,
    `§fCache refresh§r: ${cacheT}t  ${mark("worldtweaks.cache_refresh")}`,
    "",
    `§eCommand Block Visuals Cleanup§r: ${onOff(cbEn)}  ${mark("worldtweaks.command_block_visuals.enabled")}`,
    `  interval=${cbT}t  ${mark("worldtweaks.command_block_visuals.interval")}`,
    "",
    `§eBuild Target + Build Spawns§r: ${onOff(btEn)}  ${mark("worldtweaks.build_target.enabled")}`,
    `  interval=${btT}t  ${mark("worldtweaks.build_target.interval")}`,
    `  spawn_interval=${btSpawn}t  ${mark("worldtweaks.build_target.spawn_interval")}`,
    "",
    `§ePowered Beacon Spawn§r: ${onOff(pbEn)}  ${mark("worldtweaks.powered_beacon.enabled")}`,
    `  interval=${pbT}t  ${mark("worldtweaks.powered_beacon.interval")}`,
    "",
    `§eFlesh Deposit Impulse§r: ${onOff(fdEn)}  ${mark("worldtweaks.flesh_deposit_impulse.enabled")}`,
    `  lateral=${fdLat}  ${mark("worldtweaks.flesh_deposit_impulse.lateral")}`,
    `  upward=${fdUp}  ${mark("worldtweaks.flesh_deposit_impulse.upward")}`,
    "",
    `§ePiston Stone Breaker§r: ${onOff(psbEn)}  ${mark("worldtweaks.piston_stone_breaker.enabled")}`,
    `  interval=${psbT}t  ${mark("worldtweaks.piston_stone_breaker.interval")}`,
    `  radius=${psbR}  ${mark("worldtweaks.piston_stone_breaker.radius")}`,
    `  y_range=±${psbY}  ${mark("worldtweaks.piston_stone_breaker.y_range")}`,
    "",
    `§eJukebox Replace§r: ${onOff(jbEn)}  ${mark("worldtweaks.jukebox_replace.enabled")}`,
    `  interval=${jbT}t  ${mark("worldtweaks.jukebox_replace.interval")}`,
  ].join("\n");
}

function FormWorldTweaksHub(player){
  const form=new ActionFormData().title("§aWorld Tweaks§r").body(
    "World-side utilities & QoL mechanics.\n\n"+
    "§fCurrent values§r\n"+worldTweaksSummaryLines()+"\n\n"+backHint()
  )
  .button("§aEdit§r", icon("textures/guide/edit"))
  .button("§cReset (World Tweaks)§r", icon("textures/guide/reset"))
  .button("§fBack§r", icon("textures/guide/back"));

  form.show(player).then(r=>{
    if(r.canceled||r.selection===2) return FormMechanicsHub(player);
    if(r.selection===0) return FormWorldTweaksEdit(player);
    if(r.selection===1){
      Config.resetPrefix("worldtweaks.");
      return FormWorldTweaksHub(player);
    }
  }).catch(()=>{});
}

function FormWorldTweaksEdit(player){
  new ModalFormData()
    .title("§aWorld Tweaks — Settings§r")
    .toggle("Enabled (master switch)", { defaultValue: Config.get("worldtweaks.enabled",true)!==false })
    .slider("Cache refresh interval (ticks)", 5, 200, { valueStep: 1, defaultValue: num("worldtweaks.cache_refresh",20) })

    .toggle("Command Block Visuals cleanup", { defaultValue: Config.get("worldtweaks.command_block_visuals.enabled",true)!==false })
    .slider("...interval (ticks)", 1, 200, { valueStep: 1, defaultValue: num("worldtweaks.command_block_visuals.interval",10) })

    .toggle("Build Target + Build Spawns", { defaultValue: Config.get("worldtweaks.build_target.enabled",true)!==false })
    .slider("...logic interval (ticks)", 1, 200, { valueStep: 1, defaultValue: num("worldtweaks.build_target.interval",10) })
    .slider("...spawn interval cap (ticks)", 1, 200, { valueStep: 1, defaultValue: num("worldtweaks.build_target.spawn_interval",10) })

    .toggle("Powered Beacon spawn", { defaultValue: Config.get("worldtweaks.powered_beacon.enabled",true)!==false })
    .slider("...interval (ticks)", 5, 200, { valueStep: 1, defaultValue: num("worldtweaks.powered_beacon.interval",20) })

    .toggle("Flesh deposit impulse", { defaultValue: Config.get("worldtweaks.flesh_deposit_impulse.enabled",true)!==false })
    .slider("...lateral strength", 0, 5, { valueStep: 0.1, defaultValue: num("worldtweaks.flesh_deposit_impulse.lateral",1.7) })
    .slider("...upward strength", 0, 5, { valueStep: 0.1, defaultValue: num("worldtweaks.flesh_deposit_impulse.upward",0.6) })

    .toggle("Piston stone breaker", { defaultValue: Config.get("worldtweaks.piston_stone_breaker.enabled",true)!==false })
    .slider("...interval (ticks)", 1, 200, { valueStep: 1, defaultValue: num("worldtweaks.piston_stone_breaker.interval",10) })
    .slider("...radius", 1, 16, { valueStep: 1, defaultValue: num("worldtweaks.piston_stone_breaker.radius",4) })
    .slider("...Y range (±)", 0, 16, { valueStep: 1, defaultValue: num("worldtweaks.piston_stone_breaker.y_range",2) })

    .toggle("Replace minecraft:jukebox item", { defaultValue: Config.get("worldtweaks.jukebox_replace.enabled",true)!==false })
    .slider("...interval (ticks)", 5, 200, { valueStep: 1, defaultValue: num("worldtweaks.jukebox_replace.interval",20) })

    .show(player).then(r=>{
      if(r.canceled) return FormWorldTweaksHub(player);
      const v=r.formValues;

      // NOTE: The order here MUST match the form fields above.
      Config.set("worldtweaks.enabled", !!v[0]);
      Config.set("worldtweaks.cache_refresh", Math.max(5,Math.floor(v[1])));

      Config.set("worldtweaks.command_block_visuals.enabled", !!v[2]);
      Config.set("worldtweaks.command_block_visuals.interval", Math.max(1,Math.floor(v[3])));

      Config.set("worldtweaks.build_target.enabled", !!v[4]);
      Config.set("worldtweaks.build_target.interval", Math.max(1,Math.floor(v[5])));
      Config.set("worldtweaks.build_target.spawn_interval", Math.max(1,Math.floor(v[6])));

      Config.set("worldtweaks.powered_beacon.enabled", !!v[7]);
      Config.set("worldtweaks.powered_beacon.interval", Math.max(5,Math.floor(v[8])));

      Config.set("worldtweaks.flesh_deposit_impulse.enabled", !!v[9]);
      Config.set("worldtweaks.flesh_deposit_impulse.lateral", Number(v[10])||1.7);
      Config.set("worldtweaks.flesh_deposit_impulse.upward", Number(v[11])||0.6);

      Config.set("worldtweaks.piston_stone_breaker.enabled", !!v[12]);
      Config.set("worldtweaks.piston_stone_breaker.interval", Math.max(1,Math.floor(v[13])));
      Config.set("worldtweaks.piston_stone_breaker.radius", Math.max(1,Math.floor(v[14])));
      Config.set("worldtweaks.piston_stone_breaker.y_range", Math.max(0,Math.floor(v[15])));

      Config.set("worldtweaks.jukebox_replace.enabled", !!v[16]);
      Config.set("worldtweaks.jukebox_replace.interval", Math.max(5,Math.floor(v[17])));

      return FormWorldTweaksHub(player);
    }).catch(()=>{});
}

function formidibombSummaryLines(){
  const mark=(k)=>boolMark(has(k)),onOff=(b)=>b?"§aON§r":"§cOFF§r";
  const interval=int("formidibomb.check_interval",20);
  const radius=int("formidibomb.crafting_table_radius",6);
  const yr=int("formidibomb.crafting_table_y_range",4);
  const req=Config.get("formidibomb.survival.require_table",false)===true;
  const rm=Config.get("formidibomb.survival.remove_table",true)!==false;
  const boom=Config.get("formidibomb.non_survival.spawn_explosion_on_break",true)!==false;
  const dmg=int("formidibomb.non_survival.durability_per_check",1);
  return[
    `§fCheck Interval§r: ${interval}t  ${mark("formidibomb.check_interval")}`,
    `§fFind Crafting Table Radius§r: ${radius}  ${mark("formidibomb.crafting_table_radius")}`,
    `§fFind Crafting Table Y Range§r: ±${yr}  ${mark("formidibomb.crafting_table_y_range")}`,
    "",
    `§eSurvival§r  require_table=${onOff(req)}  ${mark("formidibomb.survival.require_table")}`,
    `§eSurvival§r  remove_table=${onOff(rm)}  ${mark("formidibomb.survival.remove_table")}`,
    "",
    `§bNon-Survival§r  explosion_on_break=${onOff(boom)}  ${mark("formidibomb.non_survival.spawn_explosion_on_break")}`,
    `§bNon-Survival§r  durability_per_check=${dmg}  ${mark("formidibomb.non_survival.durability_per_check")}`
  ].join("\n");
}

function FormFormidibombHub(player){
  const form=new ActionFormData().title("§6Formidibomb§r").body(
    "§fWhat it does§r\n"+
    "• In Survival: primes a bomb near a crafting table (or at player, depending on config).\n"+
    "• In non-survival: the item takes durability damage and can trigger an explosion entity on break.\n\n"+
    "§fCurrent values§r\n"+formidibombSummaryLines()+"\n\n"+backHint()
  )
  .button("§fEdit§r", icon("textures/guide/edit"))
  .button("§cReset Formidibomb Overrides§r", icon("textures/guide/reset"))
  .button("§fBack§r", icon("textures/guide/back"));

  form.show(player).then(r=>{
    if(r.canceled||r.selection===2) return FormMechanicsHub(player);
    if(r.selection===0) return FormFormidibombEdit(player);
    if(r.selection===1){ Config.resetPrefix("formidibomb."); return FormFormidibombHub(player); }
  }).catch(()=>{});
}

function FormFormidibombEdit(player){
  // Sliders are clamped in the script; these are just UI ranges.
  new ModalFormData().title("§6Formidibomb — Config§r")
    .slider("Check interval (ticks)", 1, 200, { valueStep: 1, defaultValue: num("formidibomb.check_interval",20) })
    .slider("Crafting table search radius", 1, 16, { valueStep: 1, defaultValue: num("formidibomb.crafting_table_radius",6) })
    .slider("Crafting table Y range (±)", 0, 16, { valueStep: 1, defaultValue: num("formidibomb.crafting_table_y_range",4) })
    .toggle("Survival: require crafting table", { defaultValue: Config.get("formidibomb.survival.require_table",false)===true })
    .toggle("Survival: remove crafting table when used", { defaultValue: Config.get("formidibomb.survival.remove_table",true)!==false })
    .toggle("Non-survival: spawn explosion entity on break", { defaultValue: Config.get("formidibomb.non_survival.spawn_explosion_on_break",true)!==false })
    .slider("Non-survival: durability damage per check", 0, 10, { valueStep: 1, defaultValue: num("formidibomb.non_survival.durability_per_check",1) })
    .show(player).then(r=>{
      if(r.canceled) return FormFormidibombHub(player);
      const v=r.formValues;
      Config.set("formidibomb.check_interval",Math.max(1,Math.floor(v[0])));
      Config.set("formidibomb.crafting_table_radius",Math.max(1,Math.floor(v[1])));
      Config.set("formidibomb.crafting_table_y_range",Math.max(0,Math.floor(v[2])));
      Config.set("formidibomb.survival.require_table",!!v[3]);
      Config.set("formidibomb.survival.remove_table",!!v[4]);
      Config.set("formidibomb.non_survival.spawn_explosion_on_break",!!v[5]);
      Config.set("formidibomb.non_survival.durability_per_check",Math.max(0,Math.floor(v[6])));
      notifyPlayerSaved(player, "Formidibomb config saved");
      FormFormidibombHub(player);
    }).catch(()=>FormFormidibombHub(player));
}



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
    `§f(AI) Aggressive Pull§r: ${read("beam.pull_aggressive",DEF.pullAgg)}  ${mark("beam.pull_aggressive")}`,
    `§f(AI) Defensive Repulse§r: ${read("beam.pull_defensive",DEF.pullDef)}  ${mark("beam.pull_defensive")}`,
    `§f(AI) Siege Pull§r: ${read("beam.pull_siege",DEF.pullSiege)}  ${mark("beam.pull_siege")}`,
    `§f(AI) Siege Destroy Radius§r: ${read("beam.siege_radius",DEF.siegeRadius)}  ${mark("beam.siege_radius")}`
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
    `§fA center / radii§r: cR ${num("tentacles.a_center_radius",22)}  main ${num("tentacles.a_radius_main",26)}  bottom ${num("tentacles.a_radius_bottom",25)}`,
    `§fBelow bonus (A1/A2)§r: +${num("tentacles.a_below_bonus",14)}  ${mark("tentacles.a_below_bonus")}`,
    `§fB center / radius§r: cR ${num("tentacles.b_center_radius",28)}  r ${num("tentacles.b_radius",90)}`,
    `§fVertical gate§r: below ${num("tentacles.max_below",110)} / above ${num("tentacles.max_above",180)}`
  ].join("\n");
}

// -------------------- BEAM --------------------
function FormBeamConfigHub(player){
  const form=new ActionFormData().title("§bBeam (Tractor Beam)§r").body(
    "§fWhat it does§r\nPulls entities in a cone in front of the Storm Head / Commanded Wither.\nIt can also break blocks and convert them into floating chunks.\n\n"+
    "§fAI Modes§r\n• Aggressive: stronger pull\n• Defensive: repulsor (push away)\n• Siege: bigger destruction radius\n\n"+
    "§fCurrent values§r\n"+beamSummaryLines()+"\n\n"+backHint()
  ).button("§fEdit: Basic§r",icon("textures/guide/basic"))
   .button("§fEdit: Advanced (AI)§r",icon("textures/guide/advanced"))
   .button("§cReset Beam Overrides§r",icon("textures/guide/reset"))
   .button("§fBack§r",icon("textures/guide/back"));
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
    .slider("Max Beam Distance (blocks)", 10, 140, { valueStep: 1, defaultValue: num("beam.max_distance",DEF.maxDistance) })
    .slider("Tick Interval (lower=faster, heavier)", 1, 10, { valueStep: 1, defaultValue: num("beam.tick_interval",DEF.tickInterval) })
    .slider("Cone Angle (degrees)", 5, 45, { valueStep: 1, defaultValue: num("beam.cone_deg",DEF.coneDeg) })
    .slider("Break Block After (single) ticks", 2, 10, { valueStep: 1, defaultValue: num("beam.short_ticks",DEF.shortTicks) })
    .slider("Break Cluster After ticks", 3, 18, { valueStep: 1, defaultValue: num("beam.long_ticks",DEF.longTicks) })
    .slider("Base Destroy Radius", 0, 3, { valueStep: 1, defaultValue: num("beam.base_radius",DEF.baseRadius) })
    .slider("Activation Sound Radius", 5, 120, { valueStep: 1, defaultValue: num("beam.sound_radius",DEF.soundRadius) })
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
    .slider("Aggressive Pull Strength", 0.1, 1.5, { valueStep: 0.05, defaultValue: num("beam.pull_aggressive",DEF.pullAgg) })
    .slider("Defensive Repulse Strength (negative pushes away)", -1.5, -0.1, { valueStep: 0.05, defaultValue: num("beam.pull_defensive",DEF.pullDef) })
    .slider("Siege Pull Strength", 0.1, 1.2, { valueStep: 0.05, defaultValue: num("beam.pull_siege",DEF.pullSiege) })
    .slider("Siege Destroy Radius", 1, 4, { valueStep: 1, defaultValue: num("beam.siege_radius",DEF.siegeRadius) })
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
  ).button("§fEdit: Basic§r",icon("textures/guide/basic"))
   .button("§fEdit: Advanced§r",icon("textures/guide/advanced"))
   .button("§cReset ClusterPull Overrides§r",icon("textures/guide/reset"))
   .button("§fBack§r",icon("textures/guide/back"));
  form.show(player).then(r=>{
    if(r.canceled||r.selection===3)return FormConfigMain(player);
    if(r.selection===0)return FormClusterPullBasic(player);
    if(r.selection===1)return FormClusterPullAdvanced(player);
    if(r.selection===2){Config.resetPrefix("clusterPull.");return FormClusterPullHub(player);}
  }).catch(()=>{});
}

function FormClusterPullBasic(player){
  new ModalFormData().title("§dCluster Pull — Basic§r")
    .slider("Max pull distance", 16, 400, { valueStep: 1, defaultValue: num("clusterPull.max_distance",140) })
    .slider("Base pull", 0.05, 3.0, { valueStep: 0.05, defaultValue: num("clusterPull.base_pull",0.6) })
    .slider("Max pull clamp", 0.05, 4.0, { valueStep: 0.05, defaultValue: num("clusterPull.max_pull",0.8) })
    .slider("Beam pull (tag: beam)", 0.0, 4.0, { valueStep: 0.01, defaultValue: num("clusterPull.beam_pull",0.09) })
    .slider("Dragon mult (skin 1/3)", 0.1, 10.0, { valueStep: 0.1, defaultValue: num("clusterPull.dragon_mult",4.0) })
    .slider("Default mult", 0.1, 10.0, { valueStep: 0.1, defaultValue: num("clusterPull.default_mult",1.0) })
    .slider("Cache interval (ticks)", 1, 80, { valueStep: 1, defaultValue: num("clusterPull.cache_interval",8) })
    .slider("Main interval (ticks)", 1, 20, { valueStep: 1, defaultValue: num("clusterPull.main_interval",3) })
    .slider("Event horizon dist (remove)", 0.5, 10.0, { valueStep: 0.1, defaultValue: num("clusterPull.event_horizon",2.5) })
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
    .slider("Far radius (wide orbit)", 1, 60, { valueStep: 0.5, defaultValue: num("clusterPull.far_radius",5) })
    .slider("Inner radius", 0.5, 40, { valueStep: 0.5, defaultValue: num("clusterPull.inner_radius",2) })
    .slider("Collapse radius", 0.5, 40, { valueStep: 0.5, defaultValue: num("clusterPull.collapse_radius",3) })
    .slider("Collapse range", 1, 120, { valueStep: 1, defaultValue: num("clusterPull.collapse_range",10) })
    .slider("Vertical base", 0.0, 1.0, { valueStep: 0.01, defaultValue: num("clusterPull.vertical_base",0.05) })
    .slider("Vertical max UP", -2.0, 2.0, { valueStep: 0.01, defaultValue: num("clusterPull.vert_max_up",0.05) })
    .slider("Vertical max DOWN", -6.0, 1.0, { valueStep: 0.01, defaultValue: num("clusterPull.vert_max_down",-0.22) })
    .slider("Vertical smoothing", 0.0, 1.0, { valueStep: 0.01, defaultValue: num("clusterPull.vert_smooth",0.12) })
    .slider("Hyper start (boost begins)", 1.0, 40.0, { valueStep: 0.5, defaultValue: num("clusterPull.hyper_start",8) })
    .slider("Hyper orbit-kill (straight in)", 0.5, 30.0, { valueStep: 0.5, defaultValue: num("clusterPull.hyper_orbit_kill",5) })
    .slider("Hyper pull mult", 0.1, 10.0, { valueStep: 0.1, defaultValue: num("clusterPull.hyper_pull_mult",1.5) })
    .slider("Hyper vertical mult", 0.1, 10.0, { valueStep: 0.1, defaultValue: num("clusterPull.hyper_vert_mult",1.5) })
    .slider("Hyper extra pull mult (very close)", 0.1, 12.0, { valueStep: 0.1, defaultValue: num("clusterPull.hyper_extra_pull_mult",1.8) })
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
  ).button("§fEdit: Basic§r",icon("textures/guide/basic"))
   .button("§fEdit: Advanced (Areas)§r",icon("textures/guide/advanced"))
   .button("§cReset Tentacle Overrides§r",icon("textures/guide/reset"))
   .button("§fBack§r",icon("textures/guide/back"));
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
    .toggle("Enable tentacle attacks", { defaultValue: enabled })
    .slider("Check interval (ticks)", 1, 30, { valueStep: 1, defaultValue: num("tentacles.check_interval",6) })
    .slider("Reset-to-0 after (seconds)", 1, 12, { valueStep: 0.5, defaultValue: num("tentacles.reset_seconds",5) })
    .slider("A1/A2 cooldown (seconds)", 0.5, 12, { valueStep: 0.5, defaultValue: num("tentacles.cooldown_a12",4) })
    .slider("Global cooldown (seconds)", 1, 20, { valueStep: 0.5, defaultValue: num("tentacles.cooldown_global",6) })
    .slider("B1/B2 cooldown (seconds)", 5, 60, { valueStep: 1, defaultValue: num("tentacles.cooldown_b",15) })
    .slider("Max same-tentacle streak", 1, 6, { valueStep: 1, defaultValue: num("tentacles.max_repeat_streak",2) })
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
    .slider("A center radius (blocks)", 1, 80, { valueStep: 1, defaultValue: num("tentacles.a_center_radius",22) })
    .slider("A radius (main) blocks", 1, 120, { valueStep: 1, defaultValue: num("tentacles.a_radius_main",26) })
    .slider("A radius (bottom) blocks", 1, 120, { valueStep: 1, defaultValue: num("tentacles.a_radius_bottom",25) })
    .slider("Below bonus (A1/A2)", 0, 80, { valueStep: 1, defaultValue: num("tentacles.a_below_bonus",14) })
    .slider("B center radius (blocks)", 1, 120, { valueStep: 1, defaultValue: num("tentacles.b_center_radius",28) })
    .slider("B radius (blocks)", 5, 200, { valueStep: 1, defaultValue: num("tentacles.b_radius",90) })
    .slider("Max below (vertical gate)", 0, 256, { valueStep: 1, defaultValue: num("tentacles.max_below",110) })
    .slider("Max above (vertical gate)", 0, 256, { valueStep: 1, defaultValue: num("tentacles.max_above",180) })
    .slider("Anchor offset deg (model fix)", 0, 360, { valueStep: 45, defaultValue: num("tentacles.anchor_offset_deg",0) })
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
    `§fLift Near/Mid/Far§r: ${num("flight.lift_near",0.5).toFixed(2)} / ${num("flight.lift_mid",0.3).toFixed(2)} / ${num("flight.lift_far",0.1).toFixed(2)}`,
    `§fDrop Deep/Mid/Shallow§r: ${num("flight.drop_deep",-0.5).toFixed(2)} / ${num("flight.drop_mid",-0.3).toFixed(2)} / ${num("flight.drop_shallow",-0.1).toFixed(2)}`,
    `§fHuge Bias§r: ${num("flight.huge_bias",0.25).toFixed(2)}  ${mark("flight.huge_bias")}`,
    `§fDevour Bias§r: ${num("flight.devour_bias",0.25).toFixed(2)}  ${mark("flight.devour_bias")}`,
    "",
    `§fAI Biases Enabled§r: ${onOff(aiEnabled)}  ${mark("flight.ai.enabled")}`,
    `§fAI Aggressive Bias§r: ${num("flight.ai.aggressive_bias",-0.1).toFixed(2)}  ${mark("flight.ai.aggressive_bias")}`,
    `§fAI Defensive Bias§r: ${num("flight.ai.defensive_bias",0.08).toFixed(2)}  ${mark("flight.ai.defensive_bias")}`,
    `§fAI Siege Bias§r: ${num("flight.ai.siege_bias",0.04).toFixed(2)}  ${mark("flight.ai.siege_bias")}`,
  ].join("\n");
}

// -------------------- DYNAMIC FLIGHT (MENU) --------------------
function FormFlightConfigHub(player){
  const form=new ActionFormData().title("§9Movement / Flight§r").body(
    "§fWhat it does§r\n"+
    "Controls the Wither Storm's hovering/altitude adjustments and side sway.\n\n"+
    "§8Performance tip: higher tick intervals + scan intervals = less lag.§r\n\n"+
    "§fCurrent values§r\n"+flightSummaryLines()+"\n\n"+backHint()
  ).button("§fEdit: Basic§r",icon("textures/guide/basic"))
   .button("§fEdit: Advanced (Movement)§r",icon("textures/guide/advanced"))
   .button("§fEdit: AI Biases§r",icon("textures/guide/ai_biases"))
   .button("§cReset Flight Overrides§r",icon("textures/guide/reset"))
   .button("§fBack§r",icon("textures/guide/back"));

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
    .toggle("Enable dynamic flight", { defaultValue: enabled })
    .slider("Tick Interval (lower=faster, heavier)", 1, 40, { valueStep: 1, defaultValue: num("flight.tick_interval",2) })
    .slider("Terrain Scan Interval (ticks)", 1, 80, { valueStep: 1, defaultValue: num("flight.terrain_scan_interval",6) })
    .slider("Ground Scan Radius (blocks)", 1, 12, { valueStep: 1, defaultValue: num("flight.ground_scan_radius",8) })
    .slider("Hover Period (ticks)", 10, 800, { valueStep: 5, defaultValue: num("flight.hover_period_ticks",70) })
    .slider("Hover Base Amp", 0, 4, { valueStep: 0.05, defaultValue: num("flight.hover_base_amp",1.23) })
    .slider("Hover Extra Amp (bigger variants)", 0, 4, { valueStep: 0.05, defaultValue: num("flight.hover_extra_amp",0.52) })
    .slider("Side Sway Amp (devour variants)", 0, 10, { valueStep: 0.1, defaultValue: num("flight.side_sway_amp",2.0) })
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
    .slider("Lift Near (solid under -15)", 0, 2, { valueStep: 0.05, defaultValue: num("flight.lift_near",0.5) })
    .slider("Lift Mid (solid under -28)", 0, 2, { valueStep: 0.05, defaultValue: num("flight.lift_mid",0.3) })
    .slider("Lift Far (solid under -35)", 0, 2, { valueStep: 0.05, defaultValue: num("flight.lift_far",0.1) })
    .slider("Drop Deep (no solid under -55)", -2, 0, { valueStep: 0.05, defaultValue: num("flight.drop_deep",-0.5) })
    .slider("Drop Mid (no solid under -48)", -2, 0, { valueStep: 0.05, defaultValue: num("flight.drop_mid",-0.3) })
    .slider("Drop Shallow (else)", -2, 0, { valueStep: 0.05, defaultValue: num("flight.drop_shallow",-0.1) })
    .slider("Huge Variant Bias (extra lift)", -2, 2, { valueStep: 0.05, defaultValue: num("flight.huge_bias",0.25) })
    .slider("Devour Variant Bias (extra lift)", -2, 2, { valueStep: 0.05, defaultValue: num("flight.devour_bias",0.25) })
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
    .toggle("Enable AI-based altitude bias", { defaultValue: aiEnabled })
    .slider("Aggressive Bias (add to Y delta)", -2, 2, { valueStep: 0.05, defaultValue: num("flight.ai.aggressive_bias",-0.1) })
    .slider("Defensive Bias (add to Y delta)", -2, 2, { valueStep: 0.05, defaultValue: num("flight.ai.defensive_bias",0.08) })
    .slider("Siege Bias (add to Y delta)", -2, 2, { valueStep: 0.05, defaultValue: num("flight.ai.siege_bias",0.04) })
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

// -------------------- WITHER STORM BEHAVIOR SUMMARY --------------------
function wsBehaviorSummaryLines(){
  const mark=(k)=>boolMark(has(k)),onOff=(x)=>x?"§aON§r":"§cOFF§r";

  return [
    `§fEnabled§r: ${onOff(Config.get("stormBehavior.enabled",true)!==false)}  ${mark("stormBehavior.enabled")}`,
    "",
    `§bSide Orbit§r: ${onOff(Config.get("stormBehavior.side.enabled",true)!==false)}  ${mark("stormBehavior.side.enabled")}`,
    `§fSide Tick§r: ${int("stormBehavior.side.tick_interval",2)}  ${mark("stormBehavior.side.tick_interval")}`,
    `§fAmp X/Y/Z§r: ${num("stormBehavior.side.amp_x",10).toFixed(1)} / ${num("stormBehavior.side.amp_y",3.5).toFixed(1)} / ${num("stormBehavior.side.amp_z",10).toFixed(1)}`,
    "",
    `§dWave§r: ${onOff(Config.get("stormBehavior.wave.enabled",true)!==false)}  ${mark("stormBehavior.wave.enabled")}`,
    `§fStretch§r: ${int("stormBehavior.wave.stretch",6)}  ${mark("stormBehavior.wave.stretch")}`,
    `§fTimeScale§r: ${num("stormBehavior.wave.time_scale",0.5).toFixed(2)}  ${mark("stormBehavior.wave.time_scale")}`,
    `§fImmune (ticks)§r: ${int("stormBehavior.wave.immune_ticks",400)}  ${mark("stormBehavior.wave.immune_ticks")}`,
    `§fYaw Drift Scale§r: ${num("stormBehavior.wave.yaw_drift_scale",0.0002).toFixed(6)}  ${mark("stormBehavior.wave.yaw_drift_scale")}`,
    "",
    `§cPursue/Roam§r: ${onOff(Config.get("stormBehavior.pursue.enabled",true)!==false)}  ${mark("stormBehavior.pursue.enabled")}`,
    `§fTick§r: ${int("stormBehavior.pursue.tick_interval",2)}  ${mark("stormBehavior.pursue.tick_interval")}`,
    `§fStop/Max§r: ${num("stormBehavior.pursue.stop_distance",20).toFixed(1)} / ${num("stormBehavior.pursue.max_distance",90).toFixed(1)}`,
    `§fRoam Radius/Speed§r: ${num("stormBehavior.pursue.roam_radius",64).toFixed(1)} / ${num("stormBehavior.pursue.roam_speed",0.22).toFixed(2)}`,
    `§fMove/RotSpeed§r: ${num("stormBehavior.pursue.move_amount",0.36).toFixed(2)} / ${num("stormBehavior.pursue.rotation_speed",0.7).toFixed(2)}`,
    "",
    `§6Stalk/Drill§r: ${onOff(Config.get("stormBehavior.stalk.enabled",true)!==false)}  ${mark("stormBehavior.stalk.enabled")}`,
    `§fMax Check Dist§r: ${num("stormBehavior.stalk.max_check_distance",80).toFixed(0)}  ${mark("stormBehavior.stalk.max_check_distance")}`,
    `§fCooldown (ticks)§r: ${int("stormBehavior.stalk.cooldown_ticks",80)}  ${mark("stormBehavior.stalk.cooldown_ticks")}`,
    `§fExplosion Power§r: ${num("stormBehavior.stalk.explosion_power",4).toFixed(1)}  ${mark("stormBehavior.stalk.explosion_power")}`,
    "",
    `§fStormAI Hooks§r: ${onOff(Config.get("stormBehavior.ai.enabled",true)!==false)}  ${mark("stormBehavior.ai.enabled")}`,
    `§fBias Scale / Alertness Scale§r: ${num("stormBehavior.ai.rotation_bias_scale",1).toFixed(2)} / ${num("stormBehavior.ai.alertness_scale",0.5).toFixed(2)}`
  ].join("\n");
}

// -------------------- WITHER STORM BEHAVIOR MENUS --------------------
function FormWSBehaviorHub(player){
  const form=new ActionFormData().title("§cWither Storm Behavior§r").body(
    "Controls: severed side orbit, wave yaw drift, pursue/roam logic, stalking/drill taunts, and StormAI hooks.\n\n"+
    "§fCurrent values§r\n"+wsBehaviorSummaryLines()+"\n\n"+backHint()
  ).button("§fEdit: Global + Reset§r",icon("textures/guide/edit")) ///1
   .button("§bEdit: Side Orbit§r",icon("textures/guide/edit")) ///2
   .button("§dEdit: Wave§r",icon("textures/guide/edit")) ///3
   .button("§cEdit: Pursue / Roam§r",icon("textures/guide/edit")) //4
   .button("§6Edit: Stalk / Drill§r",icon("textures/guide/edit")) //5
   .button("§cEdit: Combat / Dash§r",icon("textures/guide/edit"))
   .button("§cEdit: Storm Destruction§r",icon("textures/guide/edit"))
   .button("§fEdit: StormAI Hooks§r",icon("textures/guide/edit"))
   .button("§fBack§r",icon("textures/guide/back"));

  form.show(player).then(r=>{
    if(r.canceled||r.selection===7)return FormConfigMain(player);
    if(r.selection===0)return FormWSBehaviorGlobal(player);
    if(r.selection===1)return FormWSBehaviorSide(player);
    if(r.selection===2)return FormWSBehaviorWave(player);
    if(r.selection===3)return FormWSBehaviorPursue(player);
    if(r.selection===4)return FormWSBehaviorStalk(player);
    if(r.selection===5)return FormWSCombatHub(player);
    if(r.selection===6)return FormStormDestructionHub(player);
    if(r.selection===7)return FormWSBehaviorAI(player);
  }).catch(()=>{});
}

function FormWSBehaviorGlobal(player){
  new ModalFormData().title("§cWither Storm Behavior — Global§r")
    .toggle("Enable behavior system", { defaultValue: Config.get("stormBehavior.enabled",true)!==false })
    .toggle("Enable Side Orbit", { defaultValue: Config.get("stormBehavior.side.enabled",true)!==false })
    .toggle("Enable Wave", { defaultValue: Config.get("stormBehavior.wave.enabled",true)!==false })
    .toggle("Enable Pursue/Roam", { defaultValue: Config.get("stormBehavior.pursue.enabled",true)!==false })
    .toggle("Enable Stalk/Drill", { defaultValue: Config.get("stormBehavior.stalk.enabled",true)!==false })
    .toggle("Enable StormAI Hooks", { defaultValue: Config.get("stormBehavior.ai.enabled",true)!==false })
    .toggle("RESET ALL stormBehavior.* OVERRIDES (turn ON to reset)", { defaultValue: false })
    .show(player).then(r=>{
      if(r.canceled)return FormWSBehaviorHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.enabled",!!v[0]);
      Config.set("stormBehavior.side.enabled",!!v[1]);
      Config.set("stormBehavior.wave.enabled",!!v[2]);
      Config.set("stormBehavior.pursue.enabled",!!v[3]);
      Config.set("stormBehavior.stalk.enabled",!!v[4]);
      Config.set("stormBehavior.ai.enabled",!!v[5]);
      if(v[6]) Config.resetPrefix("stormBehavior.");
      FormWSBehaviorHub(player);
    }).catch(()=>FormWSBehaviorHub(player));
}

function FormWSBehaviorSide(player){
  new ModalFormData().title("§bSide Orbit (s_l / s_r)§r")
    .slider("Tick Interval", 1, 80, { valueStep: 1, defaultValue: num("stormBehavior.side.tick_interval",2) })
    .slider("Amp X", 0, 40, { valueStep: 0.5, defaultValue: num("stormBehavior.side.amp_x",10) })
    .slider("Amp Y", 0, 20, { valueStep: 0.5, defaultValue: num("stormBehavior.side.amp_y",3.5) })
    .slider("Amp Z", 0, 40, { valueStep: 0.5, defaultValue: num("stormBehavior.side.amp_z",10) })
    .slider("FX Base", 0.001, 0.03, { valueStep: 0.001, defaultValue: num("stormBehavior.side.fx_base",0.006) })
    .slider("FX Range", 0.0, 0.03, { valueStep: 0.001, defaultValue: num("stormBehavior.side.fx_range",0.006) })
    .slider("FY Base", 0.001, 0.03, { valueStep: 0.001, defaultValue: num("stormBehavior.side.fy_base",0.004) })
    .slider("FY Range", 0.0, 0.03, { valueStep: 0.001, defaultValue: num("stormBehavior.side.fy_range",0.004) })
    .slider("FZ Base", 0.001, 0.03, { valueStep: 0.001, defaultValue: num("stormBehavior.side.fz_base",0.006) })
    .slider("FZ Range", 0.0, 0.03, { valueStep: 0.001, defaultValue: num("stormBehavior.side.fz_range",0.006) })
    .show(player).then(r=>{
      if(r.canceled)return FormWSBehaviorHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.side.tick_interval",Math.floor(v[0]));
      Config.set("stormBehavior.side.amp_x",Number(v[1]));
      Config.set("stormBehavior.side.amp_y",Number(v[2]));
      Config.set("stormBehavior.side.amp_z",Number(v[3]));
      Config.set("stormBehavior.side.fx_base",Number(v[4]));
      Config.set("stormBehavior.side.fx_range",Number(v[5]));
      Config.set("stormBehavior.side.fy_base",Number(v[6]));
      Config.set("stormBehavior.side.fy_range",Number(v[7]));
      Config.set("stormBehavior.side.fz_base",Number(v[8]));
      Config.set("stormBehavior.side.fz_range",Number(v[9]));
      FormWSBehaviorHub(player);
    }).catch(()=>FormWSBehaviorHub(player));
}

function FormWSBehaviorWave(player){
  new ModalFormData().title("§dWave§r")
    .slider("Stretch", 1, 40, { valueStep: 1, defaultValue: num("stormBehavior.wave.stretch",6) })
    .slider("Time Scale", 0.05, 2.0, { valueStep: 0.05, defaultValue: num("stormBehavior.wave.time_scale",0.5) })
    .slider("Immune Seconds (after spawn)", 0, 120, { valueStep: 1, defaultValue: int("stormBehavior.wave.immune_ticks",400)/20 })
    .slider("Yaw Drift Scale", 0.0, 0.002, { valueStep: 0.00005, defaultValue: num("stormBehavior.wave.yaw_drift_scale",0.0002) })
    .show(player).then(r=>{
      if(r.canceled)return FormWSBehaviorHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.wave.stretch",Math.floor(v[0]));
      Config.set("stormBehavior.wave.time_scale",Number(v[1]));
      Config.set("stormBehavior.wave.immune_ticks",Math.floor(v[2])*20);
      Config.set("stormBehavior.wave.yaw_drift_scale",Number(v[3]));
      FormWSBehaviorHub(player);
    }).catch(()=>FormWSBehaviorHub(player));
}

function FormWSBehaviorPursue(player){
  new ModalFormData().title("§cPursue / Roam§r")
    .slider("Tick Interval", 1, 80, { valueStep: 1, defaultValue: num("stormBehavior.pursue.tick_interval",2) })
    .slider("Target Cache (ticks)", 1, 200, { valueStep: 1, defaultValue: num("stormBehavior.pursue.target_cache_ticks",20) })
    .slider("Stop Distance (XZ)", 0, 140, { valueStep: 1, defaultValue: num("stormBehavior.pursue.stop_distance",20) })
    .slider("Max Distance", 10, 220, { valueStep: 1, defaultValue: num("stormBehavior.pursue.max_distance",90) })
    .slider("Move Amount", 0.0, 2.0, { valueStep: 0.01, defaultValue: num("stormBehavior.pursue.move_amount",0.36) })
    .slider("Rotation Speed (deg/step)", 0.0, 10.0, { valueStep: 0.1, defaultValue: num("stormBehavior.pursue.rotation_speed",0.7) })
    .slider("Roam Radius", 0, 160, { valueStep: 1, defaultValue: num("stormBehavior.pursue.roam_radius",64) })
    .slider("Roam Speed", 0.0, 2.0, { valueStep: 0.01, defaultValue: num("stormBehavior.pursue.roam_speed",0.22) })
    .slider("Roam Radial Corr", 0.0, 0.2, { valueStep: 0.005, defaultValue: num("stormBehavior.pursue.roam_radial_corr",0.03) })
    .slider("Rage Stop Distance", 0, 400, { valueStep: 1, defaultValue: num("stormBehavior.pursue.rage_stop_distance",100) })
    .slider("Force Chase Distance", 0, 400, { valueStep: 1, defaultValue: num("stormBehavior.pursue.force_chase_distance",120) })
    .show(player).then(r=>{
      if(r.canceled)return FormWSBehaviorHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.pursue.tick_interval",Math.floor(v[0]));
      Config.set("stormBehavior.pursue.target_cache_ticks",Math.floor(v[1]));
      Config.set("stormBehavior.pursue.stop_distance",Number(v[2]));
      Config.set("stormBehavior.pursue.max_distance",Number(v[3]));
      Config.set("stormBehavior.pursue.move_amount",Number(v[4]));
      Config.set("stormBehavior.pursue.rotation_speed",Number(v[5]));
      Config.set("stormBehavior.pursue.roam_radius",Number(v[6]));
      Config.set("stormBehavior.pursue.roam_speed",Number(v[7]));
      Config.set("stormBehavior.pursue.roam_radial_corr",Number(v[8]));
      Config.set("stormBehavior.pursue.rage_stop_distance",Number(v[9]));
      Config.set("stormBehavior.pursue.force_chase_distance",Number(v[10]));
      FormWSBehaviorHub(player);
    }).catch(()=>FormWSBehaviorHub(player));
}

function FormWSBehaviorStalk(player){
  new ModalFormData().title("§6Stalk / Drill§r")
    .toggle("Enable stalking + drilling explosions", { defaultValue: Config.get("stormBehavior.stalk.enabled",true)!==false })
    .slider("Max Check Distance", 10, 160, { valueStep: 1, defaultValue: num("stormBehavior.stalk.max_check_distance",80) })
    .slider("Message Distance", 0, 160, { valueStep: 1, defaultValue: num("stormBehavior.stalk.message_distance",60) })
    .slider("Cooldown (ticks)", 0, 400, { valueStep: 1, defaultValue: num("stormBehavior.stalk.cooldown_ticks",80) })
    .slider("Explosion Power", 0, 10, { valueStep: 0.5, defaultValue: num("stormBehavior.stalk.explosion_power",4) })
    .toggle("Break blocks", { defaultValue: Config.get("stormBehavior.stalk.breaks_blocks",true)!==false })
    .toggle("Hold position while drilling", { defaultValue: Config.get("stormBehavior.stalk.hold_while_drilling",true)!==false })
    .slider("Stalk Turn Speed", 0.05, 2.0, { valueStep: 0.05, defaultValue: num("stormBehavior.stalk.turn_speed",0.15) })
    .show(player).then(r=>{
      if(r.canceled)return FormWSBehaviorHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.stalk.enabled",!!v[0]);
      Config.set("stormBehavior.stalk.max_check_distance",Number(v[1]));
      Config.set("stormBehavior.stalk.message_distance",Number(v[2]));
      Config.set("stormBehavior.stalk.cooldown_ticks",Math.floor(v[3]));
      Config.set("stormBehavior.stalk.explosion_power",Number(v[4]));
      Config.set("stormBehavior.stalk.breaks_blocks",!!v[5]);
      Config.set("stormBehavior.stalk.hold_while_drilling",!!v[6]);
      Config.set("stormBehavior.stalk.turn_speed",Number(v[7]));
      FormWSBehaviorHub(player);
    }).catch(()=>FormWSBehaviorHub(player));
}

function FormWSBehaviorAI(player){
  new ModalFormData().title("§fStormAI Hooks§r")
    .toggle("Use StormAI.rotationBias + alertness", { defaultValue: Config.get("stormBehavior.ai.enabled",true)!==false })
    .slider("Rotation Bias Scale", 0, 4, { valueStep: 0.05, defaultValue: num("stormBehavior.ai.rotation_bias_scale",1) })
    .slider("Alertness Scale", 0, 4, { valueStep: 0.05, defaultValue: num("stormBehavior.ai.alertness_scale",0.5) })
    .show(player).then(r=>{
      if(r.canceled)return FormWSBehaviorHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.ai.enabled",!!v[0]);
      Config.set("stormBehavior.ai.rotation_bias_scale",Number(v[1]));
      Config.set("stormBehavior.ai.alertness_scale",Number(v[2]));
      FormWSBehaviorHub(player);
    }).catch(()=>FormWSBehaviorHub(player));
}

// -------------------- WITHER STORM COMBAT --------------------
function wsCombatSummaryLines(){
  const mark=(k)=>boolMark(has(k)),onOff=(x)=>x?"§aON§r":"§cOFF§r";
  return [
    `§fEnabled§r: ${onOff(Config.get("stormBehavior.combat.enabled",true)!==false)}  ${mark("stormBehavior.combat.enabled")}`,
    "",
    `§cDash§r: ${onOff(Config.get("stormBehavior.combat.dash.enabled",true)!==false)}  ${mark("stormBehavior.combat.dash.enabled")}`,
    `§7Tick§r: ${int("stormBehavior.combat.dash.tick_interval",4)}  ${mark("stormBehavior.combat.dash.tick_interval")}`,
    `§7Delay Min/Max§r: ${int("stormBehavior.combat.dash.delay_min",20)} / ${int("stormBehavior.combat.dash.delay_max",70)}`,
    `§7Dur Min/Max§r: ${int("stormBehavior.combat.dash.duration_min",18)} / ${int("stormBehavior.combat.dash.duration_max",28)}`,
    `§7Fwd Dur Min/Max§r: ${int("stormBehavior.combat.dash.forward_duration_min",30)} / ${int("stormBehavior.combat.dash.forward_duration_max",45)}`,
    `§7Steps F/S§r: ${num("stormBehavior.combat.dash.step_forward",1.4).toFixed(2)} / ${num("stormBehavior.combat.dash.step_side",1.6).toFixed(2)}`,
    `§7Sense Radius / Reuse§r: ${int("stormBehavior.combat.dash.sense_radius",20)} / ${int("stormBehavior.combat.dash.sense_reuse_ticks",10)}`,
    "",
    `§dSkull Shoot§r: ${onOff(Config.get("stormBehavior.combat.skull.enabled",true)!==false)}  ${mark("stormBehavior.combat.skull.enabled")}`,
    `§7Speed§r: ${num("stormBehavior.combat.skull.speed",0.3).toFixed(2)}`,
    "",
    `§6Explosion Fire§r: ${onOff(Config.get("stormBehavior.combat.fire.enabled",true)!==false)}  ${mark("stormBehavior.combat.fire.enabled")}`,
    `§7Radius§r: ${int("stormBehavior.combat.fire.radius",6)}`
  ].join("\n");
}

// -------------------- WITHER STORM COMBAT (MENUS) --------------------
function FormWSCombatHub(player){
  const form=new ActionFormData().title("§cWither Storm Combat§r").body(
    "Dash logic (uses StormAI q_last_action), skull shooting, and explosion-fire replacement.\n\n"+
    "§fCurrent values§r\n"+wsCombatSummaryLines()+"\n\n"+backHint()
  ).button("§fEdit: Global + Reset§r",icon("textures/guide/edit"))
   .button("§cEdit: Dash§r",icon("textures/guide/edit"))
   .button("§7Edit: Dash AI + StormAI Hooks§r",icon("textures/guide/edit"))
   .button("§dEdit: Skull Shoot§r",icon("textures/guide/edit"))
   .button("§6Edit: Explosion Fire§r",icon("textures/guide/edit"))
   .button("§7Back§r",icon("textures/guide/back"));

  form.show(player).then(r=>{
    if(r.canceled||r.selection===5)return FormWSBehaviorHub(player);
    if(r.selection===0)return FormWSCombatGlobal(player);
    if(r.selection===1)return FormWSCombatDash(player);
    if(r.selection===2)return FormWSCombatDashAI(player);
    if(r.selection===3)return FormWSCombatSkull(player);
    if(r.selection===4)return FormWSCombatFire(player);
  }).catch(()=>{});
}

function FormWSCombatGlobal(player){
  new ModalFormData().title("§cCombat — Global§r")
    .toggle("Enable combat system", { defaultValue: Config.get("stormBehavior.combat.enabled",true)!==false })
    .toggle("Enable Dash", { defaultValue: Config.get("stormBehavior.combat.dash.enabled",true)!==false })
    .toggle("Enable Skull Shoot", { defaultValue: Config.get("stormBehavior.combat.skull.enabled",true)!==false })
    .toggle("Enable Explosion Fire", { defaultValue: Config.get("stormBehavior.combat.fire.enabled",true)!==false })
    .toggle("RESET ALL stormBehavior.combat.* OVERRIDES (turn ON to reset)", { defaultValue: false })
    .show(player).then(r=>{
      if(r.canceled)return FormWSCombatHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.combat.enabled",!!v[0]);
      Config.set("stormBehavior.combat.dash.enabled",!!v[1]);
      Config.set("stormBehavior.combat.skull.enabled",!!v[2]);
      Config.set("stormBehavior.combat.fire.enabled",!!v[3]);
      if(v[4]) Config.resetPrefix("stormBehavior.combat.");
      FormWSCombatHub(player);
    }).catch(()=>FormWSCombatHub(player));
}

function FormWSCombatDash(player){
  new ModalFormData().title("§cDash Settings§r")
    .slider("Dash Tick Interval", 1, 80, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.tick_interval",4) })
    .toggle("Require decayed:wither_has_target", { defaultValue: Config.get("stormBehavior.combat.dash.require_target_event",true)!==false })
    .toggle("Require gate component", { defaultValue: Config.get("stormBehavior.combat.dash.require_gate_component",true)!==false })
    .slider("Delay Min (ticks)", 0, 400, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.delay_min",20) })
    .slider("Delay Max (ticks)", 0, 800, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.delay_max",70) })
    .slider("Duration Min (ticks)", 1, 200, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.duration_min",18) })
    .slider("Duration Max (ticks)", 1, 300, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.duration_max",28) })
    .slider("Forward Dur Min", 1, 400, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.forward_duration_min",30) })
    .slider("Forward Dur Max", 1, 600, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.forward_duration_max",45) })
    .slider("Step Forward", 0.0, 4.0, { valueStep: 0.05, defaultValue: num("stormBehavior.combat.dash.step_forward",1.4) })
    .slider("Step Side", 0.0, 4.0, { valueStep: 0.05, defaultValue: num("stormBehavior.combat.dash.step_side",1.6) })
    .slider("Up Forward", 0.0, 1.0, { valueStep: 0.01, defaultValue: num("stormBehavior.combat.dash.up_forward",0.2) })
    .slider("Up Side", 0.0, 1.0, { valueStep: 0.01, defaultValue: num("stormBehavior.combat.dash.up_side",0.2) })
    .slider("Sense Radius", 1, 60, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.sense_radius",20) })
    .slider("Sense Reuse (ticks)", 0, 100, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.sense_reuse_ticks",10) })
    .slider("Forward Dot Threshold", -1.0, 1.0, { valueStep: 0.05, defaultValue: num("stormBehavior.combat.dash.forward_dot_threshold",0.2) })
    .slider("No-target Postpone (ticks)", 0, 200, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.no_target_postpone_ticks",40) })
    .show(player).then(r=>{
      if(r.canceled)return FormWSCombatHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.combat.dash.tick_interval",Math.floor(v[0]));
      Config.set("stormBehavior.combat.dash.require_target_event",!!v[1]);
      Config.set("stormBehavior.combat.dash.require_gate_component",!!v[2]);
      Config.set("stormBehavior.combat.dash.delay_min",Math.floor(v[3]));
      Config.set("stormBehavior.combat.dash.delay_max",Math.floor(v[4]));
      Config.set("stormBehavior.combat.dash.duration_min",Math.floor(v[5]));
      Config.set("stormBehavior.combat.dash.duration_max",Math.floor(v[6]));
      Config.set("stormBehavior.combat.dash.forward_duration_min",Math.floor(v[7]));
      Config.set("stormBehavior.combat.dash.forward_duration_max",Math.floor(v[8]));
      Config.set("stormBehavior.combat.dash.step_forward",Number(v[9]));
      Config.set("stormBehavior.combat.dash.step_side",Number(v[10]));
      Config.set("stormBehavior.combat.dash.up_forward",Number(v[11]));
      Config.set("stormBehavior.combat.dash.up_side",Number(v[12]));
      Config.set("stormBehavior.combat.dash.sense_radius",Math.floor(v[13]));
      Config.set("stormBehavior.combat.dash.sense_reuse_ticks",Math.floor(v[14]));
      Config.set("stormBehavior.combat.dash.forward_dot_threshold",Number(v[15]));
      Config.set("stormBehavior.combat.dash.no_target_postpone_ticks",Math.floor(v[16]));
      FormWSCombatHub(player);
    }).catch(()=>FormWSCombatHub(player));
}

function FormWSCombatDashAI(player){
  new ModalFormData().title("§7Dash AI + StormAI Hooks§r")
    .toggle("Enable AI logic (q_last_action)", { defaultValue: Config.get("stormBehavior.combat.dash.ai.enabled",true)!==false })
    .slider("Aggressive Delay Min", 0, 400, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.ai.aggressive_delay_min",10) })
    .slider("Aggressive Delay Max", 0, 800, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.ai.aggressive_delay_max",40) })
    .slider("Siege Delay Min", 0, 800, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.ai.siege_delay_min",60) })
    .slider("Siege Delay Max", 0, 1600, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.ai.siege_delay_max",120) })
    .slider("Aggressive Force Forward Chance", 0, 1, { valueStep: 0.05, defaultValue: num("stormBehavior.combat.dash.ai.aggressive_force_forward_chance",0.8) })
    .toggle("Defensive converts Forward->Side", { defaultValue: Config.get("stormBehavior.combat.dash.ai.defensive_convert_forward_to_side",true)!==false })
    .slider("Siege Skip Chance", 0, 1, { valueStep: 0.05, defaultValue: num("stormBehavior.combat.dash.ai.siege_skip_chance",0.8) })
    .slider("Siege Skip Postpone (ticks)", 0, 200, { valueStep: 1, defaultValue: num("stormBehavior.combat.dash.ai.siege_skip_postpone_ticks",40) })
    .slider("StormAI alertness -> cooldown speed", 0, 1, { valueStep: 0.05, defaultValue: num("stormBehavior.combat.dash.ai.alertness_delay_scale",0.0) })
    .slider("StormAI alertness -> dash distance", 0, 2, { valueStep: 0.05, defaultValue: num("stormBehavior.combat.dash.ai.alertness_step_scale",0.0) })
    .slider("StormAI rotation bias -> prefer side", 0, 1, { valueStep: 0.05, defaultValue: num("stormBehavior.combat.dash.ai.rotation_bias_side_strength",0.0) })
    .show(player).then(r=>{
      if(r.canceled)return FormWSCombatHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.combat.dash.ai.enabled",!!v[0]);
      Config.set("stormBehavior.combat.dash.ai.aggressive_delay_min",Math.floor(v[1]));
      Config.set("stormBehavior.combat.dash.ai.aggressive_delay_max",Math.floor(v[2]));
      Config.set("stormBehavior.combat.dash.ai.siege_delay_min",Math.floor(v[3]));
      Config.set("stormBehavior.combat.dash.ai.siege_delay_max",Math.floor(v[4]));
      Config.set("stormBehavior.combat.dash.ai.aggressive_force_forward_chance",Number(v[5]));
      Config.set("stormBehavior.combat.dash.ai.defensive_convert_forward_to_side",!!v[6]);
      Config.set("stormBehavior.combat.dash.ai.siege_skip_chance",Number(v[7]));
      Config.set("stormBehavior.combat.dash.ai.siege_skip_postpone_ticks",Math.floor(v[8]));
      Config.set("stormBehavior.combat.dash.ai.alertness_delay_scale",Number(v[9]));
      Config.set("stormBehavior.combat.dash.ai.alertness_step_scale",Number(v[10]));
      Config.set("stormBehavior.combat.dash.ai.rotation_bias_side_strength",Number(v[11]));
      FormWSCombatHub(player);
    }).catch(()=>FormWSCombatHub(player));
}

function FormWSCombatSkull(player){
  new ModalFormData().title("§dSkull Shoot§r")
    .toggle("Enable skull shooting", { defaultValue: Config.get("stormBehavior.combat.skull.enabled",true)!==false })
    .slider("Speed", 0.0, 2.0, { valueStep: 0.05, defaultValue: num("stormBehavior.combat.skull.speed",0.3) })
    .slider("Pitch Min (deg)", -90, 90, { valueStep: 1, defaultValue: num("stormBehavior.combat.skull.pitch_min_deg",45) })
    .slider("Pitch Max (deg)", -90, 90, { valueStep: 1, defaultValue: num("stormBehavior.combat.skull.pitch_max_deg",90) })
    .show(player).then(r=>{
      if(r.canceled)return FormWSCombatHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.combat.skull.enabled",!!v[0]);
      Config.set("stormBehavior.combat.skull.speed",Number(v[1]));
      Config.set("stormBehavior.combat.skull.pitch_min_deg",Number(v[2]));
      Config.set("stormBehavior.combat.skull.pitch_max_deg",Number(v[3]));
      FormWSCombatHub(player);
    }).catch(()=>FormWSCombatHub(player));
}

function FormWSCombatFire(player){
  new ModalFormData().title("§6Explosion Fire§r")
    .toggle("Enable explosion fire replace", { defaultValue: Config.get("stormBehavior.combat.fire.enabled",true)!==false })
    .slider("Radius", 0, 16, { valueStep: 1, defaultValue: num("stormBehavior.combat.fire.radius",6) })
    .show(player).then(r=>{
      if(r.canceled)return FormWSCombatHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.combat.fire.enabled",!!v[0]);
      Config.set("stormBehavior.combat.fire.radius",Math.floor(v[1]));
      FormWSCombatHub(player);
    }).catch(()=>FormWSCombatHub(player));
}

// -------------------- STORM DESTRUCTION --------------------
function stormDestructionSummaryLines(){
  const mark=(k)=>boolMark(has(k)),onOff=(x)=>x?"§aON§r":"§cOFF§r";
  return [
    `§fEnabled§r: ${onOff(Config.get("stormBehavior.destruction.enabled",true)!==false)}  ${mark("stormBehavior.destruction.enabled")}`,
    `§7Tick / ScanStep§r: ${int("stormBehavior.destruction.tick_interval",8)} / ${int("stormBehavior.destruction.scan_step",2)}`,
    `§7MaxRadius§r: ${int("stormBehavior.destruction.max_radius",28)}  ${mark("stormBehavior.destruction.max_radius")}`,
    `§7Particle§r: ${onOff(Config.get("stormBehavior.destruction.particle.enabled",true)!==false)}  chance=${num("stormBehavior.destruction.particle.chance",0.25).toFixed(2)}`,
    "",
    `§cClassic§r r=${int("stormBehavior.destruction.groups.classic.radius",14)} bites=${int("stormBehavior.destruction.groups.classic.max_bites",4)} blob=${int("stormBehavior.destruction.groups.classic.blob_radius",1)}`,
    `§cHuge§r r=${int("stormBehavior.destruction.groups.huge.radius",21)} bites=${int("stormBehavior.destruction.groups.huge.max_bites",6)} blob=${int("stormBehavior.destruction.groups.huge.blob_radius",2)}`,
    `§cDevour§r r=${int("stormBehavior.destruction.groups.devour.radius",28)} bites=${int("stormBehavior.destruction.groups.devour.max_bites",3)} blob=${int("stormBehavior.destruction.groups.devour.blob_radius",2)}`
  ].join("\n");
}

function FormStormDestructionHub(player){
  const form=new ActionFormData().title("§cStorm Destruction§r").body(
    "Terrain destruction: circular mask bites + down-scan + blob tearing.\nUses StormAI q_last_action, and optionally StormAI.alertness scaling.\n\n"+
    "§fCurrent values§r\n"+stormDestructionSummaryLines()+"\n\n"+backHint()
  ).button("§fEdit: Global + Reset§r",icon("textures/guide/edit"))
   .button("§cEdit: Groups (Classic/Huge/Devour)§r",icon("textures/guide/edit"))
   .button("§7Edit: AI + StormAI Hooks§r",icon("textures/guide/edit"))
   .button("§6Edit: Filters + Perf§r",icon("textures/guide/edit"))
   .button("§7Back§r",icon("textures/guide/back"));

  form.show(player).then(r=>{
    if(r.canceled||r.selection===4)return FormWSBehaviorHub(player);
    if(r.selection===0)return FormStormDestructionGlobal(player);
    if(r.selection===1)return FormStormDestructionGroups(player);
    if(r.selection===2)return FormStormDestructionAI(player);
    if(r.selection===3)return FormStormDestructionFilters(player);
  }).catch(()=>{});
}

function FormStormDestructionGlobal(player){
  new ModalFormData().title("§cStorm Destruction — Global§r")
    .toggle("Enable destruction", { defaultValue: Config.get("stormBehavior.destruction.enabled",true)!==false })
    .toggle("Overworld only", { defaultValue: Config.get("stormBehavior.destruction.overworld_only",true)!==false })
    .slider("Tick Interval", 1, 80, { valueStep: 1, defaultValue: num("stormBehavior.destruction.tick_interval",8) })
    .slider("Scan Step (Y)", 1, 16, { valueStep: 1, defaultValue: num("stormBehavior.destruction.scan_step",2) })
    .slider("Scan Start Offset (Y)", -64, 64, { valueStep: 1, defaultValue: num("stormBehavior.destruction.scan_start_offset",-10) })
    .slider("Max Radius (mask)", 4, 64, { valueStep: 1, defaultValue: num("stormBehavior.destruction.max_radius",28) })
    .toggle("Particles", { defaultValue: Config.get("stormBehavior.destruction.particle.enabled",true)!==false })
    .slider("Particle chance", 0, 1, { valueStep: 0.05, defaultValue: num("stormBehavior.destruction.particle.chance",0.25) })
    .toggle("RESET stormBehavior.destruction.* OVERRIDES", { defaultValue: false })
    .show(player).then(r=>{
      if(r.canceled)return FormStormDestructionHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.destruction.enabled",!!v[0]);
      Config.set("stormBehavior.destruction.overworld_only",!!v[1]);
      Config.set("stormBehavior.destruction.tick_interval",Math.floor(v[2]));
      Config.set("stormBehavior.destruction.scan_step",Math.floor(v[3]));
      Config.set("stormBehavior.destruction.scan_start_offset",Math.floor(v[4]));
      Config.set("stormBehavior.destruction.max_radius",Math.floor(v[5]));
      Config.set("stormBehavior.destruction.particle.enabled",!!v[6]);
      Config.set("stormBehavior.destruction.particle.chance",Number(v[7]));
      if(v[8]) Config.resetPrefix("stormBehavior.destruction.");
      notifyPlayerSaved(player, "Destruction settings saved");
      FormStormDestructionHub(player);
    }).catch(()=>FormStormDestructionHub(player));
}

function FormStormDestructionGroups(player){
  new ModalFormData().title("§cGroups§r")
    .slider("Classic Radius", 4, 64, { valueStep: 1, defaultValue: num("stormBehavior.destruction.groups.classic.radius",14) })
    .slider("Classic Max Bites", 0, 40, { valueStep: 1, defaultValue: num("stormBehavior.destruction.groups.classic.max_bites",4) })
    .slider("Classic Blob Radius", 0, 6, { valueStep: 1, defaultValue: num("stormBehavior.destruction.groups.classic.blob_radius",1) })
    .slider("Huge Radius", 4, 64, { valueStep: 1, defaultValue: num("stormBehavior.destruction.groups.huge.radius",21) })
    .slider("Huge Max Bites", 0, 60, { valueStep: 1, defaultValue: num("stormBehavior.destruction.groups.huge.max_bites",6) })
    .slider("Huge Blob Radius", 0, 8, { valueStep: 1, defaultValue: num("stormBehavior.destruction.groups.huge.blob_radius",2) })
    .slider("Devour Radius", 4, 64, { valueStep: 1, defaultValue: num("stormBehavior.destruction.groups.devour.radius",28) })
    .slider("Devour Max Bites", 0, 60, { valueStep: 1, defaultValue: num("stormBehavior.destruction.groups.devour.max_bites",3) })
    .slider("Devour Blob Radius", 0, 10, { valueStep: 1, defaultValue: num("stormBehavior.destruction.groups.devour.blob_radius",2) })
    .show(player).then(r=>{
      if(r.canceled)return FormStormDestructionHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.destruction.groups.classic.radius",Math.floor(v[0]));
      Config.set("stormBehavior.destruction.groups.classic.max_bites",Math.floor(v[1]));
      Config.set("stormBehavior.destruction.groups.classic.blob_radius",Math.floor(v[2]));
      Config.set("stormBehavior.destruction.groups.huge.radius",Math.floor(v[3]));
      Config.set("stormBehavior.destruction.groups.huge.max_bites",Math.floor(v[4]));
      Config.set("stormBehavior.destruction.groups.huge.blob_radius",Math.floor(v[5]));
      Config.set("stormBehavior.destruction.groups.devour.radius",Math.floor(v[6]));
      Config.set("stormBehavior.destruction.groups.devour.max_bites",Math.floor(v[7]));
      Config.set("stormBehavior.destruction.groups.devour.blob_radius",Math.floor(v[8]));
      notifyPlayerSaved(player, "Destruction groups saved");
      FormStormDestructionHub(player);
    }).catch(()=>FormStormDestructionHub(player));
}

function FormStormDestructionAI(player){
  new ModalFormData().title("§7AI + StormAI Hooks§r")
    .toggle("Enable AI modifiers (q_last_action)", { defaultValue: Config.get("stormBehavior.destruction.ai.enabled",true)!==false })
    .slider("Aggressive bites mult", 0, 3, { valueStep: 0.1, defaultValue: num("stormBehavior.destruction.ai.aggressive.bites_mult",1.3) })
    .slider("Defensive bites mult", 0, 3, { valueStep: 0.1, defaultValue: num("stormBehavior.destruction.ai.defensive.bites_mult",0.5) })
    .slider("Siege radius mult", 0, 3, { valueStep: 0.1, defaultValue: num("stormBehavior.destruction.ai.siege.radius_mult",1.5) })
    .slider("Siege bites mult", 0, 3, { valueStep: 0.1, defaultValue: num("stormBehavior.destruction.ai.siege.bites_mult",1.5) })
    .slider("Siege blob add", 0, 5, { valueStep: 1, defaultValue: num("stormBehavior.destruction.ai.siege.blob_add",1) })
    .toggle("Use StormAI.alertness scaling", { defaultValue: Config.get("stormBehavior.destruction.ai.use_stormai",true)!==false })
    .slider("Alertness -> radius scale", 0, 2, { valueStep: 0.05, defaultValue: num("stormBehavior.destruction.ai.alertness_radius_scale",0.0) })
    .slider("Alertness -> bites scale", 0, 4, { valueStep: 0.05, defaultValue: num("stormBehavior.destruction.ai.alertness_bites_scale",0.0) })
    .show(player).then(r=>{
      if(r.canceled)return FormStormDestructionHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.destruction.ai.enabled",!!v[0]);
      Config.set("stormBehavior.destruction.ai.aggressive.bites_mult",Number(v[1]));
      Config.set("stormBehavior.destruction.ai.defensive.bites_mult",Number(v[2]));
      Config.set("stormBehavior.destruction.ai.siege.radius_mult",Number(v[3]));
      Config.set("stormBehavior.destruction.ai.siege.bites_mult",Number(v[4]));
      Config.set("stormBehavior.destruction.ai.siege.blob_add",Math.floor(v[5]));
      Config.set("stormBehavior.destruction.ai.use_stormai",!!v[6]);
      Config.set("stormBehavior.destruction.ai.alertness_radius_scale",Number(v[7]));
      Config.set("stormBehavior.destruction.ai.alertness_bites_scale",Number(v[8]));
      notifyPlayerSaved(player, "Destruction AI saved");
      FormStormDestructionHub(player);
    }).catch(()=>FormStormDestructionHub(player));
}

function FormStormDestructionFilters(player){
  new ModalFormData().title("§6Filters + Perf§r")
    .slider("Attempts per bite", 1, 80, { valueStep: 1, defaultValue: num("stormBehavior.destruction.attempts_per_bite",20) })
    .slider("Blob skip chance", 0, 1, { valueStep: 0.05, defaultValue: num("stormBehavior.destruction.blob_skip_chance",0.25) })
    .toggle("Eat obsidian", { defaultValue: Config.get("stormBehavior.destruction.filters.eat_obsidian",false)!==false })
    .toggle("Eat liquids", { defaultValue: Config.get("stormBehavior.destruction.filters.eat_liquids",false)!==false })
    .toggle("Eat bedrock", { defaultValue: Config.get("stormBehavior.destruction.filters.eat_bedrock",false)!==false })
    .toggle("Eat command blocks", { defaultValue: Config.get("stormBehavior.destruction.filters.eat_command_blocks",false)!==false })
    .toggle("Eat barrier", { defaultValue: Config.get("stormBehavior.destruction.filters.eat_barrier",false)!==false })
    .toggle("Eat structure blocks/void", { defaultValue: Config.get("stormBehavior.destruction.filters.eat_structure_blocks",false)!==false })
    .show(player).then(r=>{
      if(r.canceled)return FormStormDestructionHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.destruction.attempts_per_bite",Math.floor(v[0]));
      Config.set("stormBehavior.destruction.blob_skip_chance",Number(v[1]));
      Config.set("stormBehavior.destruction.filters.eat_obsidian",!!v[2]);
      Config.set("stormBehavior.destruction.filters.eat_liquids",!!v[3]);
      Config.set("stormBehavior.destruction.filters.eat_bedrock",!!v[4]);
      Config.set("stormBehavior.destruction.filters.eat_command_blocks",!!v[5]);
      Config.set("stormBehavior.destruction.filters.eat_barrier",!!v[6]);
      Config.set("stormBehavior.destruction.filters.eat_structure_blocks",!!v[7]);
      notifyPlayerSaved(player, "Destruction filters saved");
      FormStormDestructionHub(player);
    }).catch(()=>FormStormDestructionHub(player));
}


function stormLearningSummary(){
  const onOff=x=>x?"§aON§r":"§cOFF§r", mark=k=>boolMark(has(k));
  return [
    `§fEnabled§r: ${onOff(Config.get("stormBehavior.stormAI.enabled", true) !== false)}  ${mark("stormBehavior.stormAI.enabled")}`,
    `§7Decision interval§r: ${int("stormBehavior.stormAI.decision_interval", 60)}  ${mark("stormBehavior.stormAI.decision_interval")}`,
    `§7LR / Discount§r: ${num("stormBehavior.stormAI.learning_rate", 0.2).toFixed(2)} / ${num("stormBehavior.stormAI.discount_factor", 0.9).toFixed(2)}`,
    `§7Temp start/min§r: ${num("stormBehavior.stormAI.start_temp", 2.0).toFixed(2)} / ${num("stormBehavior.stormAI.min_temp", 0.1).toFixed(2)}`,
    `§7Cooling§r: ${num("stormBehavior.stormAI.cooling_rate", 0.995).toFixed(4)}`,
    "",
    `§dAura§r: ${onOff(Config.get("stormBehavior.stormAI.commanded_aura.enabled", true) !== false)}  r=${num("stormBehavior.stormAI.commanded_aura.base_radius", 3).toFixed(1)}`
  ].join("\n");
}

function FormStormLearningAIHub(player){
  const form = new ActionFormData()
    .title("§dStorm Learning Ai§r")
    .body(
      "Q-learning brain for the storm: decisions, rewards, skull steering, stuck fixes, and commanded wither aura.\n\n"+
      "§fCurrent values§r\n"+stormLearningSummary()+"\n\n"+backHint()
    )
    .button("§fGlobal + Reset§r", icon("textures/guide/edit"))
    .button("§bLearning Params§r", icon("textures/guide/edit"))
    .button("§aRewards / Shaping§r", icon("textures/guide/edit"))
    .button("§5Skulls (Homing)§r", icon("textures/guide/edit"))
    .button("§6Stuck System§r", icon("textures/guide/edit"))
    .button("§2Commanded Wither Aura§r", icon("textures/guide/edit"))
    .button("§7Back§r", icon("textures/guide/back"));

  form.show(player).then(r=>{
    if(r.canceled || r.selection===6) return FormWSBehaviorHub(player);
    if(r.selection===0) return FormStormLearningAIGlobal(player);
    if(r.selection===1) return FormStormLearningAILearning(player);
    if(r.selection===2) return FormStormLearningAIRewards(player);
    if(r.selection===3) return FormStormLearningAISkulls(player);
    if(r.selection===4) return FormStormLearningAIStuck(player);
    if(r.selection===5) return FormStormLearningAIAura(player);
  }).catch(()=>{});
}

function FormStormLearningAIGlobal(player){
  new ModalFormData().title("§dStorm Learning Ai — Global§r")
    .toggle("Enable StormAI", { defaultValue: Config.get("stormBehavior.stormAI.enabled", true) !== false })
    .slider("Decision interval (ticks)", 1, 600, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.decision_interval", 60) })
    .slider("Stop distance (blocks)", 0, 200, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.stop_distance", 50) })
    .toggle("RESET stormBehavior.stormAI.* overrides", { defaultValue: false })
    .show(player).then(r=>{
      if(r.canceled) return FormStormLearningAIHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.stormAI.enabled", !!v[0]);
      Config.set("stormBehavior.stormAI.decision_interval", Math.floor(v[1]));
      Config.set("stormBehavior.stormAI.stop_distance", Number(v[2]));
      if(v[3]) Config.resetPrefix("stormBehavior.stormAI.");
      FormStormLearningAIHub(player);
    }).catch(()=>FormStormLearningAIHub(player));
}

function FormStormLearningAILearning(player){
  new ModalFormData().title("§bLearning Params§r")
    .slider("Learning rate (alpha)", 0, 1, { valueStep: 0.01, defaultValue: num("stormBehavior.stormAI.learning_rate", 0.2) })
    .slider("Discount factor (gamma)", 0, 1, { valueStep: 0.01, defaultValue: num("stormBehavior.stormAI.discount_factor", 0.9) })
    .slider("Start temperature", 0.01, 10, { valueStep: 0.01, defaultValue: num("stormBehavior.stormAI.start_temp", 2.0) })
    .slider("Minimum temperature", 0.01, 5, { valueStep: 0.01, defaultValue: num("stormBehavior.stormAI.min_temp", 0.1) })
    .slider("Cooling rate", 0.5, 0.99999, { valueStep: 0.0001, defaultValue: num("stormBehavior.stormAI.cooling_rate", 0.995) })
    .show(player).then(r=>{
      if(r.canceled) return FormStormLearningAIHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.stormAI.learning_rate", Number(v[0]));
      Config.set("stormBehavior.stormAI.discount_factor", Number(v[1]));
      Config.set("stormBehavior.stormAI.start_temp", Number(v[2]));
      Config.set("stormBehavior.stormAI.min_temp", Number(v[3]));
      Config.set("stormBehavior.stormAI.cooling_rate", Number(v[4]));
      FormStormLearningAIHub(player);
    }).catch(()=>FormStormLearningAIHub(player));
}

function FormStormLearningAIRewards(player){
  new ModalFormData().title("§aRewards / Shaping§r")
    .slider("Damage dealt mult", 0, 10, { valueStep: 0.1, defaultValue: num("stormBehavior.stormAI.reward.damage_dealt_mult", 3.0) })
    .slider("Damage taken mult", 0, 10, { valueStep: 0.1, defaultValue: num("stormBehavior.stormAI.reward.damage_taken_mult", 1.0) })
    .slider("Boredom start ticks", 0, 600, { valueStep: 5, defaultValue: num("stormBehavior.stormAI.reward.boredom_start_ticks", 100) })
    .slider("Boredom penalty", -10, 0, { valueStep: 0.1, defaultValue: num("stormBehavior.stormAI.reward.boredom_penalty", -2.0) })
    .slider("Frustration cap", 0, 50, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.reward.frustration_cap", 20) })
    .slider("Frustration rate", 1, 50, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.reward.frustration_rate", 10) })
    .slider("Hint: aggressive close", -3, 3, { valueStep: 0.1, defaultValue: num("stormBehavior.stormAI.reward.hint_aggressive_close", 0.5) })
    .slider("Hint: defensive survive", -3, 3, { valueStep: 0.1, defaultValue: num("stormBehavior.stormAI.reward.hint_defensive_hurt_survive", 1.0) })
    .slider("Hint: defensive coward", -3, 3, { valueStep: 0.1, defaultValue: num("stormBehavior.stormAI.reward.hint_defensive_coward", -0.5) })
    .slider("Hint: siege kite", -3, 3, { valueStep: 0.1, defaultValue: num("stormBehavior.stormAI.reward.hint_siege_kite", 0.2) })
    .show(player).then(r=>{
      if(r.canceled) return FormStormLearningAIHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.stormAI.reward.damage_dealt_mult", Number(v[0]));
      Config.set("stormBehavior.stormAI.reward.damage_taken_mult", Number(v[1]));
      Config.set("stormBehavior.stormAI.reward.boredom_start_ticks", Math.floor(v[2]));
      Config.set("stormBehavior.stormAI.reward.boredom_penalty", Number(v[3]));
      Config.set("stormBehavior.stormAI.reward.frustration_cap", Number(v[4]));
      Config.set("stormBehavior.stormAI.reward.frustration_rate", Number(v[5]));
      Config.set("stormBehavior.stormAI.reward.hint_aggressive_close", Number(v[6]));
      Config.set("stormBehavior.stormAI.reward.hint_defensive_hurt_survive", Number(v[7]));
      Config.set("stormBehavior.stormAI.reward.hint_defensive_coward", Number(v[8]));
      Config.set("stormBehavior.stormAI.reward.hint_siege_kite", Number(v[9]));
      FormStormLearningAIHub(player);
    }).catch(()=>FormStormLearningAIHub(player));
}

function FormStormLearningAISkulls(player){
  new ModalFormData().title("§5Skulls (Homing)§r")
    .slider("Tick mod (lower = more CPU)", 1, 20, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.skulls.tick_mod", 2) })
    .slider("Search radius", 1, 200, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.skulls.search_radius", 30) })
    .slider("Base homing", 0, 1, { valueStep: 0.01, defaultValue: num("stormBehavior.stormAI.skulls.base_homing", 0.06) })
    .slider("Siege homing", 0, 1, { valueStep: 0.01, defaultValue: num("stormBehavior.stormAI.skulls.siege_homing", 0.12) })
    .show(player).then(r=>{
      if(r.canceled) return FormStormLearningAIHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.stormAI.skulls.tick_mod", Math.floor(v[0]));
      Config.set("stormBehavior.stormAI.skulls.search_radius", Number(v[1]));
      Config.set("stormBehavior.stormAI.skulls.base_homing", Number(v[2]));
      Config.set("stormBehavior.stormAI.skulls.siege_homing", Number(v[3]));
      FormStormLearningAIHub(player);
    }).catch(()=>FormStormLearningAIHub(player));
}

function FormStormLearningAIStuck(player){
  new ModalFormData().title("§6Stuck System§r")
    .slider("Check interval (ticks)", 1, 600, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.stuck.check_interval", 80) })
    .slider("Min dist² (below => stuck)", 0, 100, { valueStep: 0.5, defaultValue: num("stormBehavior.stormAI.stuck.min_dist_sq", 4.0) })
    .slider("Unstick explosion radius", 0, 10, { valueStep: 0.5, defaultValue: num("stormBehavior.stormAI.stuck.explosion_radius", 2) })
    .show(player).then(r=>{
      if(r.canceled) return FormStormLearningAIHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.stormAI.stuck.check_interval", Math.floor(v[0]));
      Config.set("stormBehavior.stormAI.stuck.min_dist_sq", Number(v[1]));
      Config.set("stormBehavior.stormAI.stuck.explosion_radius", Number(v[2]));
      FormStormLearningAIHub(player);
    }).catch(()=>FormStormLearningAIHub(player));
}

function FormStormLearningAIAura(player){
  new ModalFormData().title("§2Commanded Wither Aura§r")
    .toggle("Enable aura", { defaultValue: Config.get("stormBehavior.stormAI.commanded_aura.enabled", true) !== false })
    .slider("Base radius", 0, 32, { valueStep: 0.5, defaultValue: num("stormBehavior.stormAI.commanded_aura.base_radius", 3) })
    .slider("Tick interval", 1, 80, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.commanded_aura.tick_interval", 10) })
    .slider("Effect duration", 1, 200, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.commanded_aura.effect_duration", 25) })
    .slider("Amplifier (Wither I = 0)", 0, 4, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.commanded_aura.effect_amplifier", 0) })
    .slider("Disable if variant == ", -1, 10, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.commanded_aura.disable_if_variant", 1) })
    .slider("Mark start", 0, 50, { valueStep: 1, defaultValue: num("stormBehavior.stormAI.commanded_aura.mark_start", 15) })
    .slider("Mark scale per variant", 0, 0.25, { valueStep: 0.01, defaultValue: num("stormBehavior.stormAI.commanded_aura.mark_scale_per_variant", 0.05) })
    .show(player).then(r=>{
      if(r.canceled) return FormStormLearningAIHub(player);
      const v=r.formValues;
      Config.set("stormBehavior.stormAI.commanded_aura.enabled", !!v[0]);
      Config.set("stormBehavior.stormAI.commanded_aura.base_radius", Number(v[1]));
      Config.set("stormBehavior.stormAI.commanded_aura.tick_interval", Math.floor(v[2]));
      Config.set("stormBehavior.stormAI.commanded_aura.effect_duration", Math.floor(v[3]));
      Config.set("stormBehavior.stormAI.commanded_aura.effect_amplifier", Math.floor(v[4]));
      Config.set("stormBehavior.stormAI.commanded_aura.disable_if_variant", Math.floor(v[5]));
      Config.set("stormBehavior.stormAI.commanded_aura.mark_start", Math.floor(v[6]));
      Config.set("stormBehavior.stormAI.commanded_aura.mark_scale_per_variant", Number(v[7]));
      FormStormLearningAIHub(player);
    }).catch(()=>FormStormLearningAIHub(player));
}
