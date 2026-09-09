import { system, world } from "@minecraft/server"
import { WitherStormModConstants, SetOrGetTypes } from "./Constants"
import type { Player, RawMessage, } from "@minecraft/server"
import {
    ActionFormData, ModalFormData,
    FormCancelationReason
} from "@minecraft/server-ui"
import { dimensions, getProperty, isWitherStorm, setProperty } from "./exports"
import { fixStormDistance } from "./entities/WitherStorm"

type DynamicProperty = number | boolean
type DefaultValue<T extends DynamicProperty> = T
type Value<T> = T extends boolean ? boolean : T extends number ? number : T



const defaultValues = [
    ["witheredSymbiontInvulnerability", true],
    ["blockClusterBeam", true],
    ["blockClusterBeamDelay", 20],
    ["dynamicFlyingHeight", false],
    ["flyingHeight", 90],
    ["dynamicFlyingHeightTime", 30],
    ["normalFlyingSpeed", 0.06],
    ["chasingFlyingSpeed", 0.15],
    ["shouldChaseWhenTargetStopped", true],
    ["bedrockBalancing", true],
    ["evolutionSpeed", 1.0],
    ["skybox", false],
    ["distantRendering", true],
    ["renderDistance", 12],
    ["constantBlackhole", false],
    // add some more
] as const
export class WitherStormModConfig {
    static #witheredSymbiontInvulnerability: DefaultValue<true> = null as any
    static #blockClusterBeam: DefaultValue<true> = null as any
    static #blockClusterBeamDelay: DefaultValue<20> = null as any
    static #dynamicFlyingHeight: DefaultValue<false> = null as any
    static #flyingHeight: DefaultValue<90> = null as any
    static #dynamicFlyingHeightTime: DefaultValue<30> = null as any
    static #normalFlyingSpeed: DefaultValue<0.06> = null as any
    static #chasingFlyingSpeed: DefaultValue<0.15> = null as any
    static #shouldChaseWhenTargetStopped: DefaultValue<true> = null as any
    static #bedrockBalancing: DefaultValue<true> = null as any
    static #evolutionSpeed: DefaultValue<1.0> = null as any
    static #skybox: DefaultValue<true> = null as any
    static #distantRendering: DefaultValue<true> = null as any
    static #renderDistance: DefaultValue<12> = null as any
    static #constantBlackhole: DefaultValue<true> = null as any
    // more
    static get witheredSymbiontInvulnerability() {
        return this.#witheredSymbiontInvulnerability
    }
    static get blockClusterBeam() {
        return this.#blockClusterBeam
    }
    static get blockClusterBeamDelay() {
        return this.#blockClusterBeamDelay
    }
    static get dynamicFlyingHeight() {
        return this.#dynamicFlyingHeight
    }
    static get flyingHeight() {
        return this.#flyingHeight
    }
    static get dynamicFlyingHeightTime() {
        return this.#dynamicFlyingHeightTime
    }
    static get normalFlyingSpeed() {
        return this.#normalFlyingSpeed
    }
    static get chasingFlyingSpeed() {
        return this.#chasingFlyingSpeed
    }
    static get shouldChaseWhenTargetStopped() {
        return this.#shouldChaseWhenTargetStopped
    }
    static get bedrockBalancing() {
        return this.#bedrockBalancing
    }
    static get evolutionSpeed() {
        return this.#evolutionSpeed
    }
    static get skybox() {
        return this.#skybox
    }
    static get distantRendering() {
        return this.#distantRendering
    }
    static get renderDistance() {
        return this.#renderDistance
    }
    static get constantBlackhole() {
        return this.#constantBlackhole
    }
    // more


