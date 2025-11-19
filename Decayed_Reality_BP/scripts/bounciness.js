import * as mc from "@minecraft/server";
mc.Player.prototype.applyImpulse = function (vector) {
    const horizontal = Math.sqrt(vector.x * vector.x + vector.z * vector.z) * 2.0;
    this.applyKnockback(vector.x, vector.z, horizontal, vector.y < 0.0 ? 0.5 * vector.y : vector.y);
};
const bouncinessComponent = {
    onEntityFallOn: data => {
        const entity = data.entity;
        const tags = data.block.permutation.getTags();
        let bounciness = -1;
        let reduction = 2;
        let limit = undefined;
        for (const v of tags) {
            if (v.startsWith("nakerdev:bounciness_")) {
                bounciness = parseFloat(v.split("_")[1]);
            }
            if (v.startsWith("nakerdev:bounciness.reduction_")) {
                reduction = parseFloat(v.split("_")[1]);
            }
            if (v.startsWith("nakerdev:bounciness.impulseLimit_")) {
                limit = parseFloat(v.split("_")[1]);
            }
        }
        const bouncinessMultiplier = entity.getDynamicProperty("nakerdev:bounciness_multiplier") ?? 1;
        if (bounciness < 0) {
            throw "Specify a valid value of bounciness in tags.";
        }
        if (entity.isSneaking)
            return;
        entity.applyKnockback({ x: 0, z: 0 }, ((limit !== undefined ? Math.min(limit, data.fallDistance) : data.fallDistance) * bounciness) / bouncinessMultiplier / 12);
        if (data.fallDistance < 2) {
            entity.setDynamicProperty("nakerdev:bounciness_multiplier", 1);
        }
        else {
            entity.setDynamicProperty("nakerdev:bounciness_multiplier", bouncinessMultiplier * reduction);
        }
    }
};
mc.world.beforeEvents.worldInitialize.subscribe(data => {
    data.blockComponentRegistry.registerCustomComponent("nakerdev:bounciness", bouncinessComponent);
});
mc.system.runInterval(() => {
    for (const player of mc.world.getAllPlayers()) {
        if (!player.dimension
            .getBlock({
            x: player.location.x,
            y: player.location.y - 1,
            z: player.location.z
        })
            ?.permutation.hasTag("nakerdev:bouncy") &&
            player.dimension.getBlock({
                x: player.location.x,
                y: player.location.y - 1,
                z: player.location.z
            })?.isSolid) {
            player.setDynamicProperty("nakerdev:bounciness_multiplier", 1);
        }
    }
}, 20);
mc.system.runInterval(() => {
    for (const player of mc.world.getAllPlayers()) {
        const block = player.dimension.getBlockFromRay(player.location, {
            x: 0,
            y: -1,
            z: 0
        }, {
            maxDistance: 100
        })?.block;
        if (block) {
            if (block.permutation.hasTag("nakerdev:bounciness.noFallDamage")) {
                player.triggerEvent("nakerdev:remove_fall_damage");
            }
            else {
                player.triggerEvent("nakerdev:add_fall_damage");
            }
        }
        else {
            player.triggerEvent("nakerdev:add_fall_damage");
        }
    }
});
