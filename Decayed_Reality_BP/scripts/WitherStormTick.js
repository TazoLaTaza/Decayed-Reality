import { system, world } from "@minecraft/server";

const overworld = world.getDimension("overworld");

system.runInterval(() => {

    // 1) Move clusters that finished shaking toward the main wither storm
  const shakingClusters = overworld.getEntities({ tags: ["cluster_finished_shaking"] });

  // Find main wither storm (c=1 equivalent: nearest)
  const mainStorm = overworld.getEntities({ families: ["main_wither_storm"] })[0];

  if (mainStorm) {
    const target = mainStorm.location;

    for (const cluster of shakingClusters) {
      // Move using local "^" coordinates: forward & up like original
      // Equivalent to: tp @s ^0.4 ^ ^0.55 facing mainStorm
      cluster.teleport(
        {
          x: cluster.location.x + 0.4,
          y: cluster.location.y + 0.55,
          z: cluster.location.z
        },
        { facingLocation: target }
      );
    }
  }

  // 2) Kill small clusters near any wither storm
  const storms = overworld.getEntities({ families: ["wither_storm"] });
  for (const storm of storms) {
    const nearby = overworld.getEntities({
      type: "decayed:cluster",
      maxDistance: 1,
      location: storm.location
    });

    for (const cl of nearby) cl.kill();
  }
  // 3) Handle commanded wither growth & particles
  const targets = overworld.getEntities({ type: "decayed:commanded_wither" });

  for (const entity of targets) {

    // Always run small locate particles
    overworld.spawnParticle("decayed:distant_debris", entity.location);
    overworld.spawnParticle("decayed:decay_aura_commanded", entity.location);

const variant = entity.getComponent("minecraft:variant")?.value ?? 0;

if (variant > 12) {
  overworld.spawnParticle("decayed:commanded_wither_detectorB", entity.location);
}
    // Growth simulation always runs
    let growth = entity.getDynamicProperty("smallWitherGrowth") ?? 0;
    growth++;
    entity.setDynamicProperty("smallWitherGrowth", growth);

    const stages = [
      [2, "decayed:stage0.1"],
      [4, "decayed:stage0.2"],
      [8, "decayed:stage0.3"],
      [16, "decayed:stage0.4"],
      [27, "decayed:stage0.5"],
      [38, "decayed:stage0.6"],
      [50, "decayed:stage0.7"],
      [62, "decayed:stage0.8"],
      [74, "decayed:stage0.9"],
      [86, "decayed:stage1.0"],
      [98, "decayed:stage1.0_covered1"],
      [99, "decayed:stage1.0_covered2"],
      [100, "decayed:stage1.0_covered3"],
      [101, "decayed:stage1.0_covered4"],
      [124, "decayed:stage1.1"],
      [136, "decayed:stage1.2"],
      [148, "decayed:stage1.3"],
      [150, "decayed:stage1.4"],
      [165, "decayed:stage1.5"],
      [179, "decayed:stage1.6"],
      [184, "decayed:stage1.7"],
      [198, "decayed:stage1.8"],
      [222, "decayed:stage1.9"],
      [258, "decayed:stage2.0"],
      [262, "decayed:stage2.1"],
      [300, "decayed:destroyer_stage"]
    ];

    const hit = stages.find(([limit]) => growth === limit);
    if (hit) {
      system.run(() => entity.triggerEvent(hit[1]));
    }
  }

}, 20);
