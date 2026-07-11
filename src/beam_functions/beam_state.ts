import { Player } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { MOD_ID, valid } from "./beam_filters";

const absorbed=new Map<string,{entity:Entity;source:Entity}>();

export const entityMap=new Map<Entity,Entity>();

export const setBeamed=(entity:Entity,value:boolean):void=>{
  try{entity.setProperty(`${MOD_ID}:is_beamed`,value)}catch{}
};

export const markAbsorbed=(entity:Entity,source:Entity,activeIds:Set<string>):void=>{
  if(!valid(entity)||!valid(source))return;
  absorbed.set(entity.id,{entity,source});
  entityMap.set(entity,source);
  activeIds.add(entity.id);

  try{entity.setDynamicProperty("headAbsorbId",source.id)}catch{}
  try{if(!entity.hasTag("absorbed"))entity.addTag("absorbed")}catch{}
  if(entity instanceof Player)setBeamed(entity,true);
};

export const releaseAbsorbed=(entity:Entity|undefined|null):void=>{
  if(!entity)return;
  try{entity.setDynamicProperty("headAbsorbId",undefined)}catch{}
  try{if(entity.hasTag("absorbed"))entity.removeTag("absorbed")}catch{}
  if(entity instanceof Player)setBeamed(entity,false);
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
