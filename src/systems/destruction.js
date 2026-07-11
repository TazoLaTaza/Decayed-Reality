import { system, BlockPermutation } from "@minecraft/server";
import { cache } from "../clusters/cache";
import { StormAI } from "./stormAI.js";
import { Config } from "../customComponents/config.js";

let AIR; system.run(() => { AIR = BlockPermutation.resolve("minecraft:air"); });

// -------- utils --------
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const n=(k,d)=>{const v=Config.get(k,d),x=typeof v==="number"?v:Number(v);return Number.isFinite(x)?x:d;};
const i=(k,d)=>Math.floor(n(k,d));
const b=(k,d)=>Config.get(k,d)!==false;
const ri=(a,b)=>a+((Math.random()*(b-a+1))|0);

// -------- defaults --------
const DEF={
  enabled:false,
  overworldOnly:true,

  tick:6,
  scanStep:2,
  scanStartOffset:-10,
  worldMinY:-64,

  maxRadius:28,
  attemptsPerBite:20,

  blobSkipChance:0.25,

  particle:{
    enabled:true,
    id:"decayed:storm_cluster_fake",
    chance:0.25
  },

  filters:{
    eatObsidian:false,
    eatLiquids:false,
    eatBedrock:false,
    eatCmdBlocks:false,
    eatBarrier:false,
    eatStructureBlocks:false,
  },

  groups:{
    classic:{ radius:14, maxBites:4, columnHeight:3, scanDepth:40, blobRadius:1 },
    huge:{ radius:21, maxBites:6, columnHeight:3, scanDepth:48, blobRadius:2 },
    devour:{ radius:28, maxBites:8, columnHeight:3, scanDepth:56, blobRadius:2 }
  },

  ai:{
    enabled:true,
    aggressive:{ bitesMult:1.3 },
    defensive:{ bitesMult:0.5 },
    siege:{ radiusMult:1.5, bitesMult:1.5, blobAdd:1 },

    // optional StormAI exported vars
    useStormAI:true,
    alertnessRadiusScale:0.0, // 0 disables
    alertnessBitesScale:0.0  // 0 disables
  }
};

const C=()=>({
  enabled:b("stormBehavior.destruction.enabled",DEF.enabled),
  overworldOnly:b("stormBehavior.destruction.overworld_only",DEF.overworldOnly),

  tick:clamp(i("stormBehavior.destruction.tick_interval",DEF.tick),1,80),
  scanStep:clamp(i("stormBehavior.destruction.scan_step",DEF.scanStep),1,16),
  scanStartOffset:clamp(i("stormBehavior.destruction.scan_start_offset",DEF.scanStartOffset),-64,64),
  worldMinY:clamp(i("stormBehavior.destruction.world_min_y",DEF.worldMinY),-128,0),

  maxRadius:clamp(i("stormBehavior.destruction.max_radius",DEF.maxRadius),4,64),
  attemptsPerBite:clamp(i("stormBehavior.destruction.attempts_per_bite",DEF.attemptsPerBite),1,80),

  blobSkipChance:clamp(n("stormBehavior.destruction.blob_skip_chance",DEF.blobSkipChance),0,1),

  particle:{
    enabled:b("stormBehavior.destruction.particle.enabled",DEF.particle.enabled),
    id:String(Config.get("stormBehavior.destruction.particle.id",DEF.particle.id)??DEF.particle.id),
    chance:clamp(n("stormBehavior.destruction.particle.chance",DEF.particle.chance),0,1),
  },

  filters:{
    eatObsidian:b("stormBehavior.destruction.filters.eat_obsidian",DEF.filters.eatObsidian),
    eatLiquids:b("stormBehavior.destruction.filters.eat_liquids",DEF.filters.eatLiquids),
    eatBedrock:b("stormBehavior.destruction.filters.eat_bedrock",DEF.filters.eatBedrock),
    eatCmdBlocks:b("stormBehavior.destruction.filters.eat_command_blocks",DEF.filters.eatCmdBlocks),
    eatBarrier:b("stormBehavior.destruction.filters.eat_barrier",DEF.filters.eatBarrier),
    eatStructureBlocks:b("stormBehavior.destruction.filters.eat_structure_blocks",DEF.filters.eatStructureBlocks),
  },

  groups:{
    classic:{
      radius:n("stormBehavior.destruction.groups.classic.radius",DEF.groups.classic.radius),
      maxBites:n("stormBehavior.destruction.groups.classic.max_bites",DEF.groups.classic.maxBites),
      columnHeight:n("stormBehavior.destruction.groups.classic.column_height",DEF.groups.classic.columnHeight),
      scanDepth:n("stormBehavior.destruction.groups.classic.scan_depth",DEF.groups.classic.scanDepth),
      blobRadius:n("stormBehavior.destruction.groups.classic.blob_radius",DEF.groups.classic.blobRadius),
    },
    huge:{
      radius:n("stormBehavior.destruction.groups.huge.radius",DEF.groups.huge.radius),
      maxBites:n("stormBehavior.destruction.groups.huge.max_bites",DEF.groups.huge.maxBites),
      columnHeight:n("stormBehavior.destruction.groups.huge.column_height",DEF.groups.huge.columnHeight),
      scanDepth:n("stormBehavior.destruction.groups.huge.scan_depth",DEF.groups.huge.scanDepth),
      blobRadius:n("stormBehavior.destruction.groups.huge.blob_radius",DEF.groups.huge.blobRadius),
    },
    devour:{
      radius:n("stormBehavior.destruction.groups.devour.radius",DEF.groups.devour.radius),
      maxBites:n("stormBehavior.destruction.groups.devour.max_bites",DEF.groups.devour.maxBites),
      columnHeight:n("stormBehavior.destruction.groups.devour.column_height",DEF.groups.devour.columnHeight),
      scanDepth:n("stormBehavior.destruction.groups.devour.scan_depth",DEF.groups.devour.scanDepth),
      blobRadius:n("stormBehavior.destruction.groups.devour.blob_radius",DEF.groups.devour.blobRadius),
    }
  },

  ai:{
    enabled:b("stormBehavior.destruction.ai.enabled",DEF.ai.enabled),
    aggressive:{ bitesMult:n("stormBehavior.destruction.ai.aggressive.bites_mult",DEF.ai.aggressive.bitesMult) },
    defensive:{ bitesMult:n("stormBehavior.destruction.ai.defensive.bites_mult",DEF.ai.defensive.bitesMult) },
    siege:{
      radiusMult:n("stormBehavior.destruction.ai.siege.radius_mult",DEF.ai.siege.radiusMult),
      bitesMult:n("stormBehavior.destruction.ai.siege.bites_mult",DEF.ai.siege.bitesMult),
      blobAdd:i("stormBehavior.destruction.ai.siege.blob_add",DEF.ai.siege.blobAdd),
    },
    useStormAI:b("stormBehavior.destruction.ai.use_stormai",DEF.ai.useStormAI),
    alertnessRadiusScale:clamp(n("stormBehavior.destruction.ai.alertness_radius_scale",DEF.ai.alertnessRadiusScale),0,2),
    alertnessBitesScale:clamp(n("stormBehavior.destruction.ai.alertness_bites_scale",DEF.ai.alertnessBitesScale),0,4),
  }
});