    private static changeWorldConfigValue: {
        <K extends keyof Omit<typeof WitherStormModConfig, "prototype">>(type: SetOrGetTypes.Set, propertyKey: K, value: DynamicProperty): void
        <K extends keyof Omit<typeof WitherStormModConfig, "prototype">>(type: SetOrGetTypes.Get, propertyKey: K): Value<(typeof WitherStormModConfig)[K]> | undefined
    } = (t: SetOrGetTypes, k, v?: any) => {
        const propertyKey = `${WitherStormModConstants.MOD_ID}:${String(k)}`
        if (t === SetOrGetTypes.Set) {
            setProperty(world, propertyKey, v)
            return
        }
        return getProperty(world, propertyKey)

    }
    private static changeValue<K extends keyof Omit<typeof WitherStormModConfig, "prototype">>(key: K, v: Value<(typeof WitherStormModConfig)[K]>): void {
        const value = v as any
        switch (key) {
            case "witheredSymbiontInvulnerability":
                WitherStormModConfig.#witheredSymbiontInvulnerability = value
                break
            case "blockClusterBeam":
                WitherStormModConfig.#blockClusterBeam = value
                break
            case "blockClusterBeamDelay":
                WitherStormModConfig.#blockClusterBeamDelay = value
                break
            case "dynamicFlyingHeight":
                WitherStormModConfig.#dynamicFlyingHeight = value
                break
            case "flyingHeight":
                WitherStormModConfig.#flyingHeight = value
                break
            case "dynamicFlyingHeightTime":
                WitherStormModConfig.#dynamicFlyingHeightTime = value
                break
            case "normalFlyingSpeed":
                WitherStormModConfig.#normalFlyingSpeed = value
                break
            case "chasingFlyingSpeed":
                WitherStormModConfig.#chasingFlyingSpeed = value
                break
            case "shouldChaseWhenTargetStopped":
                WitherStormModConfig.#shouldChaseWhenTargetStopped = value
                break
            case "bedrockBalancing":
                WitherStormModConfig.#bedrockBalancing = value
                break
            case "evolutionSpeed":
                WitherStormModConfig.#evolutionSpeed = value
                break
            case "skybox":
                WitherStormModConfig.#skybox = value
                break
            case "distantRendering":
                WitherStormModConfig.#distantRendering = value
                break
            case "renderDistance":
                WitherStormModConfig.#renderDistance = value
                break
            case "constantBlackhole":
                WitherStormModConfig.#constantBlackhole = value
                break
            //add some more
            default: break
        }
    }


    private changeInsideConfigValue<K extends keyof Omit<typeof WitherStormModConfig, "prototype">>(key: K, defaultValue: (typeof WitherStormModConfig)[K]): void {
        if (WitherStormModConfig[key] !== null) return

        const value = defaultValue as boolean | number
        if (WitherStormModConfig.changeWorldConfigValue(SetOrGetTypes.Get, key) === undefined)
            WitherStormModConfig.changeWorldConfigValue(SetOrGetTypes.Set, key, value)


        const signValue = WitherStormModConfig.changeWorldConfigValue(SetOrGetTypes.Get, key) as Value<(typeof WitherStormModConfig)[K]>
        WitherStormModConfig.changeValue(key, signValue)
    }

    static #changeConfigValue<K extends keyof Omit<typeof WitherStormModConfig, "prototype">>(key: K, defaultValue: Value<(typeof WitherStormModConfig)[K]>): void {
        const signValue: any = defaultValue as boolean | number
        WitherStormModConfig.changeWorldConfigValue(SetOrGetTypes.Set, key, signValue)
        this.changeValue(key, signValue)
    }
    static get changeConfigValue() {
        return this.#changeConfigValue
    }

    constructor() {
        for (const [key, defaultValue] of defaultValues) {
            if (WitherStormModConfig[key] !== null) break
            this.changeInsideConfigValue(key, defaultValue)
        }
    }
}
const configLists: (string | RawMessage)[] = [
    "Presets", // 0
    { translate: "entity.witherstormmod:withered_symbiont.name" }, // 1
    "Tractor Beam", // 2
    "Wither Storm Flying", // 3
    "Preferences", // 4... you know the deal. one block jump for the chicken, one block vertical for beef
    "Evolution Speed Settings",
    { translate: "gui.config.bedrockBalancingOff.title" }
]
export default async function configFunctions(player: Player): Promise<void> {
    const configUi = new ActionFormData()
        .title("§5Cracker's §5Wither §5Storm §5Mod §5Config§r")

    for (const configList of configLists) {
        configUi.button(configList)
        if (configList == "Presets") configUi.divider()
    }


    const { selection, cancelationReason } = await configUi.show(player)

    if (!player.isValid) return

    if (cancelationReason === FormCancelationReason.UserClosed ||
        cancelationReason === FormCancelationReason.UserBusy) return

    const random = Math.random()
    if (random < 0.3) // will remove in the future update
        // why are you here
        console.info("Hey there! You've found a secret message. More configs will be coming in 0.5.1, Don't tell anyone! ;] (I know you will. Not stopping ya)")
    if (random < 0.2) console.info("also cluster wuz here :3")

    switch (selection) {
        case 0: showConfigUi(player, "presets")
            break
        case 1: showConfigUi(player, "symbiont")
            break
        case 2: showConfigUi(player, "beam")
            break
        case 3: showConfigUi(player, "flying")
            break
        case 4: showConfigUi(player, "preferences")
            break
        case 5: showConfigUi(player, "evolutionSpeed")
            break
        case 6: showConfigUi(player, "bedrockBalancing")
            break
        default:
            break
    }
}

