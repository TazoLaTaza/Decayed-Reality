import { system } from "@minecraft/server";
import { cache } from "./cache.js";

const EVENT_ID="enderman:tp";
const PULSE_BLOCK="decayed:pulse";
const RANGE=35;
const VERTICAL_OFFSET=0;
const STICKY_TELEPORTS=4;
const STICKY_STEP=10;
const REMOVE_PULSE_DELAY=20;
const AFTER_DELAY=40;

const CRITICAL_HP=400;
const CRITICAL_TAG="critical_health";
const HEARTBEAT_HP_THRESHOLD=900;
const HEARTBEAT_EVENT="decayed:pulse_heartbeat";
const HEARTBEAT_CALM_EVENT="decayed:pulse_heartbeat_calm";
const IGNORE_VARIANTS=new Set([0,13,14,15]);

const TP_COOLDOWN_TICKS=2;
const HEARTBEAT_SCAN_INTERVAL=40;
const recentTPCooldown=new Map();
let lastHeartbeatScan=-999999;

const FLESH_BLOCKS=[
  "decayed:storm_flesh_a","decayed:storm_flesh_b","decayed:storm_flesh_c",
  "decayed:storm_flesh_d","decayed:storm_flesh_e","decayed:storm_flesh_f",
  "decayed:storm_flesh_g"
];

const HATRED_HEAD_CHANCE=0.015;

const irand=r=>Math.floor(Math.random()*(r*2+1))-r;
const floorBlockPos=v=>({x:Math.floor(v.x),y:Math.floor(v.y),z:Math.floor(v.z)});

const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const isAirLike=id=>id==="minecraft:air"||id==="minecraft:cave_air"||id==="minecraft:void_air";
const isFluid=id=>id==="minecraft:water"||id==="minecraft:flowing_water"||id==="minecraft:lava"||id==="minecraft:flowing_lava";

function findGroundY(dim,x,y,z,maxDrop=96,minY=-64){
  let yy=Math.floor(y);
  for(let i=0;i<=maxDrop;i++){
    const cy=yy-i;
    if(cy<minY) break;
    let b;
    try{b=dim.getBlock({x,y:cy,z});}catch{b=null}
    if(!b) continue;
    const id=b.typeId;
    if(!isAirLike(id)&&!isFluid(id)) return cy;
  }
  return null;
}

function placeRandomFleshOnGround(dim,loc){
  const pick=FLESH_BLOCKS[(Math.random()*FLESH_BLOCKS.length)|0];
  const x=Math.floor(loc.x),z=Math.floor(loc.z);
  const gy=findGroundY(dim,x,loc.y,z);
  if(gy===null) return;
  for(let up=1;up<=4;up++){
    const pos={x,y:gy+up,z};
    try{
      const b=dim.getBlock(pos);
      if(!b) continue;
      if(!isAirLike(b.typeId)) continue;
      b.setType(pick);
      return;
    }catch{}
  }
}

function hasShearedComponentTrue(e){
  try{
    const c=e.getComponent("minecraft:is_sheared");
    if(!c) return false;
    if(typeof c.value==="boolean") return c.value===true;
    return true;
  }catch{return false}
}

function isWitherStormDragon(d){
  if(!d||!d.isValid?.()||d.typeId!=="minecraft:ender_dragon") return false;
  try{
    const variant=d.getComponent("minecraft:variant")?.value??0;
    if(IGNORE_VARIANTS.has(variant)) return false;
    const skin=d.getComponent("minecraft:skin_id")?.value??0;
    if(skin!==1&&skin!==3) return false;
    return true;
  }catch{return false}
}

function updateCriticalHealthTag(storm){
  try{
    const hp=storm.getComponent("minecraft:health");
    if(!hp) return;
    const cur=hp.currentValue??hp.value??0;
    if(cur<CRITICAL_HP){if(!storm.hasTag(CRITICAL_TAG)) storm.addTag(CRITICAL_TAG);}
    else{if(storm.hasTag(CRITICAL_TAG)) storm.removeTag(CRITICAL_TAG);}
  }catch{}
}

