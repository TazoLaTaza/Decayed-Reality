structure load WS_DeadBody_GetUp ~-24 ~ ~-24
playsound mob.wither_storm.rise @a[r=256]
playsound mob.wither_storm.reactivate @a
execute as @a[r=256] at @s run music play music.wither_storm.theme.revive 0.6 1 play_once
event entity @s on:death
event entity @e[family=wither_storm_segment_dead] on:death
tellraw @a {"rawtext":[{"text":"You have made an Advancement! §a[The Weakened Arise Stronger]"}]}
tag @e[family=wither_storm_body] add phase6
tag @e[family=wither_storm_body] remove phase4
tag @e[family=wither_storm_body] remove phase5.5
event entity @e[type=witherstormmod:command_block] on:death