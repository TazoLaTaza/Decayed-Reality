import { CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, DimensionTypes, GameMode, ItemStack, Player, system, world } from "@minecraft/server"
import type { CustomCommandResult, Entity, Vector3, StartupEvent, CustomCommandRegistry, ItemCompleteUseAfterEvent, ProjectileHitBlockAfterEvent, PlayerInventoryItemChangeAfterEvent, PlayerDimensionChangeAfterEvent, PlayerSpawnAfterEvent, PlayerGameModeChangeAfterEvent, PlayerLeaveBeforeEvent, PlayerPlaceBlockBeforeEvent } from "@minecraft/server"
import { WitherStormModConstants, SetOrGetTypes, getSetState } from "./Constants"
import "./items/FormidiBlade"
import { registerBlockConnection } from "./blocks/BlockConnection"
import { registerButton } from "./blocks/Button"
import { registerDoor } from "./blocks/Door"
import { registerFenceGate } from "./blocks/FenceGate"
import { registerFormidibomb } from "./blocks/Formidibomb"
import { registerPressurePlate } from "./blocks/PressurePlate"
import { registerSlab } from "./blocks/Slab"
import { registerTnt } from "./blocks/Tnt"
import { registerTorch } from "./blocks/Torch"
import { registerTrapdoor } from "./blocks/Trapdoor"
import "./blocks/SuperBeacon"
import "./blocks/WitheredPhlegm"
import "./blocks/BlockInteractions"
import "./blocks/TotemSpawning"
import conFunc, { WitherStormModConfig } from "./config"
import { fixStormDistance } from "./entities/WitherStorm"
import "./entities/BlockCluster"
import "./entities/Minions"
import "./entities/ProjectileEvents"
import "./entities/WitherStormHead"
import "./entities/CommandedWitherHead"
import "./entities/WitheredSymbiont"
import "./beam"
import { dimensions, markVariantToPhase, resetStrangle, setProperty } from "./exports"
import { worldLoad as FBWorldLoad } from "./FallingBlock/manager"
import { registerEyeOfTheStormComponents } from "./items/EyeOfTheStorm"
import "./items/FormidiBlade"
import "./items/Phasometer"
import { setSpawnPlatform } from "./platform"
import "./systems/ClusterAbsorbSystem"
// import "./systems/MobFleeSystem"
import "./systems/PlayerEffectsSystem"
import "./systems/SpreadSystem"
import "./systems/WitherSicknessSystem"
import { scriptevent } from "./systems/PlayerEffectsSystem"
import { disableShield } from "./systems/SymbiontShieldDisable"
const { beforeEvents: wBeforeEvents, afterEvents: wAfterEvents } = world
const { beforeEvents: sBeforeEvents } = system
const dimensionTypes = DimensionTypes.getAll()
export class WitherStormMod extends WitherStormModConstants {
    constructor() {
        super()
        this.registerEvents()
    }

    private registerEvents(): void {
        wAfterEvents.worldLoad.subscribe(() => this.onWorldLoad())
        sBeforeEvents.startup.subscribe(data => this.onStartup(data))
        wAfterEvents.itemCompleteUse.subscribe(data => this.onItemCompleteUse(data))
        wAfterEvents.projectileHitBlock.subscribe(data => this.onProjectileHitBlock(data))
        wAfterEvents.playerInventoryItemChange.subscribe(data => this.onPlayerInventoryItemChange(data))
        wAfterEvents.entityHitEntity.subscribe(data => disableShield(data))
        wAfterEvents.playerSpawn.subscribe(data => this.onPlayerSpawn(data))
        wAfterEvents.playerGameModeChange.subscribe(data => this.onPlayerGameModeChange(data))
        wAfterEvents.playerDimensionChange.subscribe(data => this.onPlayerDimensionChange(data))
        wBeforeEvents.playerLeave.subscribe(data => this.onPlayerLeave(data))
        wBeforeEvents.playerPlaceBlock.subscribe(data => this.onBeforePlaceBlock(data))
    }

    private onWorldLoad(): void {
        FBWorldLoad()
        new WitherStormModConfig()
        const allDims = dimensionTypes.map(dim => world.getDimension(dim.typeId))
        dimensions.push(...allDims, world.getDimension(`${WitherStormModConstants.MOD_ID}:bowels`))
        setSpawnPlatform(world, system, world.getDimension("minecraft:overworld"))
    }

