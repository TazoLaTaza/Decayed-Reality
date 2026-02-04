import { world, system } from "@minecraft/server";

const LINE="minecraft:basic_flame_particle",RING="minecraft:basic_flame_particle";
const MAX_D=120,STEP=3,RING_PTS=12,DEFAULT_RING_R=2.6;

const getSkinId=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const isValid=e=>!!e?.isValid?.();
const norm=v=>{const m=Math.hypot(v.x,v.y,v.z)||0;return (!m||!Number.isFinite(m))?{x:0,y:0,z:1}:{x:v.x/m,y:v.y/m,z:v.z/m};};
const rotToDir=r=>{const yaw=(r?.y??0)*Math.PI/180,pitch=(r?.x??0)*Math.PI/180,cp=Math.cos(pitch);return norm({x:-Math.sin(yaw)*cp,y:-Math.sin(pitch),z:Math.cos(yaw)*cp});};
const hash=s=>{let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return h>>>0;};

function draw(dim,from,dir,dist,ringR){
  for(let d=0;d<=dist;d+=STEP)try{dim.spawnParticle(LINE,{x:from.x+dir.x*d,y:from.y+dir.y*d,z:from.z+dir.z*d});}catch{}
  const ex=from.x+dir.x*dist,ey=from.y+dir.y*dist,ez=from.z+dir.z*dist;
  for(let i=0;i<RING_PTS;i++){
    const a=i/RING_PTS*Math.PI*2;
    try{dim.spawnParticle(RING,{x:ex+Math.cos(a)*ringR,y:ey,z:ez+Math.sin(a)*ringR});}catch{}
  }
}

function originFor(e){
  const l=e.location;
  if(e.typeId==="decayed:storm_head") return {x:l.x,y:l.y-3,z:l.z};
  if(e.typeId==="minecraft:ender_dragon"&&getSkinId(e)===10) return {x:l.x,y:l.y-3,z:l.z};
  return l;
}

function dirFor(e){
  if(e.typeId==="minecraft:ender_dragon"&&getSkinId(e)===10){
    let d=null;
    try{d=rotToDir(e.getRotation?.());}catch{}
    if(d) return d;
  }
  try{return norm(e.getViewDirection());}catch{return {x:0,y:0,z:1};}
}

const DIM_IDS=["overworld","nether","the_end"];

system.runInterval(()=>{
  const tick=system.currentTick;
  for(const did of DIM_IDS){
    let dim=null; try{dim=world.getDimension(did);}catch{continue;}
    let ents=[];
    try{ents=dim.getEntities({tags:["beam_debug"]});}catch{ents=[];}
    if(!ents?.length) continue;
    for(const e of ents){
      if(!isValid(e)) continue;
      const tid=e.typeId;
      if(tid!=="decayed:storm_head"&&tid!=="decayed:commanded_wither"&&tid!=="minecraft:ender_dragon") continue;
      if(tick%2&&((hash(e.id)+tick)&1)) continue;

      const from=originFor(e),dir=dirFor(e);
      let hit=null;
      try{hit=dim.getBlockFromRay(from,dir,{maxDistance:MAX_D,includeLiquidBlocks:false,includePassableBlocks:false});}catch{}
      let dist=MAX_D;
      try{
        const b=hit?.block;
        if(b){const bl=b.location;dist=Math.min(MAX_D,Math.hypot((bl.x+0.5)-from.x,(bl.y+0.5)-from.y,(bl.z+0.5)-from.z));}
      }catch{}
      draw(dim,from,dir,dist,DEFAULT_RING_R);
    }
  }
},1);
