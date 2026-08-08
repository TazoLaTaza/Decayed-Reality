import { ItemStack, Player, system, world } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

/**
 * Decayed Reality v2.5 guidebook.
 *
 * The old guidebook UI is intentionally not reused here. This file owns the
 * player-facing skybox/fog preferences and the one-time guidebook grant.
 */

export const GUIDEBOOK_ID="decayed:ivor_guide_book" as const;
const GUIDEBOOK_RECEIVED_TAG="decayed:ivor_guide_book_received";

const SKYBOX_ENABLED_DP="decayed:skybox_enabled";
const STORM_FOG_ENABLED_DP="decayed:storm_fog_enabled";
const RENDER_DISTANCE_DP="decayed:skybox_render_distance";
export const RENDER_DISTANCE_PROPERTY="decayed:render_distance" as const;

export const SKYBOX_DEFAULTS={enabled:true,fog:true,renderDistance:12,minRenderDistance:8,maxRenderDistance:76} as const;
const clamp=(value:number,min:number,max:number):number=>Math.max(min,Math.min(max,value));

export const getSkyboxEnabled=(player:Player):boolean=>{
  try{
    const value=player.getDynamicProperty(SKYBOX_ENABLED_DP);
    return typeof value==="boolean"?value:SKYBOX_DEFAULTS.enabled;
  }catch{return SKYBOX_DEFAULTS.enabled}
};

export const setSkyboxEnabled=(player:Player,enabled:boolean):void=>{
  try{player.setDynamicProperty(SKYBOX_ENABLED_DP,enabled)}catch{}
};

export const getStormFogEnabled=(player:Player):boolean=>{
  try{
    const value=player.getDynamicProperty(STORM_FOG_ENABLED_DP);
    return typeof value==="boolean"?value:SKYBOX_DEFAULTS.fog;
  }catch{return SKYBOX_DEFAULTS.fog}
};

export const setStormFogEnabled=(player:Player,enabled:boolean):void=>{
  try{player.setDynamicProperty(STORM_FOG_ENABLED_DP,enabled)}catch{}
};

export const getSkyboxRenderDistance=(player:Player):number=>{
  try{
    const value=player.getProperty(RENDER_DISTANCE_PROPERTY);
    if(typeof value==="number"&&Number.isFinite(value))return clamp(Math.round(value),SKYBOX_DEFAULTS.minRenderDistance,SKYBOX_DEFAULTS.maxRenderDistance);
  }catch{}
  try{
    const value=player.getDynamicProperty(RENDER_DISTANCE_DP);
    if(typeof value==="number"&&Number.isFinite(value))return clamp(Math.round(value),SKYBOX_DEFAULTS.minRenderDistance,SKYBOX_DEFAULTS.maxRenderDistance);
  }catch{}
  return SKYBOX_DEFAULTS.renderDistance;
};

export const setSkyboxRenderDistance=(player:Player,value:number):void=>{
  const renderDistance=clamp(Math.round(value),SKYBOX_DEFAULTS.minRenderDistance,SKYBOX_DEFAULTS.maxRenderDistance);
  try{player.setDynamicProperty(RENDER_DISTANCE_DP,renderDistance)}catch{}
  try{player.setProperty(RENDER_DISTANCE_PROPERTY,renderDistance)}catch{}
};

export const resetSkyboxPreferences=(player:Player):void=>{
  try{player.setDynamicProperty(SKYBOX_ENABLED_DP,undefined)}catch{}
  try{player.setDynamicProperty(STORM_FOG_ENABLED_DP,undefined)}catch{}
  try{player.setDynamicProperty(RENDER_DISTANCE_DP,undefined)}catch{}
  try{player.setProperty(RENDER_DISTANCE_PROPERTY,SKYBOX_DEFAULTS.renderDistance)}catch{}
};

const notify=(player:Player,text:string):void=>{
  try{player.onScreenDisplay.setActionBar(`§a${text}§r`)}catch{}
};

/** Gives the guidebook once per player per world, including players from older saves after upgrading. */
export const ensureGuidebook=(player:Player):void=>{
  if(!player?.isValid)return;
  try{if(player.hasTag(GUIDEBOOK_RECEIVED_TAG))return}catch{}

  const book=new ItemStack(GUIDEBOOK_ID,1);
  let delivered=false;
  try{
    const container=player.getComponent("minecraft:inventory")?.container;
    if(container){
      const leftover=container.addItem(book);
      if(leftover){player.dimension.spawnItem(leftover,player.location)}
      delivered=true;
    }
  }catch{}

  if(!delivered){
    try{player.dimension.spawnItem(book,player.location);delivered=true}catch{}
  }

  if(delivered)try{player.addTag(GUIDEBOOK_RECEIVED_TAG)}catch{}
};