    private onStartup({ dimensionRegistry, customCommandRegistry, blockComponentRegistry, itemComponentRegistry }: StartupEvent): void {
        dimensionRegistry.registerCustomDimension(`${WitherStormModConstants.MOD_ID}:bowels`)

        registerSlab(blockComponentRegistry)
        registerTorch(blockComponentRegistry)
        registerFormidibomb(blockComponentRegistry)
        registerTnt(blockComponentRegistry)
        registerTrapdoor(blockComponentRegistry)
        registerFenceGate(blockComponentRegistry)
        registerBlockConnection(blockComponentRegistry)
        registerDoor(blockComponentRegistry)
        registerPressurePlate(blockComponentRegistry)
        registerButton(blockComponentRegistry)

        registerEyeOfTheStormComponents(itemComponentRegistry)

        this.registerCommands(customCommandRegistry)
    }

    private registerCommands(registry: CustomCommandRegistry): void {
        registry.registerEnum(`${WitherStormModConstants.MOD_ID}:evolve;get;set`, ["evolve", "get", "set"])

        registry.registerCommand({
            cheatsRequired: false,
            name: `${WitherStormModConstants.MOD_ID}:config`,
            description: "Opens the configuration menu - BETA: more features coming soon",
            permissionLevel: CommandPermissionLevel.Admin
        }, ({ sourceEntity }): CustomCommandResult => {
            if (!(sourceEntity instanceof Player)) {
                return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" }
            }
            system.run(() => conFunc(sourceEntity))
            return { status: CustomCommandStatus.Success }
        })

        registry.registerCommand({
            cheatsRequired: true,
            name: `${WitherStormModConstants.MOD_ID}:phase`,
            description: "Set's Wither Storm's phase - BETA: more features coming soon",
            permissionLevel: CommandPermissionLevel.Admin,
            mandatoryParameters: [
                { type: CustomCommandParamType.Enum, name: `${WitherStormModConstants.MOD_ID}:evolve;get;set` },
                { type: CustomCommandParamType.EntitySelector, name: "target" }
            ],
            optionalParameters: [
                { type: CustomCommandParamType.Float, name: "phase" }
            ]
        }, ({ sourceEntity }, enums: string, targets: Entity[], phase: number): CustomCommandResult => {
            const checkStorm = (entity: Entity): boolean => {
                return entity.typeId === `${WitherStormModConstants.MOD_ID}:wither_storm` ||
                    (entity.typeId === "minecraft:ender_dragon" && entity.getProperty(`${WitherStormModConstants.MOD_ID}:dragon_or_storm`) === "storm")
            }
            if ((isNaN(phase) || !phase) && enums == "set") {
                return { status: CustomCommandStatus.Failure, message: "Incorrect argument for command\nMissing parameters: [phase: float]" }
            }
            if (!(sourceEntity instanceof Player)) {
                return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" }
            }
            if (targets.every(entity => !checkStorm(entity))) {
                return { status: CustomCommandStatus.Failure, message: "Entity argument must be a Wither Storm" }
            }

            let notStorm = ""

            if (enums === "set") {
                const phases: Array<[number, number]> = [
                    [1, 0], [1.1, 1], [1.2, 1.1], [2, 1.2], [2.1, 2], [3, 2.1], [3.1, 3], [3.2, 3.1],
                    [4, 3.2], [4.5, 4], [5, 4.5], [5.25, 5], [5.5, 5.25], [6, 5.5], [6.5, 6], [7, 6.5], [7.5, 7]
                ]
                const phaseValue = phases.find(([limit]) => phase < limit)?.[1] ?? 7.5

                targets.forEach(entity => {
                    if (!checkStorm(entity)) {
                        const { typeId } = entity
                        if (typeId.includes("head") || notStorm.includes(typeId)) return
                        notStorm += `${typeId}, `
                        return
                    }
                    system.run(() => {
                        if (entity.isValid) entity.triggerEvent(`phase${phaseValue}`)
                    })
                })

                return {
                    status: CustomCommandStatus.Success,
                    message: `Set phase ${phaseValue} for Wither Storm${notStorm ? `\n§cUnable to set phase for ${notStorm.slice(0, -2)}. Entity argument must be a Wither Storm` : ""}`
                }
            }
            if (enums === "get") {
                let phaseNum: number | undefined;

                targets.forEach(entity => {
                    if (!checkStorm(entity)) {
                        const { typeId } = entity;

                        if (typeId.includes("head") || notStorm.includes(typeId)) return;

                        notStorm += `${typeId}, `;
                        return;
                    }

                    const markVar = entity.getComponent("mark_variant")?.value;
                    phaseNum = markVariantToPhase(entity.typeId, markVar);
                });

                if (phase) {
                    return {
                        status: CustomCommandStatus.Failure,
                        message: `Incorrect argument for command\nse get @w ${phase}<--[HERE]`
                    };
                }

                if (phaseNum === undefined) {
                    return {
                        status: CustomCommandStatus.Failure,
                        message: "No valid Wither Storm was found."
                    };
                }

                return {
                    status: CustomCommandStatus.Success,
                    message: `The selected Wither Storm is at phase ${phaseNum}`
                };
            }

            return { status: CustomCommandStatus.Failure }
        })

        registry.registerCommand({
            cheatsRequired: true,
            name: `${WitherStormModConstants.MOD_ID}:bowels`,
            description: "Teleport player to the bowels of a selected Wither Storm",
            permissionLevel: CommandPermissionLevel.Admin,
        }, ({ sourceEntity }): CustomCommandResult => {
            if (!(sourceEntity instanceof Player)) {
                return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" }
            }

            const inBowels = sourceEntity.dimension.id === `${WitherStormModConstants.MOD_ID}:bowels`
            const spawnLoc: Vector3 = { x: 0.5, y: inBowels ? 60 : 10, z: 0.5 }
            const dimension = world.getDimension(inBowels ? "minecraft:overworld" : `${WitherStormModConstants.MOD_ID}:bowels`)

            system.run(() => {
                if (sourceEntity.isValid) sourceEntity.teleport(spawnLoc, { dimension })
            })
            return { status: CustomCommandStatus.Success }
        })
        registry.registerCommand({
            cheatsRequired: true,
            name: `${WitherStormModConstants.MOD_ID}:sickness`,
            description: "Contracts a selected player with Wither Sickness",
            permissionLevel: CommandPermissionLevel.Admin,
            mandatoryParameters: [
                { type: CustomCommandParamType.PlayerSelector, name: "target" },
                { type: CustomCommandParamType.Integer, name: "amplifier" }
            ]
        }, ({ sourceEntity }, targets: Entity[], amplifier: number): CustomCommandResult => {
            if (!(sourceEntity instanceof Player))
                return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" }

            if (amplifier > 255)
                return {
                    status: CustomCommandStatus.Failure,
                    message: `The number you have entered (${amplifier}) is too big. it must be at most 255`
                }
            if (amplifier < 1)
                return {
                    status: CustomCommandStatus.Failure,
                    message: `The number you have entered (${amplifier}) is too small. it must be at least 1`
                }


            targets.forEach(entity =>
                system.run(() => {
                    sourceEntity.triggerEvent("sickness")
                    setProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":sickness_amplifier", amplifier)
                    scriptevent(entity, WitherStormModConstants.MOD_ID + ":sickness", "infact")
                }))
            return {
                status: CustomCommandStatus.Success,
                message: `Applied sickness to ${targets.length} entities`
            }
        })