let _cachedDestrCfg = null;
let _destrCfgTick = -1;
const CC = () => {
  const tick = system.currentTick;
  if (_cachedDestrCfg && tick - _destrCfgTick < 40) return _cachedDestrCfg;
  _cachedDestrCfg = C();
  _destrCfgTick = tick;
  return _cachedDestrCfg;
};

// -------- mask cache (rebuild only if maxRadius changes) --------
let MASK_R=0, MASK=[];
const buildMask=(r)=>{
  const out=[], r2=r*r;
  for(let dx=-r;dx<=r;dx++) for(let dz=-r;dz<=r;dz++){
    const d=dx*dx+dz*dz; if(!d||d>r2) continue;
    out.push({dx,dz,d});
  }
  out.sort((a,b)=>a.d-b.d);
  return out;
};
const ensureMask=(r)=>{
  if(r===MASK_R && MASK.length) return;
  MASK_R=r; MASK=buildMask(r);
};

// -------- group detection (same rules you already use) --------
const getGroup=(e)=>{
  let s=0,v=0;
  try{s=e.getComponent("minecraft:skin_id")?.value??0;}catch{}
  try{v=e.getComponent("minecraft:variant")?.value??0;}catch{}
  if(s===1 && v>=1 && v<=9) return "classic";
  if(s===1 && v>=10 && v<=12) return "huge";
  if(s===3 && v>=16 && v<=22) return "devour";
  return null;
};

// -------- destructibility filter (configurable) --------
const canEat=(blk,f)=>{
  if(!blk) return false;
  const id=blk.typeId;

  if(id==="minecraft:air") return false;

  if(!f.eatLiquids && (id==="minecraft:water"||id==="minecraft:lava")) return false;

  if(!f.eatBedrock && id==="minecraft:bedrock") return false;
  if(!f.eatCmdBlocks && (id==="minecraft:command_block"||id==="decayed:command_block")) return false;
  if(!f.eatBarrier && id==="minecraft:barrier") return false;
  if(!f.eatStructureBlocks && (id==="minecraft:structure_block"||id==="minecraft:structure_void")) return false;

  if(!f.eatObsidian && id==="minecraft:obsidian") return false;

  return true;
};

