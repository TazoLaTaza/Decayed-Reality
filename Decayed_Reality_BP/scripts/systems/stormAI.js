import { system, world, Player } from "@minecraft/server";
import { cache } from "./cache.js";
import { Config } from "../customComponents/config.js";

const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const n=(k,d)=>{const v=Config.get(k,d),x=typeof v==="number"?v:Number(v);return Number.isFinite(x)?x:d;};
const i=(k,d)=>Math.floor(n(k,d));
const b=(k,d)=>Config.get(k,d)!==false;

// Helper: check whether an entity has the "minecraft:is_sheared" component.
function entityHasSheared(ent){
  if(!ent) return false;
  try{ if(ent.hasComponent("minecraft:is_sheared")===true) return true; return !!ent.getComponent("minecraft:is_sheared"); }
  catch{ return false; }
}

function getFam(ent){
  try{ return ent.getComponent("minecraft:type_family"); }catch{ return null; }
}
function hasFamily(ent,f){
  const fam=getFam(ent);
  try{ return !!fam?.hasTypeFamily?.(f); }catch{ return false; }
}

export const StormAI={
  // Action Space (fixed)
  ACTION_AGGRESSIVE:0,
  ACTION_DEFENSIVE:1,
  ACTION_SIEGE:2,
  ACTIONS:[0,1,2],

  currentRotationBias:0,
  alertness:0,
  sessionData:new Map(),

  // ---- internal config cache ----
  _cfgTick:-9999,
  _cfg:null,
  _refreshCfg(){
    const t=system.currentTick;
    if(this._cfg && (t-this._cfgTick)<40) return this._cfg; // refresh every 2s
    this._cfgTick=t;

    const c={
      enabled:b("stormBehavior.stormAI.enabled",true),

      learningRate:clamp(n("stormBehavior.stormAI.learning_rate",0.2),0,1),
      discount:clamp(n("stormBehavior.stormAI.discount_factor",0.9),0,1),

      startTemp:Math.max(0.001,n("stormBehavior.stormAI.start_temp",2.0)),
      minTemp:Math.max(0.001,n("stormBehavior.stormAI.min_temp",0.1)),
      cooling:clamp(n("stormBehavior.stormAI.cooling_rate",0.995),0.5,0.99999),

      decisionInterval:clamp(i("stormBehavior.stormAI.decision_interval",60),1,600),

      stopDistance:clamp(n("stormBehavior.stormAI.stop_distance",50),0,200),

      // skull steering (you had BASE_HOMING + SKULL_SEARCH_RADIUS referenced later; config them)
      skullTickMod:clamp(i("stormBehavior.stormAI.skulls.tick_mod",2),1,20),
      skullSearchRadius:clamp(n("stormBehavior.stormAI.skulls.search_radius",30),1,200),
      skullBaseHoming:clamp(n("stormBehavior.stormAI.skulls.base_homing",0.06),0,1),
      skullSiegeHoming:clamp(n("stormBehavior.stormAI.skulls.siege_homing",0.12),0,1),

      stuckCheckInterval:clamp(i("stormBehavior.stormAI.stuck.check_interval",80),1,600),
      stuckMinDistSq:Math.max(0,n("stormBehavior.stormAI.stuck.min_dist_sq",4.0)),
      unstickExplosionRadius:clamp(n("stormBehavior.stormAI.stuck.explosion_radius",2),0,10),

      reward:{
        dmgDealtMult:n("stormBehavior.stormAI.reward.damage_dealt_mult",3.0),
        dmgTakenMult:n("stormBehavior.stormAI.reward.damage_taken_mult",1.0),
        boredomTick:n("stormBehavior.stormAI.reward.boredom_start_ticks",100),
        boredomPenalty:n("stormBehavior.stormAI.reward.boredom_penalty",-2.0),
        frustrationCap:n("stormBehavior.stormAI.reward.frustration_cap",20),
        frustrationRate:n("stormBehavior.stormAI.reward.frustration_rate",10),

        hintAggressiveClose:n("stormBehavior.stormAI.reward.hint_aggressive_close",0.5),
        hintDefensiveHurtSurvive:n("stormBehavior.stormAI.reward.hint_defensive_hurt_survive",1.0),
        hintDefensiveCoward:n("stormBehavior.stormAI.reward.hint_defensive_coward",-0.5),
        hintSiegeKite:n("stormBehavior.stormAI.reward.hint_siege_kite",0.2),
      },

      aura:{
        enabled:b("stormBehavior.stormAI.commanded_aura.enabled",true),
        baseRadius:clamp(n("stormBehavior.stormAI.commanded_aura.base_radius",3),0,32),
        tickInterval:clamp(i("stormBehavior.stormAI.commanded_aura.tick_interval",10),1,80),
        duration:clamp(i("stormBehavior.stormAI.commanded_aura.effect_duration",25),1,200),
        amplifier:clamp(i("stormBehavior.stormAI.commanded_aura.effect_amplifier",0),0,4), // Wither I = 0
        variantDisable:clamp(i("stormBehavior.stormAI.commanded_aura.disable_if_variant",1),-1,99),
        markStart:clamp(i("stormBehavior.stormAI.commanded_aura.mark_start",15),0,99),
        markScale:clamp(n("stormBehavior.stormAI.commanded_aura.mark_scale_per_variant",0.05),0,1),
        excludeFamily:String(Config.get("stormBehavior.stormAI.commanded_aura.exclude_family","wither_storm")??"wither_storm"),
      }
    };

    // apply to object fields that your existing code reads
    this.LEARNING_RATE=c.learningRate;
    this.DISCOUNT_FACTOR=c.discount;
    this.START_TEMP=c.startTemp;
    this.MIN_TEMP=c.minTemp;
    this.COOLING_RATE=c.cooling;
    this.DECISION_INTERVAL=c.decisionInterval;

    this.BASE_HOMING=c.skullBaseHoming;
    this.SKULL_SEARCH_RADIUS=c.skullSearchRadius;

    this.STUCK_CHECK_INTERVAL=c.stuckCheckInterval;
    this.STUCK_MIN_DIST_SQ=c.stuckMinDistSq;

    this._cfg=c;
    return c;
  },

  // ----------------------------------------------------------------
  // CORE LOGIC
  // ----------------------------------------------------------------
  update(storm){
    if(!storm) return;
    const c=this._refreshCfg();
    if(!c.enabled) return;

    try{
      const tick=system.currentTick;

      // 1. Core Systems (Always Active)
      this.checkStuck(storm,tick);
      this.updateSmartSkulls(storm); // obeys current tactic

      // 2. Q-Learning Loop
      if(tick % this.DECISION_INTERVAL===0) this.performLearningStep(storm);

      this.applyCurrentAction(storm);

    }catch(error){
      console.warn(`StormAI Update Error: ${error}`);
    }
  },

  // ----------------------------------------------------------------
  // Q-LEARNING ENGINE
  // ----------------------------------------------------------------
  performLearningStep(storm){
    const currentState=this.getEnvironmentState(storm);
    const nextAction=this.chooseAction(storm,currentState);

    const lastState=storm.getDynamicProperty("q_last_state");
    const lastAction=storm.getDynamicProperty("q_last_action");

    if(lastState!==undefined && lastAction!==undefined){
      const reward=this.calculateReward(storm);
      this.updateQTable(storm,lastState,lastAction,reward,currentState,nextAction);
    }

    storm.setDynamicProperty("q_last_state",currentState);
    storm.setDynamicProperty("q_last_action",nextAction);
    this.resetSessionData(storm);
  },

  getEnvironmentState(storm){
    const hp=storm.getComponent("minecraft:health");
    const hpPct=hp?(hp.currentValue/hp.effectiveMax):1;
    const s_hp=hpPct<0.3?"CRIT":(hpPct<0.7?"LOW":"HIGH");

    const nearestPlayer=this.getNearestPlayer(storm);
    const distSq=nearestPlayer?this.distSq(storm.location,nearestPlayer.location):9999;
    const s_dist=distSq<400?"CLOSE":"FAR";

    const lastHit=storm.getDynamicProperty("last_hit_tick")??-999;
    const s_combat=(system.currentTick-lastHit)<100?"COMBAT":"SAFE";

    let s_vert="LEVEL";
    if(nearestPlayer){
      const dy=nearestPlayer.location.y-storm.location.y;
      if(dy>10) s_vert="ABOVE";
      else if(dy<-10) s_vert="BELOW";
    }

    let nearbyCount=0;
    const players=cache.players;
    if(players){
      for(const p of players){
        if(this.distSq(storm.location,p.location)<4096) nearbyCount++;
      }
    }
    const s_count=nearbyCount>1?"SWARM":"SOLO";

    let s_los="CLEAR";
    if(nearestPlayer){
      const eyeLoc={x:storm.location.x,y:storm.location.y+5,z:storm.location.z};
      const pLoc={x:nearestPlayer.location.x,y:nearestPlayer.location.y+1,z:nearestPlayer.location.z};

      const dx=pLoc.x-eyeLoc.x, dy=pLoc.y-eyeLoc.y, dz=pLoc.z-eyeLoc.z;
      const dist=Math.sqrt(dx*dx+dy*dy+dz*dz);

      if(dist>1){
        const dir={x:dx/dist,y:dy/dist,z:dz/dist};
        const hit=storm.dimension.getBlockFromRay(eyeLoc,dir,{maxDistance:dist,includeLiquidBlocks:false,includePassableBlocks:false});
        if(hit) s_los="BLOCKED";
      }
    }

    return `${s_hp}_${s_dist}_${s_combat}_${s_vert}_${s_count}_${s_los}`;
  },

  chooseAction(storm,state){
    let temp=storm.getDynamicProperty("q_temp");
    if(temp===undefined) temp=this.START_TEMP;

    const qValues=this.ACTIONS.map(a=>this.getQValue(storm,state,a));
    const maxQ=Math.max(...qValues);
    const exps=qValues.map(q=>Math.exp((q-maxQ)/temp));
    const sumExps=exps.reduce((a,b)=>a+b,0);
    const probs=exps.map(e=>e/sumExps);

    const rand=Math.random();
    let cumulative=0, chosen=this.ACTIONS[0];
    for(let i=0;i<this.ACTIONS.length;i++){
      cumulative+=probs[i];
      if(rand<=cumulative){ chosen=this.ACTIONS[i]; break; }
    }

    const nextTemp=Math.max(this.MIN_TEMP,temp*this.COOLING_RATE);
    storm.setDynamicProperty("q_temp",nextTemp);
    return chosen;
  },

  getQValue(storm,state,action){
    const key=`qtable_${state}_${action}`;
    return storm.getDynamicProperty(key)??0.0;
  },

  updateQTable(storm,state,action,reward,nextState,nextAction){
    const currentQ=this.getQValue(storm,state,action);
    const actualNextQ=this.getQValue(storm,nextState,nextAction);
    const newQ=currentQ + this.LEARNING_RATE*(reward + (this.DISCOUNT_FACTOR*actualNextQ) - currentQ);
    storm.setDynamicProperty(`qtable_${state}_${action}`,newQ);
  },

  calculateReward(storm){
    const c=this._cfg||this._refreshCfg();
    const data=this.sessionData.get(storm.id);
    if(!data) return 0;

    let reward=0;
    const lastAction=storm.getDynamicProperty("q_last_action");

    const damageDealt=storm.getDynamicProperty("temp_damage_dealt")??0;
    reward += (damageDealt * c.reward.dmgDealtMult);

    const hp=storm.getComponent("minecraft:health");
    let hpPct=1.0, hpLost=0;

    if(hp){
      hpPct=hp.currentValue/hp.effectiveMax;
      hpLost=data.startHP-hp.currentValue;
      if(hpLost>0) reward -= (hpLost * c.reward.dmgTakenMult);
    }

    const lastHitTick=storm.getDynamicProperty("last_hit_tick")??0;
    const ticksSinceHit=system.currentTick-lastHitTick;

    let frustration=0;
    if(ticksSinceHit>c.reward.boredomTick){
      reward += c.reward.boredomPenalty;
      frustration=Math.min(c.reward.frustrationCap,(ticksSinceHit-c.reward.boredomTick)/c.reward.frustrationRate);
    }
    storm.setDynamicProperty("storm_frustration",frustration);

    const nearest=this.getNearestPlayer(storm);
    const currentDistSq=nearest?this.distSq(storm.location,nearest.location):99999;
    const distImprovement=data.startDistSq-currentDistSq;

    if(lastAction===this.ACTION_AGGRESSIVE){
      if(distImprovement>25) reward += c.reward.hintAggressiveClose;
    }else if(lastAction===this.ACTION_DEFENSIVE){
      if(hpPct<0.5 && hpLost<=0) reward += c.reward.hintDefensiveHurtSurvive;
      if(hpPct>0.8) reward += c.reward.hintDefensiveCoward;
    }else if(lastAction===this.ACTION_SIEGE){
      if(distImprovement<-100) reward += c.reward.hintSiegeKite;
    }

    return reward;
  },

  resetSessionData(storm){
    const hp=storm.getComponent("minecraft:health");
    const nearest=this.getNearestPlayer(storm);
    const distSq=nearest?this.distSq(storm.location,nearest.location):99999;

    this.sessionData.set(storm.id,{
      startHP:hp?hp.currentValue:100,
      startDistSq:distSq
    });
    storm.setDynamicProperty("temp_damage_dealt",0);
  },

  // ----------------------------------------------------------------
  // ACTION EXECUTION
  // ----------------------------------------------------------------
  applyCurrentAction(storm){
    const c=this._cfg||this._refreshCfg();
    const action=storm.getDynamicProperty("q_last_action")??this.ACTION_AGGRESSIVE;

    this.alertness=0;
    this.currentRotationBias=0;

    const nearest=this.getNearestPlayer(storm);
    const distSq=nearest?this.distSq(storm.location,nearest.location):99999;
    const dist=Math.sqrt(distSq);
    const STOP_DISTANCE=c.stopDistance;

    try{
      switch(action){
        case this.ACTION_AGGRESSIVE:
          this.alertness=2.0;
          this.currentRotationBias=0;
          if(dist>STOP_DISTANCE) storm.addEffect("speed",25,{amplifier:1,showParticles:false});
          else storm.removeEffect("speed");
          storm.addEffect("strength",25,{amplifier:1,showParticles:false});
          break;

        case this.ACTION_DEFENSIVE:
          this.alertness=2.0;
          this.currentRotationBias=25.0;
          storm.addEffect("resistance",25,{amplifier:1,showParticles:false});
          storm.addEffect("regeneration",25,{amplifier:1,showParticles:true});
          break;

        case this.ACTION_SIEGE:
          this.alertness=0.5;
          this.currentRotationBias=0;
          if(system.currentTick%20===0){
            const target=this.getNearestPlayer(storm);
            if(target){
              const sLoc={x:storm.location.x,y:storm.location.y+5,z:storm.location.z};
              const tLoc=target.location;
              const dx=tLoc.x-sLoc.x, dy=tLoc.y-sLoc.y, dz=tLoc.z-sLoc.z;
              const d=Math.sqrt(dx*dx+dy*dy+dz*dz);
              if(d>0){
                const dir={x:dx/d,y:dy/d,z:dz/d};
                const hit=storm.dimension.getBlockFromRay(sLoc,dir,{maxDistance:d,includeLiquidBlocks:false,includePassableBlocks:false});
                
                // ONLY EXPLODE IF OBSTRUCTED (Bunker Buster)
                if (hit) {
                    const hLoc = hit.block.location;
                    const hDx = hLoc.x - sLoc.x;
                    const hDy = hLoc.y - sLoc.y;
                    const hDz = hLoc.z - sLoc.z;
                    const hitDist = Math.sqrt(hDx*hDx + hDy*hDy + hDz*hDz);

                    // Crucial Check: Is the block ACTUAL cover (closer than player)?
                    if (hitDist < d - 2.5) {
                        storm.dimension.createExplosion(hLoc, 5, { breaksBlocks: true, source: storm });
                    }
                }
              }
            }
          }
          break;
      }
    }catch{}
  },

  // ----------------------------------------------------------------
  // SUB-SYSTEMS
  // ----------------------------------------------------------------
  updateSmartSkulls(storm){
    const c=this._cfg||this._refreshCfg();
    try{
      if(system.currentTick % c.skullTickMod === 0){
        const action=storm.getDynamicProperty("q_last_action")??0;
        let homingStr=c.skullBaseHoming;
        if(action===this.ACTION_SIEGE) homingStr=c.skullSiegeHoming;
        this.runSkullLogic(storm,homingStr);
      }
    }catch{}
  },

  runSkullLogic(storm,homingStrength){
    const c=this._cfg||this._refreshCfg();
    const skulls=storm.dimension.getEntities({
      type:"minecraft:wither_skull",
      location:storm.location,
      maxDistance:c.skullSearchRadius
    });
    if(!skulls.length) return;

    const players=cache.players;
    if(!players || !players.length) return;

    for(const skull of skulls){
      if(!skull) continue;
      this.steerSkull(skull,players,homingStrength);
    }
  },

  steerSkull(skull,players,strength){
    const skullPos=skull.location;
    const skullVel=skull.getVelocity();

    let nearest=null, minDistSq=9999;
    for(const p of players){
      const d2=this.distSq(skullPos,p.location);
      if(d2<minDistSq){ minDistSq=d2; nearest=p; }
    }

    if(nearest && minDistSq<3600){
      const desired=this.norm(this.sub(nearest.location,skullPos));
      const currentDir=this.norm(skullVel);

      const steerX=(desired.x-currentDir.x)*strength;
      const steerY=(desired.y-currentDir.y)*strength;
      const steerZ=(desired.z-currentDir.z)*strength;

      try{
        const speed=Math.sqrt(skullVel.x*skullVel.x+skullVel.y*skullVel.y+skullVel.z*skullVel.z);
        if(speed>0.1){
          skull.applyImpulse({
            x:steerX*speed*0.5,
            y:steerY*speed*0.5,
            z:steerZ*speed*0.5
          });
        }
      }catch{}
    }
  },

  checkStuck(storm,tick){
    const c=this._cfg||this._refreshCfg();
    if(tick-(storm.lastPosTick||0) < c.stuckCheckInterval) return;

    const lx=storm.getDynamicProperty("last_stuck_x")??0;
    const lz=storm.getDynamicProperty("last_stuck_z")??0;
    const dist=(storm.location.x-lx)**2 + (storm.location.z-lz)**2;

    if(dist < c.stuckMinDistSq) this.unstick(storm);

    storm.setDynamicProperty("last_stuck_x",storm.location.x);
    storm.setDynamicProperty("last_stuck_z",storm.location.z);
    storm.lastPosTick=tick;
  },

  unstick(storm){
    const c=this._cfg||this._refreshCfg();
    try{ storm.dimension.createExplosion(storm.location,c.unstickExplosionRadius,{breaksBlocks:true,source:storm}); }catch{}
  },

  // --- UTILS ---
  distSq(a,b){ return (a.x-b.x)**2 + (a.y-b.y)**2 + (a.z-b.z)**2; },
  sub(a,b){ return {x:a.x-b.x,y:a.y-b.y,z:a.z-b.z}; },
  norm(v){ const l=Math.sqrt(v.x*v.x+v.y*v.y+v.z*v.z); return l===0?{x:0,y:0,z:0}:{x:v.x/l,y:v.y/l,z:v.z/l}; },

  getNearestPlayer(entity){
    const players=cache.players;
    if(!players?.length) return null;
    let nearest=null, min=999999;
    for(const p of players){
      const d=this.distSq(entity.location,p.location);
      if(d<min){ min=d; nearest=p; }
    }
    return nearest;
  }
};

