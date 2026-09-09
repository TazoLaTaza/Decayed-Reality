tickingarea add ~-39 ~-17 ~-39 ~39 ~17 ~39 WS_DeadBody true
execute as @a[r=256] at @s run music play music.wither_storm.theme.revive 0.6 1 play_once
tellraw @a[r=256] {"rawtext":[{"text":"You have made an Advancement! §a[The Weakened Arise Stronger]"}]}
tag @e[family=wither_storm_body] add phase6
tag @e[family=wither_storm_body] remove phase4
tag @e[family=wither_storm_body] remove phase5.5
event entity @e[type=witherstormmod:command_block] on:death
execute if entity @e[type=witherstormmod:block_cluster,r=5] run structure load WS_DeadBody_GetUp ~-39 ~-17 ~-39
execute if entity @e[type=witherstormmod:block_cluster,r=5] run structure load WS_DeadBody_GetUp ~-39 ~-18 ~-39
particle witherstormmod:catastrophic_explosion_emitter ~ ~ ~
particle witherstormmod:catastrophic_explosion_emitter ~12 ~ ~
particle witherstormmod:catastrophic_explosion_emitter ~ ~ ~12
particle witherstormmod:catastrophic_explosion_emitter ~-12 ~ ~
particle witherstormmod:catastrophic_explosion_emitter ~ ~ ~-12
playsound random.explode @p ~ ~ ~ 1 0.8
tickingarea remove WS_DeadBody