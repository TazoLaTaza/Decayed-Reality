import { system, world } from "@minecraft/server";
import { cache } from "./cache.js";

// =======================================================
// CENTRAL STORM AI "BRAIN"
// =======================================================
export const StormAI = {
  // --- CONFIG ---
  BURST_DAMAGE_THRESHOLD: 15,
  BURST_WINDOW_TICKS: 60,
  HUNGER_TIMEOUT_TICKS: 900,
  ENRAGE_HEALTH_PCT: 0.30,
  
  STUCK_CHECK_INTERVAL: 100,
  STUCK_MIN_DIST_SQ: 4,

  // Strategy Evolution (Tactical Learning)
  TACTIC_AGGRESSIVE: 1, // Chase, Speed, Strength
  TACTIC_DEFENSIVE: 2,  // Shield, Retreat, Resistance
  TACTIC_SIEGE: 4,      // Explosions, Anti-Cover
  TACTIC_EVAL_INTERVAL: 600, // Re-evaluate every 30s

  // Sector Learning (Rotation Bias)
  SECTOR_COUNT: 8,
  
  // Smart Skull Config
  SKULL_SEARCH_RADIUS: 120,
  BASE_HOMING: 0.03,
  MAX_HOMING: 0.15,

  // --- Storm STATE ---
  recentDamage: new Map(), 
  lastPos: null,
  lastPosTick: -999,
  lastTacticEval: -999,
  
  sectorHeatmap: new Array(8).fill(0),
  currentRotationBias: 0, 

  // Alertness & Velocity (Moved from dragonBehavior)
  alertness: 0.0,
  playerVelocityMap: new Map(),
  currentHomingStrength: 0.03,

  // ----------------------------------------------------------------
  // CORE LOGIC
  // ----------------------------------------------------------------

  update(storm) {
    if (!storm) return;
    try {
        const tick = system.currentTick;
        
        // 1. Core Systems
        this.checkStuck(storm, tick);
        
        if (tick - this.lastTacticEval > this.TACTIC_EVAL_INTERVAL) {
            this.evaluateTactics(storm);
            this.lastTacticEval = tick;
        }

        this.applyTacticalBias(storm);
        this.updateAlertness(storm); // Decay & Logic
        
        // 2. Sub-Systems
        if (tick % 2 === 0) {
            this.updateSmartSkulls(storm);
        }
        
        // 3. Reactive Checks (Hunger/Enrage/Defense)
        this.checkReactiveStates(storm, tick);
    } catch (error) {
        console.warn(`StormAI Update Error: ${error}`);
    }
  },

  // --- ALERTNESS & VELOCITY ---

  updatePlayerVelocities(players) {
    try {
        const tick = system.currentTick;
        for (const p of players) {
            if (!p.isValid?.()) continue;
            const currentLoc = p.location;
            const record = this.playerVelocityMap.get(p.id);
            
            let velocity = { x: 0, y: 0, z: 0 };
            if (record && (tick - record.tick) <= 5) {
                velocity = {
                    x: currentLoc.x - record.lastLoc.x,
                    y: currentLoc.y - record.lastLoc.y,
                    z: currentLoc.z - record.lastLoc.z
                };
            }
            
            this.playerVelocityMap.set(p.id, {
                x: velocity.x, y: velocity.y, z: velocity.z,
                lastLoc: currentLoc,
                tick: tick
            });
        }
    } catch (e) {}
  },

  updateAlertness(storm) {
      // Decay
      this.alertness *= 0.98;
      
      // Hit Response (Spike)
      const dmgData = this.recentDamage.get(storm.id);
      if (dmgData && (system.currentTick - dmgData.lastHitTick) < 20) {
          this.alertness += 0.1;
      }
      if (this.alertness > 1.0) this.alertness = 1.0;
      if (this.alertness < 0.0) this.alertness = 0.0;
  },

  // Helper for dragonBehavior to get aim point
  getPredictiveTarget(dragon, target) {
      const dist = Math.sqrt(this.distSq(dragon.location, target.location));
      let targetX = target.location.x;
      let targetZ = target.location.z;

      // Only predict if alert
      if (this.alertness > 0.8 && this.playerVelocityMap.has(target.id)) {
          const vel = this.playerVelocityMap.get(target.id);
          const leadFactor = (dist / 20) * 5; 
          targetX += vel.x * leadFactor;
          targetZ += vel.z * leadFactor;
      }
      
      return { x: targetX, z: targetZ };
  },

  // --- SMART SKULLS ---

  updateSmartSkulls(storm) {
      try {
          // 1. Update Homing Strength
          if (system.currentTick % 100 === 0) {
              this.recalcHomingStrength(storm);
          }

          // 2. Find Skulls
          const overworld = storm.dimension;
          const skulls = overworld.getEntities({
              type: "minecraft:wither_skull", 
              location: storm.location,
              maxDistance: this.SKULL_SEARCH_RADIUS
          });
          if (skulls.length === 0) return;

          const players = cache.players;
          if (!players || players.length === 0) return;

          // 3. Steer
          for (const skull of skulls) {
              if (!skull) continue;
              
              // Verify owner if possible (optional for perf)
              // const proj = skull.getComponent("projectile");
              // if (proj?.owner?.id !== storm.id) continue;

              this.steerSkull(skull, players);
          }
      } catch (e) {}
  },

  recalcHomingStrength(storm) {
      let strength = this.BASE_HOMING;
      const tactic = storm.getDynamicProperty("current_tactic") ?? 0;
      
      if ((tactic & this.TACTIC_SIEGE) !== 0) strength += 0.05;

      const siegeScore = storm.getDynamicProperty(`tactic_score_${this.TACTIC_SIEGE}`) ?? 0;
      if (siegeScore < 20) {
          strength += 0.04; // Aim Assist
      } else {
          strength += 0.01;
      }

      if (strength > this.MAX_HOMING) strength = this.MAX_HOMING;
      this.currentHomingStrength = strength;
  },

  steerSkull(skull, players) {
      const skullPos = skull.location;
      const skullVel = skull.getVelocity();

      let nearest = null;
      let minDistSq = 9999;

      for (const p of players) {
          const d2 = this.distSq(skullPos, p.location);
          if (d2 < minDistSq) {
              minDistSq = d2;
              nearest = p;
          }
      }

      if (nearest && minDistSq < 3600) { 
          const desired = this.norm(this.sub(nearest.location, skullPos));
          const currentDir = this.norm(skullVel);

          const steerX = (desired.x - currentDir.x) * this.currentHomingStrength;
          const steerY = (desired.y - currentDir.y) * this.currentHomingStrength;
          const steerZ = (desired.z - currentDir.z) * this.currentHomingStrength;

          try {
              const speed = Math.sqrt(skullVel.x*skullVel.x + skullVel.y*skullVel.y + skullVel.z*skullVel.z);
              if (speed > 0.1) {
                  skull.applyImpulse({ 
                      x: steerX * speed * 0.5, 
                      y: steerY * speed * 0.5, 
                      z: steerZ * speed * 0.5 
                  });
              }
          } catch {}
      }
  },

  // --- STRATEGY LEARNING (Existing) ---

  trackDamage(entity, amount, sourceActor) {
    if (!entity || !entity.isValid?.()) return;
    const tick = system.currentTick;
    
    let data = this.recentDamage.get(entity.id);
    if (!data || (tick - data.lastHitTick) > this.BURST_WINDOW_TICKS) {
      data = { amount: 0, lastHitTick: tick };
    }
    data.amount += amount;
    data.lastHitTick = tick;
    this.recentDamage.set(entity.id, data);

    if (sourceActor && sourceActor.isValid?.()) {
        this.trackAttackAngle(entity, sourceActor);
        this.rewardActiveTactics(entity, -amount * 0.5);

        const distSq = this.distSq(entity.location, sourceActor.location);
        if (distSq > 256) { 
            this.adjustTacticScore(entity, this.TACTIC_AGGRESSIVE, 2); 
            this.adjustTacticScore(entity, this.TACTIC_DEFENSIVE, 1);
        } else {
            this.adjustTacticScore(entity, this.TACTIC_SIEGE, 3);
        }
    }
  },

  trackAttackAngle(storm, attacker) {
    const stormRot = storm.getRotation().y;
    const dx = attacker.location.x - storm.location.x;
    const dz = attacker.location.z - storm.location.z;
    const attackYaw = (Math.atan2(-dx, dz) * 180) / Math.PI;

    let diff = (attackYaw - stormRot + 360) % 360; 
    const sector = Math.round(diff / 45) % 8;
    this.sectorHeatmap[sector]++;
    this.recalculateBias();
  },

  recalculateBias() {
    let max = 0;
    let maxIndex = 0;
    for(let i=0; i<8; i++) {
        if (this.sectorHeatmap[i] > max) {
            max = this.sectorHeatmap[i];
            maxIndex = i;
        }
    }
    if (max > 5) {
        this.currentRotationBias = (maxIndex % 2 === 0) ? 30 : -30;
    } else {
        this.currentRotationBias = 0;
    }
  },

  checkReactiveStates(storm, tick) {
    const dmgData = this.recentDamage.get(storm.id);
    if (dmgData && (tick - dmgData.lastHitTick) < this.BURST_WINDOW_TICKS) {
      if (dmgData.amount >= this.BURST_DAMAGE_THRESHOLD) {
        try { storm.addEffect("resistance", 100, { amplifier: 1, showParticles: true }); dmgData.amount = 0; } catch {}
      }
    }

    const lastFed = storm.getDynamicProperty("last_fed_tick") ?? tick;
    if ((tick - lastFed) > this.HUNGER_TIMEOUT_TICKS) {
      try { storm.addEffect("speed", 60, { amplifier: 0, showParticles: false }); } catch {}
    }

    const hpComp = storm.getComponent("minecraft:health");
    if (hpComp) {
      const pct = hpComp.currentValue / hpComp.effectiveMax;
      if (pct < this.ENRAGE_HEALTH_PCT) {
        try { storm.addEffect("strength", 60, { amplifier: 1, showParticles: true }); } catch {}
      }
    }
  },

  adjustTacticScore(storm, tacticId, amount) {
      const key = `tactic_score_${tacticId}`;
      let score = storm.getDynamicProperty(key) ?? 0;
      score += amount;
      if (score < -100) score = -100;
      if (score > 100) score = 100;
      storm.setDynamicProperty(key, score);
  },
  
  rewardActiveTactics(storm, amount) {
      const mask = storm.getDynamicProperty("current_tactic_mask") ?? this.TACTIC_AGGRESSIVE;
      if ((mask & this.TACTIC_AGGRESSIVE) !== 0) this.adjustTacticScore(storm, this.TACTIC_AGGRESSIVE, amount);
      if ((mask & this.TACTIC_DEFENSIVE) !== 0) this.adjustTacticScore(storm, this.TACTIC_DEFENSIVE, amount);
      if ((mask & this.TACTIC_SIEGE) !== 0) this.adjustTacticScore(storm, this.TACTIC_SIEGE, amount);
  },

  evaluateTactics(storm) {
      const agg = storm.getDynamicProperty(`tactic_score_${this.TACTIC_AGGRESSIVE}`) ?? 0;
      const def = storm.getDynamicProperty(`tactic_score_${this.TACTIC_DEFENSIVE}`) ?? 0;
      const sie = storm.getDynamicProperty(`tactic_score_${this.TACTIC_SIEGE}`) ?? 0;

      let list = [
          { id: this.TACTIC_AGGRESSIVE, score: agg },
          { id: this.TACTIC_DEFENSIVE, score: def },
          { id: this.TACTIC_SIEGE, score: sie }
      ];
      list.sort((a,b) => b.score - a.score);
      
      const primary = list[0];
      let mask = primary.id;
      
      if (list[1].score > 0 && list[1].score >= (primary.score * 0.75)) {
          mask |= list[1].id; 
      }

      const isMixMode = (mask & (mask - 1)) !== 0; 
      const decayFactor = isMixMode ? 0.90 : 0.95;

      const keys = [this.TACTIC_AGGRESSIVE, this.TACTIC_DEFENSIVE, this.TACTIC_SIEGE];
      for (const t of keys) {
          const key = `tactic_score_${t}`;
          let score = storm.getDynamicProperty(key) ?? 0;
          score *= decayFactor; 
          storm.setDynamicProperty(key, score);
      }

      storm.setDynamicProperty("current_tactic_mask", mask);
  },

  applyTacticalBias(storm) {
      const mask = storm.getDynamicProperty("current_tactic_mask") ?? this.TACTIC_AGGRESSIVE;
      try {
          if ((mask & this.TACTIC_AGGRESSIVE) !== 0) {
              storm.addEffect("speed", 20, { amplifier: 1, showParticles: false });
          } 
          if ((mask & this.TACTIC_DEFENSIVE) !== 0) {
              storm.addEffect("resistance", 20, { amplifier: 0, showParticles: false });
              if (system.currentTick % 100 === 0) {
                 storm.addEffect("regeneration", 40, { amplifier: 1, showParticles: true });
              }
          } 
          if ((mask & this.TACTIC_SIEGE) !== 0) {
              if (system.currentTick % 80 === 0) {
                  storm.dimension.createExplosion(storm.location, 4, { breaksBlocks: true, source: storm });
              }
          }
      } catch {}
  },

  checkStuck(storm, tick) {
    if (tick - this.lastPosTick < this.STUCK_CHECK_INTERVAL) return;
    const currentPos = storm.location;
    if (this.lastPos) {
      const distSq = this.distSq(currentPos, this.lastPos);
      if (distSq < this.STUCK_MIN_DIST_SQ) {
         this.unstick(storm);
      }
    }
    this.lastPos = { x: currentPos.x, y: currentPos.y, z: currentPos.z };
    this.lastPosTick = tick;
  },

  unstick(storm) {
    try {
        storm.dimension.createExplosion(storm.location, 10, { breaksBlocks: true, source: storm });
        const count = 4 + Math.floor(Math.random() * 3); 
        for (let i = 0; i < count; i++) {
            const rx = (Math.random() - 0.5) * 12;
            const ry = (Math.random() * 6) - 2;
            const rz = (Math.random() - 0.5) * 12;
            try {
              storm.dimension.spawnEntity("decayed:cluster", {
                  x: storm.location.x + rx, y: storm.location.y + ry, z: storm.location.z + rz
              });
            } catch {}
        }
    } catch (e) {}
  },

  onFed(storm) {
    if (!storm) return;
    try {
      storm.setDynamicProperty("last_fed_tick", system.currentTick);
      this.rewardActiveTactics(storm, 15);
    } catch {}
  },

  // --- VECTOR UTILS ---
  distSq(a, b) { return (a.x - b.x)**2 + (a.y - b.y)**2 + (a.z - b.z)**2; },
  sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; },
  norm(v) { const l = Math.sqrt(v.x*v.x + v.y*v.y + v.z*v.z); return l===0 ? {x:0,y:0,z:0} : {x:v.x/l, y:v.y/l, z:v.z/l}; }
};


