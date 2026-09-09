import type { BlockPermutation } from "@minecraft/server"
import type { BlockStateSuperset as VanillaSuperset } from "@minecraft/vanilla-data"
type PoweredState = `${typeof WitherStormModConstants.MOD_ID}:powered_bit`
type OpenState = `${typeof WitherStormModConstants.MOD_ID}:open_bit`
type OpenGateState = `${typeof WitherStormModConstants.MOD_ID}:gate_open_bit`
type wallGateState = `${typeof WitherStormModConstants.MOD_ID}:in_wall_bit`
type HingeState = `${typeof WitherStormModConstants.MOD_ID}:door_hinge_bit`
type DoubleState = `${typeof WitherStormModConstants.MOD_ID}:is_double`
type ButtonPlacedState = `${typeof WitherStormModConstants.MOD_ID}:placed_down`
type ButtonPressedState = `${typeof WitherStormModConstants.MOD_ID}:button_pressed_bit`
type WallState = `${typeof WitherStormModConstants.MOD_ID}:wall_post_bit`
type WallCardinals = "north" | "south" | "east" | "west"
type WallConnectionState = `${typeof WitherStormModConstants.MOD_ID}:wall_connection_type_${WallCardinals}`
type PaneState = `${typeof WitherStormModConstants.MOD_ID}:connection_${WallCardinals}`

type BlockStateSuperset = VanillaSuperset & {
    [K in (PoweredState | OpenState | wallGateState | HingeState | DoubleState | ButtonPlacedState | ButtonPressedState | WallState | WallConnectionState | PaneState)]?: boolean
} & {
    [K in OpenGateState]?: number
}

export const enum SetOrGetTypes {
    Set,
    Get
}

//types
export function getSetState<K extends keyof BlockStateSuperset>(
    type: SetOrGetTypes.Set,
    permutation: BlockPermutation,
    stateName: K,
    value: BlockStateSuperset[K]
): BlockPermutation

export function getSetState<K extends keyof BlockStateSuperset>(
    type: SetOrGetTypes.Get,
    permutation: BlockPermutation,
    stateName: K
): BlockStateSuperset[K]


export function getSetState<K extends keyof BlockStateSuperset>(type: SetOrGetTypes, permutation: BlockPermutation, stateName: K, value?: BlockStateSuperset[K]) {
    const name = stateName as keyof VanillaSuperset
    if (type === SetOrGetTypes.Set)
        return permutation.withState(name, value as any)

    return permutation.getState(name) as BlockStateSuperset[K]
}

export abstract class WitherStormModConstants {
    public static MOD_ID: string = "witherstormmod"
    private static readonly DATE = new Date()
    public static readonly isAprilFools = (WitherStormModConstants.DATE.getMonth() === 3 && WitherStormModConstants.DATE.getDate() === 1)
    public static readonly isHalloween = (WitherStormModConstants.DATE.getMonth() === 9 && WitherStormModConstants.DATE.getDate() === 31)
    public static readonly isXmas = (WitherStormModConstants.DATE.getMonth() === 11 && WitherStormModConstants.DATE.getDate() === 25)
}