//config menus
// ehhh prolly needs more optimization
async function showConfigUi(player: Player, id: string): Promise<void> {
    switch (id) {
        /**
         * PRESETS
         */

        case "presets": {
            const configUi = new ActionFormData()
                .title("Presets")

            configUi.button("High destruction")
            configUi.button("Default")
            configUi.button("Low-end devices")


            const { selection, cancelationReason } = await configUi.show(player)

            if (!player.isValid) return

            if (cancelationReason === FormCancelationReason.UserClosed) { configFunctions(player); return }
            if (cancelationReason === FormCancelationReason.UserBusy) return
            player.playSound("random.orb.ws", { pitch: 1.5 })
            switch (selection) {
                case 0: {
                    for (const [key, defaultValue] of defaultValues) {
                        if (WitherStormModConfig[key] == null) break
                        WitherStormModConfig.changeConfigValue(key, defaultValue)
                    }
                    WitherStormModConfig.changeConfigValue("blockClusterBeamDelay", 8)
                    WitherStormModConfig.changeConfigValue("constantBlackhole", true)
                } break
                case 1: {
                    for (const [key, defaultValue] of defaultValues) {
                        if (WitherStormModConfig[key] == null) break
                        WitherStormModConfig.changeConfigValue(key, defaultValue)
                    }
                } break
                case 2: {
                    for (const [key, defaultValue] of defaultValues) {
                        if (WitherStormModConfig[key] == null) break
                        WitherStormModConfig.changeConfigValue(key, defaultValue)
                    }
                    WitherStormModConfig.changeConfigValue("skybox", false)
                    WitherStormModConfig.changeConfigValue("blockClusterBeam", false)
                    WitherStormModConfig.changeConfigValue("constantBlackhole", false)
                    // add more
                } break
                default:
                    break
            }
        } break

        /**
         * SYMBIONT CONFIG
         */

        case "symbiont": {
            const guitText = "gui.config.attackableWhenNotVulnerable"
            const witheredSymbiont = new ModalFormData()
                .title({ translate: "entity.witherstormmod:withered_symbiont.name" })
                .toggle({ translate: guitText + `${WitherStormModConfig.witheredSymbiontInvulnerability ? "On" : "Off"}.title` }, { defaultValue: WitherStormModConfig.witheredSymbiontInvulnerability })
                .label({ translate: guitText + ".description" })
                .submitButton("Save and exit")

            const { formValues, cancelationReason } = await witheredSymbiont.show(player)

            if (!player.isValid) return

            if (cancelationReason === FormCancelationReason.UserClosed) { configFunctions(player); return }
            if (cancelationReason === FormCancelationReason.UserBusy) return

            const [toggle] = formValues as boolean[]
            if (WitherStormModConfig.witheredSymbiontInvulnerability !== toggle) { player.playSound("random.orb.ws", { pitch: 1.5 }) }
            WitherStormModConfig.changeConfigValue("witheredSymbiontInvulnerability", toggle)

            dimensions.forEach(dimension => {
                const symbionts = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":withered_symbiont" })

                symbionts.forEach(entity => entity.setProperty(WitherStormModConstants.MOD_ID + ":invulnerability", toggle))
            })
        } break

        /**
         * BEAM CONFIG
         */

        case "beam": {
            const ui = new ModalFormData()
                .title({ translate: "Tractor Beam" })
                .toggle({ translate: "gui.config.tractorBeamPickupBlocks" }, { defaultValue: WitherStormModConfig.blockClusterBeam })
                .label({ translate: "gui.config.tractorBeamPickupBlocks.description" })
                .divider()
                .slider({ translate: "gui.config.tractorBeamPickupDelay" }, 8, 40, { defaultValue: WitherStormModConfig.blockClusterBeamDelay })
                .label({ translate: "gui.config.tractorBeamPickupDelay.description" })
                .divider()
                .submitButton("Save and exit")

            const { formValues, cancelationReason } = await ui.show(player)

            if (!player.isValid) return

            if (cancelationReason === FormCancelationReason.UserClosed) { configFunctions(player); return }
            if (cancelationReason === FormCancelationReason.UserBusy) return

            const [toggleBoo, toggleNum] = formValues?.filter(item => item !== undefined) as [boolean, number]
            if (WitherStormModConfig.blockClusterBeam !== toggleBoo || WitherStormModConfig.blockClusterBeamDelay !== toggleNum) { player.playSound("random.orb.ws", { pitch: 1.5 }) }
            WitherStormModConfig.changeConfigValue("blockClusterBeam", toggleBoo)
            WitherStormModConfig.changeConfigValue("blockClusterBeamDelay", toggleNum)

            dimensions.forEach(dimension => {
                const heads = dimension.getEntities({ families: ["wither_storm_head"] })

                heads.forEach(entity => setProperty(entity, WitherStormModConstants.MOD_ID + ":tractor_beam_pick", toggleBoo))
            })
        } break

        /**
         * FLYING CONFIG
         */

        case "flying": {
            const ui = new ModalFormData()
                .title("Wither Storm Flying")
                .toggle("Dynamic Flying Height", { defaultValue: WitherStormModConfig.dynamicFlyingHeight })
                .slider("Static Flying Height (8-120)", 8, 120, { defaultValue: WitherStormModConfig.flyingHeight })
                .slider("Dynamic Height Switch Interval (10-120s)", 10, 120, { defaultValue: WitherStormModConfig.dynamicFlyingHeightTime })
                .slider("Normal Flying Speed (0.01-0.20)", 0.01, 0.20, { defaultValue: WitherStormModConfig.normalFlyingSpeed, valueStep: 0.01 })
                .slider("Chasing Flying Speed (0.05-0.30)", 0.05, 0.30, { defaultValue: WitherStormModConfig.chasingFlyingSpeed, valueStep: 0.01 })
                .toggle("Chase When Target Stopped", { defaultValue: WitherStormModConfig.shouldChaseWhenTargetStopped })
                .submitButton("Save and exit")

            const { formValues, cancelationReason } = await ui.show(player)

            if (!player.isValid) return

            if (cancelationReason === FormCancelationReason.UserClosed) { configFunctions(player); return }
            if (cancelationReason === FormCancelationReason.UserBusy) return

            const [dynamicHeight, staticHeight, switchTime, normalSpeed, chasingSpeed, chaseStopped] = formValues as [boolean, number, number, number, number, boolean]

            const changed = (
                WitherStormModConfig.dynamicFlyingHeight !== dynamicHeight ||
                WitherStormModConfig.flyingHeight !== staticHeight ||
                WitherStormModConfig.dynamicFlyingHeightTime !== switchTime ||
                WitherStormModConfig.normalFlyingSpeed !== normalSpeed ||
                WitherStormModConfig.chasingFlyingSpeed !== chasingSpeed ||
                WitherStormModConfig.shouldChaseWhenTargetStopped !== chaseStopped
            )
            if (changed) {
                player.playSound("random.orb.ws", { pitch: 1.5 })
            }

            WitherStormModConfig.changeConfigValue("dynamicFlyingHeight", dynamicHeight)
            WitherStormModConfig.changeConfigValue("flyingHeight", staticHeight)
            WitherStormModConfig.changeConfigValue("dynamicFlyingHeightTime", switchTime)
            WitherStormModConfig.changeConfigValue("normalFlyingSpeed", normalSpeed)
            WitherStormModConfig.changeConfigValue("chasingFlyingSpeed", chasingSpeed)
            WitherStormModConfig.changeConfigValue("shouldChaseWhenTargetStopped", chaseStopped)
        } break

        /**
         * PREFERENCES CONFIG
         */

        case "preferences": {
            const ui = new ModalFormData()
                .title("Preferences")
                .toggle("Custom skybox - §6EXPERIMENTAL", { defaultValue: WitherStormModConfig.skybox })
                .label("Specifies custom skybox should be applied whenever the storm reaches it's later phase or make it easier to see far away.\n§cDisable this option if you are experiencing rendering/compatibility issues, flickering or if you are using Vibrant Visuals \n§e§lDefault Value: true")
                .divider()
                .slider("Skybox render distance", 8, 76, { defaultValue: player.getProperty(WitherStormModConstants.MOD_ID + ":render_distance") as number })
                .label("§cUsing your current render distance (or below) is recommended\n§rSpecifies the dark skybox's render distance")
                .divider()
                .toggle("Distant rendering", { defaultValue: WitherStormModConfig.distantRendering })
                .label("Specifies if the wither storm should be rendered from far away \n§e§lDefault Value: true")
                .divider()
                .toggle("Constant blackhole", { defaultValue: WitherStormModConfig.constantBlackhole })
                .label("§cCAUTION THIS WILL BE EXTREMELY LAGGY, THIS SETS THE WITHER\nSTORM TO HAVE NO SMALL CLUSTER\nCOOLDOWN\n§e§lDefault Value: false")
                .divider()
                .toggle("Screen flash", { defaultValue: !player.hasTag("noScreenFlash") })
                .label("Specifies if a white overlay is applied during the Formidibomb's explosion\n§e§lDefault Value: true")
                .submitButton("Save and exit")

            const { formValues, cancelationReason } = await ui.show(player)

            if (!player.isValid) return

            if (cancelationReason === FormCancelationReason.UserClosed) { configFunctions(player); return }
            if (cancelationReason === FormCancelationReason.UserBusy) return

            const [skybox, renderDistance, distantRendering, constantBlackhole, screenFlashing] = formValues?.filter(item => item !== undefined) as [boolean, number, boolean, boolean, boolean]

            const changed = (
                WitherStormModConfig.skybox !== skybox ||
                WitherStormModConfig.distantRendering !== distantRendering ||
                player.getProperty(WitherStormModConstants.MOD_ID + ":render_distance") as number !== renderDistance ||
                WitherStormModConfig.constantBlackhole !== constantBlackhole || !player.hasTag("noScreenFlash") !== screenFlashing
            )
            if (changed) {
                player.playSound("random.orb.ws", { pitch: 1.5 })
            }
            const foundWitherStorm = player.dimension.getEntities({ location: player.location, maxDistance: 410 }).filter(s => isWitherStorm(s) && !s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead")).length > 0
            if (skybox == false) {
                if (!foundWitherStorm && player.dimension.getEntities().filter(s => isWitherStorm(s)).length > 0) player.runCommand("fog @s remove stormfog")
            } else if (!foundWitherStorm && player.dimension.getEntities().filter(s => isWitherStorm(s)).length > 0) player.runCommand("fog @s push witherstormmod:phase4fog stormfog")
            WitherStormModConfig.changeConfigValue("skybox", skybox)
            WitherStormModConfig.changeConfigValue("distantRendering", distantRendering)
            WitherStormModConfig.changeConfigValue("renderDistance", renderDistance)
            WitherStormModConfig.changeConfigValue("constantBlackhole", constantBlackhole)
            player.setProperty(WitherStormModConstants.MOD_ID + ":render_distance", renderDistance)
            if (!screenFlashing) { player.addTag("noScreenFlash") } else player.removeTag("noScreenFlash")
        } break

        /**
         * BEDROCK BALANCING CONFIG
         */

        case "bedrockBalancing": {
            const guitText = "gui.config.bedrockBalancing"
            const ui = new ModalFormData()
                .title({ translate: guitText + "Off.title" })
                .toggle({ translate: guitText + `${WitherStormModConfig.bedrockBalancing ? "On" : "Off"}.title` }, { defaultValue: WitherStormModConfig.bedrockBalancing })
                .label({ translate: guitText + ".description" })
                .submitButton("Save and exit")

            const { formValues, cancelationReason } = await ui.show(player)

            if (!player.isValid) return

            if (cancelationReason === FormCancelationReason.UserClosed) { configFunctions(player); return }
            if (cancelationReason === FormCancelationReason.UserBusy) return

            const [toggle] = formValues as boolean[]
            if (WitherStormModConfig.bedrockBalancing !== toggle) { player.playSound("random.orb.ws", { pitch: 1.5 }) }
            WitherStormModConfig.changeConfigValue("bedrockBalancing", toggle)
        } break

        /**
         * Evolution Speed CONFIG
         */

        case "evolutionSpeed": {
            const ui = new ModalFormData()
                .title("Evolution Speed Settings")
                .slider("Evolution Speed Modifier (1 - 100.0)", 1, 100.0, { defaultValue: WitherStormModConfig.evolutionSpeed * 10 })
                .label("Java Mod Parity: Scales the block absorption requirement thresholds for the Wither Storm. A higher value means higher block requirements (SLOWER evolution), while a lower value makes it require less blocks (FASTER evolution).\n§aThe final value will then be scaled down to 0.1\n§e§lDefault: 10.0")
                .submitButton("Save and exit")

            const { formValues, cancelationReason } = await ui.show(player)

            if (!player.isValid) return

            if (cancelationReason === FormCancelationReason.UserClosed) { configFunctions(player); return }
            if (cancelationReason === FormCancelationReason.UserBusy) return

            const [speed] = formValues?.filter(item => item !== undefined) as [number]
            const changed = WitherStormModConfig.evolutionSpeed !== speed
            if (changed) { player.playSound("random.orb.ws", { pitch: 1.5 }) }

            WitherStormModConfig.changeConfigValue("evolutionSpeed", speed * 0.1)
        } break
    }
}

