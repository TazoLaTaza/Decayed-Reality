import { system, world } from "@minecraft/server";
import { cache } from "./cache.js";
import { Config } from "../customComponents/config.js";

const DEF={
  enabled:true,
  tickInterval:2,
  terrainScanInterval:30,
  configRefreshInterval:20,
  fallbackRefreshInterval:40,
  cleanupInterval:200,
  groundScanRadius:5,
  groundScanDepth:96,
  hoverAmplitude:0.9,
  hoverPeriodTicks:90,
  sideSwayAmplitude:0.45,
  desiredClearance:13,
  desiredClearanceHuge:19,
  desiredClearanceDevour:23,
  desiredClearanceCommanded:16,
  liftStrength:0.028,
  dropStrength:0.024,
  nearGroundLift:0.08,
  nearGroundThreshold:8,
  lowCeilingLift:0.03,
  lowCeilingThreshold:6,
  aiEnabled:true,
  aiAggressiveMul:1.18,
  aiDefensiveMul:0.82,
  aiSiegeMul:1.06,
  maxClimbSpeed:0.135,
  maxFallSpeed:0.115,
  impulseDamping:0.36,
  minDelta:0.08,
  emergencyTeleportEnabled:false,
  emergencyTeleportDelta:22,
  emergencyTeleportCooldown:80
};

const MAX_SCAN_RADIUS=12;
const LIQUID_OR_AIR=new Set(["minecraft:air","minecraft:cave_air","minecraft:void_air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava"]);
const OFFSETS=[];
for(let dx=-MAX_SCAN_RADIUS;dx<=MAX_SCAN_RADIUS;dx++)for(let dz=-MAX_SCAN_RADIUS;dz<=MAX_SCAN_RADIUS;dz++){const r2=dx*dx+dz*dz;if(r2<=MAX_SCAN_RADIUS*MAX_SCAN_RADIUS)OFFSETS.push({dx,dz,r2});}
OFFSETS.sort((a,b)=>a.r2-b.r2);

const states=new Map();
const fallback={tick:-99999,list:[]};
let cfgTick=-99999,cfgMemo=null;

const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const asNum=(v,d)=>{const n=typeof v==="number"?v:Number(v);return Number.isFinite(n)?n:d;};
const asInt=(v,d)=>Math.floor(asNum(v,d));

