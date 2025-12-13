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

  // Sector Learning (Rotation Bias)
  // 8 Sectors: 0=Front, 1=FrontLeft, 2=Left, 3=BackLeft, 4=Back, 5=BackRight, 6=Right, 7=FrontRight
  SECTOR_COUNT: 8,
  sectorHeatmap: new Array(8).fill(0),
  currentRotationBias: 0, 

  // Runtime State
  recentDamage: new Map(), // entityId -> { amount, lastHitTick }
  lastPos: null,
  lastPosTick: -999,
  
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
    }
  },

  trackAttackAngle(storm, attacker) {
    // Calculate angle of attack relative to Storm's facing
    const stormRot = storm.getRotation().y;
    const dx = attacker.location.x - storm.location.x;
    const dz = attacker.location.z - storm.location.z;
    const attackYaw = (Math.atan2(-dx, dz) * 180) / Math.PI;

    // Normalize diff to 0-360 relative to storm front
    let diff = (attackYaw - stormRot + 360) % 360; 
    
    // Map to 8 sectors (45 degrees each)
    // Sector 0 is "Front" (roughly 337.5 to 22.5)
    const sector = Math.round(diff / 45) % 8;
    
    // Increment heat
    this.sectorHeatmap[sector]++;

    // Decay heatmap occasionally to keep it relevant? (Optional, maybe later)
    
    this.recalculateBias();
  },

  recalculateBias() {
    // Find hottest sector
    let max = 0;
    let maxIndex = 0;
    for(let i=0; i<8; i++) {
        if (this.sectorHeatmap[i] > max) {
            max = this.sectorHeatmap[i];
            maxIndex = i;
        }
    }

    if (max > 5) {
        // If we are getting hit a lot from one side, offset aim by 30 degrees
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

    // Adaptive Defense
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

  checkStuck(storm, tick) {
    if (tick - this.lastPosTick < this.STUCK_CHECK_INTERVAL) return;
    const currentPos = storm.location;
    if (this.lastPos) {
      const dx = currentPos.x - this.lastPos.x;
      const dy = currentPos.y - this.lastPos.y;
      const dz = currentPos.z - this.lastPos.z;
      const distSq = dx*dx + dy*dy + dz*dz;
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
    } catch {}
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
