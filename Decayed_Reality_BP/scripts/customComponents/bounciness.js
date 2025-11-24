import * as mc from "@minecraft/server";


// --------------------------------------------------------------
mc.Player.prototype.applyImpulse = function (vector) {
    const horizontal = Math.sqrt(vector.x * vector.x + vector.z * vector.z) * 2.0;
    const vertical = vector.y < 0 ? 0.5 * vector.y : vector.y;

    // Must be: (dirX, dirZ, horizStrength, verticalStrength)
    this.applyKnockback(vector.x, vector.z, horizontal, vertical);
};

// --------------------------------------------------------------
// Bounciness Component
// --------------------------------------------------------------
const bouncinessComponent = {
    onEntityFallOn: data => {
        const entity = data.entity;
        const tags = data.block.permutation.getTags();

        let bounciness = -1;
        let reduction = 2;
        let limit = undefined;

        for (const tag of tags) {
            if (tag.startsWith("nakerdev:bounciness_")) {
                bounciness = parseFloat(tag.split("_")[1]);
            }
            if (tag.startsWith("nakerdev:bounciness.reduction_")) {
                reduction = parseFloat(tag.split("_")[1]);
            }
            if (tag.startsWith("nakerdev:bounciness.impulseLimit_")) {
                limit = parseFloat(tag.split("_")[1]);
            }
        }

        const multiplier = entity.getDynamicProperty("nakerdev:bounciness_multiplier") ?? 1;

        if (bounciness < 0) {
            throw new Error("Specify a valid value of bounciness in tags.");
        }

        if (entity.isSneaking) return;

        // ----------------------------------------------------------
        // FIXED: Correct knockback call
        // ----------------------------------------------------------
        const verticalStrength =
            ((limit !== undefined ? Math.min(limit, data.fallDistance) : data.fallDistance) *
                bounciness) /
            multiplier /
            12;

        // Correct signature: (dirX, dirZ, horizontalStrength, verticalStrength)
        entity.applyKnockback(0, 0, 0, verticalStrength);

        // ----------------------------------------------------------
        // Multiplier tracking logic
        // ----------------------------------------------------------
        if (data.fallDistance < 2) {
            entity.setDynamicProperty("nakerdev:bounciness_multiplier", 1);
        } else {
            entity.setDynamicProperty("nakerdev:bounciness_multiplier", multiplier * reduction);
        }
    }
};

// --------------------------------------------------------------
// Registration
// --------------------------------------------------------------
mc.world.beforeEvents.worldInitialize.subscribe(ev => {
    ev.blockComponentRegistry.registerCustomComponent("nakerdev:bounciness", bouncinessComponent);
});

// --------------------------------------------------------------
// Reset multiplier when not on bouncy block
// --------------------------------------------------------------
mc.system.runInterval(() => {
    for (const player of mc.world.getAllPlayers()) {
        const blockBelow = player.dimension?.getBlock({
            x: player.location.x,
            y: player.location.y - 1,
            z: player.location.z
        });

        if (!blockBelow?.permutation.hasTag("nakerdev:bouncy") && blockBelow?.isSolid) {
            player.setDynamicProperty("nakerdev:bounciness_multiplier", 1);
        }
    }
}, 20);

// --------------------------------------------------------------
// Fall damage toggle via block ray check
// --------------------------------------------------------------
mc.system.runInterval(() => {
    for (const player of mc.world.getAllPlayers()) {
        const hit = player
            .dimension
            .getBlockFromRay(
                player.location,
                { x: 0, y: -1, z: 0 },
                { maxDistance: 100 }
            )?.block;

        if (hit?.permutation.hasTag("nakerdev:bounciness.noFallDamage")) {
            player.triggerEvent("nakerdev:remove_fall_damage");
        } else {
            player.triggerEvent("nakerdev:add_fall_damage");
        }
    }
}, 20);