// Global Listeners
world.afterEvents.entityHurt.subscribe((ev) => {
  try {
      const { hurtEntity, damage, damageSource } = ev;
      if (!hurtEntity || !hurtEntity.isValid()) return;
      if (hurtEntity.typeId === "decayed:wither_storm" || 
          hurtEntity.typeId === "minecraft:ender_dragon" || 
          hurtEntity.typeId === "decayed:commanded_wither") {
         StormAI.trackDamage(hurtEntity, damage, damageSource.damagingEntity);
      }
  } catch (e) {}

// Helper: check whether an entity has the "minecraft:is_sheared" component.
function entityHasSheared(ent) {
  if (!ent || !ent.isValid?.()) return false;
  try {
    if (ent.hasComponent?.("minecraft:is_sheared") === true) return true;
    return !!ent.getComponent?.("minecraft:is_sheared");
  } catch {
    return false;
  }
}

// Global Listener for Damage
world.afterEvents.entityHurt.subscribe((ev) => {
  const { hurtEntity, damage, damageSource } = ev;
  if (!hurtEntity.isValid()) return;
  
  if (hurtEntity.typeId === "decayed:storm_head" || 
      hurtEntity.typeId === "minecraft:ender_dragon" || 
      (hurtEntity.typeId === "decayed:commanded_wither" && entityHasSheared(hurtEntity))) {
     
     StormAI.trackDamage(hurtEntity, damage, damageSource.damagingEntity);
  }

});

world.afterEvents.entityHitEntity.subscribe((ev) => {
    try {
        let { damagingEntity, hitEntity } = ev;
        if (!damagingEntity ) return;
        const proj = damagingEntity.getComponent("projectile");
        if (proj && proj.owner ) {
            damagingEntity = proj.owner;
    const { damagingEntity, hitEntity } = ev;
    if (!damagingEntity || !damagingEntity.isValid?.()) return;

    // Check if Storm is the attacker
    if (damagingEntity.typeId === "decayed:storm_head" || 
      damagingEntity.typeId === "minecraft:ender_dragon" || 
      (damagingEntity.typeId === "decayed:commanded_wither" && entityHasSheared(damagingEntity))) {
        
        // If hitting a player, REWARD IT
        if (hitEntity.typeId === "minecraft:player") {
            // Reward all active tactics in the combo
            StormAI.rewardActiveTactics(damagingEntity, 3)
        }
        if (damagingEntity.typeId === "decayed:wither_storm" || 
            damagingEntity.typeId === "minecraft:ender_dragon" || 
            damagingEntity.typeId === "decayed:commanded_wither") {
            if (hitEntity.typeId === "minecraft:player") {
                StormAI.rewardActiveTactics(damagingEntity, 3);
            }
        }
    } catch (e) {}
});