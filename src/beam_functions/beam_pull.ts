import type { Entity, Vector3 } from "@minecraft/server";
import { mag, sub } from "./beam_math";

const valid=(e:Entity|undefined|null):e is Entity=>{try{return !!e?.isValid}catch{return false}};
const targetLoc=(target:Entity|Vector3):Vector3=>"typeId" in target?target.location:target;

export const pullEntityWithVelocity=(entity:Entity,target:Entity|Vector3,strength:number,strengthY?:number,keepVelocity=false):void=>{
  if(!valid(entity))return;
  if("typeId" in target&&!valid(target))return;
  if(!keepVelocity){try{entity.clearVelocity()}catch{}}

  const eLoc=entity.location,tLoc=targetLoc(target);
  const direction=sub(tLoc,eLoc);
  const length=mag(direction);
  if(!length||!Number.isFinite(length))return;

  direction.x/=length;direction.y/=length;direction.z/=length;
  const impulse={
    x:direction.x*strength,
    y:strengthY??direction.y*strength*1.2,
    z:direction.z*strength
  };

  try{entity.applyImpulse(impulse)}catch{}
};
