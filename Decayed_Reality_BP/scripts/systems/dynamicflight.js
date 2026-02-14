import { system, world } from "@minecraft/server";
import { cache } from "./cache";
import { Config } from "../customComponents/config.js";

const DEF={enabled:true,tickInterval:2,terrainScanInterval:6,groundScanRadius:8,hoverPeriodTicks:70,hoverBaseAmp:1.23,hoverExtraAmp:0.52,sideSwayAmp:2,liftNear:0.5,liftMid:0.3,liftFar:0.1,dropDeep:-0.5,dropMid:-0.3,dropShallow:-0.1,hugeBias:0.35,devourBias:0.35,aiEnabled:true,aiAggressiveBias:-0.1,aiDefensiveBias:0.08,aiSiegeBias:0.04,procLiftPerPoint:0.00002,procLiftCap:64};

const MAX_RADIUS=12;
const OFFSETS=[];for(let dx=-MAX_RADIUS;dx<=MAX_RADIUS;dx++)for(let dz=-MAX_RADIUS;dz<=MAX_RADIUS;dz++)OFFSETS.push({dx,dz});
const flightState=new Map(),altitudeCache=new Map();

const SB=world.scoreboard;
const obj=n=>{try{return SB.getObjective(n)}catch{return null}};
const sbGet=(e,n)=>{const o=obj(n);if(!o||!e) return 0;try{return (o.getScore(e)??0)|0}catch{return 0}};

const clamp=(v,min,max)=>v<min?min:v>max?max:v;
const asNum=(v,f)=>{const n=typeof v==="number"?v:Number(v);return Number.isFinite(n)?n:f;};
const asInt=(v,f)=>Math.floor(asNum(v,f));

const cfg=()=>({
  enabled:Config.get("flight.enabled",DEF.enabled)!==false,
  tickInterval:clamp(asInt(Config.get("flight.tick_interval",DEF.tickInterval),DEF.tickInterval),1,40),
  terrainScanInterval:clamp(asInt(Config.get("flight.terrain_scan_interval",DEF.terrainScanInterval),DEF.terrainScanInterval),1,80),
  groundScanRadius:clamp(asInt(Config.get("flight.ground_scan_radius",DEF.groundScanRadius),DEF.groundScanRadius),1,MAX_RADIUS),
  hoverPeriodTicks:clamp(asInt(Config.get("flight.hover_period_ticks",DEF.hoverPeriodTicks),DEF.hoverPeriodTicks),10,800),
  hoverBaseAmp:asNum(Config.get("flight.hover_base_amp",DEF.hoverBaseAmp),DEF.hoverBaseAmp),
  hoverExtraAmp:asNum(Config.get("flight.hover_extra_amp",DEF.hoverExtraAmp),DEF.hoverExtraAmp),
  sideSwayAmp:asNum(Config.get("flight.side_sway_amp",DEF.sideSwayAmp),DEF.sideSwayAmp),
  liftNear:asNum(Config.get("flight.lift_near",DEF.liftNear),DEF.liftNear),
  liftMid:asNum(Config.get("flight.lift_mid",DEF.liftMid),DEF.liftMid),
  liftFar:asNum(Config.get("flight.lift_far",DEF.liftFar),DEF.liftFar),
  dropDeep:asNum(Config.get("flight.drop_deep",DEF.dropDeep),DEF.dropDeep),
  dropMid:asNum(Config.get("flight.drop_mid",DEF.dropMid),DEF.dropMid),
  dropShallow:asNum(Config.get("flight.drop_shallow",DEF.dropShallow),DEF.dropShallow),
  hugeBias:asNum(Config.get("flight.huge_bias",DEF.hugeBias),DEF.hugeBias),
  devourBias:asNum(Config.get("flight.devour_bias",DEF.devourBias),DEF.devourBias),
  aiEnabled:Config.get("flight.ai.enabled",DEF.aiEnabled)!==false,
  aiAggressiveBias:asNum(Config.get("flight.ai.aggressive_bias",DEF.aiAggressiveBias),DEF.aiAggressiveBias),
  aiDefensiveBias:asNum(Config.get("flight.ai.defensive_bias",DEF.aiDefensiveBias),DEF.aiDefensiveBias),
  aiSiegeBias:asNum(Config.get("flight.ai.siege_bias",DEF.aiSiegeBias),DEF.aiSiegeBias),
  procLiftPerPoint:asNum(Config.get("flight.proc_evolve_lift_per_point",DEF.procLiftPerPoint),DEF.procLiftPerPoint),
  procLiftCap:asNum(Config.get("flight.proc_evolve_lift_cap",DEF.procLiftCap),DEF.procLiftCap)
});

