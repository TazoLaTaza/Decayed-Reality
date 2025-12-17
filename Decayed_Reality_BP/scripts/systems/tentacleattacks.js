
import { system } from "@minecraft/server";
import { cache } from "./cache.js";
import { Config } from "../customComponents/config.js";

const SHOCKWAVE_ID="decayed:shockwave", ATTACK_TENTACLE_ID="decayed:attack_tentacle";
const DISABLE_EVENT="decayed:tentacle_attack_disable";
const ANCHOR_OFFSET_DEG=0;

const A_ANCHORS=[
  {name:"A5",deg:0,event:"decayed:tentacle_attack_a5",belowFav:false},
  {name:"A1",deg:45,event:"decayed:tentacle_attack_a1",belowFav:true},
  {name:"A2",deg:135,event:"decayed:tentacle_attack_a2",belowFav:true},
  {name:"A4",deg:180,event:"decayed:tentacle_attack_a4",belowFav:false},
  {name:"A3",deg:225,event:"decayed:tentacle_attack_a3",belowFav:false},
];
const B_ANCHORS=[
  {name:"B1",deg:45,event:"decayed:tentacle_attack_b1",belowFav:true},
  {name:"B2",deg:135,event:"decayed:tentacle_attack_b2",belowFav:true},
];

const DEF={
  check_interval:8,
  player_outer_radius:140, player_inner_radius:6, player_inner_below_radius:2,
  allow_mobs:true, mob_outer_radius:70, mob_inner_radius:18,
  max_below_hard:120, max_above:200,
  below_bias_start:4, below_bias_strong:10,
  ring_radius:16, reset_ticks:100,
  cooldown_a12:80, cooldown_a_other:160, cooldown_b:300, cooldown_cmd:160,
  max_repeat:2, near_player_nudge:2.2,
  cmd_max_y_offset:-1.2,
  cmd_spawn_attack_tentacle:true, cmd_attack_tentacle_event:"small",
  a_variant_min:1, a_variant_max:5, b_variant_min:7, b_variant_max:12,
  siege_selfdefense_radius:10,
  expl_aggressive:2, expl_defensive:4, expl_siege:3, expl_breaks_blocks:true
};

const cfg={...DEF,r2:{}};
const abs=n=>n<0?-n:n;
const clamp=(v,min,max)=>v<min?min:v>max?max:v;
const toNum=(v,f)=>{const n=typeof v==="number"?v:Number(v);return Number.isFinite(n)?n:f;};
const gN=(k,f,min,max)=>clamp(toNum(Config.get(k,f),f),min,max);
const gB=(k,f)=>{const v=Config.get(k,f); if(typeof v==="boolean")return v; if(typeof v==="number")return v!==0; if(typeof v==="string")return v.toLowerCase()==="true"; return f;};
const gS=(k,f)=>{const v=Config.get(k,f); return (typeof v==="string"&&v.length)?v:f;};

