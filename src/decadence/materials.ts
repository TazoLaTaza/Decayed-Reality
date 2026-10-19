import {DECADENCE_PALETTE,DECADENCE_NATURAL_SOURCE_IDS,DECADENCE_CORRUPTED_IDS} from "./palette.js";
import type {DecadencePaletteEntry} from "./palette.js";
import type {Position} from "./network.js";
import {decadenceNoise,witheredTerritory} from "./biomes.js";
export type DecadenceSourceFamily="grass"|"soil"|"gravel"|"sand"|"stone"|"wood"|"other";
export const forbiddenDecadenceTerrain=(id:string):boolean=>/mushroom|root_patch|flesh|stalagmite/.test(id);
const soil=["minecraft:dirt","minecraft:clay","minecraft:gravel","minecraft:mud"];
export const DECADENCE_MATERIAL_RULES={
 grass:{sources:["minecraft:grass","minecraft:grass_block","minecraft:moss_block"],variants:soil},
 soil:{sources:["minecraft:dirt","minecraft:coarse_dirt","minecraft:rooted_dirt","minecraft:podzol","minecraft:mycelium","minecraft:mud","minecraft:clay"],variants:soil},
 gravel:{sources:["minecraft:gravel"],variants:["minecraft:dirt","minecraft:mud"]},
 sand:{sources:["minecraft:sand","minecraft:red_sand"],variants:[]},
 stone:{sources:[],variants:["minecraft:stone","minecraft:andesite"]},
 wood:{sources:[],variants:[]},other:{sources:[],variants:[]}
} satisfies Record<DecadenceSourceFamily,{sources:string[];variants:string[]}>;
export const decadenceSourceFamily=(source:string):DecadenceSourceFamily=>{
 for(const [family,rule]of Object.entries(DECADENCE_MATERIAL_RULES))if((rule.sources as string[]).includes(source))return family as DecadenceSourceFamily;
 return DECADENCE_NATURAL_SOURCE_IDS.has(source)?"stone":/wood|log|plank|stem|hyphae/.test(source)?"wood":"other";
};
export const materialHash=(x:number,y:number,z:number,seed:number):number=>{let h=Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791)^Math.imul(seed,2654435761);h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return(h^(h>>>16))>>>0};
const soilStainSeed=(pos:Position,seed:number):number|undefined=>{
 const gx=Math.floor(pos.x/24),gz=Math.floor(pos.z/24);
 for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
  const h=materialHash(gx+dx,0,gz+dz,seed+137);if(h%3)continue;
  const x=(gx+dx)*24+4+(h>>>4)%16,z=(gz+dz)*24+4+(h>>>12)%16,angle=(h%360)*Math.PI/180,px=pos.x-x,pz=pos.z-z;
  const u=(px*Math.cos(angle)+pz*Math.sin(angle))/1.35+(decadenceNoise(pos.x/5,pos.z/5,seed+71)-.5)*3,v=(-px*Math.sin(angle)+pz*Math.cos(angle))*1.35;
  const radius=(3+(h>>>20)%3)*Math.sqrt(3),border=(decadenceNoise(pos.x/3,pos.z/3,seed+19)-.5)*3;
  if(Math.hypot(u,v)<radius+border)return h;
 }
};
export const soilStain=(pos:Position,seed:number):boolean=>soilStainSeed(pos,seed)!==undefined;
export const selectDecadenceMaterial=(source:string,pos:Position,seed:number):{entry:DecadencePaletteEntry;family:DecadenceSourceFamily;variant:boolean}|undefined=>{
 let primary=DECADENCE_PALETTE[source];const family=decadenceSourceFamily(source);if(!primary||forbiddenDecadenceTerrain(primary.id))return;
 const withered=witheredTerritory(pos,seed),counterpart=(entry:DecadencePaletteEntry):DecadencePaletteEntry=>{const id=entry.id==="decayed:decayed_sand"?"decayed:withered_sand_block":entry.id.replace(":decayed_",":withered_");return withered&&DECADENCE_CORRUPTED_IDS.has(id)?{...entry,id}:entry};primary=counterpart(primary);
 const variants=DECADENCE_MATERIAL_RULES[family].variants.map(id=>DECADENCE_PALETTE[id]).filter(entry=>entry&&!forbiddenDecadenceTerrain(entry.id)).map(counterpart).filter(entry=>entry.id!==primary.id);
 const stain=variants.length&&DECADENCE_NATURAL_SOURCE_IDS.has(source)&&!Object.keys(primary.states).length?soilStainSeed(pos,seed):undefined;
 if(stain!==undefined)return{entry:variants[(stain>>>8)%variants.length],family,variant:true};
 return{entry:primary,family,variant:false};
};
