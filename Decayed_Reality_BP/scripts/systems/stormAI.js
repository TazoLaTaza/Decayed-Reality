import { system, world } from "@minecraft/server";
import { cache } from "./cache.js";

export const StormAI = {
  // --- CONFIG ---
  LEARNING_RATE: 0.2,    // Alpha: How much recent results override old beliefs
  DISCOUNT_FACTOR: 0.9,  // Gamma: Importance of future rewards
  
  // Softmax (Boltzmann) Temperature Settings
  START_TEMP: 2.0,       // High Temp = High Randomness (Hot)
  MIN_TEMP: 0.1,         // Low Temp = High Strategy (Cold)
  COOLING_RATE: 0.995,   // Cooldown per decision
  
  DECISION_INTERVAL: 60, // 3 Seconds per decision
  
  // Action Space
  ACTION_AGGRESSIVE: 0,
  ACTION_DEFENSIVE: 1,
  ACTION_SIEGE: 2,
  ACTIONS: [0, 1, 2],


  currentRotationBias: 0, // Degrees to offset target yaw (e.g., for orbiting)
  alertness: 0,           // Speed multiplier for rotation (0 = normal, >0 = faster)

  sessionData: new Map(), // { startStormHP, startPlayerHP, damageDealt }

  // ----------------------------------------------------------------
  // CORE LOGIC
  // ----------------------------------------------------------------

  update(storm) {
    if (!storm) return;
    try {
        const tick = system.currentTick;
        
        // 1. Core Systems (Always Active)
        this.checkStuck(storm, tick);
        this.updateSmartSkulls(storm); // Skulls obey current Tactic
        
        // 2. Q-Learning Loop
        // Only run decision logic on interval
        if (tick % this.DECISION_INTERVAL === 0) {
            this.performLearningStep(storm);
        }


        this.applyCurrentAction(storm);
        
    } catch (error) {
        console.warn(`StormAI Update Error: ${error}`);
    }
  },

  // ----------------------------------------------------------------
  // Q-LEARNING ENGINE
  // ----------------------------------------------------------------

  performLearningStep(storm) {
    // A. Gather Environment State
    const currentState = this.getEnvironmentState(storm);
    
    // B. Choose NEW Action (SARSA: Choose *before* update)
    const nextAction = this.chooseAction(storm, currentState);

    // C. Calculate Reward for LAST action
    const lastState = storm.getDynamicProperty("q_last_state");
    const lastAction = storm.getDynamicProperty("q_last_action");
    
    // If we have history, update the Q-Table using SARSA
    if (lastState !== undefined && lastAction !== undefined) {
        const reward = this.calculateReward(storm);
        // PASS THE CHOSEN 'nextAction' TO THE UPDATE
        this.updateQTable(storm, lastState, lastAction, reward, currentState, nextAction);
    }

    // D. Commit to State
    storm.setDynamicProperty("q_last_state", currentState);
    storm.setDynamicProperty("q_last_action", nextAction);
    
    // Reset session tracking for next reward calculation
    this.resetSessionData(storm);
  },

  getEnvironmentState(storm) {
      // 1. Health State
      const hp = storm.getComponent("minecraft:health");
      const hpPct = hp ? (hp.currentValue / hp.effectiveMax) : 1;
      const s_hp = hpPct < 0.3 ? "CRIT" : (hpPct < 0.7 ? "LOW" : "HIGH");

      // 2. Distance State (to nearest player)
      const nearestPlayer = this.getNearestPlayer(storm);
      const distSq = nearestPlayer ? this.distSq(storm.location, nearestPlayer.location) : 9999;
      const s_dist = distSq < 400 ? "CLOSE" : "FAR"; // 20 blocks

      // 3. Aggression State (Are we taking damage?)
      const lastHit = storm.getDynamicProperty("last_hit_tick") ?? -999;
      const s_combat = (system.currentTick - lastHit) < 100 ? "COMBAT" : "SAFE";

      // 4. Verticality State (Where is the target?)
      let s_vert = "LEVEL";
      if (nearestPlayer) {
          const dy = nearestPlayer.location.y - storm.location.y;
          if (dy > 10) s_vert = "ABOVE";
          else if (dy < -10) s_vert = "BELOW";
      }

      // 5. Crowd State (Solo or Swarm?)
      let nearbyCount = 0;
      const players = cache.players;
      if (players) {
          for (const p of players) {
              if (this.distSq(storm.location, p.location) < 4096) { // 64 blocks
                  nearbyCount++;
              }
          }
      }
      const s_count = nearbyCount > 1 ? "SWARM" : "SOLO";

      // 6. Line of Sight (Vision)
      let s_los = "CLEAR";
      if (nearestPlayer) {
          const eyeLoc = { x: storm.location.x, y: storm.location.y + 5, z: storm.location.z };
          const pLoc = { x: nearestPlayer.location.x, y: nearestPlayer.location.y + 1, z: nearestPlayer.location.z };
          
          const dx = pLoc.x - eyeLoc.x;
          const dy = pLoc.y - eyeLoc.y;
          const dz = pLoc.z - eyeLoc.z;
          const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
          
          if (dist > 1) { // Avoid zero-length vector
             const dir = { x: dx/dist, y: dy/dist, z: dz/dist };
             
             // Raycast max distance = distance to player
             const hit = storm.dimension.getBlockFromRay(eyeLoc, dir, { maxDistance: dist, includeLiquidBlocks: false, includePassableBlocks: false });
             
             if (hit) {
                 // We hit a block before the player -> Blocked
                 s_los = "BLOCKED";
             }
          }
      }

      // Combine into unique State ID string
      // e.g., "LOW_CLOSE_COMBAT_BELOW_SOLO_BLOCKED"
      return `${s_hp}_${s_dist}_${s_combat}_${s_vert}_${s_count}_${s_los}`;
  },

  chooseAction(storm, state) {
      // 1. Fetch current Temperature (or init)
      let temp = storm.getDynamicProperty("q_temp");
      if (temp === undefined) temp = this.START_TEMP;

      // 2. Calculate Softmax Probabilities
      // P(a) = exp(Q(a)/T) / Sum(exp(Q(i)/T))
      
      const qValues = this.ACTIONS.map(a => this.getQValue(storm, state, a));
      
      // Safety: Subtract max Q to prevent overflow (exp(100) is huge)
      const maxQ = Math.max(...qValues);
      const exps = qValues.map(q => Math.exp((q - maxQ) / temp));
      const sumExps = exps.reduce((a, b) => a + b, 0);
      const probs = exps.map(e => e / sumExps);

      // 3. Weighted Random Selection (Roulette Wheel)
      const rand = Math.random();
      let cumulative = 0;
      let chosenAction = this.ACTIONS[0];

      for (let i = 0; i < this.ACTIONS.length; i++) {
          cumulative += probs[i];
          if (rand <= cumulative) {
              chosenAction = this.ACTIONS[i];
              break;
          }
      }

      // 4. Cool Down and Save
      const nextTemp = Math.max(this.MIN_TEMP, temp * this.COOLING_RATE);
      storm.setDynamicProperty("q_temp", nextTemp);

      return chosenAction;
  },

  getQValue(storm, state, action) {
      const key = `qtable_${state}_${action}`;
      return storm.getDynamicProperty(key) ?? 0.0; // Default Q is 0
  },

  updateQTable(storm, state, action, reward, nextState, nextAction) {
      const currentQ = this.getQValue(storm, state, action);
      
      // SARSA DIFFERENCE: 
      // We do NOT look for the 'max' of the next state.
      // We take the Q-value of the action we *actually chose* (nextAction).
      const actualNextQ = this.getQValue(storm, nextState, nextAction);

      // Bellman Equation (SARSA Variant)
      // NewQ = OldQ + Alpha * (Reward + (Gamma * ActualNextQ) - OldQ)
      const newQ = currentQ + this.LEARNING_RATE * (reward + (this.DISCOUNT_FACTOR * actualNextQ) - currentQ);
      
      const key = `qtable_${state}_${action}`;
      storm.setDynamicProperty(key, newQ);
      
      // Optional: Debug Log
      // console.warn(`[SARSA] St:${state} Act:${action} Rew:${reward.toFixed(1)} NextSt:${nextState} NextAct:${nextAction} Q:${currentQ.toFixed(2)}->${newQ.toFixed(2)}`);
  },

  calculateReward(storm) {
      const data = this.sessionData.get(storm.id);
      if (!data) return 0;

      let reward = 0;
      const lastAction = storm.getDynamicProperty("q_last_action");

      // --- 1. Standard Rewards (The Goal) ---
      
      // Damage Dealt (Big Plus)
      const damageDealt = storm.getDynamicProperty("temp_damage_dealt") ?? 0;
      reward += (damageDealt * 3.0); 

      // Damage Taken (Penalty)
      const hp = storm.getComponent("minecraft:health");
      let hpPct = 1.0;
      let hpLost = 0;
      
      if (hp) {
          hpPct = hp.currentValue / hp.effectiveMax;
          hpLost = data.startHP - hp.currentValue;
          if (hpLost > 0) {
              reward -= (hpLost * 1.0); 
          }
      }

      // --- BOREDOM PENALTY (Anti-Stuck) ---
      // If we haven't dealt damage in a long time, punish this strategy.
      const lastHitTick = storm.getDynamicProperty("last_hit_tick") ?? 0;
      const ticksSinceHit = system.currentTick - lastHitTick;
      
      let frustration = 0;
      if (ticksSinceHit > 100) { // 5 seconds without hitting anyone
          reward -= 2.0; // Heavy penalty for being useless
          
          // Frustration builds up the longer it fails (Cap at 20)
          frustration = Math.min(20, (ticksSinceHit - 100) / 10);
      }
      storm.setDynamicProperty("storm_frustration", frustration);

      // --- 2. Shaping Rewards (The Hints) ---

      // Calculate movement delta
      const nearest = this.getNearestPlayer(storm);
      const currentDistSq = nearest ? this.distSq(storm.location, nearest.location) : 99999;
      // positive = got closer, negative = moved away
      const distImprovement = data.startDistSq - currentDistSq; 

      if (lastAction === this.ACTION_AGGRESSIVE) {
          // Hint: Aggressive means CLOSING THE GAP
          if (distImprovement > 25) reward += 0.5; 
      }
      else if (lastAction === this.ACTION_DEFENSIVE) {
          // Hint: Defensive is good if Hurt & Survived
          if (hpPct < 0.5 && hpLost <= 0) {
              reward += 1.0; 
          }
          // Hint: Defensive is bad if Healthy (Cowardice)
          if (hpPct > 0.8) {
              reward -= 0.5;
          }
      }
      else if (lastAction === this.ACTION_SIEGE) {
           // Hint: Siege is acceptable if we held distance or dealt damage
           // (Siege is risky, so we rely mostly on damage output reward)
           if (distImprovement < -100) reward += 0.2; // kiting bonus
      }

      return reward;
  },

  resetSessionData(storm) {
      const hp = storm.getComponent("minecraft:health");
      const nearest = this.getNearestPlayer(storm);
      const distSq = nearest ? this.distSq(storm.location, nearest.location) : 99999;

      this.sessionData.set(storm.id, {
          startHP: hp ? hp.currentValue : 100,
          startDistSq: distSq
      });
      // Reset tick accumulators
      storm.setDynamicProperty("temp_damage_dealt", 0);
  },

  // ----------------------------------------------------------------
  // ACTION EXECUTION
  // ----------------------------------------------------------------

  applyCurrentAction(storm) {
      const action = storm.getDynamicProperty("q_last_action") ?? this.ACTION_AGGRESSIVE;
      
      // Defaults
      this.alertness = 0;
      this.currentRotationBias = 0;

      // Check distance to nearest player to respect STOP_DISTANCE
      const nearest = this.getNearestPlayer(storm);
      const distSq = nearest ? this.distSq(storm.location, nearest.location) : 99999;
      const dist = Math.sqrt(distSq);
      const STOP_DISTANCE = 50;

      try {
          // Clear conflicting effects first if needed, or just overwrite
          
          switch (action) {
              case this.ACTION_AGGRESSIVE:
                  this.alertness = 3.0;        // Turn fast
                  this.currentRotationBias = 0; // Charge straight
                  // Only apply Speed if we're not within STOP_DISTANCE
                  if (dist > STOP_DISTANCE) {
                      storm.addEffect("speed", 25, { amplifier: 1, showParticles: false });
                  } else {
                      storm.removeEffect("speed");
                  }
                  storm.addEffect("strength", 25, { amplifier: 1, showParticles: false });
                  break;
                  
              case this.ACTION_DEFENSIVE:
                  this.alertness = 2.0;         // Turn fast to dodge
                  this.currentRotationBias = 25.0; // Spiral/Orbit approach
                  storm.addEffect("resistance", 25, { amplifier: 1, showParticles: false });
                  storm.addEffect("regeneration", 25, { amplifier: 1, showParticles: true });
                  // Heal slightly every tick? No, let Regen handle it.
                  break;
                  
              case this.ACTION_SIEGE:
                  this.alertness = 0.5;         // Turn slow (Steady aim)
                  this.currentRotationBias = 0; // Aim straight
                  // Siege logic: Explosions and Heavy Homing
                  if (system.currentTick % 20 === 0) {
                      // Targeted Bunker Buster Logic
                      const target = this.getNearestPlayer(storm);
                      if (target) {
                          const sLoc = { x: storm.location.x, y: storm.location.y + 5, z: storm.location.z };
                          const tLoc = target.location;
                          const dx = tLoc.x - sLoc.x;
                          const dy = tLoc.y - sLoc.y;
                          const dz = tLoc.z - sLoc.z;
                          const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
                          
                          if (dist > 0) {
                              const dir = { x: dx/dist, y: dy/dist, z: dz/dist };
                              const hit = storm.dimension.getBlockFromRay(sLoc, dir, { maxDistance: dist, includeLiquidBlocks: false, includePassableBlocks: false });
                              
                              const explodePos = hit ? hit.block.location : tLoc;
                              storm.dimension.createExplosion(explodePos, 5, { breaksBlocks: true, source: storm });
                          }
                      }
                  }
                  break;
          }
      } catch (e) {}
  },

  // ----------------------------------------------------------------
  // SUB-SYSTEMS (Adapted)
  // ----------------------------------------------------------------

  updateSmartSkulls(storm) {
      try {
          if (system.currentTick % 2 === 0) {
             const action = storm.getDynamicProperty("q_last_action") ?? 0;
             let homingStr = this.BASE_HOMING;
             
             // Siege mode drastically improves homing
             if (action === this.ACTION_SIEGE) homingStr = 0.12; 
             
             this.runSkullLogic(storm, homingStr);
          }
      } catch (e) {}
  },

  runSkullLogic(storm, homingStrength) {
      const skulls = storm.dimension.getEntities({
          type: "minecraft:wither_skull", 
          location: storm.location,
          maxDistance: this.SKULL_SEARCH_RADIUS
      });
      if (skulls.length === 0) return;

      const players = cache.players;
      if (!players || players.length === 0) return;

      for (const skull of skulls) {
          if (!skull) continue;
          this.steerSkull(skull, players, homingStrength);
      }
  },

  steerSkull(skull, players, strength) {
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

          const steerX = (desired.x - currentDir.x) * strength;
          const steerY = (desired.y - currentDir.y) * strength;
          const steerZ = (desired.z - currentDir.z) * strength;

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

  checkStuck(storm, tick) {
    if (tick - (storm.lastPosTick || 0) < this.STUCK_CHECK_INTERVAL) return;
    
    // Simple property-based stuck check to avoid cluttering class state
    const lx = storm.getDynamicProperty("last_stuck_x") ?? 0;
    const lz = storm.getDynamicProperty("last_stuck_z") ?? 0;
    
    const dist = (storm.location.x - lx)**2 + (storm.location.z - lz)**2;
    
    if (dist < this.STUCK_MIN_DIST_SQ) {
         this.unstick(storm);
    }
    
    storm.setDynamicProperty("last_stuck_x", storm.location.x);
    storm.setDynamicProperty("last_stuck_z", storm.location.z);
    storm.lastPosTick = tick;
  },

  unstick(storm) {
    try {
        storm.dimension.createExplosion(storm.location, 8, { breaksBlocks: true, source: storm });
    } catch (e) {}
  },

  // --- UTILS ---
  distSq(a, b) { return (a.x - b.x)**2 + (a.y - b.y)**2 + (a.z - b.z)**2; },
  sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; },
  norm(v) { const l = Math.sqrt(v.x*v.x + v.y*v.y + v.z*v.z); return l===0 ? {x:0,y:0,z:0} : {x:v.x/l, y:v.y/l, z:v.z/l}; },
  
  getNearestPlayer(entity) {
      const players = cache.players;
      if (!players.length) return null;
      let nearest = null;
      let min = 999999;
      for (const p of players) {
          const d = this.distSq(entity.location, p.location);
          if (d < min) { min = d; nearest = p; }
      }
      return nearest;
  }
};

