import { Player, system, InputButton, ButtonState } from "@minecraft/server";
import { TENTACLE_DEFENSE } from "../tentacleDefense.js";

export interface PlayerStruggleState {
    escapeEffort?: number;
    effort?: number;
    lastStruggleTick?: number;
    lastStruggle?: number;
    struggle?: number;
    lastJump?: boolean;
    jump?: boolean;
    nextEscapePrompt?: number;
}

export interface PlayerStruggleConfig {
    escapeRequired?: number;
    escapeTimeout?: number;
    inputInterval?: number;
    moveInterval?: number;
    jumpEffort?: number;
    actionBarInterval?: number;
    customPrompt?: (effort: number, required: number) => string;
}

/**
 * Unifies player escape struggle processing across tentacle implementations
 * (stormTentacle, stormGiantTentacle, proceduralTentacle).
 *
 * Checks movement and jump button inputs, tracks struggle timing and effort accumulation,
 * renders action bar feedback, and returns true when the escape threshold is reached.
 */
export function processPlayerStruggle(
    player: Player,
    state: PlayerStruggleState,
    config: PlayerStruggleConfig = {}
): boolean {
    const escapeRequired = config.escapeRequired ?? TENTACLE_DEFENSE.PLAYER_ESCAPE_REQUIRED;
    const escapeTimeout = config.escapeTimeout ?? TENTACLE_DEFENSE.PLAYER_ESCAPE_TIMEOUT;
    const inputInterval = config.inputInterval ?? TENTACLE_DEFENSE.PLAYER_INPUT_INTERVAL;
    const moveInterval = config.moveInterval ?? TENTACLE_DEFENSE.PLAYER_MOVE_INTERVAL;
    const jumpEffort = config.jumpEffort ?? TENTACLE_DEFENSE.PLAYER_JUMP_EFFORT;
    const now = system.currentTick;

    let effort = state.escapeEffort ?? state.effort ?? 0;
    const lastTick = state.lastStruggleTick ?? state.lastStruggle ?? state.struggle ?? -Infinity;
    const lastJump = state.lastJump ?? state.jump ?? false;

    const move = player.inputInfo.getMovementVector();
    const jump = player.inputInfo.getButtonState(InputButton.Jump) === ButtonState.Pressed;
    const pressedJump = jump && !lastJump;

    // Update jump state
    if (state.lastJump !== undefined || state.jump === undefined) state.lastJump = jump;
    if (state.jump !== undefined) state.jump = jump;

    if (now - lastTick > escapeTimeout) {
        effort = 0;
        if (state.escapeEffort !== undefined || state.effort === undefined) state.escapeEffort = 0;
        if (state.effort !== undefined) state.effort = 0;
    }

    let addedEffort = 0;
    if (now - lastTick >= inputInterval) {
        if (pressedJump) {
            addedEffort = jumpEffort;
        } else if (Math.hypot(move.x, move.y) > 0.2 && now - lastTick >= moveInterval) {
            addedEffort = 1;
        }
    }

    if (addedEffort > 0) {
        effort += addedEffort;
        if (state.escapeEffort !== undefined || state.effort === undefined) state.escapeEffort = effort;
        if (state.effort !== undefined) state.effort = effort;

        if (state.lastStruggleTick !== undefined) state.lastStruggleTick = now;
        if (state.lastStruggle !== undefined) state.lastStruggle = now;
        if (state.struggle !== undefined) state.struggle = now;
        if (state.lastStruggleTick === undefined && state.lastStruggle === undefined && state.struggle === undefined) {
            state.lastStruggleTick = now;
        }
    }

    if (effort >= escapeRequired) {
        return true;
    }

    const nextPrompt = state.nextEscapePrompt ?? 0;
    if (now >= nextPrompt || now % 10 === 0) {
        state.nextEscapePrompt = now + (config.actionBarInterval ?? 10);
        const text = config.customPrompt
            ? config.customPrompt(effort, escapeRequired)
            : `Move or jump to escape (${effort}/${escapeRequired})`;
        player.onScreenDisplay.setActionBar(text);
    }

    return false;
}
