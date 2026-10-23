import type {Position} from "./network.js";
import {corruptionHash} from "./stamps.js";
import {DECADENCE_VEGETATION_SUPPORT} from "./vegetation.js";
import {decadenceNoise} from "./biomes.js";
export const FLESH_VEINS="decayed:withered_flesh_veins";
export const WITHERED_VINE="decayed:withered_vine";
export const ROTTED_VINE="decayed:rotted_vine";
export const decadenceVine=(pos:Position,seed:number):string=>corruptionHash(Math.floor(pos.x/4),Math.floor(pos.y/4),Math.floor(pos.z/4),seed+137)%4===0?ROTTED_VINE:WITHERED_VINE;
export const isSurfaceLayer=(type:string):boolean=>type===FLESH_VEINS||type===WITHERED_VINE||type===ROTTED_VINE;
export const vineTrail=(pos:Position,face:number,seed:number,depth:number):boolean=>{
 const density=decadenceNoise((pos.x+pos.y*.37)/5,(pos.z-pos.y*.19)/5,seed+59);
 return density>(depth<2?.3:.92)&&corruptionHash(pos.x,pos.y,pos.z,seed+face)%11!==0;
};
export const VEIN_FACES=["down","up","north","south","east","west"] as const;
export const VEIN_OFFSETS:Position[]=[{x:0,y:-1,z:0},{x:0,y:1,z:0},{x:0,y:0,z:-1},{x:0,y:0,z:1},{x:1,y:0,z:0},{x:-1,y:0,z:0}];
export const veinOffset=(pos:Position,index:number):Position=>({x:pos.x+VEIN_OFFSETS[index].x,y:pos.y+VEIN_OFFSETS[index].y,z:pos.z+VEIN_OFFSETS[index].z});
export const veinMask=(states:Record<string,string|number|boolean>):number=>{
 const explicit=VEIN_FACES.reduce((mask,face,index)=>mask|(states["decayed:"+face]===1?1<<index:0),0);
 const legacy=VEIN_FACES.indexOf(String(states["minecraft:block_face"]).toLowerCase() as typeof VEIN_FACES[number]);
 return explicit||(legacy<0?1:1<<(legacy^1));
};
export const veinStates=(mask:number):Record<string,number>=>Object.fromEntries(VEIN_FACES.map((face,index)=>["decayed:"+face,mask>>index&1]));
// Script API 2.8 has no solid-face query; accept known full cubes only.
const vanillaSupport=/^minecraft:(?:(?:grass|grass_block|dirt|coarse_dirt|rooted_dirt|podzol|mycelium|stone|cobblestone|mossy_cobblestone|deepslate|cobbled_deepslate|granite|diorite|andesite|tuff|calcite|bedrock|obsidian|crying_obsidian|netherrack|end_stone|clay|gravel|sand|red_sand|sandstone|red_sandstone|mud|packed_mud|moss_block|glass|ice|packed_ice|blue_ice|snow|bricks|stone_bricks|nether_bricks|red_nether_bricks|prismarine|dark_prismarine|sea_lantern)|[a-z_]+_(?:ore|planks|log|wood|concrete|concrete_powder|terracotta|wool)|(?:coal|iron|raw_iron|gold|raw_gold|copper|raw_copper|diamond|emerald|lapis|redstone|netherite|quartz|amethyst|bone|hay|dried_kelp|honeycomb)_block)$/;
export const veinSupport=(block:{isAir:boolean;isLiquid:boolean;isWaterlogged:boolean;typeId:string;getComponent:(id:string)=>unknown}):boolean=>!block.isAir&&!block.isLiquid&&!block.getComponent("minecraft:inventory")&&(vanillaSupport.test(block.typeId)||DECADENCE_VEGETATION_SUPPORT.has(block.typeId));
export type VeinCell={type:string;mask:number;solid:boolean;corrupted:boolean;owner?:number;terrain?:boolean;style?:number;replaceable?:boolean};
export type VeinEnvironment={read:(dimension:string,pos:Position)=>VeinCell|"defer"|"blocked";retain?:(dimension:string,pos:Position)=>boolean|"defer";valid:(owner:number)=>boolean;write:(dimension:string,pos:Position,owner:number,mask:number,type:string,style?:number)=>"placed"|"blocked"|"defer"};
export const veinAdvance=(pos:Position,owner:number,read:(pos:Position)=>ReturnType<VeinEnvironment["read"]>):boolean|"defer"=>{
 let visits=0,exhausted=false;
 const same=(a:Position,b:Position)=>a.x===b.x&&a.y===b.y&&a.z===b.z;
 const linked=(a:{layer:Position;face:number},b:{layer:Position;face:number})=>Math.abs(a.layer.x-b.layer.x)+Math.abs(a.layer.y-b.layer.y)+Math.abs(a.layer.z-b.layer.z)<=1||(a.face>>1)!==(b.face>>1);
 const nodes=(layer:Position)=>{if(++visits>96){exhausted=true;return "defer" as const}const cell=read(layer);if(cell==="defer")return cell;if(typeof cell==="string"||cell.type!==FLESH_VEINS||cell.owner!==owner)return[];const result:{layer:Position;support:Position;face:number}[]=[];for(let face=0;face<6;face++)if(cell.mask&1<<face){const support=veinOffset(layer,face),block=read(support);if(block==="defer")return block;if(typeof block!=="string"&&block.solid)result.push({layer,support,face})}return result};
 const next=(node:{layer:Position;support:Position;face:number})=>{const points:Position[]=[node.layer];for(const offset of VEIN_OFFSETS)if(offset.x*VEIN_OFFSETS[node.face].x+offset.y*VEIN_OFFSETS[node.face].y+offset.z*VEIN_OFFSETS[node.face].z===0){const p={x:node.layer.x+offset.x,y:node.layer.y+offset.y,z:node.layer.z+offset.z};points.push(p,veinOffset(p,node.face),veinOffset(p,node.face^1))}return points};
 let deferred=false;
 for(let face=0;face<6;face++){const roots=nodes(veinOffset(pos,face^1));if(roots==="defer"){if(exhausted)return "defer";deferred=true;continue}for(const root of roots){if(!same(root.support,pos))continue;for(const point of next(root)){const children=nodes(point);if(children==="defer"){if(exhausted)return "defer";deferred=true;continue}for(const child of children){if(!linked(root,child)||same(child.support,pos)||Math.abs(child.support.x-pos.x)+Math.abs(child.support.y-pos.y)+Math.abs(child.support.z-pos.z)>2)continue;for(const end of next(child)){if(same(end,root.layer))continue;const tips=nodes(end);if(tips==="defer"){if(exhausted)return "defer";deferred=true;continue}if(tips.some(tip=>linked(child,tip)&&!same(tip.support,pos)&&!same(tip.support,child.support)&&Math.abs(tip.support.x-child.support.x)+Math.abs(tip.support.y-child.support.y)+Math.abs(tip.support.z-child.support.z)<=2))return true}}}}}
 return deferred?"defer":false;
};
export const veinStyle=(pos:Position,mask:number,read:(pos:Position)=>ReturnType<VeinEnvironment["read"]>):number|"defer"=>{
 const face=VEIN_FACES.findIndex((_,i)=>!!(mask&1<<i)),axis=face>>1,tangents=VEIN_OFFSETS.filter((_,i)=>(i>>1)!==axis&&i%2===0);let neighbors=0;
 for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)if(a||b){const point={x:pos.x+a*tangents[0].x+b*tangents[1].x,y:pos.y+a*tangents[0].y+b*tangents[1].y,z:pos.z+a*tangents[0].z+b*tangents[1].z},cell=read(point);if(cell==="defer")return cell;if(typeof cell!=="string"&&(isSurfaceLayer(cell.type)&&!!(cell.mask&1<<face)||cell.solid&&cell.corrupted))neighbors++}
 return(neighbors>=7?0:neighbors>=4?1:2)*4+corruptionHash(pos.x,pos.y,pos.z,97)%4;
};
export const vineBoundaryDepth=(pos:Position,face:number,read:(pos:Position)=>ReturnType<VeinEnvironment["read"]>):number|"defer"=>{
 const tangent=VEIN_OFFSETS.filter((_,index)=>(index>>1)!==(face>>1)),inside:Position[]=[];
 const outside=(cell:ReturnType<VeinEnvironment["read"]>)=>typeof cell!=="string"&&!isSurfaceLayer(cell.type)&&!cell.corrupted&&(cell.solid||cell.type==="minecraft:air");
 for(const offset of tangent){const point={x:pos.x+offset.x,y:pos.y+offset.y,z:pos.z+offset.z},cell=read(point);if(cell==="defer")return "defer";if(outside(cell))return 0;if(typeof cell!=="string"&&cell.solid&&cell.corrupted)inside.push(point)}
 for(const point of inside)for(const offset of tangent){const next={x:point.x+offset.x,y:point.y+offset.y,z:point.z+offset.z};if(next.x===pos.x&&next.y===pos.y&&next.z===pos.z)continue;const cell=read(next);if(cell==="defer")return "defer";if(outside(cell))return 1}
 return 2;
};
type Job={dimension:string;pos:Position;owner:number;depth:number;tries:number;refresh:boolean;type:string;trail?:boolean};
export class DecadenceFleshVeins{
 private jobs=new Map<string,Job>();
 placed=0;merged=0;removed=0;rejected=0;
 get pending():number{return this.jobs.size}
 private expand(job:Job,mask:number,read:VeinEnvironment["read"]):void{if(job.depth>=2)return;const offsets=[...VEIN_OFFSETS];for(let face=0;face<6;face++)if(mask&1<<face)for(let tangent=0;tangent<6;tangent++)if((face>>1)!==(tangent>>1)){const a=VEIN_OFFSETS[face],b=VEIN_OFFSETS[tangent];offsets.push({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z})}for(const offset of offsets){const pos={x:job.pos.x+offset.x,y:job.pos.y+offset.y,z:job.pos.z+offset.z},cell=read(job.dimension,pos);if(cell==="blocked"||typeof cell!=="string"&&cell.solid)continue;this.enqueue({...job,pos,depth:job.depth+1,tries:0})}}
 private enqueue(job:Job):void{const key=job.dimension+":"+job.pos.x+","+job.pos.y+","+job.pos.z,existing=this.jobs.get(key);if(existing){if(existing.refresh||job.refresh&&!existing.trail||!job.refresh&&job.type===FLESH_VEINS&&existing.type!==FLESH_VEINS)this.jobs.set(key,job);return}if(job.refresh&&this.jobs.size>=96){this.rejected++;return}if(this.jobs.size>=128){const refresh=[...this.jobs].find(([,value])=>value.refresh);if(!job.refresh&&job.type===FLESH_VEINS&&refresh)this.jobs.delete(refresh[0]);else{this.rejected++;return}}this.jobs.set(key,job)}
 seed(dimension:string,pos:Position,owner:number,type=FLESH_VEINS,face?:number):void{if(!isSurfaceLayer(type))return;for(const i of face===undefined?[0,1,2,3,4,5]:[face^1])this.enqueue({dimension,pos:veinOffset(pos,i),owner,depth:0,tries:0,refresh:false,type})}
 trail(dimension:string,pos:Position,owner:number,type=decadenceVine(pos,owner)):void{this.changed(dimension,pos);for(let face=0;face<6;face++)this.enqueue({dimension,pos:veinOffset(pos,face^1),owner,depth:2,tries:0,refresh:false,type,trail:true});for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++)if(Math.abs(x)+Math.abs(z)<=2)this.enqueue({dimension,pos:{x:pos.x+x,y:pos.y+1,z:pos.z+z},owner,depth:2,tries:0,refresh:false,type,trail:true})}
 // shortcut: command-only support edits refresh on a later colony visit; no historical layer scan.
 changed(dimension:string,pos:Position):void{for(let i=0;i<6;i++)this.enqueue({dimension,pos:veinOffset(pos,i),owner:0,depth:2,tries:0,refresh:true,type:FLESH_VEINS});for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++)if(Math.abs(x)+Math.abs(z)<=2)this.enqueue({dimension,pos:{x:pos.x+x,y:pos.y+1,z:pos.z+z},owner:0,depth:2,tries:0,refresh:true,type:WITHERED_VINE})}
 refresh(dimension:string,pos:Position):void{this.enqueue({dimension,pos,owner:0,depth:2,tries:0,refresh:true,type:WITHERED_VINE})}
 step(env:VeinEnvironment,attempts=8):void{
  const cells=new Map<string,ReturnType<VeinEnvironment["read"]>>(),read=(dimension:string,pos:Position)=>{const key=dimension+":"+pos.x+","+pos.y+","+pos.z;let cell=cells.get(key);if(cell===undefined){cell=env.read(dimension,pos);cells.set(key,cell)}return cell};
  for(let attempt=0;attempt<Math.min(24,attempts)&&this.jobs.size;attempt++){
   let selected=this.jobs.entries().next().value!;if(attempt%2===0)for(const entry of this.jobs)if(!entry[1].refresh&&entry[1].type===FLESH_VEINS){selected=entry;break}const [key,job]=selected;this.jobs.delete(key);
   if(!job.refresh&&!env.valid(job.owner))continue;
   const retry=():void=>{if(++job.tries<120)this.enqueue(job);else this.rejected++};
   const cell=read(job.dimension,job.pos);if(cell==="defer"){retry();continue}if(cell==="blocked")continue;
   const existing=isSurfaceLayer(cell.type);
   if(job.refresh&&!existing&&cell.type==="minecraft:air"){
    let owner:number|undefined,deferred=false;
    for(let face=0;face<6;face++){const support=read(job.dimension,veinOffset(job.pos,face));if(support==="defer"){deferred=true;break}if(typeof support!=="string"&&support.corrupted&&support.solid&&support.owner&&env.valid(support.owner)){owner=support.owner;break}}
    if(deferred){retry();continue}if(!owner)continue;job.owner=owner;job.refresh=false;job.trail=true;job.type=decadenceVine(job.pos,owner);
   }
   if(job.refresh?!existing:cell.type!=="minecraft:air"&&!/^minecraft:(flowing_)?water$/.test(cell.type)&&!(job.type===FLESH_VEINS&&(cell.replaceable||existing&&cell.owner===job.owner))&&(!existing||cell.type!==job.type||cell.owner!==job.owner))continue;
   let mask=0,edge=false,defer=false;
   for(let face=0;face<6;face++){const point=veinOffset(job.pos,face),support=read(job.dimension,point);if(support==="defer"){defer=true;break}if(support==="blocked"||!support.solid)continue;if(job.trail||job.refresh&&cell.owner&&env.valid(cell.owner)&&cell.type!==FLESH_VEINS){if(!support.corrupted)continue;const depth=vineBoundaryDepth(point,face,p=>read(job.dimension,p));if(depth==="defer"){defer=true;break}if((job.trail||depth>=2)&&!vineTrail(point,face,cell.owner??job.owner,depth))continue}mask|=1<<face;if(!support.corrupted)edge=true;else if(!job.refresh&&job.type===FLESH_VEINS){const retained=env.retain?.(job.dimension,point);if(retained==="defer"){defer=true;break}if(retained)edge=true}}
   if(defer){retry();continue}
   if(job.refresh)mask&=cell.mask;
   if(cell.type===FLESH_VEINS&&cell.owner&&env.valid(cell.owner)){for(let face=0;face<6;face++)if(mask&1<<face){const point=veinOffset(job.pos,face),support=read(job.dimension,point);if(typeof support!=="string"&&support.corrupted&&corruptionHash(job.pos.x,job.pos.y,job.pos.z,cell.owner+face)%5!==0){const retain=env.retain?.(job.dimension,point);if(retain==="defer"){defer=true;break}if(!retain)mask&=~(1<<face)}}}
   else if(!existing&&(!mask||!job.trail&&!edge&&corruptionHash(job.pos.x,job.pos.y,job.pos.z,job.owner)%5!==0))continue;
   if(defer){retry();continue}
   const style=mask&&(job.refresh?cell.type:job.type)===FLESH_VEINS?veinStyle(job.pos,mask,pos=>read(job.dimension,pos)):undefined;
   if(style==="defer"){retry();continue}
   if(existing&&mask===cell.mask&&(style===undefined||cell.style===style)){if(!job.refresh)this.expand(job,mask,read);continue}
   const result=env.write(job.dimension,job.pos,job.refresh?cell.owner??0:job.owner,mask,job.refresh?cell.type:job.type,style);
   if(result==="defer"){retry();continue}if(result!=="placed"){this.rejected++;continue}
   cells.clear();if(!mask)this.removed++;else if(existing)this.merged++;else this.placed++;
   if((job.refresh?cell.type:job.type)===FLESH_VEINS)for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)if(x||y||z)this.enqueue({dimension:job.dimension,pos:{x:job.pos.x+x,y:job.pos.y+y,z:job.pos.z+z},owner:0,depth:2,tries:0,refresh:true,type:FLESH_VEINS});
   if(!job.refresh)this.expand(job,mask,read);
  }
 }
 diagnostics(){return{veinJobs:this.pending,veinLayersPlaced:this.placed,veinFacesUpdated:this.merged,veinLayersRemoved:this.removed,veinRejected:this.rejected}}
}
