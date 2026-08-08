import { Player, system, world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { MOD_ID, valid } from "./beam_filters";

const absorbed=new Map<string,{entity:Entity;source:Entity}>();
const beamedUntil=new Map<string,number>();
const BEAMED_DURATION_TICKS=20*60*60;

export const entityMap=new Map<Entity,Entity>();

const setBoolProperty=(entity:Entity,id:string,value:boolean):void=>{try{entity.setProperty(`${MOD_ID}:${id}`,value)}catch{}};
export const setBeamed=(entity:Entity,value:boolean):void=>setBoolProperty(entity,"is_beamed",value);
export const setOnBeam=(entity:Entity,value:boolean):void=>setBoolProperty(entity,"is_on_beam",value);

export const markAbsorbed=(entity:Entity,source:Entity,activeIds:Set<string>):void=>{
  if(!valid(entity)||!valid(source))return;
  absorbed.set(entity.id,{entity,source});
  entityMap.set(entity,source);
  activeIds.add(entity.id);

  try{entity.setDynamicProperty("headAbsorbId",source.id)}catch{}
  try{if(!entity.hasTag("absorbed"))entity.addTag("absorbed")}catch{}
  if(entity instanceof Player){
    setOnBeam(entity,true);
    setBeamed(entity,true);
    beamedUntil.set(entity.id,system.currentTick+BEAMED_DURATION_TICKS);
  }
};

export const releaseAbsorbed=(entity:Entity|undefined|null):void=>{
  if(!entity)return;
  try{entity.setDynamicProperty("headAbsorbId",undefined)}catch{}
  try{if(entity.hasTag("absorbed"))entity.removeTag("absorbed")}catch{}
  if(entity instanceof Player)setOnBeam(entity,false);
  try{entityMap.delete(entity)}catch{}
};

export const cleanupAbsorbed=(activeIds:Set<string>):void=>{
  for(const [id,rec] of absorbed){
    if(activeIds.has(id)&&valid(rec.entity))continue;
    releaseAbsorbed(rec.entity);
    absorbed.delete(id);
  }

  for(const [entity,source] of entityMap){
    if(valid(entity)&&valid(source)&&activeIds.has(entity.id))continue;
    entityMap.delete(entity);
  }
};

const clearBeamed=(player:Player):void=>{
  beamedUntil.delete(player.id);
  setOnBeam(player,false);
  setBeamed(player,false);
};

system.runInterval(()=>{
  const tick=system.currentTick,players=world.getAllPlayers(),live=new Set(players.map(player=>player.id));
  for(const player of players){
    const until=beamedUntil.get(player.id);
    if(until!==undefined&&tick>=until)clearBeamed(player);
  }
  for(const id of [...beamedUntil.keys()])if(!live.has(id))beamedUntil.delete(id);
},200);

try{world.afterEvents.entityDie.subscribe(({deadEntity})=>{if(deadEntity instanceof Player)clearBeamed(deadEntity)})}catch{}
try{world.afterEvents.playerSpawn.subscribe(({player,initialSpawn})=>{if(!initialSpawn)clearBeamed(player)})}catch{}
