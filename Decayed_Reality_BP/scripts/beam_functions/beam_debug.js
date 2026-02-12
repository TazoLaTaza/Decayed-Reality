import { world, system } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { getBeamLoc, getBeamDir, AIM_STORM_HEAD, AIM_DRAGON10 } from "./beam_loc.js";

const LINE="decayed:raycast";
const RING="decayed:raycast";
const HIT="minecraft:basic_flame_particle";

const DIM_IDS=["overworld","nether","the_end"];
const DEG=Math.PI/180;

const DEF={maxDistance:130,coneDeg:4,baseRadius:0.5,coneRadiusScale:0.6,rings:3,edges:4,step:2,raycastBack:5,cmdPitch:10,cmdYOffset:4,cmdForward:0,cmdBack:0};
const cfg={...DEF};

const clamp=(n,a,b)=>n<a?a:n>b?b:n,clampInt=(n,a,b)=>Math.floor(clamp(n,a,b));
function reloadCfg(){
  cfg.maxDistance=clampInt(Config.get("beam.max_distance",DEF.maxDistance),10,140);
  cfg.coneDeg=clampInt(Config.get("beam.cone_deg",DEF.coneDeg),5,60);

  // Raycast aim offsets (degrees). Positive pitch looks down.
  AIM_STORM_HEAD.pitch = clamp(Config.get("beam.raycast_pitch_storm_head", AIM_STORM_HEAD.pitch), -89, 89);
  AIM_STORM_HEAD.yaw   = clamp(Config.get("beam.raycast_yaw_storm_head",   AIM_STORM_HEAD.yaw),   -180, 180);
  AIM_DRAGON10.pitch   = clamp(Config.get("beam.raycast_pitch_dragon10",   AIM_DRAGON10.pitch),   -89, 89);
  AIM_DRAGON10.yaw     = clamp(Config.get("beam.raycast_yaw_dragon10",     AIM_DRAGON10.yaw),     -180, 180);
  cfg.baseRadius=clamp(Config.get("beam.base_radius",DEF.baseRadius),0,6);
  cfg.coneRadiusScale=clamp(Config.get("beam.cone_radius_scale",DEF.coneRadiusScale),0,2);
  cfg.rings=clampInt(Config.get("beam.debug_rings",DEF.rings),0,8);
  cfg.edges=clampInt(Config.get("beam.debug_edges",DEF.edges),0,8);
  cfg.step=clampInt(Config.get("beam.debug_step",DEF.step),1,6);
  cfg.raycastBack=clamp(Config.get("beam.raycast_back",DEF.raycastBack),0,16);
  cfg.cmdPitch=clamp(Config.get("beam.cmd_pitch",DEF.cmdPitch),-89,89);
  cfg.cmdYOffset=clamp(Config.get("beam.cmd_y_offset",DEF.cmdYOffset),-32,32);
  cfg.cmdForward=clamp(Config.get("beam.cmd_forward",DEF.cmdForward),-32,32);
  cfg.cmdBack=clamp(Config.get("beam.cmd_back",DEF.cmdBack),-32,32);
}
reloadCfg();system.runInterval(reloadCfg,40);

const isValid=e=>!!e?.isValid?.();
const hash=s=>{let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return h>>>0;};

const norm=v=>{const m=Math.hypot(v.x,v.y,v.z)||0;return (!m||!Number.isFinite(m))?{x:0,y:0,z:1}:{x:v.x/m,y:v.y/m,z:v.z/m};};
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;

const dirFromRot=r=>{
  const yaw=((r?.y??0)*DEG),pitch=((r?.x??0)*DEG),cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
  return norm({x:-sy*cp,y:-sp,z:cy*cp});
};

function dirFor(e){
  if(isSkin10Dragon(e)){
    try{return dirFromRot(e.getRotation?.());}catch{}
  }
  try{return norm(e.getViewDirection());}catch{return {x:0,y:0,z:1};}
}

function cmdAim(e){
  let yaw=0;try{yaw=e.getRotation?.().y??0;}catch{yaw=0;}
  const dir=dirFromRot({x:cfg.cmdPitch,y:yaw});
  const o=e.location;
  const from={x:o.x+dir.x*cfg.cmdForward,y:o.y+cfg.cmdYOffset,z:o.z+dir.z*cfg.cmdForward};
  const back=cfg.cmdBack||0;
  const origin=back?{x:from.x-dir.x*back,y:from.y-dir.y*back,z:from.z-dir.z*back}:from;
  return {from,dir,origin};
}