system.runInterval(() => {
    dimensions.forEach(dimension => {
        const stormHeads = dimension.getEntities({ type: "minecraft:ender_dragon", families: ["wither_storm_head"] })
        const witherStorms = [
            ...dimension.getEntities({ type: "minecraft:ender_dragon", families: ["wither_storm_body"] }),
            ...stormHeads
        ]
        const symbionts = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":withered_symbiont" })
        stormHeads.forEach(entity => {
            const property = getProperty(entity, WitherStormModConstants.MOD_ID + ":tractor_beam_pick") as boolean
            let result: boolean
            if (WitherStormModConfig.blockClusterBeam) {
                if (property) return
                result = true
            } else {
                if (!property) return
                result = false
            }
            setProperty(entity, WitherStormModConstants.MOD_ID + ":tractor_beam_pick", result)
        })
        symbionts.forEach(entity => {
            const property = entity.getProperty(WitherStormModConstants.MOD_ID + ":invulnerability") as boolean
            let result: boolean
            if (WitherStormModConfig.witheredSymbiontInvulnerability) {
                if (property) return
                result = true
            } else {
                if (!property) return
                result = false
            }
            entity.setProperty(WitherStormModConstants.MOD_ID + ":invulnerability", result)
        })
        witherStorms.forEach(entity => {
            const constantBlackholeProp = entity.getProperty(WitherStormModConstants.MOD_ID + ":constant_blackhole") as boolean
            let constantBlackhole: boolean
            if (WitherStormModConfig.constantBlackhole) {
                if (constantBlackholeProp) return
                constantBlackhole = true
            } else {
                if (!constantBlackholeProp) return
                constantBlackhole = false
            }
            entity.setProperty(WitherStormModConstants.MOD_ID + ":constant_blackhole", constantBlackhole)
        })
        witherStorms.forEach(entity => {
            const distantRenderingProp = entity.getProperty(WitherStormModConstants.MOD_ID + ":distant_rendering") as boolean
            let distantRendering: boolean
            if (WitherStormModConfig.distantRendering) {
                if (distantRenderingProp) return
                distantRendering = true
            } else {
                if (!distantRenderingProp) return
                distantRendering = false
            }
            entity.setProperty(WitherStormModConstants.MOD_ID + ":distant_rendering", distantRendering)
        })
    })
}, 1)