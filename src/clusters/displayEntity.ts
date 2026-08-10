import { EquipmentSlot, ItemStack, system } from "@minecraft/server";
import type { Block, Dimension, Entity, Vector3 } from "@minecraft/server";
import { CLUSTER_ENTITY_TYPE, CLUSTER_PROPERTIES, CLUSTER_TAGS, LIFECYCLE_CONFIG } from "./clusterConfig";
import { primeClusterState } from "./clusterData";
import { setStoredBlockData } from "./blockConversion";

export type BlockStateData=Record<string,boolean|number|string>;

const valid=(entity:Entity):boolean=>{try{return entity.isValid}catch{return false}};

const equipBlock=(entity:Entity,typeId:string,itemStack?:ItemStack):void=>{
  let stack=itemStack;
  if(!stack)try{stack=new ItemStack(typeId)}catch{}
  if(stack)try{
    const equippable=entity.getComponent("minecraft:equippable");
    if(equippable?.setEquipment(EquipmentSlot.Mainhand,stack))return;
  }catch{}
  system.run(()=>{try{if(valid(entity))entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${typeId}`)}catch{}});
};

const configureVisual=(entity:Entity,typeId:string,itemStack?:ItemStack,states?:BlockStateData):Entity=>{
  try{if(!entity.hasTag(CLUSTER_TAGS.managed))entity.addTag(CLUSTER_TAGS.managed)}catch{}
  try{entity.setProperty(CLUSTER_PROPERTIES.pullable,false)}catch{}
  setStoredBlockData(entity,typeId,states);
  equipBlock(entity,typeId,itemStack);
  return entity;
};

export const configureDisplayEntity=(entity:Entity,typeId:string,itemStack?:ItemStack,states?:BlockStateData):Entity=>{
  configureVisual(entity,typeId,itemStack,states);
  primeClusterState(entity,system.currentTick+LIFECYCLE_CONFIG.activationTicks);
  return entity;
};

/** Creates a cluster-rendered block that is never enrolled into cluster pull/fall/restoration mechanics. */
export const configureDisplayOnlyEntity=(entity:Entity,typeId:string,itemStack?:ItemStack,states?:BlockStateData):Entity=>{
  configureVisual(entity,typeId,itemStack,states);
  try{if(!entity.hasTag(CLUSTER_TAGS.displayOnly))entity.addTag(CLUSTER_TAGS.displayOnly)}catch{}
  return entity;
};

export const createDisplayEntity=(dimension:Dimension,location:Vector3,itemTypeId:string,itemStack?:ItemStack,states?:BlockStateData):Entity=>{
  const entity=dimension.spawnEntity(CLUSTER_ENTITY_TYPE,location);
  return configureDisplayEntity(entity,itemTypeId,itemStack,states);
};

export const createDisplayOnlyEntity=(dimension:Dimension,location:Vector3,itemTypeId:string,itemStack?:ItemStack,states?:BlockStateData):Entity=>{
  const entity=dimension.spawnEntity(CLUSTER_ENTITY_TYPE,location);
  return configureDisplayOnlyEntity(entity,itemTypeId,itemStack,states);
};

export const claimBlockForEntity=(entity:Entity,block:Block):boolean=>{
  if(!valid(entity)||!block?.isValid)return false;
  const typeId=block.typeId;
  let states:BlockStateData|undefined,itemStack:ItemStack|undefined;
  try{states=block.permutation.getAllStates() as BlockStateData}catch{}
  try{itemStack=block.permutation.getItemStack(1)}catch{}
  configureDisplayEntity(entity,typeId,itemStack,states);
  try{block.setType("minecraft:air");return true}catch{
    try{entity.remove()}catch{}
    return false;
  }
};

export const createClusterFromBlock=(block:Block,location:Vector3={x:block.x+0.5,y:block.y+0.5,z:block.z+0.5}):Entity|undefined=>{
  if(!block?.isValid)return undefined;
  let entity:Entity;
  try{entity=block.dimension.spawnEntity(CLUSTER_ENTITY_TYPE,location)}catch{return undefined}
  return claimBlockForEntity(entity,block)?entity:undefined;
};