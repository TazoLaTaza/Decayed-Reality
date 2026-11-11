import {EntityDamageCause,GameMode,system,world} from "@minecraft/server";
import type {Entity,Player,Vector3} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {scheduleInterval} from "../core/Scheduler.js";
import {countRuntimeOperation,profileCallback} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {fluidAt,surfaceHeightAt} from "../fluids/fluid_api.js";
import {fluidKind,fluidHeight,fluidDamage,fluidImpulse} from "./fluidContact.js";
const fogs=new WeakMap<Player,string>(),damageAt=new WeakMap<Entity,number>();
let playerCursor=0,entityCursor=0;
const isFluidSurfaceEntity=(entity:Entity):boolean=>{
 if(entity.typeId.startsWith("decayed:fluid_"))return true;
 try{return entity.matches({families:["fluid_surface"]})}catch{return false}
};
const sample=(entity:Entity,p:Vector3):{id:string;top:number}|undefined=>{
 const pos={x:Math.floor(p.x),y:Math.floor(p.y),z:Math.floor(p.z)},dimension=entity.dimension;
 if(pos.y<dimension.heightRange.min||pos.y>=dimension.heightRange.max||!dimension.isChunkLoaded(pos))return;
 countRuntimeOperation("blockQueries");
 const fs=fluidAt(dimension,pos);
 if(!fs||!fluidKind(fs.type))return;
 const h=surfaceHeightAt(dimension,pos,p.x-pos.x,p.z-pos.z)
  ??fluidHeight({id:fs.type,amount:fs.amount,falling:fs.falling,covered:false});
 const top=pos.y+h;
 return p.y<top?{id:fs.type,top}:undefined;
};
const clearFog=(player:Player):void=>{
 if(!player.isValid)return;
 try{player.runCommand("fog @s remove decayed-fluid")}catch{/* ignore */}
 fogs.set(player,"");
};
const updateFog=(player:Player,id:string):void=>{
 if(fogs.get(player)===id)return;
 clearFog(player);
 if(id){try{player.runCommand(`fog @s push decayed:fluid_${id} decayed-fluid`)}catch{/* ignore */}}
 fogs.set(player,id);
};
const expose=(entity:Entity,player?:Player):void=>{
 if(!entity.isValid)return;
 if(isFluidSurfaceEntity(entity))return;
 if(!player&&entity.typeId!=="minecraft:item"&&(!entity.getComponent("minecraft:health")||entity.getComponent("minecraft:type_family")?.hasTypeFamily("inanimate")))return;
 const mode=player?.getGameMode(),immune=mode===GameMode.Creative||mode===GameMode.Spectator;
 if(mode===GameMode.Spectator){updateFog(player!,"");return}
 const p=entity.location,head=entity.getHeadLocation(),feet=sample(entity,{...p,y:p.y+.05}),body=sample(entity,{...p,y:p.y+.65}),eyes=sample(entity,head),contact=body??feet??eyes;
 if(player)updateFog(player,fluidKind(eyes?.id??"")??"");
 if(!contact)return;
 if(!immune&&entity.getComponent("minecraft:health")&&system.currentTick>=(damageAt.get(entity)??0)){
  entity.applyDamage(fluidDamage(contact.id),{cause:EntityDamageCause.contact});damageAt.set(entity,system.currentTick+20);
 }
 if(player?.isFlying)return;
 const floatingHeight=entity.typeId==="minecraft:item"?.1:Math.max(.3,Math.min(.8,(head.y-p.y)*.6));
 entity.applyImpulse(fluidImpulse(entity.getVelocity(),contact.top-p.y-floatingHeight,player?.isJumping??false,entity.isSneaking));
};
const reset=(player:Player):void=>{try{clearFog(player);damageAt.delete(player)}catch(error){reportCaughtError("content/fluids","clear immersion fog",error)}};
world.afterEvents.playerSpawn.subscribe(profileCallback("content/fluids/spawn",({player})=>reset(player)));
world.afterEvents.playerDimensionChange.subscribe(profileCallback("content/fluids/dimension",({player})=>reset(player)));
world.afterEvents.entityDie.subscribe(profileCallback("content/fluids/death",({deadEntity})=>{if(deadEntity.typeId==="minecraft:player")reset(deadEntity as Player)}));
scheduleInterval("content/fluid-contact","gameplay",()=>{
 const players=cache.players.filter(p=>p.isValid);
 for(let i=0;i<Math.min(4,players.length);i++){const player=players[playerCursor++%players.length];try{expose(player,player)}catch(error){reportCaughtError("content/fluids","player immersion",error)}}
 if(system.currentTick%4||!players.length)return;
 const player=players[entityCursor++%players.length];countRuntimeOperation("entityQueries");
 for(const entity of player.dimension.getEntities({location:player.location,maxDistance:12,closest:32,excludeFamilies:["fluid_surface"]})){
  if(entity.typeId==="minecraft:player"||entity.typeId==="minecraft:ender_dragon"||entity.typeId==="minecraft:wither"||isFluidSurfaceEntity(entity))continue;
  try{expose(entity)}catch(error){reportCaughtError("content/fluids","entity immersion",error)}
 }
},2);
