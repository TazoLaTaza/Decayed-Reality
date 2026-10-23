import {materialHash} from "./materials.js";
import {DECADENCE_VEGETATION,DECADENCE_VEGETATION_SUPPORT} from "./vegetation.js";
import type {DecadenceBiome} from "./palette.js";
import {corruptionHash} from "./stamps.js";
import {isSurfaceLayer,veinStates,VEIN_FACES} from "./fleshVeins.js";
const weight=(id:string,_biome:DecadenceBiome):number=>id.endsWith("decayed_root_grass")?60:id.endsWith("withered_vine")?24:id.endsWith("rotted_vine")?8:id.endsWith("mushroom")?.6:id.endsWith("tentacle_foliage")?5:id.endsWith("decayed_eye")?1:id.endsWith("watcher_flower")?.5:id.endsWith("flesh_sprout")?2:3;
export const decadenceVegetationFor=(support:string,face:string,waterlogged:boolean,seed?:number,biome:DecadenceBiome="soil")=>{
 if(waterlogged||!DECADENCE_VEGETATION_SUPPORT.has(support))return;
 const soil=/:(decayed|withered)_(dirt|grass|mud|moss_block)$/.test(support);
 const choices=DECADENCE_VEGETATION.filter(entry=>(entry.faces as readonly string[]).includes(face)&&entry.support===(face==="up"&&soil?"soil":"cube"));
 let entry=choices[0];if(seed!==undefined&&choices.length){let cursor=corruptionHash(seed,0,0,113)/4294967296*choices.reduce((n,entry)=>n+weight(entry.id,biome),0);for(const choice of choices){cursor-=weight(choice.id,biome);entry=choice;if(cursor<0)break}}if(!entry)return;
 const placementStates:Record<string,string|number|boolean>={};
 if("minecraft:block_face" in entry.states)placementStates["minecraft:block_face"]=face;
 if(isSurfaceLayer(entry.id))Object.assign(placementStates,veinStates(1<<(VEIN_FACES.indexOf(face as typeof VEIN_FACES[number])^1)),{"decayed:variant":(seed??0)%4});
 if("minecraft:cardinal_direction" in entry.states)placementStates["minecraft:cardinal_direction"]=["north","east","south","west"][((seed??0)>>>0)%4];
 return {...entry,placementStates};
};

export const decadenceFloraEligible=(pos:{x:number;y:number;z:number},seed:number,density:number):boolean=>{const value=materialHash(pos.x,0,pos.z,seed+919);if(value/4294967296>=Math.max(0,Math.min(.12,density)))return false;for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++)if((dx||dz)&&materialHash(pos.x+dx,0,pos.z+dz,seed+919)<=value)return false;return true};
