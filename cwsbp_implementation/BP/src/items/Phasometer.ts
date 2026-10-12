import { world, system, EasingType, Player, Entity } from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import { formatColors, playSound, markVariantToPhase, raycastEntities, getFacing, setProperty, getProperty } from "../exports"
import { target } from "../entities/WitherStorm";
import { updateSicknessHealth } from "../systems/PlayerEffectsSystem";

const { afterEvents } = world

export const activePhasometers = new Map<string, number>();

function phasometer(player: Player, isUpgraded: boolean) {
    try {
        const viewEntities = raycastEntities(player, 5000, 15, "minecraft:ender_dragon", false, player.getViewDirection())
        if (viewEntities.length === 0) {
            player.onScreenDisplay.setActionBar(formatColors.gray + "Searching...");
            return;
        }
        const witherStorm = viewEntities.find(s => s.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "storm")
        if (!witherStorm?.isValid) {
            player.onScreenDisplay.setActionBar(formatColors.gray + "Searching...");
            return;
        }
        const markVariantComp = witherStorm.getComponent("mark_variant");
        if (!markVariantComp) {
            player.onScreenDisplay.setActionBar(formatColors.gray + "Searching...");
            return;
        }
        const markVariant = markVariantComp.value;
        let phase = Math.floor(markVariantToPhase(witherStorm.typeId, markVariant))
        let upgradedText = isUpgraded ? `${formatColors.purple}${target instanceof Entity ? `Ultimate Target: ${target.nameTag}\n` : ""}Is going: ${getFacing(witherStorm.getRotation().y)}\nPhase Progress: 100%` : ""
        let isFormidiableText = witherStorm.hasTag("formidiable") ? `${formatColors.orange}Is Formidibombable!\n` : ""
        let isChasingText = getProperty(witherStorm, WitherStormModConstants.MOD_ID + ":is_chasing") ?
            `${formatColors.orange}Is Chasing!\n` : witherStorm.hasTag("distract") ?
                `${formatColors.orange}Is Distracted!\n` : ""
        player.onScreenDisplay.setActionBar(formatColors.green + `Phase: ${phase} \n` + isChasingText + isFormidiableText + upgradedText)
    } catch {
        player.onScreenDisplay.setActionBar(formatColors.gray + "Searching...")
    }
}

afterEvents.itemStartUse.subscribe(({ source, itemStack }) => {
    if (source.typeId !== "minecraft:player") return;

    if (!itemStack?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":phasometer")) return;
    if (activePhasometers.has(source.id)) return;
    source.camera.setFov({
        fov: 30,
        easeOptions: {
            easeType: EasingType.InOutCubic,
            easeTime: 0.25
        }
    });

    playSound(source.dimension, source.location, 1, "item.spyglass.use");
    setProperty(source, "using_phasometer", true);

    source.onScreenDisplay.setTitle("§s§p§y§g§l§a§s§s");
    const interval = system.runInterval(() => {
        if (!source.isValid || !getProperty(source, "using_phasometer")) {
            system.clearRun(interval);
            activePhasometers.delete(source.id);
            return;
        }
        phasometer(source, itemStack.typeId.endsWith(".upgrade"));
    }, 1);

    activePhasometers.set(
        source.id,
        interval
    );
});

// Complete Event
afterEvents.itemCompleteUse.subscribe(({ source, itemStack }) => {
    if (!itemStack) return;

    const itemId = itemStack.typeId;
    if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":phasometer")) {
        if (source.typeId !== "minecraft:player") return;
        if (!getProperty(source, "using_phasometer")) return;

        source.runCommand("camera @s fov_clear 0.25 in_out_cubic");
        setProperty(source, "using_phasometer", false);

        source.onScreenDisplay.setTitle(formatColors.green);
        updateSicknessHealth(source)

        playSound(source.dimension, source.location, 1, "item.spyglass.stop_using");

        /**
         * Clear interval
         */
        const interval = activePhasometers.get(source.id);
        if (interval !== undefined) {
            system.clearRun(interval);
            activePhasometers.delete(source.id);
        }
    }
});

// Stop Use Event
afterEvents.itemStopUse.subscribe(({ source, itemStack }) => {
    if (source.typeId !== "minecraft:player") return;

    if (!itemStack?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":phasometer")) return;

    if (!getProperty(source, "using_phasometer")) return;

    source.runCommand("camera @s fov_clear 0.25 in_out_cubic");
    setProperty(source, "using_phasometer", false);

    source.onScreenDisplay.setTitle(formatColors.green);
    updateSicknessHealth(source)

    playSound(source.dimension, source.location, 1, "item.spyglass.stop_using");

    /**
     * Clear interval
     */
    const interval = activePhasometers.get(source.id);
    if (interval !== undefined) {
        system.clearRun(interval);
        activePhasometers.delete(source.id);
    }
});
