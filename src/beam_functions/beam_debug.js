import { world, system } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { getBeamLoc, getBeamDir, AIM_STORM_HEAD, AIM_DRAGON10 } from "./beam_loc.js";

const LINE="decayed:raycast",HIT="minecraft:basic_flame_particle";
const DIM_IDS=["overworld","nether","the_end"],DEG=Math.PI/180;

const cfg={maxDistance:130,step:2,raycastBack:5,cmdPitch:15,cmdYOffset:4,cmdForward:0,cmdBack:0,cmdStep:3};

const clamp=(n,a,b)=>n<a?a:n>b?b:n,clampi=(n,a,b)=>Math.floor(clamp(n,a,b));
const isValid=e=>!!e?.isValid;
const hash=s=>{let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return h>>>0;};
const norm=v=>{const m=Math.hypot(v.x,v.y,v.z)||0;return m?{x:v.x/m,y:v.y/m,z:v.z/m}:{x:0,y:0,z:1};};
const dirFromRot=r=>{const yaw=((r?.y??0)*DEG),pitch=((r?.x??0)*DEG),cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);return norm({x:-sy*cp,y:-sp,z:cy*cp});};

function reload(){
  cfg.maxDistance=clampi(Config.get("beam.max_distance",cfg.maxDistance),10,140);
  cfg.step=clampi(Config.get("beam.debug_step",cfg.step),1,12);
  cfg.raycastBack=clamp(Config.get("beam.raycast_back",cfg.raycastBack),0,16);
  cfg.cmdPitch=clamp(Config.get("beam.cmd_pitch",cfg.cmdPitch),-89,89);
  cfg.cmdYOffset=clamp(Config.get("beam.cmd_y_offset",cfg.cmdYOffset),-32,32);
  cfg.cmdForward=clamp(Config.get("beam.cmd_forward",cfg.cmdForward),-32,32);
  cfg.cmdBack=clamp(Config.get("beam.cmd_back",cfg.cmdBack),-32,32);
  cfg.cmdStep=clampi(Config.get("beam.cmd_debug_step",cfg.cmdStep),1,24);
  AIM_STORM_HEAD.pitch=clamp(Config.get("beam.raycast_pitch_storm_head",AIM_STORM_HEAD.pitch),-89,89);
  AIM_STORM_HEAD.yaw=clamp(Config.get("beam.raycast_yaw_storm_head",AIM_STORM_HEAD.yaw),-180,180);
  AIM_DRAGON10.pitch=clamp(Config.get("beam.raycast_pitch_dragon10",AIM_DRAGON10.pitch),-89,89);
  AIM_DRAGON10.yaw=clamp(Config.get("beam.raycast_yaw_dragon10",AIM_DRAGON10.yaw),-180,180);
}
reload();
system.runInterval(reload,40);

function drawLine(dim,start,dir,dist,step){
  for(let d=0;d<=dist;d+=step){
    try{dim.spawnParticle(LINE,{x:start.x+dir.x*d,y:start.y+dir.y*d,z:start.z+dir.z*d});}catch{}
  }
}

function cmdAim(e){
  let yaw=0;try{yaw=e.getRotation?.().y??0;}catch{yaw=0;}
  const dir=dirFromRot({x:cfg.cmdPitch,y:yaw});
  const o=e.location;
  const from={x:o.x+dir.x*cfg.cmdForward,y:o.y+cfg.cmdYOffset,z:o.z+dir.z*cfg.cmdForward};
  const back=(cfg.cmdBack!==0?cfg.cmdBack:cfg.raycastBack)||0;
  const start=back?{x:from.x-dir.x*back,y:from.y-dir.y*back,z:from.z-dir.z*back}:from;
  return {from,dir,start};
}

system.runInterval(()=>{
  const tick=system.currentTick;
  // Discover loaded dims from players — works with any mod's custom dimensions
  const seen=new Set();
  const activeDims=[];
  try{
    for(const p of world.getAllPlayers()){
      try{const d=p.dimension;if(d&&!seen.has(d.id)){seen.add(d.id);activeDims.push(d);}}catch{}
    }
  }catch{}
  for(const dim of activeDims){
    if(!dim) continue;
    let ents=[];try{ents=dim.getEntities({tags:["beam_debug"]});}catch{ents=[];}
    if(!ents?.length) continue;

    for(const e of ents){
      if(!isValid(e)) continue;
      const tid=e.typeId;
      if(tid!=="decayed:storm_head"&&tid!=="decayed:commanded_wither"&&tid!=="minecraft:ender_dragon"&&tid!=="decayed:wither_storm_entity") continue;
      if(tick%2&&((hash(e.id)+tick)&1)) continue;

      let start,dir,step;
      if(tid==="decayed:commanded_wither"){
        const a=cmdAim(e);start=a.start;dir=a.dir;step=cfg.cmdStep;
      }else{
        const from=getBeamLoc(e);
        dir=getBeamDir(e);
        const back=cfg.raycastBack||0;
        start=back?{x:from.x-dir.x*back,y:from.y-dir.y*back,z:from.z-dir.z*back}:from;
        step=cfg.step;
      }

      let hit=null;try{hit=dim.getBlockFromRay(start,dir,{maxDistance:cfg.maxDistance,includeLiquidBlocks:false,includePassableBlocks:false});}catch{}
      let dist=cfg.maxDistance;
      try{
        const b=hit?.block;
        if(b){
          const bl=b.location;
          dist=Math.min(cfg.maxDistance,Math.hypot((bl.x+0.5)-start.x,(bl.y+0.5)-start.y,(bl.z+0.5)-start.z));
          try{dim.spawnParticle(HIT,{x:bl.x+0.5,y:bl.y+0.5,z:bl.z+0.5});}catch{}
        }
      }catch{}
      drawLine(dim,start,dir,dist,step);
    }
  }
},1);