function readCfg(){
  const tick=system.currentTick;
  if(cfgMemo&&tick-cfgTick<(cfgMemo.configRefreshInterval||DEF.configRefreshInterval))return cfgMemo;
  cfgTick=tick;
  cfgMemo={
    enabled:Config.get("flight.enabled",DEF.enabled)!==false,
    tickInterval:clamp(asInt(Config.get("flight.tick_interval",DEF.tickInterval),DEF.tickInterval),1,40),
    terrainScanInterval:clamp(asInt(Config.get("flight.terrain_scan_interval",DEF.terrainScanInterval),DEF.terrainScanInterval),1,240),
    configRefreshInterval:clamp(asInt(Config.get("flight.config_refresh_interval",DEF.configRefreshInterval),DEF.configRefreshInterval),5,200),
    fallbackRefreshInterval:clamp(asInt(Config.get("flight.fallback_refresh_interval",DEF.fallbackRefreshInterval),DEF.fallbackRefreshInterval),10,400),
    cleanupInterval:clamp(asInt(Config.get("flight.cleanup_interval",DEF.cleanupInterval),DEF.cleanupInterval),40,1200),
    groundScanRadius:clamp(asInt(Config.get("flight.ground_scan_radius",DEF.groundScanRadius),DEF.groundScanRadius),1,MAX_SCAN_RADIUS),
    groundScanDepth:clamp(asInt(Config.get("flight.ground_scan_depth",DEF.groundScanDepth),DEF.groundScanDepth),16,192),
    hoverAmplitude:asNum(Config.get("flight.hover_amplitude",DEF.hoverAmplitude),DEF.hoverAmplitude),
    hoverPeriodTicks:clamp(asInt(Config.get("flight.hover_period_ticks",DEF.hoverPeriodTicks),DEF.hoverPeriodTicks),20,600),
    sideSwayAmplitude:asNum(Config.get("flight.side_sway_amplitude",DEF.sideSwayAmplitude),DEF.sideSwayAmplitude),
    desiredClearance:asNum(Config.get("flight.desired_clearance",DEF.desiredClearance),DEF.desiredClearance),
    desiredClearanceHuge:asNum(Config.get("flight.desired_clearance_huge",DEF.desiredClearanceHuge),DEF.desiredClearanceHuge),
    desiredClearanceDevour:asNum(Config.get("flight.desired_clearance_devour",DEF.desiredClearanceDevour),DEF.desiredClearanceDevour),
    desiredClearanceCommanded:asNum(Config.get("flight.desired_clearance_commanded",DEF.desiredClearanceCommanded),DEF.desiredClearanceCommanded),
    liftStrength:asNum(Config.get("flight.lift_strength",DEF.liftStrength),DEF.liftStrength),
    dropStrength:asNum(Config.get("flight.drop_strength",DEF.dropStrength),DEF.dropStrength),
    nearGroundLift:asNum(Config.get("flight.near_ground_lift",DEF.nearGroundLift),DEF.nearGroundLift),
    nearGroundThreshold:asNum(Config.get("flight.near_ground_threshold",DEF.nearGroundThreshold),DEF.nearGroundThreshold),
    lowCeilingLift:asNum(Config.get("flight.low_ceiling_lift",DEF.lowCeilingLift),DEF.lowCeilingLift),
    lowCeilingThreshold:asNum(Config.get("flight.low_ceiling_threshold",DEF.lowCeilingThreshold),DEF.lowCeilingThreshold),
    aiEnabled:Config.get("flight.ai.enabled",DEF.aiEnabled)!==false,
    aiAggressiveMul:asNum(Config.get("flight.ai.aggressive_mul",DEF.aiAggressiveMul),DEF.aiAggressiveMul),
    aiDefensiveMul:asNum(Config.get("flight.ai.defensive_mul",DEF.aiDefensiveMul),DEF.aiDefensiveMul),
    aiSiegeMul:asNum(Config.get("flight.ai.siege_mul",DEF.aiSiegeMul),DEF.aiSiegeMul),
    maxClimbSpeed:asNum(Config.get("flight.max_climb_speed",DEF.maxClimbSpeed),DEF.maxClimbSpeed),
    maxFallSpeed:asNum(Config.get("flight.max_fall_speed",DEF.maxFallSpeed),DEF.maxFallSpeed),
    impulseDamping:clamp(asNum(Config.get("flight.impulse_damping",DEF.impulseDamping),DEF.impulseDamping),0.02,0.95),
    minDelta:asNum(Config.get("flight.min_delta",DEF.minDelta),DEF.minDelta),
    emergencyTeleportEnabled:Config.get("flight.emergency_teleport.enabled",DEF.emergencyTeleportEnabled)!==false,
    emergencyTeleportDelta:asNum(Config.get("flight.emergency_teleport.delta",DEF.emergencyTeleportDelta),DEF.emergencyTeleportDelta),
    emergencyTeleportCooldown:clamp(asInt(Config.get("flight.emergency_teleport.cooldown",DEF.emergencyTeleportCooldown),DEF.emergencyTeleportCooldown),10,600)
  };
  return cfgMemo;
}

function isValidEntity(e){
  if(!e) return false;
  try{
    const v=e.isValid;
    if(typeof v==="function") return !!v.call(e);
    if(typeof v==="boolean") return v;
  }catch{}
  return true;
}

function compVal(e,id,def=0){
  try{return e.getComponent(id)?.value??def;}catch{return def;}
}

function hasFamily(e,fam){
  try{return !!e.getComponent("minecraft:type_family")?.hasTypeFamily?.(fam);}catch{return false;}
}

function hasTag(e,tag){
  try{return !!e.hasTag?.(tag);}catch{return false;}
}

function isSolid(block){
  const id=block?.typeId;
  return !!id&&!LIQUID_OR_AIR.has(id);
}

