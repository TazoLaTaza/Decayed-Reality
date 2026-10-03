import { Player, system } from "@minecraft/server";
import type { Entity, Vector2, Vector3 } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clamp, distSq } from "./math.js";
import { headStates } from "./state.js";
import { advanceTiltMotion, attachmentFrame, makeTiltMotion, STORM_TILT_DEFAULTS } from "./orientationMath.js";
import type { AttachmentFrame, TiltConfig, TiltMotion } from "./orientationMath.js";
import { STORM_TILT_RANGES } from "./orientationConfig.js";

// Dragon's 32 property slots are full. These channels have disjoint body/head roles.
export const BODY_PITCH_PROPERTY="decayed:head_aim_pitch",BODY_ROLL_PROPERTY="decayed:head_aim_yaw",HEAD_ROLL_PROPERTY="decayed:proc_scale_x";
export const STORM_TILT_DEBUG_TAG="decayed:storm_tilt_debug";
type OrientationState={entity:Entity;motion:TiltMotion;frame:AttachmentFrame;lastSeen:number;dimensionId:string;active:boolean};
export const stormOrientations=new Map<string,OrientationState>();
let cachedConfig:TiltConfig={...STORM_TILT_DEFAULTS},configTick=-Infinity;
export const stormTiltConfig=(tick:number):TiltConfig=>{
 if(tick-configTick<20)return cachedConfig;
 configTick=tick;
 const number=(key:keyof typeof STORM_TILT_RANGES,fallback:number):number=>{const value=Number(Config.get(`flight.tilt.${key}`,fallback)),[min,max]=STORM_TILT_RANGES[key];return Number.isFinite(value)?clamp(value,min,max):fallback;};
 const d=STORM_TILT_DEFAULTS;
 cachedConfig={enabled:Config.get("flight.tilt.enabled",d.enabled)===true,maxRoll:number("max_roll",d.maxRoll),maxPitch:number("max_pitch",d.maxPitch),turnGain:number("turn_gain",d.turnGain),accelerationGain:number("acceleration_gain",d.accelerationGain),minSpeed:number("min_speed",d.minSpeed),referenceSpeed:number("reference_speed",d.referenceSpeed),targetHalfLife:number("target_half_life",d.targetHalfLife),responseHalfLife:number("response_half_life",d.responseHalfLife),maxAngularVelocity:number("max_angular_velocity",d.maxAngularVelocity),maxAngularAcceleration:number("max_angular_acceleration",d.maxAngularAcceleration),teleportDistance:number("teleport_distance",d.teleportDistance)};
 if(Config.get<string>("flight.tilt.mode","auto")==="manual"){
  const pitch=Number(Config.get("flight.tilt.manual_pitch",0)),roll=Number(Config.get("flight.tilt.manual_roll",0));
  cachedConfig.manual={pitch:Number.isFinite(pitch)?clamp(pitch,-cachedConfig.maxPitch,cachedConfig.maxPitch):0,roll:Number.isFinite(roll)?clamp(roll,-cachedConfig.maxRoll,cachedConfig.maxRoll):0};
 }
 return cachedConfig;
};
export const syncOrientationProperty=(entity:Entity,key:string,value:number,epsilon=.005):void=>{
 const current=entity.getProperty(key);if(typeof current!=="number")return;
 if(Math.abs(current-value)>epsilon)entity.setProperty(key,value);
};
export const updateStormOrientation=(storm:Entity,origin:Vector3,raw:Vector2,legacy:Vector2,tick:number):AttachmentFrame=>{
 const config=stormTiltConfig(tick),skin=storm.getComponent("minecraft:skin_id")?.value??0,eligible=storm.typeId==="minecraft:ender_dragon"&&(skin===1||skin===3)&&!storm.getProperty("decayed:catalyst")&&!storm.getComponent("minecraft:is_chested")&&(storm.getComponent("minecraft:health")?.currentValue??1)>0&&Number(storm.getProperty("decayed:death")??0)===0&&storm.getProperty("decayed:storm_cycles")!=="play_dead";
 let state=stormOrientations.get(storm.id);
 if(!state||state.dimensionId!==storm.dimension.id){state={entity:storm,motion:makeTiltMotion(raw,origin,tick),frame:attachmentFrame(origin,legacy),lastSeen:tick,dimensionId:storm.dimension.id,active:false};stormOrientations.set(storm.id,state);}
 if(!eligible)state.motion=makeTiltMotion(raw,origin,tick);
 else advanceTiltMotion(state.motion,raw,origin,tick,config);
 const active=eligible&&(config.enabled||state.motion.pitch!==0||state.motion.roll!==0);
 const pitch=Math.round(state.motion.pitch*100)/100,roll=Math.round(state.motion.roll*100)/100;
 if(eligible||state.active){syncOrientationProperty(storm,BODY_PITCH_PROPERTY,pitch);syncOrientationProperty(storm,BODY_ROLL_PROPERTY,roll);}
 state.active=active;state.frame=attachmentFrame(origin,active?raw:legacy,pitch,roll,active);state.lastSeen=tick;return state.frame;
};
export const pruneStormOrientations=(tick:number):void=>{for(const[id,state]of stormOrientations)if(!state.entity.isValid||tick-state.lastSeen>80)stormOrientations.delete(id);};
export const stormTiltFrame=(storm:Entity,origin:Vector3,rotation:Vector2):AttachmentFrame|undefined=>{
 const state=stormOrientations.get(storm.id);if(!state?.active)return;
 return attachmentFrame(origin,rotation,Math.round(state.motion.pitch*100)/100,Math.round(state.motion.roll*100)/100,true);
};
export const stormTiltDiagnostic=(storm:Entity)=>{
 const state=stormOrientations.get(storm.id);if(!state)return undefined;
 const m=state.motion;return{stormId:storm.id,active:state.active,mode:cachedConfig.manual?"manual":"auto",yaw:m.yaw,pitch:m.pitch,roll:m.roll,targetPitch:m.targetPitch,targetRoll:m.targetRoll,angularVelocity:{pitch:m.pitchVelocity,roll:m.rollVelocity},previous:m.previous,interpolation:{kind:"limited exponential response",tick:m.lastTick,responseHalfLife:cachedConfig.responseHalfLife,progress:1-Math.pow(.5,1/cachedConfig.responseHalfLife)},pivot:state.frame.pivot,basis:state.frame.basis,heads:[...headStates.values()].filter(h=>h.stormId===storm.id&&h.entity.isValid).slice(0,3).map(h=>({headId:h.entity.id,localOffset:h.attachmentOffset,calculatedPosition:h.attachmentTarget,actualPosition:h.entity.location,attachmentError:h.attachmentTarget?Math.sqrt(distSq(h.attachmentTarget,h.entity.location)):null,aim:h.rotation,roll:h.roll}))};
};
export const drawStormTiltDebug=(players:readonly Player[]):void=>{
 for(const player of players){if(!player.hasTag(STORM_TILT_DEBUG_TAG))continue;
  const nearby=[...stormOrientations.values()].filter(s=>s.entity.isValid&&s.dimensionId===player.dimension.id&&distSq(s.entity.location,player.location)<96**2).sort((a,b)=>distSq(a.entity.location,player.location)-distSq(b.entity.location,player.location)).slice(0,2);
  for(const s of nearby)for(const[axis,id]of [[s.frame.basis.left,"minecraft:critical_hit_emitter"],[s.frame.basis.up,"minecraft:villager_happy"],[s.frame.basis.forward,"minecraft:endrod"]] as const)for(let i=0;i<=6;i+=2)player.dimension.spawnParticle(id,{x:s.frame.pivot.x+axis.x*i,y:s.frame.pivot.y+axis.y*i,z:s.frame.pivot.z+axis.z*i});
  const m=nearby[0]?.motion;if(m)player.onScreenDisplay.setActionBar(`Storm tilt: yaw ${m.yaw.toFixed(1)} pitch ${m.pitch.toFixed(2)} roll ${m.roll.toFixed(2)} | target ${m.targetPitch.toFixed(2)}, ${m.targetRoll.toFixed(2)} | velocity ${m.pitchVelocity.toFixed(3)}, ${m.rollVelocity.toFixed(3)}`);
 }
};
let controlsStarted=false;
export const startStormTiltControls=():void=>{
 if(controlsStarted)return;controlsStarted=true;
 system.afterEvents.scriptEventReceive.subscribe(({id,message,sourceEntity})=>{
 if(id!=="decayed:storm_tilt")return;
 try{
  const [command,...args]=message.trim().split(/\s+/),reply=(text:string)=>{const output="[Storm tilt] "+text;if(sourceEntity instanceof Player)sourceEntity.sendMessage(output);else console.warn(output);},usage="Usage: on | off | auto | strong | hold <pitch -20..20> <roll -30..30> | set <key> <number> | status | debug_on | debug_off | diagnose";
  if((command==="on"||command==="off")&&!args.length){Config.set("flight.tilt.enabled",command==="on");configTick=-Infinity;reply(`Tilting ${command==="on"?"enabled":"disabled; returning to neutral"}.`);}
  else if(command==="auto"&&!args.length){Config.set("flight.tilt.mode","auto");Config.set("flight.tilt.enabled",true);configTick=-Infinity;reply("Automatic movement tilt enabled.");}
  else if(command==="strong"&&!args.length){for(const[key,value]of Object.entries({enabled:true,mode:"auto",max_roll:20,max_pitch:8,turn_gain:8,reference_speed:.15,target_half_life:6,response_half_life:5,max_angular_velocity:.4,max_angular_acceleration:.05}))Config.set(`flight.tilt.${key}`,value);configTick=-Infinity;reply("Stronger automatic tilt enabled: bank 20 degrees, pitch 8 degrees.");}
  else if(command==="hold"&&args.length===2){
   const pitch=Number(args[0]),roll=Number(args[1]);if(!Number.isFinite(pitch)||!Number.isFinite(roll)||Math.abs(pitch)>20||Math.abs(roll)>30){reply(usage);return;}
   const config=stormTiltConfig(system.currentTick);for(const[key,value]of Object.entries({enabled:true,mode:"manual",manual_pitch:pitch,manual_roll:roll,max_pitch:Math.max(config.maxPitch,Math.abs(pitch)),max_roll:Math.max(config.maxRoll,Math.abs(roll))}))Config.set(`flight.tilt.${key}`,value);
   configTick=-Infinity;reply(`Holding pitch ${pitch}, roll ${roll} degrees on eligible storms. Smooth transition takes several seconds.`);
  }
  else if(command==="set"&&args.length===2){
   const [key,raw]=args,value=Number(raw);if(!Object.prototype.hasOwnProperty.call(STORM_TILT_RANGES,key)){reply(`Unknown setting. Keys: ${Object.keys(STORM_TILT_RANGES).join(", ")}`);return;}
   const[min,max]=STORM_TILT_RANGES[key as keyof typeof STORM_TILT_RANGES];if(!Number.isFinite(value)||value<min||value>max){reply(`${key} requires a number from ${min} to ${max}.`);return;}
   Config.set(`flight.tilt.${key}`,value);configTick=-Infinity;reply(`${key} = ${value}`);
  }
  else if(command==="status"&&!args.length){const config=stormTiltConfig(system.currentTick);reply(`Enabled: ${config.enabled}; mode: ${config.manual?"manual":"auto"}; limits: pitch ${config.maxPitch}, roll ${config.maxRoll}; hold: ${config.manual?.pitch??0}, ${config.manual?.roll??0}.`);let count=0;for(const state of stormOrientations.values())if(state.entity.isValid&&(!sourceEntity||state.dimensionId===sourceEntity.dimension.id&&distSq(state.entity.location,sourceEntity.location)<160**2)){reply(`${state.entity.id}: current pitch ${state.motion.pitch.toFixed(2)}, roll ${state.motion.roll.toFixed(2)}.`);if(++count>=3)break;}if(!count)reply("No tracked eligible storms nearby.");}
  else if(sourceEntity instanceof Player&&!args.length&&(command==="debug_on"||command==="debug_off")){if(command==="debug_on")sourceEntity.addTag(STORM_TILT_DEBUG_TAG);else sourceEntity.removeTag(STORM_TILT_DEBUG_TAG);reply(`Debug ${command==="debug_on"?"enabled":"disabled"}.`);}
  else if(command==="diagnose"&&!args.length){let count=0;for(const s of stormOrientations.values())if(s.entity.isValid&&(!sourceEntity||s.dimensionId===sourceEntity.dimension.id&&distSq(s.entity.location,sourceEntity.location)<160**2)){console.warn("[Storm tilt] "+JSON.stringify(stormTiltDiagnostic(s.entity)));count++;}reply(`${count} tracked nearby storm(s); details written to Content Log.`);}
  else reply(usage);
 }catch(error){reportCaughtError("storm_head/orientation","experimental tilt control",error,{cooldownTicks:40});}
 });
};
