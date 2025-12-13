import { system, world } from "@minecraft/server";

// =======================================================
// CENTRAL STORM AI "BRAIN"
// =======================================================
export const StormAI = {
  // Config
  BURST_DAMAGE_THRESHOLD: 15,
  BURST_WINDOW_TICKS: 60,
  HUNGER_TIMEOUT_TICKS: 900,
  ENRAGE_HEALTH_PCT: 0.30,
  
  // Stuck Breaker
  STUCK_CHECK_INTERVAL: 100,
  STUCK_MIN_DIST_SQ: 4,

  // Strategy Evolution (Tactical Learning)
  TACTIC_AGGRESSIVE: 0, // Chase, Speed, Strength
  TACTIC_DEFENSIVE: 1,  // Shield, Retreat, Resistance
  TACTIC_SIEGE: 2,      // Explosions, Anti-Cover
  TACTIC_EVAL_INTERVAL: 600, // Re-evaluate every 30s

  // Sector Learning (Rotation Bias)
  SECTOR_COUNT: 8,
  sectorHeatmap: new Array(8).fill(0),
  currentRotationBias: 0, 

  // Runtime State
  recentDamage: new Map(), // entityId -> { amount, lastHitTick }
  lastPos: null,
  lastPosTick: -999,
  lastTacticEval: -999,
  
  // ----------------------------------------------------------------
  // CORE LOGIC
  // ----------------------------------------------------------------

  trackDamage(entity, amount, sourceActor) {
    if (!entity || !entity.isValid?.()) return;
    const tick = system.currentTick;
    
    // 1. Track Amount (for Shielding)
    let data = this.recentDamage.get(entity.id);
    if (!data || (tick - data.lastHitTick) > this.BURST_WINDOW_TICKS) {
      data = { amount: 0, lastHitTick: tick };
    }
    data.amount += amount;
    data.lastHitTick = tick;
    this.recentDamage.set(entity.id, data);

    // 2. Track Angle (for Sector Learning)
    if (sourceActor && sourceActor.isValid?.()) {
        this.trackAttackAngle(entity, sourceActor);
        
        // 3. Strategy Learning: Negative Feedback
        // If we took damage, our current tactic might be failing.
        // Penalize the current tactic slightly.
        const currentTactic = entity.getDynamicProperty("current_tactic") ?? this.TACTIC_AGGRESSIVE;
        this.adjustTacticScore(entity, currentTactic, -amount * 0.5); // Penalty = half damage taken

        // 4. Opponent Profiling
        // If source is far > Ranged. If close > Melee.
        const distSq = this.distSq(entity.location, sourceActor.location);
        if (distSq > 256) { // > 16 blocks
            // Player is kiting. Aggressive might be better (chase) or Defensive (shield).
            this.adjustTacticScore(entity, this.TACTIC_AGGRESSIVE, 2); 
            this.adjustTacticScore(entity, this.TACTIC_DEFENSIVE, 1);
        } else {
            // Player is melee. Siege (explosions) works well to clear space.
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

  update(storm) {
    if (!storm || !storm.isValid?.()) return;
    const tick = system.currentTick;
    
    // Stuck Breaker
    this.checkStuck(storm, tick);

    // TACTICAL EVALUATION (Every 30s)
    if (tick - this.lastTacticEval > this.TACTIC_EVAL_INTERVAL) {
        this.evaluateTactics(storm);
        this.lastTacticEval = tick;
    }

    // APPLY TACTICAL BIAS (Every tick or frequently)
    this.applyTacticalBias(storm);

    // Adaptive Defense (Reactive - independent of strategy)
    const dmgData = this.recentDamage.get(storm.id);
    if (dmgData && (tick - dmgData.lastHitTick) < this.BURST_WINDOW_TICKS) {
      if (dmgData.amount >= this.BURST_DAMAGE_THRESHOLD) {
        try {
          storm.addEffect("resistance", 100, { amplifier: 1, showParticles: true }); 
          dmgData.amount = 0; 
        } catch {}
      }
    }

    // Hunger System
    const lastFed = storm.getDynamicProperty("last_fed_tick") ?? tick;
    if ((tick - lastFed) > this.HUNGER_TIMEOUT_TICKS) {
      try {
        storm.addEffect("speed", 60, { amplifier: 0, showParticles: false });
      } catch {}
    }

    // Enrage
    const hpComp = storm.getComponent("minecraft:health");
    if (hpComp) {
      const pct = hpComp.currentValue / hpComp.effectiveMax;
      if (pct < this.ENRAGE_HEALTH_PCT) {
        try {
          storm.addEffect("strength", 60, { amplifier: 1, showParticles: true });
        } catch {}
      }
    }
  },

  // --- STRATEGY HELPERS ---

  adjustTacticScore(storm, tacticId, amount) {
      const key = `tactic_score_${tacticId}`;
      let score = storm.getDynamicProperty(key) ?? 0;
      score += amount;
      // Clamp scores to prevent runaway values
      if (score < -100) score = -100;
      if (score > 100) score = 100;
      storm.setDynamicProperty(key, score);
  },

  evaluateTactics(storm) {
      // Compare scores
      const agg = storm.getDynamicProperty(`tactic_score_${this.TACTIC_AGGRESSIVE}`) ?? 0;
      const def = storm.getDynamicProperty(`tactic_score_${this.TACTIC_DEFENSIVE}`) ?? 0;
      const sie = storm.getDynamicProperty(`tactic_score_${this.TACTIC_SIEGE}`) ?? 0;

      let bestTactic = this.TACTIC_AGGRESSIVE;
      let highest = agg;

      if (def > highest) { highest = def; bestTactic = this.TACTIC_DEFENSIVE; }
      if (sie > highest) { highest = sie; bestTactic = this.TACTIC_SIEGE; }

      // Set new mode
      storm.setDynamicProperty("current_tactic", bestTactic);
      
      // Feedback
      // world.sendMessage(`[StormAI] Switching Strategy to: ${bestTactic} (A:${agg.toFixed(1)} D:${def.toFixed(1)} S:${sie.toFixed(1)})`);
  },

  applyTacticalBias(storm) {
      const tactic = storm.getDynamicProperty("current_tactic") ?? this.TACTIC_AGGRESSIVE;

      try {
          if (tactic === this.TACTIC_AGGRESSIVE) {
              // Bias: Speed + Strength. Hunt them down.
              storm.addEffect("speed", 20, { amplifier: 1, showParticles: false });
          } 
          else if (tactic === this.TACTIC_DEFENSIVE) {
              // Bias: Resistance + Regen. Outlast them.
              storm.addEffect("resistance", 20, { amplifier: 0, showParticles: false });
              if (system.currentTick % 100 === 0) {
                 storm.addEffect("regeneration", 40, { amplifier: 1, showParticles: true });
              }
          } 
          else if (tactic === this.TACTIC_SIEGE) {
              // Bias: Frequent Explosions (Stuck Breaker but aggressive).
              // Trigger mini-explosions near target? Or just clear terrain around self more often.
              if (system.currentTick % 80 === 0) {
                  storm.dimension.createExplosion(storm.location, 4, { breaksBlocks: true, source: storm });
              }
          }
      } catch {}
  },

  // --- UTILS ---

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
    if (!storm || !storm.isValid?.()) return;
    try {
      storm.setDynamicProperty("last_fed_tick", system.currentTick);
      // Reward current tactic for success
      const current = storm.getDynamicProperty("current_tactic") ?? this.TACTIC_AGGRESSIVE;
      this.adjustTacticScore(storm, current, 15); // Big reward for eating
    } catch {}
  },

  distSq(a, b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dz = a.z - b.z;
      return dx*dx + dy*dy + dz*dz;
  }
};

// Global Listener for Damage
world.afterEvents.entityHurt.subscribe((ev) => {
  const { hurtEntity, damage, damageSource } = ev;
  if (!hurtEntity.isValid()) return;
  
  if (hurtEntity.typeId === "decayed:wither_storm" || 
      hurtEntity.typeId === "minecraft:ender_dragon" || 
      hurtEntity.typeId === "decayed:commanded_wither") {
     
     StormAI.trackDamage(hurtEntity, damage, damageSource.damagingEntity);
  }
});

