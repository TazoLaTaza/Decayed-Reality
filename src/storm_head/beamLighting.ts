import { world,system } from "@minecraft/server";
import type { Dimension,Vector3,Block,Entity } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";

type Light={dimension:string;point:Vector3;owners:Set<string>;checked?:number};
type Session={dimension:string;initialY:number;light?:string;rayY?:number;updated?:number;ownerPosition?:Vector3;body?:string;entity?:Entity;signature?:string;valid?:boolean};
type Contact={block?:Block;point:Vector3;normal?:Vector3};
export const BEAM_LIGHT_CFG={enabled:true,maxLights:64,operationsPerTick:8};
const journal="decayed:beam_lights",lights=new Map<string,Light>(),sessions=new Map<string,Session>(),ended=new Map<string,string>();
let initialized=false,budgetTick=-1,budget=0,lastSaved:string|undefined;
const key=(dimension:string,p:Vector3)=>`${dimension}/${p.x}/${p.y}/${p.z}`;
const integerPoint=(p:Vector3)=>p&&[p.x,p.y,p.z].every(Number.isInteger);
const save=()=>{const value=JSON.stringify({version:2,lights:[...lights.values()].map(l=>({dimension:l.dimension,point:l.point})),sessions:[...sessions].map(([owner,s])=>({owner,dimension:s.dimension,initialY:s.initialY,light:s.light,body:s.body,ownerPosition:s.ownerPosition}))});if(value!==lastSaved){world.setDynamicProperty(journal,value);lastSaved=value}};
const initialize=()=>{
 if(initialized)return;initialized=true;const value=world.getDynamicProperty(journal);if(typeof value!=="string")return;
 try{const data=JSON.parse(value),cells=Array.isArray(data)?data:data.lights;
  for(const l of (Array.isArray(cells)?cells:[]).slice(0,BEAM_LIGHT_CFG.maxLights))if(typeof l.dimension==="string"&&integerPoint(l.point))lights.set(key(l.dimension,l.point),{dimension:l.dimension,point:l.point,owners:new Set()});
  for(const s of (Array.isArray(data.sessions)?data.sessions:[]).slice(0,BEAM_LIGHT_CFG.maxLights))if(typeof s.owner==="string"&&typeof s.dimension==="string"&&Number.isInteger(s.initialY)){
   const light=typeof s.light==="string"?lights.get(s.light):undefined;if(light&&(light.dimension!==s.dimension||light.point.y!==s.initialY))continue;
   sessions.set(s.owner,{dimension:s.dimension,initialY:s.initialY,light:light?s.light:undefined,body:typeof s.body==="string"?s.body:undefined,ownerPosition:integerPoint(s.ownerPosition)?s.ownerPosition:undefined});light?.owners.add(s.owner);
  }
 }catch(error){reportCaughtError("storm_head/beamLighting","restore owned light journal",error)}
};
const resetBudget=()=>{if(budgetTick!==system.currentTick){budgetTick=system.currentTick;budget=BEAM_LIGHT_CFG.operationsPerTick}};
const read=(dimension:Dimension,p:Vector3)=>{if(p.y<dimension.heightRange.min||p.y>=dimension.heightRange.max||!dimension.isChunkLoaded(p))return;return dimension.getBlock(p)};
const end=(owner:string,reason:string,persist=true)=>{const s=sessions.get(owner);if(!s)return;lights.get(s.light??"")?.owners.delete(owner);sessions.delete(owner);if(ended.size>=64)ended.delete(ended.keys().next().value!);ended.set(owner,reason);if(persist)save()};
export const syncBeamLight=(owner:string,dimension:Dimension,contact?:Contact,entity?:Entity,body?:string):void=>{
 initialize();resetBudget();let session=sessions.get(owner);
 if(session&&session.dimension!==dimension.id){end(owner,"dimension changed");session=undefined}
 if(!session&&sessions.size>=BEAM_LIGHT_CFG.maxLights)return;
 const validContact=contact?.block&&dimension.isChunkLoaded(contact.point)&&contact.block.isValid&&contact.block.dimension.id===dimension.id&&!contact.block.isAir?contact:undefined;
 if(session){session.entity=entity;session.body=body??session.body;if(entity?.isValid)session.ownerPosition={x:Math.floor(entity.location.x),y:Math.floor(entity.location.y),z:Math.floor(entity.location.z)};session.rayY=validContact?.point.y}
 if(!BEAM_LIGHT_CFG.enabled||budget<=0||!session&&!validContact)return;
 try{
  const previous=session?.light,prior=previous?lights.get(previous):undefined;
  const p=validContact?.point??prior?.point;if(!p)return;
  const n=validContact?.normal??{x:0,y:1,z:0},initial={x:Math.floor(p.x+n.x*.1),y:Math.floor(p.y+n.y*.1),z:Math.floor(p.z+n.z*.1)},y=session?.initialY??initial.y;
  const signature=key(dimension.id,{x:initial.x,y,z:initial.z});
  if(prior&&session?.signature===signature&&system.currentTick<(prior.checked??0)+20)return;
  const candidates=[{x:initial.x,y,z:initial.z}];
  for(const [x,z]of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]])candidates.push({x:initial.x+x,y,z:initial.z+z});
  for(const point of candidates){const id=key(dimension.id,point),existing=lights.get(id),block=read(dimension,point);if(!block)continue;
   if(existing&&block.typeId==="minecraft:light_block_15"||block.isAir&&(existing||lights.size<BEAM_LIGHT_CFG.maxLights)){
    const light=existing??{dimension:dimension.id,point,owners:new Set<string>()};
    const created=!session;session??={dimension:dimension.id,initialY:y,entity,body,rayY:validContact?.point.y,ownerPosition:entity?.isValid?{x:Math.floor(entity.location.x),y:Math.floor(entity.location.y),z:Math.floor(entity.location.z)}:undefined};
    const changed=created||previous!==id||!light.owners.has(owner);lights.set(id,light);sessions.set(owner,session);light.owners.add(owner);session.light=id;
    if(changed)save();
    if(block.isAir)try{block.setType("minecraft:light_block_15");budget--}catch(error){light.owners.delete(owner);session.light=previous;if(!existing)lights.delete(id);if(created)sessions.delete(owner);save();throw error}
    if(previous&&previous!==id)lights.get(previous)?.owners.delete(owner);light.checked=system.currentTick;session.updated=system.currentTick;session.signature=signature;session.valid=true;if(changed)save();return;
   }
  }
 }catch(error){reportCaughtError("storm_head/beamLighting","maintain anchored beam light",error,{cooldownTicks:100})}
};
export const cleanupBeamLights=(alive:Set<string>):void=>{
 initialize();resetBudget();const ownerCount=sessions.size,lightCount=lights.size;for(const [owner,s] of sessions){if(alive.has(owner))continue;
  const entity=s.entity??world.getEntity(owner),body=s.body?world.getEntity(s.body):undefined,dimension=world.getDimension(s.dimension);
  if(world.getDynamicProperty("decayed:removed_storm_"+owner)===true||s.body&&world.getDynamicProperty("decayed:removed_storm_"+s.body)===true){end(owner,"owner removed",false);continue}
  if(entity?.isValid&&entity.dimension.id!==s.dimension||body?.isValid&&body.dimension.id!==s.dimension){end(owner,"dimension changed",false);continue}
  if(s.ownerPosition&&!dimension.isChunkLoaded(s.ownerPosition))continue;
  if(entity?.isValid||s.entity&&!s.entity.isValid||!s.ownerPosition&&!s.body)end(owner,"beam or owner inactive",false);
 }
 for(const [id,light] of [...lights]){if(budget<=0)break;if(light.owners.size)continue;budget--;
  try{const block=read(world.getDimension(light.dimension),light.point);if(!block){lights.delete(id);lights.set(id,light);continue}
   // shortcut: identical command/other-pack light replacement has no provenance event in API 2.8; use a custom owned block if that guarantee becomes necessary.
   if(block.typeId==="minecraft:light_block_15")block.setType("minecraft:air");lights.delete(id);
  }catch(error){reportCaughtError("storm_head/beamLighting","remove retired owned light",error,{cooldownTicks:100})}
 }
 if(ownerCount!==sessions.size||lightCount!==lights.size)save();
};
const relinquish=(block:Block)=>{initialize();const id=key(block.dimension.id,block.location),light=lights.get(id);if(!light)return;for(const owner of light.owners){const s=sessions.get(owner);if(s){s.light=undefined;s.signature=undefined;s.valid=false}}lights.delete(id);save()};
world.afterEvents.playerPlaceBlock.subscribe(({block})=>relinquish(block));
world.afterEvents.playerBreakBlock.subscribe(({block})=>relinquish(block));
world.afterEvents.explosion.subscribe(({dimension})=>{for(const light of lights.values())if(light.dimension===dimension.id)light.checked=-Infinity});
export const beamLightingDiagnostics=()=>({level:15,owners:sessions.size,activeLights:[...lights.values()].filter(l=>l.owners.size).length,lights:[...lights].map(([id,l])=>({id,owners:[...l.owners],position:l.point,dimension:l.dimension,pendingCleanup:!l.owners.size})),sessions:[...sessions].map(([owner,s])=>({owner,initialY:s.initialY,rayY:s.rayY,terrainDifference:s.rayY===undefined?undefined:s.initialY-s.rayY,position:lights.get(s.light??"")?.point,valid:s.valid,lastUpdateTick:s.updated})),cleanupReasons:[...ended]});
