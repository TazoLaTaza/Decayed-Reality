import type { Vector3 } from "@minecraft/server";
import { attachmentFrame,carryAttachment } from "../storm_head/orientationMath.js";
import type { AttachmentFrame } from "../storm_head/orientationMath.js";
type XYZ = [number, number, number];
export type SkeletonBone = { name: string; parent: string | null; pivot: XYZ; rotation: XYZ };
export type SkeletonTransform = { rotation: XYZ; position: XYZ; scale: XYZ };
const reflected = (v: XYZ): Vector3 => ({ x: v[0], y: v[1], z: -v[2] });
export type SkeletonCache = {
  bones: ReadonlySet<string>;
  matrices: Map<string, number[]>;
  localBones: ReadonlySet<string>;
  locals: Map<string, number[]>;
  outer?: number[];
};
export const stormSkeleton=(map:ReadonlyMap<string,SkeletonBone>,origin:Vector3,orientation:{x:number;y:number},scale:number,transform:(name:string)=>SkeletonTransform,tilt?:AttachmentFrame,cache?:SkeletonCache)=>{
 const matrices=new Map<string,number[]>();
 let basis:{rotation:XYZ;scale:XYZ;matrix:number[]}|undefined;
 const affine=(rotation:XYZ,scale:XYZ,pivot:Vector3,position:XYZ)=>{
  let m:number[];
  if(basis&&rotation.every((v,i)=>Object.is(v,basis!.rotation[i]))&&scale.every((v,i)=>Object.is(v,basis!.scale[i])))m=basis.matrix.slice();
  else{const [x,y,z]=rotation.map(v=>v*Math.PI/180),cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
   m=[cy*cz*scale[0],(sx*sy*cz-cx*sz)*scale[1],(cx*sy*cz+sx*sz)*scale[2],0,cy*sz*scale[0],(sx*sy*sz+cx*cz)*scale[1],(cx*sy*sz-sx*cz)*scale[2],0,-sy*scale[0],sx*cy*scale[1],cx*cy*scale[2],0];basis={rotation,scale,matrix:m};}
  m[3]=pivot.x+position[0]-m[0]*pivot.x-m[1]*pivot.y-m[2]*pivot.z;m[7]=pivot.y+position[1]-m[4]*pivot.x-m[5]*pivot.y-m[6]*pivot.z;m[11]=pivot.z+position[2]-m[8]*pivot.x-m[9]*pivot.y-m[10]*pivot.z;return m;
 };
 const outer=cache?.outer??affine([orientation.x,-orientation.y,0],[scale/16,scale/16,scale/16],{x:0,y:0,z:0},[origin.x,origin.y,origin.z]);
 if(cache)cache.outer=outer;
 const matrix=(name:string):number[]=>{
  const cached=cache?.matrices.get(name)??matrices.get(name);if(cached)return cached;const bone=map.get(name)!;let local=cache?.locals.get(name);
  if(!local){const t=transform(name);local=affine([bone.rotation[0]+t.rotation[0],-bone.rotation[1]-t.rotation[1],-bone.rotation[2]-t.rotation[2]],t.scale,reflected(bone.pivot),[t.position[0],t.position[1],-t.position[2]]);if(cache?.localBones.has(name))cache.locals.set(name,local);}
  const parent=bone.parent?matrix(bone.parent):outer;
  if(local[0]===1&&local[5]===1&&local[10]===1&&local[1]===0&&local[2]===0&&local[3]===0&&local[4]===0&&local[6]===0&&local[7]===0&&local[8]===0&&local[9]===0&&local[11]===0){(cache?.bones.has(name)?cache.matrices:matrices).set(name,parent);return parent;}
  const world=Array(12).fill(0);
  for(let row=0;row<3;row++){const at=row*4;for(let column=0;column<3;column++)world[at+column]=parent[at]*local[column]+parent[at+1]*local[4+column]+parent[at+2]*local[8+column];world[at+3]=parent[at]*local[3]+parent[at+1]*local[7]+parent[at+2]*local[11]+parent[at+3];}(cache?.bones.has(name)?cache.matrices:matrices).set(name,world);return world;
 };
 const neutral=tilt?attachmentFrame(origin,orientation,0,0,true):undefined;
 const point=(source:XYZ,name:string):Vector3=>{const p=reflected(source),m=matrix(name),result={x:m[0]*p.x+m[1]*p.y+m[2]*p.z+m[3],y:m[4]*p.x+m[5]*p.y+m[6]*p.z+m[7],z:m[8]*p.x+m[9]*p.y+m[10]*p.z+m[11]};if(tilt&&neutral)carryAttachment(result,neutral,tilt);return result;};
 return point;
};