function processStorm(e,c){
  const dim=e.dimension;
  if(!dim) return;
  if(c.overworldOnly && dim.id!=="minecraft:overworld") return;

  const g=getGroup(e);
  if(!g) return;

  const base=c.groups[g];
  if(!base) return;

  ensureMask(c.maxRadius);
  if(!MASK.length) return;

  // ---- StormAI system (keep q_last_action) ----
  const aiAction = e.getDynamicProperty("q_last_action") ?? 0;

  let radius=base.radius, bites=base.maxBites, colH=base.columnHeight, depth=base.scanDepth, blob=base.blobRadius;

  // AI modifiers (same idea you had, but config-driven)
  if(c.ai.enabled){
    if(aiAction===2){ radius*=c.ai.siege.radiusMult; bites*=c.ai.siege.bitesMult; blob+=c.ai.siege.blobAdd; }
    else if(aiAction===0){ bites*=c.ai.aggressive.bitesMult; }
    else if(aiAction===1){ bites*=c.ai.defensive.bitesMult; }

    // optional StormAI exported vars
    if(c.ai.useStormAI){
      const A = (StormAI.alertness ?? 0);
      if(c.ai.alertnessRadiusScale>0) radius*= (1 + A*c.ai.alertnessRadiusScale);
      if(c.ai.alertnessBitesScale>0) bites*= (1 + A*c.ai.alertnessBitesScale);
    }
  }

  radius=clamp(radius,1,c.maxRadius);
  bites=Math.max(0,Math.floor(bites));
  colH=Math.max(1,Math.floor(colH));
  depth=Math.max(1,Math.floor(depth));
  blob=Math.max(0,Math.floor(blob));

  if(bites<=0) return;

  const loc=e.location;
  const bx=Math.floor(loc.x), bz=Math.floor(loc.z);
  const r2=radius*radius;

  let done=0, tries=0;
  const maxTries=bites*c.attemptsPerBite;

  // Budget: cap getBlock calls per storm per tick to prevent frame spikes
  const BLOCK_OPS_BUDGET = 80;
  let blockOps = 0;

  while(done<bites && tries<maxTries && blockOps<BLOCK_OPS_BUDGET){
    tries++;
    const m=MASK[ri(0,MASK.length-1)];
    if(m.d>r2) continue;

    const x=bx+m.dx, z=bz+m.dz;

    const startY=Math.floor(loc.y + c.scanStartOffset);
    const minY=Math.max(c.worldMinY, startY - depth);

    for(let y=startY; y>=minY && blockOps<BLOCK_OPS_BUDGET; y-=c.scanStep){
      let hit;
      blockOps++;
      try{hit=dim.getBlock({x,y,z});}catch{continue;}
      if(!hit) continue;

      if(hit.typeId==="minecraft:air") continue;
      if(!canEat(hit,c.filters)) break;

      // Blob clearing: use fillBlocks when blob > 0 to batch-clear
      if(blob>0){
        const d=ri(1,colH);
        const from={x:x-blob,y:y-d+1,z:z-blob};
        const to={x:x+blob,y:y,z:z+blob};
        try{dim.fillBlocks(from,to,AIR);}catch{
          // Fallback: individual setPermutation if fillBlocks fails
          for(let ox=-blob; ox<=blob; ox++) for(let oz=-blob; oz<=blob; oz++){
            if(ox*ox+oz*oz>blob*blob) continue;
            if(Math.random()<c.blobSkipChance) continue;
            const nx=x+ox, nz=z+oz;
            for(let dy=0; dy>-d; dy--){
              const ty=y+dy;
              let t;
              blockOps++;
              try{t=dim.getBlock({x:nx,y:ty,z:nz});}catch{continue;}
              if(!t||!canEat(t,c.filters)) continue;
              try{t.setPermutation(AIR);}catch{}
            }
          }
        }
        // Particle spawning (limited)
        if(c.particle.enabled && c.particle.chance>0 && Math.random()<c.particle.chance){
          try{dim.spawnParticle(c.particle.id,{x:x+0.5,y:y+0.5,z:z+0.5});}catch{}
        }
      } else {
        // No blob — single column clear
        const d=ri(1,colH);
        for(let dy=0; dy>-d; dy--){
          const ty=y+dy;
          let t;
          blockOps++;
          try{t=dim.getBlock({x,y:ty,z});}catch{continue;}
          if(!t||!canEat(t,c.filters)) continue;
          try{t.setPermutation(AIR);}catch{}
          if(c.particle.enabled && c.particle.chance>0 && Math.random()<c.particle.chance){
            try{dim.spawnParticle(c.particle.id,{x:x+0.5,y:ty+0.5,z:z+0.5});}catch{}
          }
        }
      }

      done++;
      break;
    }
  }
}

// -------- main loop --------
system.runInterval(()=>{
  const c=CC();
  if(!c.enabled) return;

  const ds=cache.dragons||[];
  if(!ds.length) return;

  for(const e of ds){
    if(!e||!e.isValid) continue;

    // only main_wither_storm, skins 1 or 3 (same constraints) :contentReference[oaicite:6]{index=6}
    let fam=null;
    try{fam=e.getComponent("minecraft:type_family");}catch{}
    if(!fam||!fam.hasTypeFamily("main_wither_storm")) continue;

    let skin=0;
    try{skin=e.getComponent("minecraft:skin_id")?.value??0;}catch{}
    if(skin!==1 && skin!==3) continue;

    try{processStorm(e,c);}catch{}
  }
}, DEF.tick);