function reloadCfg(){
  cfg.check_interval=Math.floor(gN("tentacles.check_interval",DEF.check_interval,1,80));
  cfg.player_outer_radius=gN("tentacles.player_outer_radius",DEF.player_outer_radius,8,500);
  cfg.player_inner_radius=gN("tentacles.player_inner_radius",DEF.player_inner_radius,1,200);
  cfg.player_inner_below_radius=gN("tentacles.player_inner_below_radius",DEF.player_inner_below_radius,1,200);
  cfg.allow_mobs=gB("tentacles.allow_mobs",DEF.allow_mobs);
  cfg.mob_outer_radius=gN("tentacles.mob_outer_radius",DEF.mob_outer_radius,4,400);
  cfg.mob_inner_radius=gN("tentacles.mob_inner_radius",DEF.mob_inner_radius,1,200);
  cfg.max_below_hard=gN("tentacles.max_below_hard",DEF.max_below_hard,8,600);
  cfg.max_above=gN("tentacles.max_above",DEF.max_above,8,600);
  cfg.below_bias_start=gN("tentacles.below_bias_start",DEF.below_bias_start,0,200);
  cfg.below_bias_strong=gN("tentacles.below_bias_strong",DEF.below_bias_strong,0,300);
  cfg.ring_radius=gN("tentacles.shockwave_ring_radius",DEF.ring_radius,2,120);
  cfg.reset_ticks=Math.floor(gN("tentacles.reset_ticks",DEF.reset_ticks,1,4000));
  cfg.cooldown_a12=Math.floor(gN("tentacles.cooldown_a12",DEF.cooldown_a12,0,4000));
  cfg.cooldown_a_other=Math.floor(gN("tentacles.cooldown_a_other",DEF.cooldown_a_other,0,4000));
  cfg.cooldown_b=Math.floor(gN("tentacles.cooldown_b",DEF.cooldown_b,0,8000));
  cfg.cooldown_cmd=Math.floor(gN("tentacles.cooldown_cmd",DEF.cooldown_cmd,0,8000));
  cfg.max_repeat=Math.floor(gN("tentacles.max_repeat",DEF.max_repeat,1,10));
  cfg.near_player_nudge=gN("tentacles.near_player_nudge",DEF.near_player_nudge,0,30);
  cfg.cmd_max_y_offset=gN("tentacles.cmd_max_y_offset",DEF.cmd_max_y_offset,-60,20);
  cfg.cmd_spawn_attack_tentacle=gB("tentacles.cmd_spawn_attack_tentacle",DEF.cmd_spawn_attack_tentacle);
  cfg.cmd_attack_tentacle_event=gS("tentacles.cmd_attack_tentacle_event",DEF.cmd_attack_tentacle_event);

  cfg.a_variant_min=Math.floor(gN("tentacles.a_variant_min",DEF.a_variant_min,0,100));
  cfg.a_variant_max=Math.floor(gN("tentacles.a_variant_max",DEF.a_variant_max,0,100));
  cfg.b_variant_min=Math.floor(gN("tentacles.b_variant_min",DEF.b_variant_min,0,100));
  cfg.b_variant_max=Math.floor(gN("tentacles.b_variant_max",DEF.b_variant_max,0,100));

  cfg.siege_selfdefense_radius=gN("tentacles.siege_selfdefense_radius",DEF.siege_selfdefense_radius,1,80);

  cfg.expl_aggressive=Math.floor(gN("tentacles.expl_aggressive",DEF.expl_aggressive,0,12));
  cfg.expl_defensive=Math.floor(gN("tentacles.expl_defensive",DEF.expl_defensive,0,12));
  cfg.expl_siege=Math.floor(gN("tentacles.expl_siege",DEF.expl_siege,0,12));
  cfg.expl_breaks_blocks=gB("tentacles.expl_breaks_blocks",DEF.expl_breaks_blocks);

  cfg.r2.player_outer=cfg.player_outer_radius*cfg.player_outer_radius;
  cfg.r2.player_inner=cfg.player_inner_radius*cfg.player_inner_radius;
  cfg.r2.player_inner_below=cfg.player_inner_below_radius*cfg.player_inner_below_radius;
  cfg.r2.mob_outer=cfg.mob_outer_radius*cfg.mob_outer_radius;
  cfg.r2.mob_inner=cfg.mob_inner_radius*cfg.mob_inner_radius;
  cfg.r2.siege_self=cfg.siege_selfdefense_radius*cfg.siege_selfdefense_radius;
}
reloadCfg();
system.runInterval(reloadCfg,40);

function deltaAngleDeg(a,b){let d=(a-b)%360; if(d<-180)d+=360; if(d>180)d-=360; return abs(d);}
function passesVerticalGate(targetY,stormY){
  const dy=targetY-stormY;
  if(dy<-cfg.max_below_hard) return false;
  if(dy>cfg.max_above) return false;
  return true;
}
function getYawRadFromFacing(e){
  let f; try{f=e.getViewDirection();}catch{return 0;}
  const l=Math.hypot(f.x,f.z)||1;
  return Math.atan2(f.z/l,f.x/l);
}
function localAngleDeg(dx,dz,yawRad){
  let a=Math.atan2(dz,dx)-yawRad;
  let deg=(a*180/Math.PI)%360; if(deg<0)deg+=360;
  return (deg+ANCHOR_OFFSET_DEG)%360;
}
function tentacleWorldPos(stormLoc,yawRad,anchorDeg,yPlane){
  let local=(anchorDeg-ANCHOR_OFFSET_DEG)%360; if(local<0)local+=360;
  const worldRad=yawRad+(local*Math.PI/180);
  return {x:stormLoc.x+Math.cos(worldRad)*cfg.ring_radius,y:yPlane,z:stormLoc.z+Math.sin(worldRad)*cfg.ring_radius};
}
function nudgeToward(pos,tLoc,maxNudge){
  const dx=tLoc.x-pos.x, dz=tLoc.z-pos.z, d=Math.hypot(dx,dz);
  if(d<0.001||maxNudge<=0) return pos;
  const step=Math.min(maxNudge,d);
  return {x:pos.x+(dx/d)*step,y:pos.y,z:pos.z+(dz/d)*step};
}
function getDragonMode(d){
  if(!d||!d.isValid?.()||d.typeId!=="minecraft:ender_dragon") return null;
  let skin=0,variant=0;
  try{skin=d.getComponent("minecraft:skin_id")?.value??0;}catch{}
  try{variant=d.getComponent("minecraft:variant")?.value??0;}catch{}
  if(skin!==1) return null;
  if(variant>=cfg.a_variant_min && variant<=cfg.a_variant_max) return "A";
  if(variant>=cfg.b_variant_min && variant<=cfg.b_variant_max) return "B";
  return null;
}
const isCommandedWither=e=>e&&e.isValid?.()&&e.typeId==="decayed:commanded_wither";