        registry.registerCommand({
            cheatsRequired: true,
            name: WitherStormModConstants.MOD_ID + ":explode",
            description: "no description yet",
            permissionLevel: CommandPermissionLevel.Admin,
            mandatoryParameters: [
                { type: CustomCommandParamType.EntitySelector, name: "target" }
            ]
        }, ({ sourceEntity }, targets: Entity[]): CustomCommandResult => {
            const checkStorm = (entity: Entity): boolean => {
                return (entity.typeId === "minecraft:ender_dragon" && entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm")
            }

            if (!(sourceEntity instanceof Player)) {
                return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" }
            }
            if (targets.every(entity => !checkStorm(entity))) {
                return { status: CustomCommandStatus.Failure, message: "Entity argument must be a Wither Storm" }
            }

            let notStorm = ""

            targets.forEach(entity => {
                if (!checkStorm(entity)) {
                    const { typeId } = entity
                    if (typeId.includes("head") || notStorm.includes(typeId)) return
                    notStorm += `${typeId}, `
                    return
                }
                system.run(() => {
                    if (entity.isValid) entity.triggerEvent("playing_dead")
                })
            })

            return {
                status: CustomCommandStatus.Success
                // message here
            }
        })

        registry.registerCommand({
            cheatsRequired: true,
            name: WitherStormModConstants.MOD_ID + ":revive",
            description: "no description yet",
            permissionLevel: CommandPermissionLevel.Admin,
            mandatoryParameters: [
                { type: CustomCommandParamType.EntitySelector, name: "target" }
            ]
        }, ({ sourceEntity }, targets: Entity[]): CustomCommandResult => {
            const checkStorm = (entity: Entity): boolean => {
                return (entity.typeId === "minecraft:ender_dragon" && entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm")
            }

            if (!(sourceEntity instanceof Player)) {
                return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" }
            }
            if (targets.every(entity => !checkStorm(entity))) {
                return { status: CustomCommandStatus.Failure, message: "Entity argument must be a Wither Storm" }
            }

            let notStorm = ""

            targets.forEach(entity => {
                if (!checkStorm(entity)) {
                    const { typeId } = entity
                    if (typeId.includes("head") || notStorm.includes(typeId)) return
                    notStorm += `${typeId}, `
                    return
                }
                system.run(() => {
                    if (entity.isValid) entity.triggerEvent("rise")
                })
            })

            return {
                status: CustomCommandStatus.Success
                // message here
            }
        })
        registry.registerCommand({
            cheatsRequired: true,
            name: `${WitherStormModConstants.MOD_ID}:stormdist`,
            description: "Developer Exclusive: Test command for fixStormDistance function",
            permissionLevel: CommandPermissionLevel.Admin
        }, ({ sourceEntity }: any): CustomCommandResult => {
            if (!(sourceEntity instanceof Player)) {
                return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player." }
            }

            system.run(() => {
                if (sourceEntity.isValid) fixStormDistance(sourceEntity, sourceEntity.dimension)
            })
            return { status: CustomCommandStatus.Success }
        })
    }

    private onItemCompleteUse({ source, itemStack }: ItemCompleteUseAfterEvent): void {
        if (!itemStack) return
        if (itemStack.typeId === "minecraft:chorus_fruit" && source.hasTag("strangle")) {
            resetStrangle(source)
        }
    }

    private onProjectileHitBlock({ source, projectile }: ProjectileHitBlockAfterEvent): void {
        if (
            source instanceof Player &&
            source.hasTag("strangle") &&
            projectile?.isValid &&
            projectile.typeId === "minecraft:ender_pearl"
        ) {
            resetStrangle(source)
        }
    }

    private onPlayerInventoryItemChange({ itemStack, player, slot }: PlayerInventoryItemChangeAfterEvent): void {
        if (!itemStack) return
        const { typeId, amount } = itemStack
        if (typeId !== "minecraft:ender_pearl") return
        const container = player.getComponent("inventory")?.container
        if (!container) return
        container.setItem(slot, new ItemStack(typeId.replace("minecraft", WitherStormModConstants.MOD_ID), amount))
    }

    private onPlayerSpawn({ initialSpawn, player }: PlayerSpawnAfterEvent): void {
        const mode = player.getGameMode()
        player.inputPermissions.setPermissionCategory(2, true)

        if (mode === GameMode.Creative || mode === GameMode.Spectator)
            player.setProperty("minecraft:is_creative_or_spectator", true)
        else
            player.resetProperty("minecraft:is_creative_or_spectator")

        if (!initialSpawn) {
            setProperty(player, "sicknessTime", "pending")
            player.triggerEvent("sickness_remove")
            player.getComponent("health")!.resetToMaxValue
            system.runTimeout(() => setProperty(player, "sicknessTime", undefined), 20)
        } else {
            player.clearDynamicProperties()
            player.removeTag("follow")
            player.resetProperty(`${WitherStormModConstants.MOD_ID}:is_beamed`)

            if (world.getAllPlayers().length === 1) {
                dimensions.forEach(dimension => {
                    const storms = dimension.getEntities({ families: ["wither_storm"] })
                    if (!storms[0]) return
                    storms.forEach(entity => {
                        const id = entity.typeId
                        if (id === "minecraft:ender_dragon") {
                            entity.triggerEvent("rejoined")
                        } else if (id.endsWith("sky") || id.includes("command_block")) {
                            entity.triggerEvent("despawn")
                        }
                    })
                })
            }

            system.runTimeout(() => fixStormDistance(player, player.dimension), 2)

        }
    }

    private onPlayerGameModeChange({ toGameMode, player }: PlayerGameModeChangeAfterEvent): void {
        if (toGameMode === GameMode.Creative || toGameMode === GameMode.Spectator)
            player.setProperty("minecraft:is_creative_or_spectator", true)
        else
            player.resetProperty("minecraft:is_creative_or_spectator")
    }

    private onPlayerDimensionChange({ player, fromDimension, toDimension }: PlayerDimensionChangeAfterEvent): void {
        if (player?.isValid) {
            fixStormDistance(player, toDimension)
            setProperty(player, "fog", undefined)
            player.runCommand("fog @s pop stormfog")
        }

        if ([fromDimension, toDimension].some(dim => dim.id === `${WitherStormModConstants.MOD_ID}:bowels`)) {
            player.stopSound("portal.travel")
            player.playSound("bowels.transport")
            if (toDimension.id === `${WitherStormModConstants.MOD_ID}:bowels`) {
                toDimension.setBlockType({ x: 0, y: 0, z: 0 }, "minecraft:command_block")
                player.runCommand(`fog @s push ${WitherStormModConstants.MOD_ID + ":bowels_fog"} stormfog`)
            }
        }
    }

    private onPlayerLeave({ player }: PlayerLeaveBeforeEvent): void {
        player.clearDynamicProperties()
        if (!player.hasTag("follow")) return

        const leavingDimension = player.dimension
        const candidates = leavingDimension.getPlayers().filter(p =>
            p.dimension === leavingDimension && p.getGameMode() !== GameMode.Spectator && !p.hasTag("follow")
        )
        const newFollower = candidates[Math.floor(Math.random() * candidates.length)]
        if (candidates.length > 0 && newFollower) {
            system.run(() => {
                if (newFollower.isValid) newFollower.addTag("follow")
            })
        }
    }
    private onBeforePlaceBlock(event: PlayerPlaceBlockBeforeEvent): void {
        const { permutationToPlace, block } = event
        const { type: { id } } = permutationToPlace
        if (!id.startsWith("minecraft:") || !id.endsWith("_door")) return


        const directionState = getSetState(SetOrGetTypes.Get, permutationToPlace, "minecraft:cardinal_direction")
        const checkDoor: Vector3 = {
            x: directionState === "east" ? -1 : directionState === "west" ? 1 : 0,
            y: 0,
            z: directionState === "north" ? 1 : directionState === "south" ? -1 : 0
        }
        const checkBlock: Vector3 = {
            x: directionState === "east" ? 1 : directionState === "west" ? -1 : 0,
            y: 0,
            z: directionState === "north" ? -1 : directionState === "south" ? 1 : 0
        }

        const doorNeighbor = block.offset(checkDoor)

        let checked = doorNeighbor?.typeId === `${WitherStormMod.MOD_ID}:tainted_door`
        let hingeBit = false
        for (let i = 0; i <= 1; i++) {
            if (checked) break
            checkBlock.y += i
            const blockNeighbor = block.offset(checkBlock)

            if (blockNeighbor?.typeId.startsWith(WitherStormMod.MOD_ID) && !blockNeighbor?.isSolid) { hingeBit = true; checked = checked || hingeBit; break }
        }
        if (!checked) return

        const upperBit = block.offset({ x: 0, y: 1, z: 0 })
        system.run(() => {
            block.setPermutation(getSetState(SetOrGetTypes.Set, permutationToPlace, "door_hinge_bit", !hingeBit))
            upperBit?.setPermutation(getSetState(SetOrGetTypes.Set, upperBit.permutation, "door_hinge_bit", !hingeBit))
        })
    }
}

new WitherStormMod()

