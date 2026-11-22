export const BOWELS_DIMENSION="decayed:bowels";
export const BOWELS_SPACING=8192,BOWELS_TILE=32,BOWELS_Y=64,BOWELS_FALL_Y=40,MAX_BOWELS_INSTANCES=256;
export type BowelsModuleKind="core"|"cavity"|"hall"|"cavern"|"organ"|"lobe";
export interface BowelsModule{id:string;x:number;z:number;level:number;kind:BowelsModuleKind;}
export interface BowelsReturn{version:1;instance:string;owner:string;dimension:string;position:{x:number;y:number;z:number};pending?:number;}
export const bowelsLevel=(skin:number,variant:number,catalyst=false):number=>catalyst?0:skin===3?5:variant>=12?4:variant>=7?3:variant>=4?2:1;
export const bowelsOrigin=(index:number)=>({x:(index%16)*BOWELS_SPACING+4096,y:BOWELS_Y,z:Math.floor(index/16)*BOWELS_SPACING+4096});
const RADII=[0,1,2,3,4,6] as const;
export const bowelsModules=(level:number):BowelsModule[]=>{
 const modules:BowelsModule[]=[];
 for(let ring=0;ring<=RADII[Math.max(0,Math.min(5,Math.floor(level)))];ring++)for(let x=-ring;x<=ring;x++)for(let z=-ring;z<=ring;z++){
  if(Math.abs(x)+Math.abs(z)!==ring)continue;
  const first=RADII.findIndex(radius=>radius>=ring),kind:BowelsModuleKind=ring===0?"core":first===1?"cavity":first===2?"hall":first===3?"cavern":first===4?"organ":"lobe";
  modules.push({id:x+","+z,x:x*BOWELS_TILE,z:z*BOWELS_TILE,level:first,kind});
 }
 return modules;
};
export const bowelsTile=(origin:{x:number;z:number},position:{x:number;z:number}):string=>Math.floor((position.x-origin.x+16)/32)+","+Math.floor((position.z-origin.z+16)/32);
export const parseBowelsReturn=(raw:unknown):BowelsReturn|undefined=>{
 if(typeof raw!=="string")return;
 try{const v=JSON.parse(raw) as BowelsReturn;if(v.version===1&&typeof v.instance==="string"&&typeof v.owner==="string"&&typeof v.dimension==="string"&&v.dimension!==BOWELS_DIMENSION&&v.position&&[v.position.x,v.position.y,v.position.z].every(Number.isFinite)&&Math.abs(v.position.x)<30_000_000&&Math.abs(v.position.z)<30_000_000&&(v.pending===undefined||Number.isFinite(v.pending)))return v}catch{}
};
<<<<<<< HEAD

// Hand-built Bowels Cavern Metadata extracted from b.mcworld
export const BOWELS_CAVERN_ORIGIN_MIN = { x: 369, y: 62, z: 390 } as const;
export const BOWELS_CAVERN_ORIGIN_MAX = { x: 597, y: 202, z: 449 } as const;
export const BOWELS_CAVERN_SIZE = { x: 229, y: 141, z: 60 } as const;
export const BOWELS_COMMAND_BLOCK_REL = { x: 114, y: 10, z: 32 } as const;
export const BOWELS_LANDING_REL = { x: 112.5, y: 1, z: 44.5 } as const;

export interface BowelsCavernTileMeta {
  readonly id: string;
  readonly name: string;
  readonly file: string;
  readonly size: readonly [number, number, number];
  readonly offset: readonly [number, number, number];
  readonly nonAirBlocks: number;
}

export const BOWELS_CAVERN_TILES: readonly BowelsCavernTileMeta[] = [
  { id: "decayed:bowels/tile_0", name: "tile_0", file: "tile_0.mcstructure", size: [64, 141, 60], offset: [0, 0, 0], nonAirBlocks: 4070 },
  { id: "decayed:bowels/tile_1", name: "tile_1", file: "tile_1.mcstructure", size: [64, 141, 60], offset: [64, 0, 0], nonAirBlocks: 14371 },
  { id: "decayed:bowels/tile_2", name: "tile_2", file: "tile_2.mcstructure", size: [64, 141, 60], offset: [128, 0, 0], nonAirBlocks: 5261 },
  { id: "decayed:bowels/tile_3", name: "tile_3", file: "tile_3.mcstructure", size: [37, 141, 60], offset: [192, 0, 0], nonAirBlocks: 2745 }
] as const;

=======
>>>>>>> parent of 3bf12f08 (e)
