import type { Block, Entity, Vector3 } from "@minecraft/server";

export type AxisSurfaceHit={block:Block;direction:Vector3;distance:number};

const AXES:readonly Vector3[]=[
  {x:1,y:0,z:0},{x:-1,y:0,z:0},
  {x:0,y:1,z:0},{x:0,y:-1,z:0},
  {x:0,y:0,z:1},{x:0,y:0,z:-1}
];

const valid=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch{return false}};
const blockDistance=(origin:Vector3,block:Block):number=>{
  const center={x:block.x+0.5,y:block.y+0.5,z:block.z+0.5};
  return Math.hypot(center.x-origin.x,center.y-origin.y,center.z-origin.z);
};

/** Finds the nearest solid, non-liquid surface on the six world axes around an entity. */
export const findNearestAxisSurface=(entity:Entity,maxDistance:number):AxisSurfaceHit|undefined=>{
  if(!valid(entity)||maxDistance<=0)return undefined;
  const origin={...entity.location};let nearest:AxisSurfaceHit|undefined;
  for(const direction of AXES)try{
    const hit=entity.dimension.getBlockFromRay(origin,direction,{maxDistance,includeLiquidBlocks:false,includePassableBlocks:false});
    const block=hit?.block;if(!block||block.isAir||block.isLiquid)continue;
    const distance=blockDistance(origin,block);
    if(distance<=maxDistance&&(!nearest||distance<nearest.distance))nearest={block,direction,distance};
  }catch{}
  return nearest;
};

export const hasAxisSurfaceWithin=(entity:Entity,maxDistance:number):boolean=>!!findNearestAxisSurface(entity,maxDistance);
export const pointWithinRadius=(origin:Vector3,point:Vector3,radius:number):boolean=>(origin.x-point.x)**2+(origin.y-point.y)**2+(origin.z-point.z)**2<=radius*radius;
