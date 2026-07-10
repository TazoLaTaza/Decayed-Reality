import { Player, system } from "@minecraft/server";
import type { Dimension, Vector3 } from "@minecraft/server";
import { norm } from "./beam_loc";
import { add, dist, dot, mul } from "./beam_math";
import { valid } from "./beam_filters";
import { BEAM_CFG, beamPullPoint, beamRadiusAt, collectBeamSourceData } from "./beam";
import type { BeamSourceData } from "./beam";

type ParticleKey="center"|"ring"|"horizon"|"origin"|"pull"|"end";

const VIS={
  tick:5,
  maxPlayerDistance:340,
  renderDistance:112,
  step:8,
  ringEvery:24,
  ringPoints:18,
  tag:"decayed:beam_visualizer",
  actionbar:false,
  particles:{
    center:"minecraft:endrod",
    ring:"minecraft:villager_happy",
    horizon:"minecraft:basic_flame_particle",
    origin:"minecraft:critical_hit_emitter",
    pull:"minecraft:dragon_breath_trail",
    end:"minecraft:basic_smoke_particle",
    fallback:"minecraft:basic_flame_particle"
  }
};

const cross=(a:Vector3,b:Vector3):Vector3=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});

const nearestSource=(player:Player):BeamSourceData|undefined=>{
  let best:BeamSourceData|undefined,bestD=VIS.maxPlayerDistance;
  for(const source of collectBeamSourceData(player.dimension)){
    const d=dist(player.location,source.loc);
    if(d<bestD){bestD=d;best=source}
  }
  return best;
};

const basisFor=(dir:Vector3):[Vector3,Vector3]=>{
  const up=Math.abs(dir.y)>0.92?{x:1,y:0,z:0}:{x:0,y:1,z:0};
  const right=norm(cross(dir,up));
  return[right,norm(cross(right,dir))];
};

const particle=(dimension:Dimension,at:Vector3,key:ParticleKey):void=>{
  const id=VIS.particles[key]??VIS.particles.fallback;
  try{dimension.spawnParticle(id,at);return}catch{}
  try{dimension.spawnParticle(VIS.particles.fallback,at)}catch{}
};

const ring=(dimension:Dimension,center:Vector3,right:Vector3,up:Vector3,radius:number):void=>{
  for(let i=0;i<VIS.ringPoints;i++){
    const a=(Math.PI*2*i)/VIS.ringPoints;
    const p=add(center,add(mul(right,Math.cos(a)*radius),mul(up,Math.sin(a)*radius)));
    particle(dimension,p,"ring");
  }
};

const yawOnlyDir=(dir:Vector3):Vector3=>{
  const flat={x:dir.x,y:0,z:dir.z};
  return norm(dot(flat,flat)<0.0001?{x:0,y:0,z:1}:flat);
};

const pullCfgText=(source:BeamSourceData):string=>{
  const f=source.kind==="commanded"?BEAM_CFG.commandedPullForward:BEAM_CFG.stormPullForward;
  const d=source.kind==="commanded"?BEAM_CFG.commandedPullDown:BEAM_CFG.stormPullDown;
  const p=source.kind==="commanded"?BEAM_CFG.commandedPitchForward:BEAM_CFG.stormPitchForward;
  return`offset f ${f} down ${d} pitchF ${p}`;
};

const drawSource=(viewer:Player,source:BeamSourceData):void=>{
  const dim=source.entity.dimension;
  const [right,up]=basisFor(source.dir);
  const renderMax=Math.min(VIS.renderDistance,source.maxDistance);
  const flat=yawOnlyDir(source.dir);
  const pull=beamPullPoint(source);

  particle(dim,source.loc,"origin");
  particle(dim,pull,"pull");

  for(let t=0;t<=renderMax;t+=VIS.step){
    const center=add(source.loc,mul(source.dir,t));
    const horizon=add(source.loc,mul(flat,t));
    particle(dim,center,"center");
    if(t%VIS.ringEvery===0)ring(dim,center,right,up,beamRadiusAt(source,t));
    if(t>0&&t%16===0)particle(dim,horizon,"horizon");
  }

  particle(dim,add(source.loc,mul(source.dir,renderMax)),"end");

  if(!VIS.actionbar)return;
  try{
    const pitch=Math.asin(-source.dir.y)*180/Math.PI;
    const yaw=Math.atan2(-source.dir.x,source.dir.z)*180/Math.PI;
    const r0=beamRadiusAt(source,0).toFixed(2),rr=beamRadiusAt(source,renderMax).toFixed(2),re=beamRadiusAt(source,source.maxDistance).toFixed(2);
    viewer.onScreenDisplay.setActionBar(`Beam ${source.kind} | pitch ${pitch.toFixed(1)} yaw ${yaw.toFixed(1)} | radius ${r0}->${rr} (${re}) | ${pullCfgText(source)} | pull ${pull.x.toFixed(1)} ${pull.y.toFixed(1)} ${pull.z.toFixed(1)}`);
  }catch{}
};

const run=():void=>{
  for(const player of worldPlayers()){
    try{if(!player.hasTag(VIS.tag))continue}catch{continue}
    const source=nearestSource(player);
    if(source)drawSource(player,source);
  }
};

const worldPlayers=():Player[]=>{
  const players:Player[]=[];
  for(const source of collectBeamSourceData()){
    try{
      for(const p of source.entity.dimension.getPlayers())if(valid(p)&&!players.includes(p))players.push(p);
    }catch{}
  }
  return players;
};

system.runTimeout(()=>system.runInterval(run,VIS.tick),20);
