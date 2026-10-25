import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { ItemStack, Player, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

export const GUIDEBOOK_ID="decayed:ivor_guide_book" as const;
const GUIDEBOOK_RECEIVED_TAG="decayed:ivor_guide_book_received";
const SKYBOX_ENABLED_DP="decayed:skybox_enabled";
const STORM_FOG_ENABLED_DP="decayed:storm_fog_enabled";
const RENDER_DISTANCE_DP="decayed:skybox_render_distance";
export const RENDER_DISTANCE_PROPERTY="decayed:render_distance" as const;
export const SKYBOX_DEFAULTS={enabled:true,fog:true,renderDistance:12,minRenderDistance:8,maxRenderDistance:76} as const;

const clamp=(value:number,min:number,max:number):number=>Math.max(min,Math.min(max,value));

export const getSkyboxEnabled=(player:Player):boolean=>{try{const value=(countRuntimeOperation("dynamicReads"),player.getDynamicProperty(SKYBOX_ENABLED_DP));return typeof value==="boolean"?value:SKYBOX_DEFAULTS.enabled}catch(error){reportCaughtError("customComponents/guidebook","const value=player.getDynamicProperty(SKYBOX_ENABLED_DP);return typeof value===\"boolean\"?value:SKYBOX_DEFAULTS.enabled at source line 20",error);return SKYBOX_DEFAULTS.enabled}};
export const setSkyboxEnabled=(player:Player,enabled:boolean):void=>{try{(countRuntimeOperation("dynamicWrites"),player.setDynamicProperty(SKYBOX_ENABLED_DP,enabled))}catch(error){reportCaughtError("customComponents/guidebook","player.setDynamicProperty(SKYBOX_ENABLED_DP,enabled) at source line 21",error);}};
export const getStormFogEnabled=(player:Player):boolean=>{try{const value=(countRuntimeOperation("dynamicReads"),player.getDynamicProperty(STORM_FOG_ENABLED_DP));return typeof value==="boolean"?value:SKYBOX_DEFAULTS.fog}catch(error){reportCaughtError("customComponents/guidebook","const value=player.getDynamicProperty(STORM_FOG_ENABLED_DP);return typeof value===\"boolean\"?value:SKYBOX_DEFAULTS.fog at source line 22",error);return SKYBOX_DEFAULTS.fog}};
export const setStormFogEnabled=(player:Player,enabled:boolean):void=>{try{(countRuntimeOperation("dynamicWrites"),player.setDynamicProperty(STORM_FOG_ENABLED_DP,enabled))}catch(error){reportCaughtError("customComponents/guidebook","player.setDynamicProperty(STORM_FOG_ENABLED_DP,enabled) at source line 23",error);}};
export const getSkyboxRenderDistance=(player:Player):number=>{
  try{const value=player.getProperty(RENDER_DISTANCE_PROPERTY);if(typeof value==="number"&&Number.isFinite(value))return clamp(Math.round(value),SKYBOX_DEFAULTS.minRenderDistance,SKYBOX_DEFAULTS.maxRenderDistance)}catch(error){reportCaughtError("customComponents/guidebook","const value=player.getProperty(RENDER_DISTANCE_PROPERTY);if(typeof value===\"number\"&&Number.isFinite(value))return clamp(Math.round(value),S at source line 25",error);}
  try{const value=(countRuntimeOperation("dynamicReads"),player.getDynamicProperty(RENDER_DISTANCE_DP));if(typeof value==="number"&&Number.isFinite(value))return clamp(Math.round(value),SKYBOX_DEFAULTS.minRenderDistance,SKYBOX_DEFAULTS.maxRenderDistance)}catch(error){reportCaughtError("customComponents/guidebook","const value=player.getDynamicProperty(RENDER_DISTANCE_DP);if(typeof value===\"number\"&&Number.isFinite(value))return clamp(Math.round(value), at source line 26",error);}
  return SKYBOX_DEFAULTS.renderDistance;
};
export const setSkyboxRenderDistance=(player:Player,value:number):void=>{const renderDistance=clamp(Math.round(value),SKYBOX_DEFAULTS.minRenderDistance,SKYBOX_DEFAULTS.maxRenderDistance);try{(countRuntimeOperation("dynamicWrites"),player.setDynamicProperty(RENDER_DISTANCE_DP,renderDistance))}catch(error){reportCaughtError("customComponents/guidebook","player.setDynamicProperty(RENDER_DISTANCE_DP,renderDistance) at source line 29",error);}try{(countRuntimeOperation("propertyWrites"),player.setProperty(RENDER_DISTANCE_PROPERTY,renderDistance))}catch(error){reportCaughtError("customComponents/guidebook","player.setProperty(RENDER_DISTANCE_PROPERTY,renderDistance) at source line 29",error);}};
export const resetSkyboxPreferences=(player:Player):void=>{try{(countRuntimeOperation("dynamicWrites"),player.setDynamicProperty(SKYBOX_ENABLED_DP,undefined))}catch(error){reportCaughtError("customComponents/guidebook","player.setDynamicProperty(SKYBOX_ENABLED_DP,undefined) at source line 30",error);}try{(countRuntimeOperation("dynamicWrites"),player.setDynamicProperty(STORM_FOG_ENABLED_DP,undefined))}catch(error){reportCaughtError("customComponents/guidebook","player.setDynamicProperty(STORM_FOG_ENABLED_DP,undefined) at source line 30",error);}try{(countRuntimeOperation("dynamicWrites"),player.setDynamicProperty(RENDER_DISTANCE_DP,undefined))}catch(error){reportCaughtError("customComponents/guidebook","player.setDynamicProperty(RENDER_DISTANCE_DP,undefined) at source line 30",error);}try{(countRuntimeOperation("propertyWrites"),player.setProperty(RENDER_DISTANCE_PROPERTY,SKYBOX_DEFAULTS.renderDistance))}catch(error){reportCaughtError("customComponents/guidebook","player.setProperty(RENDER_DISTANCE_PROPERTY,SKYBOX_DEFAULTS.renderDistance) at source line 30",error);}};

export const ensureGuidebook=(player:Player):void=>{
  if(!player?.isValid)return;
  try{if(player.hasTag(GUIDEBOOK_RECEIVED_TAG))return}catch(error){reportCaughtError("customComponents/guidebook","if(player.hasTag(GUIDEBOOK_RECEIVED_TAG))return at source line 34",error);}
  const book=new ItemStack(GUIDEBOOK_ID,1);
  let delivered=false;
  try{const container=player.getComponent("minecraft:inventory")?.container;if(container){const leftover=container.addItem(book);if(leftover)player.dimension.spawnItem(leftover,player.location);delivered=true}}catch(error){reportCaughtError("customComponents/guidebook","const container=player.getComponent(\"minecraft:inventory\")?.container;if(container){const leftover=container.addItem(book);if(leftover)playe at source line 37",error);}
  if(!delivered)try{player.dimension.spawnItem(book,player.location);delivered=true}catch(error){reportCaughtError("customComponents/guidebook","player.dimension.spawnItem(book,player.location);delivered=true at source line 38",error);}
  if(delivered)try{player.addTag(GUIDEBOOK_RECEIVED_TAG)}catch(error){reportCaughtError("customComponents/guidebook","player.addTag(GUIDEBOOK_RECEIVED_TAG) at source line 39",error);}
};

const chapters=[
  {title:"The Wither Storm",icon:"decayed_info",body:"The Storm grows from a Commanded Wither into the Destroyer and later forms. Consumed mass advances its existing phase progression. Play Dead is a dormant transition, not permanent defeat. Severed bodies retain their real parent through their separate patrol and revival states."},
  {title:"Tractor beams and tentacles",icon:"gameplay",body:"Tractor beams capture mobs, players and terrain clusters. Move or jump to escape a player beam. Procedural tentacles physically reach, strike and grab through the existing combat system. Damage and escape actions can interrupt a grab. Protected terrain and bounded work limits still apply."},
  {title:"Storm Catalyst Beacon",icon:"storm_catalyst",body:"The Storm Catalyst Beacon is an animated block-like entity. Place it above a 3 by 3 base of eight stone bricks with gold in the center. Invisible collision blocks protect its body; breaking any part returns the beacon item and stored ingredients. Existing Super Beacon items still place it. Empty-hand use toggles attraction; a compass cycles target mode and a clock switches between 1024 blocks and Unlimited. Sneak-use retrieves stored ingredients first; with empty storage and an empty hand, it locks or releases the target. An active Catalyst attracts the nearest eligible available Storm body. A claimed Severed temporarily leaves its patrol and returns to its parent when attraction ends."},
  {title:"Inside the Bowels",icon:"info_lore",body:"The Bowels are the Storm's living interior. Each Storm owns a separate region in one shared dimension. Interior development expands with its parent's phase without rebuilding player changes. Temporary access uses /decayed:witherstorm bowels enter and /decayed:witherstorm bowels exit. Tremors, ambience and sickness are controlled in the Config Book."},
  {title:"Pressure, progression and aftermath",icon:"world_tweaks",body:"Procedural growth adds pressure above ordinary evolution. Higher pressure can maintain thunder, unlock terrain destruction, strengthen nearby hostile mobs and intensify environmental feedback. A confirmed permanent main Storm defeat can leave shooting stars for three Minecraft days. Temporary death and Severed death do not start this aftermath."},
  {title:"Settings and permissions",icon:"edit",body:"Use the separate Config Book for all settings, presets and runtime customization. Existing world values and personal skybox, fog and render-distance preferences are retained. Only the configuration owner or an operator can edit world settings. Every player can edit their own visual preferences."},
  {"title":"Storm movement and flight","icon":"storm_flight","body":"The Storm uses scripted movement and flight as its form develops. Terrain checks and movement ownership keep its flight coordinated with other Storm behaviors."},
  {"title":"The Formidibomb","icon":"formidibomb","body":"The Formidibomb is a large explosive used during Storm encounters. Its detonation destroys nearby terrain. Keep players and valuable builds away from the blast."},
  {"title":"Presets and restoring settings","icon":"reset","body":"Use the separate Config Book to preview and apply Balanced, Cinematic, Performance or Apocalypse settings. Balanced restores the preset-managed settings to their defaults. Applying a preset requires the configuration owner or an operator; other players keep their personal visual preferences."}
] as const;
export const showGuidebook=async(player:Player):Promise<void>=>{
  if(!player?.isValid)return;
  try{
    while(player.isValid){
      const form=new ActionFormData().title("Decayed Reality v2.5: Ivor's Guide Book").body("Lore, mechanics, progression and feature documentation. Settings are in the separate Config Book.");
      for(const chapter of chapters)form.button(chapter.title,"textures/ui/config/"+chapter.icon);
      const response=await form.button("Close").show(player);
      if(!player.isValid||response.canceled||response.selection===undefined||response.selection>=chapters.length)return;
      const chapter=chapters[response.selection];await new ActionFormData().title(chapter.title).body(chapter.body).button("Back","textures/ui/config/back").show(player);
    }
  }catch(error){reportCaughtError("Guide Book","show documentation",error)}
};
world.afterEvents.itemUse.subscribe(profileCallback("customComponents/guidebook/event:ItemUseAfterEventSignal",({source,itemStack})=>{if(!(source instanceof Player)||itemStack?.typeId!==GUIDEBOOK_ID)return;deferNextTick("customComponents/guidebook","gameplay",()=>void showGuidebook(source))}));
world.afterEvents.playerSpawn.subscribe(profileCallback("customComponents/guidebook/event:PlayerSpawnAfterEventSignal",({player,initialSpawn})=>{if(initialSpawn)deferTimeout("customComponents/guidebook","gameplay",()=>ensureGuidebook(player),5)}));