const showAbout=async(player:Player):Promise<void>=>{
  const form=new ActionFormData()
    .title("§6Ivor's Guide Book§r")
    .body(
      "§fStorm Visuals§r\n\n"+
      "The custom skybox follows the active Wither Storm phase for this player only. "+
      "Storm fog uses the CWSBP-style phase bands, adapted to Decayed Reality's finer evolution ladder.\n\n"+
      "§eImportant:§r Decayed phase 5.0 through 5.5 is treated as the CWSBP 5.25 fog band."
    )
    .button("§fBack§r","textures/guide/back");
  try{await form.show(player)}catch{}
  if(player.isValid)void showGuidebook(player);
};

const showSkyboxSettings=async(player:Player):Promise<void>=>{
  const form=new ModalFormData()
    .title("§5Storm Skybox & Fog§r")
    .toggle("Custom Wither Storm skybox",{defaultValue:getSkyboxEnabled(player)})
    .toggle("CWSBP-style storm fog",{defaultValue:getStormFogEnabled(player)})
    .slider(
      "Skybox render distance",
      SKYBOX_DEFAULTS.minRenderDistance,
      SKYBOX_DEFAULTS.maxRenderDistance,
      {defaultValue:getSkyboxRenderDistance(player),valueStep:1}
    )
    .submitButton("Save");

  let response:Awaited<ReturnType<ModalFormData["show"]>>;
  try{response=await form.show(player)}catch{return}
  if(!player.isValid)return;
  if(response.canceled){void showGuidebook(player);return}

  const values=response.formValues??[];
  const skybox=typeof values[0]==="boolean"?values[0]:getSkyboxEnabled(player);
  const fog=typeof values[1]==="boolean"?values[1]:getStormFogEnabled(player);
  const renderDistance=typeof values[2]==="number"?values[2]:getSkyboxRenderDistance(player);

  setSkyboxEnabled(player,skybox);
  setStormFogEnabled(player,fog);
  setSkyboxRenderDistance(player,renderDistance);
  notify(player,"Storm visual settings saved");
  void showGuidebook(player);
};

const showReset=async(player:Player):Promise<void>=>{
  const form=new ActionFormData()
    .title("§cReset Storm Visuals§r")
    .body("Reset your skybox, fog and render-distance preferences to Decayed Reality defaults?")
    .button("§cReset§r")
    .button("§fCancel§r");
  let response:Awaited<ReturnType<ActionFormData["show"]>>;
  try{response=await form.show(player)}catch{return}
  if(!player.isValid)return;
  if(!response.canceled&&response.selection===0){resetSkyboxPreferences(player);notify(player,"Storm visual settings reset")}
  void showGuidebook(player);
};

export const showGuidebook=async(player:Player):Promise<void>=>{
  if(!player?.isValid)return;
  const form=new ActionFormData()
    .title("§6Decayed Reality v2.5§r\n§fIvor's Guide Book§r")
    .body(
      "Configure the Wither Storm's client-side skybox and phase fog.\n\n"+
      "§7These preferences are stored per player, so one player cannot change another player's visuals.§r"
    )
    .button("§5Skybox & Storm Fog§r","textures/guide/settings")
    .button("§fHow phase visuals work§r","textures/guide/info_lore")
    .button("§cReset visual settings§r","textures/guide/back")
    .button("§fClose§r");

  let response:Awaited<ReturnType<ActionFormData["show"]>>;
  try{response=await form.show(player)}catch{return}
  if(!player.isValid||response.canceled)return;
  if(response.selection===0)return void showSkyboxSettings(player);
  if(response.selection===1)return void showAbout(player);
  if(response.selection===2)return void showReset(player);
};

world.afterEvents.itemUse.subscribe(({source,itemStack})=>{
  if(!(source instanceof Player)||itemStack?.typeId!==GUIDEBOOK_ID)return;
  system.run(()=>void showGuidebook(source));
});

world.afterEvents.playerSpawn.subscribe(({player,initialSpawn})=>{
  if(!initialSpawn)return;
  system.runTimeout(()=>ensureGuidebook(player),5);
});