function basis(dir){
  const up=Math.abs(dir.y)>0.98?{x:1,y:0,z:0}:{x:0,y:1,z:0};
  let u=cross(dir,up);u=norm(u);
  let v=cross(u,dir);v=norm(v);
  return {u,v};
}

function coneRad(t){
  const a=cfg.coneDeg*DEG;
  return cfg.baseRadius+Math.tan(a)*t*(cfg.coneRadiusScale??0.6);
}

function drawRay(dim,from,dir,dist){
  const step=cfg.step|0;
  for(let d=0;d<=dist;d+=step){
    try{dim.spawnParticle(LINE,{x:from.x+dir.x*d,y:from.y+dir.y*d,z:from.z+dir.z*d});}catch{}
  }
}

function drawRings(dim,from,dir,dist){
  const n=cfg.rings|0;if(n<=0) return;
  const {u,v}=basis(dir);
  const pts=14;
  for(let i=1;i<=n;i++){
    const t=dist*(i/(n+1));
    const r=Math.max(0.25,coneRad(t));
    const cx=from.x+dir.x*t,cy=from.y+dir.y*t,cz=from.z+dir.z*t;
    for(let j=0;j<pts;j++){
      const a=j/pts*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
      try{dim.spawnParticle(RING,{x:cx+u.x*ca*r+v.x*sa*r,y:cy+u.y*ca*r+v.y*sa*r,z:cz+u.z*ca*r+v.z*sa*r});}catch{}
    }
  }
}

function drawEdges(dim,from,dir,dist){
  const n=cfg.edges|0;if(n<=0) return;
  const {u,v}=basis(dir);
  const a=cfg.coneDeg*DEG,ca=Math.cos(a),sa=Math.sin(a);
  const step=cfg.step|0;
  for(let i=0;i<n;i++){
    const phi=i/n*Math.PI*2,c=Math.cos(phi),s=Math.sin(phi);
    const w={x:u.x*c+v.x*s,y:u.y*c+v.y*s,z:u.z*c+v.z*s};
    const edge=norm({x:dir.x*ca+w.x*sa,y:dir.y*ca+w.y*sa,z:dir.z*ca+w.z*sa});
    for(let d=0;d<=dist;d+=step){
      try{dim.spawnParticle(LINE,{x:from.x+edge.x*d,y:from.y+edge.y*d,z:from.z+edge.z*d});}catch{}
    }
  }
}

system.runInterval(()=>{
  const tick=system.currentTick;
  for(const did of DIM_IDS){
    let dim=null; try{dim=world.getDimension(did);}catch{continue;}
    let ents=[]; try{ents=dim.getEntities({tags:["beam_debug"]});}catch{ents=[];}
    if(!ents?.length) continue;

    for(const e of ents){
      if(!isValid(e)) continue;
      const tid=e.typeId;
      if(tid!=="decayed:storm_head"&&tid!=="decayed:commanded_wither"&&tid!=="minecraft:ender_dragon") continue;
      if(tick%2&&((hash(e.id)+tick)&1)) continue;

      let from,dir,start,extras=true;
      if(tid==="decayed:commanded_wither"){
        const a=cmdAim(e);
        from=a.from;dir=a.dir;
        start=a.origin;
        extras=false; // avoid confusing multiple lines on commanded wither debug
      }else{
        from=getBeamLoc(e);dir=getBeamDir(e);
        const back=cfg.raycastBack||0;
        start=back?{x:from.x-dir.x*back,y:from.y-dir.y*back,z:from.z-dir.z*back}:from;
      }
      let hit=null;
      try{hit=dim.getBlockFromRay(start,dir,{maxDistance:cfg.maxDistance,includeLiquidBlocks:false,includePassableBlocks:false});}catch{}
      let dist=cfg.maxDistance;
      try{
        const b=hit?.block;
        if(b){
          const bl=b.location;
          dist=Math.min(cfg.maxDistance,Math.hypot((bl.x+0.5)-start.x,(bl.y+0.5)-start.y,(bl.z+0.5)-start.z));
          try{dim.spawnParticle(HIT,{x:bl.x+0.5,y:bl.y+0.5,z:bl.z+0.5});}catch{}
        }
      }catch{}

      drawRay(dim,start,dir,dist);
      if(extras){drawRings(dim,start,dir,dist);drawEdges(dim,start,dir,dist);}
    }
  }
},1);