// =======================================================
// GLOBAL EVENT SENSORS (INPUTS)
// =======================================================

// Sensor 1: Pain (Negative Reward)
world.afterEvents.entityHurt.subscribe((ev)=>{
  try{
    const { hurtEntity, damageSource }=ev;
    if(!hurtEntity || !hurtEntity.isValid()) return;
    
    let mainStorm = null;

    // Case A: Main Body Hurt
    if(
      hurtEntity.typeId==="decayed:wither_storm" ||
      hurtEntity.typeId==="minecraft:ender_dragon" ||
      (hurtEntity.typeId==="decayed:commanded_wither" && entityHasSheared(hurtEntity))
    ){
      mainStorm = hurtEntity;
    }
    // Case B: Storm Head Hurt (Blindness Trigger)
    else if (hurtEntity.typeId === "decayed:storm_head") {
        // Find the main storm (parent) to punish
        // We assume the nearest dragon/commanded wither is the owner
        const dragons = cache.dragons || [];
        if (dragons.length > 0) mainStorm = dragons[0];
        else if (cache.commandedWithers && cache.commandedWithers.length > 0) mainStorm = cache.commandedWithers[0];

        if (mainStorm) {
            // HEAVY PENALTY FOR BLINDNESS
            // Hitting the eye is a critical weakness, AI must react violently
            let currentFrustration = mainStorm.getDynamicProperty("storm_frustration") ?? 0;
            currentFrustration += 5.0; // Instant rage boost
            mainStorm.setDynamicProperty("storm_frustration", Math.min(50, currentFrustration)); // Higher cap for blind rage

            // Force negative reward to update Q-Table immediately next step
            // This tells AI "Whatever you were doing allowed me to get hit in the eye -> BAD"
            const key = `qtable_${mainStorm.getDynamicProperty("q_last_state")}_${mainStorm.getDynamicProperty("q_last_action")}`;
            const currentQ = mainStorm.getDynamicProperty(key) ?? 0;
            mainStorm.setDynamicProperty(key, currentQ - 5.0);

            // Feedback
            if (damageSource.damagingEntity instanceof Player) {
                damageSource.damagingEntity.sendMessage("§c[CRITICAL: OCULAR_DAMAGE]");
                damageSource.damagingEntity.sendMessage("§c[STATUS: BLIND_RAGE]");
            }
        }
    }

    if(mainStorm){
      mainStorm.setDynamicProperty("last_hit_tick",system.currentTick);
    }
  }catch{}
});

