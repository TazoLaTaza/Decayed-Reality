import { world, system } from "@minecraft/server";
import { sbGet, sbSet, sbAdd, sbObj } from "../core/world.js";

// Re-export for other files that import from here
export { sbGet, sbSet, sbAdd, sbObj };

export const norm=v=>{const l=Math.sqrt(v.x*v.x+v.y*v.y+v.z*v.z);return l?{x:v.x/l,y:v.y/l,z:v.z/l}:{x:0,y:0,z:0}};
export const add=(a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
export const scale=(v,s)=>({x:v.x*s,y:v.y*s,z:v.z*s});
export function caretAxesFromForward(forwardDir){
  const f=norm(forwardDir),pitch=-Math.asin(f.y),yaw=Math.atan2(f.x,f.z);
  const forward=norm({x:Math.cos(pitch)*Math.sin(yaw),y:-Math.sin(pitch),z:Math.cos(pitch)*Math.cos(yaw)});
  let right=norm({x:Math.sin(yaw-Math.PI/2),y:0,z:Math.cos(yaw-Math.PI/2)});
  if(Math.abs(right.x)<1e-6&&Math.abs(right.y)<1e-6&&Math.abs(right.z)<1e-6) right={x:1,y:0,z:0};
  const up=norm({x:-Math.sin(pitch)*Math.sin(yaw),y:Math.cos(pitch),z:-Math.sin(pitch)*Math.cos(yaw)});
  return {forward,right,up};
}