function removeBlockAfterDelay(dim,pos){
  system.runTimeout(()=>{try{const b=dim.getBlock(pos);if(b) b.setType("minecraft:air");}catch{}},REMOVE_PULSE_DELAY);
}

function placePulse(dim,pos){
  try{
    const b=dim.getBlock(pos);
    if(b){b.setType(PULSE_BLOCK);removeBlockAfterDelay(dim,pos);}
  }catch{}
}

function endermanHatredAttack(ent){
  const dim=ent.dimension,loc=ent.location;
  try{ent.runCommandAsync("function enderman_hatred_attack");}catch{}
  try{dim.spawnParticle("decayed:enderman_halo",loc);}catch{}
  if(Math.random()<HATRED_HEAD_CHANCE){
    try{ent.runCommandAsync("function enderman_hatred_attack_head");}catch{}
  }
}

let cachedStorm=null;

system.runInterval(()=>{
  const dragons=cache.dragons??[];
  let found=null;
  for(let i=0;i<dragons.length;i++){const d=dragons[i];if(isWitherStormDragon(d)){found=d;break;}}
  cachedStorm=found;

  if(!cachedStorm) return;
  updateCriticalHealthTag(cachedStorm);

  try{
    const hp=cachedStorm.getComponent("minecraft:health");
    if(!hp) return;
    const cur=hp.currentValue??hp.value??0;
    if(system.currentTick-lastHeartbeatScan>=HEARTBEAT_SCAN_INTERVAL){
      lastHeartbeatScan=system.currentTick;
      const dim=cachedStorm.dimension,stormloc=cachedStorm.location;
      const witherStorms=dim.getEntities({families:["wither_storm"],location:stormloc,maxDistance:200});
      const ev=cur<HEARTBEAT_HP_THRESHOLD?HEARTBEAT_EVENT:HEARTBEAT_CALM_EVENT;
      for(const e of witherStorms){try{e.triggerEvent(ev);}catch{}}
    }
  }catch{}

  if(recentTPCooldown.size>256){
    const now=system.currentTick;
    for(const [k,v] of recentTPCooldown){if(v<=now) recentTPCooldown.delete(k);}
  }
},20);

system.afterEvents.scriptEventReceive.subscribe(({id,sourceEntity:entity})=>{
  if(id!==EVENT_ID) return;
  if(!entity||!entity.isValid?.()) return;
  if(!hasShearedComponentTrue(entity)) return;

  const storm=cachedStorm;
  if(!storm||!storm.isValid?.()) return;

  try{
    const nextOk=recentTPCooldown.get(storm.id)??0;
    if(system.currentTick<nextOk) return;
    recentTPCooldown.set(storm.id,system.currentTick+TP_COOLDOWN_TICKS);
  }catch{}

  const aiAction=storm.getDynamicProperty("q_last_action")??0;
  const sLoc=storm.location;

  const fromPos=floorBlockPos(entity.location);
  const dim=entity.dimension;

  let target;
  if(aiAction===0){
    const tightRange=(RANGE/2)|0;
    target={x:sLoc.x+irand(tightRange),y:sLoc.y+irand(tightRange)+VERTICAL_OFFSET,z:sLoc.z+irand(tightRange)};
  }else if(aiAction===2){
    target={x:sLoc.x+irand(RANGE),y:sLoc.y-Math.abs(irand(10))-10,z:sLoc.z+irand(RANGE)};
  }else{
    target={x:sLoc.x+irand(RANGE),y:sLoc.y+irand(RANGE)+VERTICAL_OFFSET,z:sLoc.z+irand(RANGE)};
  }

  try{
    entity.teleport(target);

    placeRandomFleshOnGround(dim,entity.location);

    const toPos=floorBlockPos(target);
    placePulse(dim,toPos);

    for(let k=1;k<=STICKY_TELEPORTS;k++){
      system.runTimeout(()=>{try{if(entity&&entity.isValid?.()) entity.teleport(target);}catch{}},k*STICKY_STEP);
    }

    system.runTimeout(()=>{
      if(!entity||!entity.isValid?.()) return;
      endermanHatredAttack(entity);
    },AFTER_DELAY);
  }catch(e){
    console.error(`endermanStormTP failed: ${e}`);
  }
});