// Sensor 2: Dealing Damage (Positive Reward)
world.afterEvents.entityHitEntity.subscribe((ev)=>{
  try{
    let { damagingEntity, hitEntity }=ev;
    if(!damagingEntity) return;

    const proj=damagingEntity.getComponent("projectile");
    if(proj && proj.owner) damagingEntity=proj.owner;

    if(
      damagingEntity.typeId==="decayed:wither_storm" ||
      damagingEntity.typeId==="minecraft:ender_dragon" ||
      (damagingEntity.typeId==="decayed:commanded_wither" && entityHasSheared(damagingEntity))
    ){
      if(hitEntity && hitEntity.typeId==="minecraft:player"){
        let cur=damagingEntity.getDynamicProperty("temp_damage_dealt")??0;
        cur += 1;
        damagingEntity.setDynamicProperty("temp_damage_dealt",cur);
      }
    }
  }catch{}
});

// =======================================================
// COMMANDED WITHER AURA (Wither I)
// =======================================================
system.runInterval(()=>{
  const c=StormAI._refreshCfg();
  if(!c.enabled || !c.aura.enabled) return;

  const dim=world.getDimension("overworld");
  let withers=[];
  try{ withers=dim.getEntities({ type:"decayed:commanded_wither" }); }catch{ withers=[]; }
  if(!withers.length) return;

  const famEx=c.aura.excludeFamily;

  for(const w of withers){
    if(!w?.isValid?.()) continue;

    // Aura disabled if variant == 1 (or configured value)
    try{
      const v=w.getComponent("minecraft:variant")?.value ?? 0;
      if(c.aura.variantDisable>=0 && v===c.aura.variantDisable) continue;
    }catch{}

    // Radius scaling by mark_variant (>15 => +5% each)
    let mark=0;
    try{ mark=w.getComponent("minecraft:mark_variant")?.value ?? 0; }catch{}
    let r=c.aura.baseRadius;
    if(mark>c.aura.markStart) r *= Math.pow(1 + c.aura.markScale, (mark - c.aura.markStart));

    const loc=w.location;
    let near=[];
    try{
      near=dim.getEntities({ location:loc, maxDistance:r });
    }catch{ near=[]; }

    for(const e of near){
      if(!e?.isValid?.() || e.id===w.id) continue;
      if(hasFamily(e,famEx)) continue; // exclude wither_storm family

      // apply Wither I
      try{ e.addEffect("wither", c.aura.duration, { amplifier:c.aura.amplifier, showParticles:false }); }catch{}
    }
  }
}, 10);