// Helper: check whether an entity has the "minecraft:is_sheared" component.
function entityHasSheared(ent) {
  if (!ent) return false;
  try {
    if (ent.hasComponent("minecraft:is_sheared") === true) return true;
    return !!ent.getComponent("minecraft:is_sheared");
  } catch {
    return false;
  }
}

// =======================================================
// GLOBAL EVENT SENSORS (INPUTS)
// =======================================================

// Sensor 1: Pain (Negative Reward)
world.afterEvents.entityHurt.subscribe((ev) => {
  try {
      const { hurtEntity, damage } = ev;
      if (!hurtEntity || !hurtEntity.isValid()) return;
      
      // Is it a Storm part?
      if (hurtEntity.typeId === "decayed:wither_storm" || 
          hurtEntity.typeId === "minecraft:ender_dragon" || 
          (hurtEntity.typeId === "decayed:commanded_wither" && entityHasSheared(hurtEntity))) {
         
         // Mark "In Combat"
         hurtEntity.setDynamicProperty("last_hit_tick", system.currentTick);
         
         // Note: We don't need to manually track HP loss here because 
         // calculateReward() compares StartHP vs CurrentHP. 
         // But we assume the main Wither Storm entity is the one holding the brain.
      }
  } catch (e) {}
});

// Sensor 2: Dealing Damage (Positive Reward)
world.afterEvents.entityHitEntity.subscribe((ev) => {
    try {
        let { damagingEntity, hitEntity } = ev;
        if (!damagingEntity) return;

        // Trace projectile ownership
        const proj = damagingEntity.getComponent("projectile");
        if (proj && proj.owner) {
            damagingEntity = proj.owner;
        }

        if (damagingEntity.typeId === "decayed:wither_storm" || 
            damagingEntity.typeId === "minecraft:ender_dragon" || 
            (damagingEntity.typeId === "decayed:commanded_wither" && entityHasSheared(damagingEntity))) {
            
            if (hitEntity && hitEntity.typeId === "minecraft:player") {
                // Accumulate damage reward
                let currentTotal = damagingEntity.getDynamicProperty("temp_damage_dealt") ?? 0;
                currentTotal += 1; // Count hits
                damagingEntity.setDynamicProperty("temp_damage_dealt", currentTotal);
            }
        }
    } catch (e) {}
});
