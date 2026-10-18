import { ItemStack,Player,world } from "@minecraft/server";
import { ActionFormData,ModalFormData } from "@minecraft/server-ui";
import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleNextTick,scheduleTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { configBookOpen } from "../core/HudPriority.js";
import { Config } from "./config.js";
import { CONFIG_CATEGORIES,CONFIG_SCHEMA,CONFIG_PRESETS,matchingConfigPreset } from "./configSchema.js";
import type { ConfigCategory,ConfigSetting,ConfigValues,PresetName } from "./configSchema.js";
import { applyConfigSettings,canEditWorldConfig,readConfigSetting } from "./configSettings.js";

export const CONFIG_BOOK_ID="decayed:config_book";
const receivedTag="decayed:config_book_received",open=new Set<string>();
export const CONFIG_CATEGORY_ICONS:Readonly<Record<ConfigCategory,string>>={"Evolution":"evolution","Storm Behavior":"storm_behavior","Tractor Beam":"tractor_beam","Clusters":"clusters","Tentacles":"tentacles","Environment":"environment","Decadence":"decadence","Sickness":"sickness","Visuals":"visuals","Bowels":"sickness","Storm Catalyst Beacon":"storm_catalyst","Advanced / Performance":"performance"};
const format=(value:unknown):string=>typeof value==="boolean"?value?"On":"Off":String(value);
const tell=(player:Player,message:string):void=>{try{player.sendMessage(message)}catch(error){reportCaughtError("Config Book","notify player",error)}};
export const ensureConfigBook=(player:Player):void=>{
  if(!player.isValid||player.hasTag(receivedTag))return;
  try{
    const container=player.getComponent("minecraft:inventory")?.container,book=new ItemStack(CONFIG_BOOK_ID,1);
    const leftover=container?container.addItem(book):book;
    if(leftover)player.dimension.spawnItem(leftover,player.location);
    player.addTag(receivedTag);
  }catch(error){reportCaughtError("Config Book","deliver first Config Book",error)}
};
const showSetting=async(player:Player,setting:ConfigSetting):Promise<void>=>{
  const current=readConfigSetting(setting,player);
  if(setting.permission==="operator"&&!canEditWorldConfig(player)){
    await new ActionFormData().title(setting.displayName).body(`${setting.description}\n\nCurrent: ${format(current)}\n\nOnly the configuration owner or an operator may change world settings.`).button("Back").show(player);return;
  }
  if(setting.type==="number"&&setting.min===setting.max){await new ActionFormData().title(setting.displayName).body(`${setting.description}\n\nCurrent: ${format(current)}`).button("Back").show(player);return}
  const form=new ModalFormData().title(setting.displayName);
  const label=`${setting.description}${setting.requiresReload?"\nRequires reload.":""}`;
  if(setting.type==="boolean")form.toggle(label,{defaultValue:current===true});
  else form.slider(`${label}\nStored value: ${format(current)}`,setting.min,setting.max,{defaultValue:Math.max(setting.min,Math.min(setting.max,setting.min+Math.round((Number(current)-setting.min)/setting.step)*setting.step)),valueStep:setting.step});
  const response=await form.submitButton("Save").show(player);
  if(!player.isValid||response.canceled)return;
  const value=response.formValues?.[0];
  if(!applyConfigSettings(player,{[setting.key]:value} as Partial<ConfigValues>))tell(player,"§cSetting was not saved. Check permissions or the Content Log.§r");
};
const showCategory=async(player:Player,category:ConfigCategory):Promise<void>=>{
  const settings=CONFIG_SCHEMA.filter(setting=>setting.category===category);
  while(player.isValid){
    const form=new ActionFormData().title(`Config Book: ${category}`).body(category==="Visuals"?"Personal preferences. Existing saved preferences are retained.":`${category==="Advanced / Performance"?"Advanced controls affect responsiveness. Existing native work limits remain enforced.\n\n":""}${canEditWorldConfig(player)?"World settings. Changes take effect through their existing runtime owners.":"World settings are read-only. Configuration owner or operator permission is required to edit."}`);
    for(const setting of settings)form.button(`${setting.displayName}: ${format(readConfigSetting(setting,player))}`);
    const response=await form.button("Back").show(player);
    if(!player.isValid||response.canceled||response.selection===undefined||response.selection>=settings.length)return;
    await showSetting(player,settings[response.selection]);
  }
};
const showPresets=async(player:Player):Promise<void>=>{
  const names=Object.keys(CONFIG_PRESETS) as PresetName[],form=new ActionFormData().title("Config Book: Presets").body("Preview the complete changes before applying. World settings require configuration owner or operator permission. Your personal visuals are included; other players keep their preferences.");
  for(const name of names)form.button(name);
  const selected=await form.button("Back").show(player);
  if(!player.isValid||selected.canceled||selected.selection===undefined||selected.selection>=names.length)return;
  const name=names[selected.selection],values=CONFIG_PRESETS[name],changes=Object.entries(values).filter(([key,value])=>{const setting=CONFIG_SCHEMA.find(entry=>entry.key===key)!;return readConfigSetting(setting,player)!==value});
  const preview=changes.map(([key,value])=>{const setting=CONFIG_SCHEMA.find(entry=>entry.key===key)!;return `${setting.displayName}: ${format(readConfigSetting(setting,player))} -> ${format(value)}`}).join("\n");
  const canApply=canEditWorldConfig(player),confirm=new ActionFormData().title(`${name}: Preview`).body(changes.length?preview:"These settings already match this preset.");
  if(canApply&&changes.length)confirm.button("Apply preset");
  else if(!canApply)confirm.body(`${preview||"These settings already match this preset."}\n\nOnly the configuration owner or an operator may apply world presets.`);
  const response=await confirm.button("Back").show(player);
  if(!player.isValid||response.canceled||!canApply||!changes.length||response.selection!==0)return;
  tell(player,applyConfigSettings(player,values)?`§a${name} preset saved.§r`:"§cPreset was not applied. Previous world values were retained. Check permissions or the Content Log.§r");
};
export const showConfigBook=async(player:Player):Promise<void>=>{
  if(!player.isValid||open.has(player.id))return;open.add(player.id);configBookOpen.add(player.id);
  try{
    Config.ensureOwner(player);
    while(player.isValid){
      const preset=matchingConfigPreset(setting=>readConfigSetting(setting,player)),form=new ActionFormData().title("Decayed Reality: Config Book").body(`Preset: ${preset}\n\nAll settings and runtime customization live here. Ivor's Guide Book explains lore, progression and mechanics.`).button("Presets","textures/ui/config/presets");
      for(const category of CONFIG_CATEGORIES)form.button(category,"textures/ui/config/"+CONFIG_CATEGORY_ICONS[category]);
      const response=await form.button("Close").show(player);
      if(!player.isValid||response.canceled||response.selection===undefined||response.selection>CONFIG_CATEGORIES.length)return;
      if(response.selection===0)await showPresets(player);else await showCategory(player,CONFIG_CATEGORIES[response.selection-1]);
    }
  }catch(error){reportCaughtError("Config Book","show settings form",error)}finally{open.delete(player.id);configBookOpen.delete(player.id)}
};
world.afterEvents.itemUse.subscribe(profileCallback("ConfigBook/itemUse",({source,itemStack})=>{if(source instanceof Player&&itemStack.typeId===CONFIG_BOOK_ID)scheduleNextTick("ConfigBook/open","gameplay",()=>void showConfigBook(source))}));
world.afterEvents.playerSpawn.subscribe(profileCallback("ConfigBook/playerSpawn",({player,initialSpawn})=>{if(initialSpawn)scheduleTimeout("ConfigBook/delivery","gameplay",()=>ensureConfigBook(player),5)}));
