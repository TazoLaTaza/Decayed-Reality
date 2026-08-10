# Storm falling blocks

## CWSBP reference

Decayed's storm debris now follows the CWSBP `BP/entities/blocks/falling_block.json` + `BP/src/entities/BlockCluster.ts` model instead of emulating gravity with `decayed:cluster`.

CWSBP's `witherstormmod:falling_block`:

- uses a ~1x1 collision box and normal `minecraft:physics`
- chooses/equips a corrupted block after spawning
- receives one native impulse (`x/z ±8`, `y 1..2`; big debris uses `x/z ±6.5`)
- detects `on_ground` through an entity environment sensor
- runs a revert script event that restores its stored block into terrain
- uses `mark_variant=0` for small debris and `mark_variant=5` for big debris

Decayed ports that entity as `decayed:falling_block` and keeps `decayed:cluster` reserved for the normal beam/body cluster framework.

## Payloads

The script builds its payload catalog from `BlockTypes.getAll()` and keeps registered Decayed block IDs containing either:

- `withered`
- `storm_flesh`

The candidate must also be constructible as an `ItemStack`, because the falling entity renders its payload through the existing equipped-block/attachable path. The catalog therefore follows blocks actually registered by the pack instead of a duplicated hardcoded list.

`refreshStormFallingBlockPayloads()` can refresh this catalog at runtime.

## Trigger table

| State | Behavior |
| --- | --- |
| Enter Play Dead (`decayed:storm_cycles=play_dead` or skin 2) | immediate 5-block burst |
| Sustained Play Dead | CWS 30% tick chance, 5 blocks per successful emission while still above the CWS-style 8-block ground threshold |
| Cross below 500 HP | immediate 5-block burst |
| Remain below 500 HP | 25% tick chance, 3 blocks per successful emission |
| Enter Devour | immediate 4-block burst when the developer switch is enabled |
| Sustained Devour | 15% tick chance, 2 blocks per successful emission, 20% big-block chance |
| Actual death | immediate 20-block burst, then a detached 140-tick emitter using CWS's 40% emission chance and 40% big-block chance |

Actual death is detected through health reaching zero plus data-driven `death`, `entityHurt`, `entityHealthChanged`, and `entityDie` fallbacks. The last valid body dimension/location is retained so the emitter does not disappear when the dragon entity becomes invalid.

## Devour developer toggle

Source-level toggle:

```ts
STORM_FALLING_BLOCK_DEV.devourEnabled=true;
```

Programmatic toggle:

```ts
setStormFallingDevourEnabled(false);
```

Script-event toggle:

```mcfunction
scriptevent decayed:storm_falling_blocks devour on
scriptevent decayed:storm_falling_blocks devour off
scriptevent decayed:storm_falling_blocks devour toggle
```

Payload refresh:

```mcfunction
scriptevent decayed:storm_falling_blocks payload refresh
```

## Landing

Every `decayed:falling_block` stores its exact block ID in `decayed:storm_falling_block_type`. When its behavior-pack `on_ground` sensor fires, `scriptevent decayed:storm_falling_block_land` causes the source script to:

1. find a replaceable cell supported by solid terrain around the landing point
2. place the stored block type
3. for `mark_variant=5`, place 2-4 additional random registered withered/flesh blocks nearby, approximating CWSBP's large-debris flesh deposit
4. remove the falling entity

The entity has a 30-second fallback despawn timer so debris cannot persist forever if it never reaches valid ground.

## Integration boundaries

- `decayed:falling_block` is explicitly excluded by tractor-beam filtering.
- It is not `decayed:cluster`, so cluster cache, pull ownership, glued groups, beam acquisition, lifecycle activation, restoration and vortex logic do not enumerate it.
- No `runtime.js` or generated `main.js` bootstrap workaround is required; the system starts through the normal `src/main.js -> src/clusters/index.ts` source chain.
