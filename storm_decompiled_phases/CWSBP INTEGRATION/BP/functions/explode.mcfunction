tellraw @a {"rawtext":[{"text":"You have made an Advancement! §a[The Strong Grow Weak]"}]}
playsound mob.wither_storm.split @a
playsound ambient.wither_storm.tremble @s[r=256]
music stop 5
fog @a remove stormfog
event entity @e[family=ray] despawn
event entity @e[family=block] on:death
event entity @e[family=dark_sky] despawn
event entity @e[type=minecraft:ender_dragon,family=wither_storm_head] despawn
tag @e remove absorbed1
tag @e remove absorbed2
tag @e remove absorbed3
tag @e remove absorbed4
tag @e remove absorbed5
tag @e remove absorbed6
tag @e remove absorbed7
tag @e remove absorbed8
tag @e remove absorbed9
stopsound @a mob.wither_storm.tractor_beam
stopsound @a mob.wither_storm.tractor_beam2
stopsound @a mob.wither_storm.tractor_beam3
event entity @e[tag=formidiable,r=256] playing_dead