function solidAt(d,center,yOff,r){
  const y=Math.floor(center.y+yOff),x0=Math.floor(center.x),z0=Math.floor(center.z);
  for(const o of OFFSETS){
    if(Math.abs(o.dx)>r||Math.abs(o.dz)>r)continue;
    let b;try{b=d.getBlock({x:x0+o.dx,y,z:z0+o.dz});}catch{continue;}
    const id=b?.typeId;
    if(id&&id!=="minecraft:air"&&id!=="minecraft:water"&&id!=="minecraft:lava")return true;
  }
  return false;
}

function terrainDelta(dragon,dim,aiAction,C){
  const loc=dragon.location,r=C.groundScanRadius;
  let dy=solidAt(dim,loc,-15,r)?C.liftNear:solidAt(dim,loc,-28,r)?C.liftMid:solidAt(dim,loc,-35,r)?C.liftFar:(!solidAt(dim,loc,-55,r)?C.dropDeep:(!solidAt(dim,loc,-48,r)?C.dropMid:C.dropShallow));
  let variant=0;try{variant=dragon.getComponent("minecraft:variant")?.value??0;}catch{}
  if(variant>=10&&variant<=12)dy+=C.hugeBias; else if(variant>=16&&variant<=22)dy+=C.devourBias;
  if(C.aiEnabled){if(aiAction===0)dy+=C.aiAggressiveBias;else if(aiAction===1)dy+=C.aiDefensiveBias;else if(aiAction===2)dy+=C.aiSiegeBias;}
  return dy;
}

function hoverDelta(dragon,tick,C){
  const id=dragon.id;
  let s=flightState.get(id);if(!s){s={lastSin:0,lastSideOffset:0};flightState.set(id,s);}
  const phase=(tick%C.hoverPeriodTicks)/C.hoverPeriodTicks,ang=phase*Math.PI*2;
  const sin=Math.sin(ang),sideSin=Math.sin(ang+Math.PI/2);
  let variant=0;try{variant=dragon.getComponent("minecraft:variant")?.value??0;}catch{}
  let amp=C.hoverBaseAmp; if(variant>8)amp+=C.hoverExtraAmp*Math.abs(sideSin);
  const dY=(sin-s.lastSin)*amp; s.lastSin=sin;
  let dX=0;
  if(variant>=16&&variant<=22){const off=sideSin*C.sideSwayAmp;dX=off-s.lastSideOffset;s.lastSideOffset=off;} else s.lastSideOffset=0;
  return {dY,dX};
}

system.runInterval(()=>{
  const tick=system.currentTick,dragons=cache.dragons||[];
  if(!dragons.length){if(flightState.size>128)flightState.clear();if(altitudeCache.size>256)altitudeCache.clear();return;}
  const C=cfg(); if(!C.enabled||tick%C.tickInterval) return;

  for(const d of dragons){
    if(!d?.isValid?.())continue;
    const dim=d.dimension;if(!dim||dim.id!=="minecraft:overworld")continue;

    let fam;try{fam=d.getComponent("minecraft:type_family");}catch{fam=null;}
    if(!fam?.hasTypeFamily("main_wither_storm"))continue;

    let skin=0;try{skin=d.getComponent("minecraft:skin_id")?.value??0;}catch{}
    if(skin!==1&&skin!==3)continue;

    const loc=d.location,id=d.id;
    let aiAction=0; if(C.aiEnabled)try{aiAction=asInt(d.getDynamicProperty("q_last_action"),0);}catch{}

    let dy=0; const cached=altitudeCache.get(id);
    if(!cached||tick-cached.tick>=C.terrainScanInterval){try{dy=terrainDelta(d,dim,aiAction,C);}catch{dy=0;} altitudeCache.set(id,{tick,deltaY:dy});}
    else dy=cached.deltaY;

    let hx=0,hy=0;try{const h=hoverDelta(d,tick,C);hy=h.dY;hx=h.dX;}catch{}

    let procOn=false;
    try{procOn=!!d.getComponent("minecraft:is_stunned");}catch{}
    if(!procOn) try{procOn=!!d.hasTag?.("ws_stunned");}catch{}
    let procLift=0;
    if(procOn){
      const pts=sbGet(d,"ws_pp");
      if(pts>0){
        procLift=pts*C.procLiftPerPoint;
        if(Number.isFinite(C.procLiftCap)&&C.procLiftCap>=0) procLift=Math.min(procLift,C.procLiftCap);
      }
    }

    const finalDY=dy+hy+procLift,finalDX=hx;
    if(finalDX===0&&finalDY===0)continue;
    try{d.teleport({x:loc.x+finalDX,y:loc.y+finalDY,z:loc.z},{dimension:dim,keepVelocity:true});}catch{}
  }
},1);