function getMarkVariant(e){
  try{ return e.getComponent("minecraft:mark_variant")?.value ?? 0; }catch{ return 0; }
}

// Check if there is a roof/wall blocking the tentacle path (WITH CACHING)
function isObstructed(storm, targetPlayer) {
  const cacheKey = `${storm.id}_${targetPlayer.id}`;
  const now = system.currentTick;
  
  // 1. Check Cache
  const cached = obstructionCache.get(cacheKey);
  if (cached && (now - cached.tick < 30)) { // Valid for 1.5 seconds
      return cached.obstructed;
  }

  // 2. Perform Raycast
  let result = false;
  try {
    const targetPos = targetPlayer.location;
    const sLoc = { x: storm.location.x, y: storm.location.y + 2, z: storm.location.z };
    const dx = targetPos.x - sLoc.x;
    const dy = targetPos.y - sLoc.y;
    const dz = targetPos.z - sLoc.z;
    const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
    
    if (dist >= 1) {
        const dir = { x: dx/dist, y: dy/dist, z: dz/dist };
        const hit = storm.dimension.getBlockFromRay(sLoc, dir, { 
            maxDistance: dist, 
            includeLiquidBlocks: false, 
            includePassableBlocks: false 
        });
        if (hit) result = true;
    }
  } catch {}

  // 3. Update Cache
  obstructionCache.set(cacheKey, { tick: now, obstructed: result });
  return result;
}

function findBestPlayerTarget(stormLoc){
  const players=cache.players||[];
  let best=null,bestR2=Infinity;
  for(const p of players){
    if(!p||!p.isValid?.()) continue;
    if(!passesVerticalGate(p.location.y,stormLoc.y)) continue;
    const dx=p.location.x-stormLoc.x, dz=p.location.z-stormLoc.z, r2=dx*dx+dz*dz;
    if(r2>cfg.r2.player_outer) continue;
    if(r2<bestR2){bestR2=r2; best={entity:p,dx,dz,dy:(p.location.y-stormLoc.y),r2,isPlayer:true};}
  }
  return best;
}
function findBestMobTarget(storm,stormLoc){
  if(!cfg.allow_mobs) return null;
  let ents=[]; try{ents=storm.dimension.getEntities({location:stormLoc,maxDistance:cfg.mob_outer_radius,excludeTypes:["minecraft:ender_dragon",SHOCKWAVE_ID]});}catch{}
  let best=null,bestR2=Infinity;
  for(const e of ents){
    if(!e||!e.isValid?.()||e.typeId==="item") continue;
    if(!passesVerticalGate(e.location.y,stormLoc.y)) continue;
    const dx=e.location.x-stormLoc.x, dz=e.location.z-stormLoc.z, r2=dx*dx+dz*dz;
    if(r2>cfg.r2.mob_outer) continue;
    if(r2<bestR2){bestR2=r2; best={entity:e,dx,dz,dy:(e.location.y-stormLoc.y),r2,isPlayer:false};}
  }
  return best;
}
const stormNextOkTick=new Map();   // id->tick
const stormRepeat=new Map();       // id->{last,streak}
const stormDisableAt=new Map();    // id->tick

function chooseAnchor(stormId,anchors,angDeg,dy,isPlayer){
  let favMul=1.0;
  if(isPlayer && dy<-cfg.below_bias_start) favMul=(dy<-cfg.below_bias_strong)?0.22:0.40;
  const rep=stormRepeat.get(stormId)||{last:"",streak:0};
  let best=null,bestScore=1e9, alt=null,altScore=1e9;
  for(const a of anchors){
    let d=deltaAngleDeg(angDeg,a.deg);
    if(isPlayer && dy<-cfg.below_bias_start && a.belowFav) d*=favMul;
    if(d<bestScore){bestScore=d; best=a;}
    if(a.name!==rep.last && d<altScore){altScore=d; alt=a;}
  }
  if(best && best.name===rep.last && rep.streak>=cfg.max_repeat && alt) return alt;
  return best;
}
function updateRepeat(stormId,name){
  const rep=stormRepeat.get(stormId)||{last:"",streak:0};
  if(rep.last===name) rep.streak++; else {rep.last=name; rep.streak=1;}
  stormRepeat.set(stormId,rep);
}
function cooldownFor(mode,name,isCmd){
  if(isCmd) return cfg.cooldown_cmd;
  if(mode==="B") return cfg.cooldown_b;
  if(name==="A1"||name==="A2") return cfg.cooldown_a12;
  return cfg.cooldown_a_other;
}
function triggerEventSafe(ent,ev){
  try{ent.triggerEvent(ev);}catch{try{ent.runCommandAsync(`event entity @s ${ev}`);}catch{}}
}

