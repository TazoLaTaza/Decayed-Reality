playsound mob.wither_storm.death @a[r=512]
event entity @e[family=block] toggle_gravity
event entity @e[family=ray] despawn
tag @s remove symbiont
tag @a remove follow
tag @s remove distract
event entity @e[family=dark_sky,c=1] despawn
event entity @a remove_beam
event entity @a sickness_remove_storm
stopsound @a wither_storm.loop
stopsound @a wither_storm.close.loop
stopsound @a wither_storm.distant.loop
stopsound @a wither_storm.far.loop
tag @e remove absorbed
stopsound @a mob.wither_storm.tractor_beam
stopsound @a mob.wither_storm.tractor_beam2
stopsound @a mob.wither_storm.tractor_beam3
tag @s add death
execute as @a run scriptevent witherstormmod:beam on_exit