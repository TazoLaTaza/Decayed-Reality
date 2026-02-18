execute as @p at @a[r=150] run playsound mob.wither_storm.enderman_damage @s ~ ~ ~ 0.3
execute as @p at @a[r=150] run playsound mob.wither_storm.enderman_idle @s ~ ~ ~ 0.9
damage @e[type=ender_dragon,family=!wither_storm_head,c=1] 6 entity_attack entity @p