system.runInterval(()=>{
  const tick=system.currentTick;

  // disable scheduler (uses "last activation wins")
  if(stormDisableAt.size){
    for(const [id,at] of stormDisableAt){
      if(tick<at) continue;
      stormDisableAt.delete(id);
      // find storm quickly (use cached lists)
      let storm=null;
      for(const d of (cache.dragons||[])){ if(d&&d.isValid?.()&&d.id===id){storm=d;break;} }
      if(!storm) for(const w of (cache.commandedWithers||[])){ if(w&&w.isValid?.()&&w.id===id){storm=w;break;} }
      if(storm && storm.isValid?.()) triggerEventSafe(storm,DISABLE_EVENT);
    }
  }

  if(tick%cfg.check_interval!==0) return;

  const storms=[];
  for(const d of (cache.dragons||[])){ const m=getDragonMode(d); if(m) storms.push({e:d,mode:m,isCmd:false}); }
  for(const w of (cache.commandedWithers||[])){
    if(!isCommandedWither(w)) continue;
    const mark = getMarkVariant(w) ?? 0;
    if(mark <= 28) continue; // require mark_variant > 22 for commanded-wither tentacles
    storms.push({e:w,mode:"A",isCmd:true});
  }
  if(!storms.length) return;

  for(const s of storms){
    const storm=s.e, mode=s.mode, isCmd=s.isCmd;
    if(!storm||!storm.isValid?.()) continue;
    const id=storm.id;
    const nextOk=stormNextOkTick.get(id)||0;
    if(tick<nextOk) continue;

    // AI integration: 0 Aggressive, 1 Defensive, 2 Siege
    let aiAction=0; try{aiAction=storm.getDynamicProperty("q_last_action")??0;}catch{}
    const siegeSelf=(aiAction===2);

    let target=findBestPlayerTarget(storm.location);
    if(!target) target=findBestMobTarget(storm,storm.location);
    if(siegeSelf && target && target.r2>cfg.r2.siege_self) target=null;
    if(!target && !siegeSelf) target=findBestMobTarget(storm,storm.location);
    if(!target) continue;

    const stormLoc=storm.location;
    const yawRad=getYawRadFromFacing(storm);
    const anchors=(mode==="B")?B_ANCHORS:A_ANCHORS;

    const ang=localAngleDeg(target.dx,target.dz,yawRad);
    const chosen=chooseAnchor(id,anchors,ang,target.dy,target.isPlayer);
    if(!chosen) continue;

    triggerEventSafe(storm,chosen.event);

    let yPlane=target.entity.location.y;
    if(isCmd){
      const maxY=stormLoc.y+cfg.cmd_max_y_offset;
      if(yPlane>maxY) yPlane=maxY;
    }
    let pos=tentacleWorldPos(stormLoc,yawRad,chosen.deg,yPlane);
    pos=nudgeToward(pos,target.entity.location,cfg.near_player_nudge);

    try{storm.dimension.spawnEntity(SHOCKWAVE_ID,pos);}catch{}
    if(isCmd && cfg.cmd_spawn_attack_tentacle){
      try{
        const tent=storm.dimension.spawnEntity(ATTACK_TENTACLE_ID,pos);
        if(tent&&tent.isValid?.()) { try{tent.triggerEvent(cfg.cmd_attack_tentacle_event);}catch{} }
      }catch{}
    }

    // explosive follow-up (AI dependent)
    try{
      let p=cfg.expl_aggressive;
      if(aiAction===1) p=cfg.expl_defensive;
      else if(aiAction===2) p=cfg.expl_siege;
      if(p>0) storm.dimension.createExplosion(pos,p,{breaksBlocks:cfg.expl_breaks_blocks,source:storm});
    }catch{}

    updateRepeat(id,chosen.name);
    stormNextOkTick.set(id,tick+cooldownFor(mode,chosen.name,isCmd));
    stormDisableAt.set(id,tick+cfg.reset_ticks); // last activation wins
  }

  if(stormRepeat.size>256 && tick%400===0) stormRepeat.clear();
  if(stormNextOkTick.size>256 && tick%400===0) stormNextOkTick.clear();
  if(stormDisableAt.size>512 && tick%400===0){ for(const k of stormDisableAt.keys()) stormDisableAt.delete(k); }
},1);