function getState(e,tick){
  let s=states.get(e.id);
  if(s) return s;
  let hash=0;
  const id=e.id||"";
  for(let i=0;i<id.length;i++)hash=((hash*31)+id.charCodeAt(i))|0;
  const phaseOffset=Math.abs(hash)%360;
  s={
    lastSeenTick:tick,
    nextScanTick:-99999,
    groundY:Math.floor(e.location.y)-12,
    targetY:e.location.y,
    clearance:0,
    impulseY:0,
    emergencyTick:-99999,
    phaseOffset
  };
  states.set(e.id,s);
  return s;
}

function detectPhase(e){
  const type=e.typeId||"";
  if(type==="decayed:commanded_wither") return "commanded";
  const skin=compVal(e,"minecraft:skin_id",0)|0;
  const variant=compVal(e,"minecraft:variant",0)|0;
  const mark=compVal(e,"minecraft:mark_variant",0)|0;
  if(mark>=15||hasTag(e,"commanded")||hasTag(e,"storm_commanded")) return "commanded";
  if(skin===3||variant>=16||hasTag(e,"devour")||hasTag(e,"devour_storm")) return "devour";
  if((skin===1&&variant>=10)||hasTag(e,"huge")||hasTag(e,"huge_storm")) return "huge";
  return "normal";
}

function getClearanceByPhase(phase,c){
  if(phase==="commanded") return c.desiredClearanceCommanded;
  if(phase==="devour") return c.desiredClearanceDevour;
  if(phase==="huge") return c.desiredClearanceHuge;
  return c.desiredClearance;
}

function getActionMul(e,c){
  if(!c.aiEnabled) return 1;
  let a=0;
  try{a=asInt(e.getDynamicProperty("q_last_action"),0);}catch{a=0;}
  if(a===0) return c.aiAggressiveMul;
  if(a===1) return c.aiDefensiveMul;
  if(a===2) return c.aiSiegeMul;
  return 1;
}

function queryGroundY(e,c){
  const dim=e.dimension,loc=e.location;
  if(!dim||!loc) return {found:false,y:Math.floor(loc?.y??0)-12};
  const x0=Math.floor(loc.x),z0=Math.floor(loc.z),yTop=Math.floor(loc.y);
  const r2=c.groundScanRadius*c.groundScanRadius;
  const yMin=Math.max((dim.heightRange?.min??-64),yTop-c.groundScanDepth);
  let bestY=yMin,found=false;
  for(let i=0;i<OFFSETS.length;i++){
    const o=OFFSETS[i];
    if(o.r2>r2) break;
    for(let y=yTop;y>=yMin;y--){
      let b;
      try{b=dim.getBlock({x:x0+o.dx,y,z:z0+o.dz});}catch{continue;}
      if(!isSolid(b)) continue;
      if(y>bestY) bestY=y;
      found=true;
      break;
    }
  }
  return {found,y:found?bestY:yTop-12};
}

function collectFromCache(){
  const out=[];
  const used=new Set();
  const dragons=cache?.dragons||[];
  for(let i=0;i<dragons.length;i++){
    const e=dragons[i];
    if(!isValidEntity(e)||used.has(e.id)) continue;
    if(e.typeId!=="minecraft:ender_dragon"&&e.typeId!=="decayed:wither_storm_entity") continue;
    if(!hasFamily(e,"main_wither_storm")) continue;
    out.push(e); used.add(e.id);
  }
  const commanded=cache?.commandedWithers||[];
  for(let i=0;i<commanded.length;i++){
    const e=commanded[i];
    if(!isValidEntity(e)||used.has(e.id)) continue;
    out.push(e); used.add(e.id);
  }
  return out;
}

function collectFallback(tick,c){
  if(tick-fallback.tick<c.fallbackRefreshInterval&&fallback.list.length) return fallback.list;
  fallback.tick=tick;
  const out=[];
  // Discover loaded dimensions dynamically from players — works with any mod's custom dims
  const seen=new Set();
  const dims=[];
  try{
    for(const p of world.getAllPlayers()){
      try{const d=p.dimension;if(d&&!seen.has(d.id)){seen.add(d.id);dims.push(d);}}catch{}
    }
  }catch{}
  // Fallback if no players yet
  if(!dims.length){
    for(const id of ["overworld","nether","the_end"]){
      try{const d=world.getDimension(id);if(d){dims.push(d);}}catch{}
    }
  }
  for(let i=0;i<dims.length;i++){
    const dim=dims[i];
    let dragons=[];
    try{dragons=[...dim.getEntities({type:"minecraft:ender_dragon"}),...dim.getEntities({type:"decayed:wither_storm_entity"})];}catch{dragons=[];}
    for(let j=0;j<dragons.length;j++){
      const e=dragons[j];
      if(!isValidEntity(e)||!hasFamily(e,"main_wither_storm")) continue;
      out.push(e);
    }
    let commanded=[];
    try{commanded=dim.getEntities({type:"decayed:commanded_wither"});}catch{commanded=[];}
    for(let j=0;j<commanded.length;j++) if(isValidEntity(commanded[j])) out.push(commanded[j]);
  }
  fallback.list=out;
  return out;
}

function collectStorms(tick,c){
  const fromCache=collectFromCache();
  if(fromCache.length) return fromCache;
  return collectFallback(tick,c);
}

function applyFlight(e,s,c,tick){
  if(!isValidEntity(e)) return;
  const loc=e.location;
  if(!loc) return;

  if(tick>=s.nextScanTick){
    const g=queryGroundY(e,c);
    if(g.found) s.groundY=g.y;
    s.nextScanTick=tick+c.terrainScanInterval;
  }

  const phase=detectPhase(e);
  const aiMul=getActionMul(e,c);
  const clearanceBase=getClearanceByPhase(phase,c);
  const targetClearance=clearanceBase*aiMul;
  s.clearance=loc.y-s.groundY;

  const omega=(Math.PI*2)/c.hoverPeriodTicks;
  const t=tick+s.phaseOffset;
  const hoverY=Math.sin(t*omega)*c.hoverAmplitude;
  const side=(phase==="devour"||phase==="commanded")?Math.sin((t*omega)+1.57079632679)*c.sideSwayAmplitude:0;

  s.targetY=s.groundY+targetClearance+hoverY;
  const dy=s.targetY-loc.y;
  const clearance=loc.y-s.groundY;
  const hardCeiling=targetClearance*5;

  let impulse=dy>=0?dy*c.liftStrength:dy*c.dropStrength;

  if(s.clearance<c.nearGroundThreshold) impulse+=c.nearGroundLift;
  if((loc.y-s.targetY)>c.lowCeilingThreshold) impulse+=c.lowCeilingLift;
  if(clearance>hardCeiling){
    const excess=clearance-hardCeiling;
    impulse-=clamp(excess*0.012,0,0.18);
    s.impulseY=lerp(s.impulseY, clamp(impulse,-c.maxFallSpeed,c.maxClimbSpeed), 0.18);
  }

  const maxUp=Math.max(0.001,c.maxClimbSpeed);
  const maxDown=Math.max(0.001,c.maxFallSpeed);
  impulse=clamp(impulse,-maxDown,maxUp);
  s.impulseY+=((impulse-s.impulseY)*c.impulseDamping);
  s.impulseY=clamp(s.impulseY,-maxDown,maxUp);

  const sideImpulse=(Math.abs(side)<0.0001)?0:side*0.015;
  if(Math.abs(dy)<c.minDelta&&Math.abs(s.impulseY)<0.002&&Math.abs(sideImpulse)<0.002) return;

  try{e.applyImpulse({x:sideImpulse,y:s.impulseY,z:0});}catch{}
}

function cleanupStates(tick,c,seen){
  if(tick%c.cleanupInterval!==0&&states.size<320) return;
  for(const [id,st] of states){
    if(seen.has(id)) continue;
    if(tick-st.lastSeenTick<Math.max(c.cleanupInterval,80)) continue;
    states.delete(id);
  }
}

system.runInterval(()=>{
  const c=readCfg();
  if(!c.enabled) return;
  const tick=system.currentTick;
  if(tick%c.tickInterval!==0) return;

  const storms=collectStorms(tick,c);
  if(!storms.length){
    cleanupStates(tick,c,new Set());
    return;
  }

  const seen=new Set();
  for(let i=0;i<storms.length;i++){
    const e=storms[i];
    if(!isValidEntity(e)) continue;
    const id=e.id;
    seen.add(id);
    const st=getState(e,tick);
    st.lastSeenTick=tick;
    try{applyFlight(e,st,c,tick);}catch{}
  }

  cleanupStates(tick,c,seen);
},1);
