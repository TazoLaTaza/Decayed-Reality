execute as @a[r=50] run playsound mob.wither.hurt @s
particle decayed:enderman_halo
execute as @a[r=50] run playsound mob.wither_storm.shield @s 
execute as @a[r=50] run playsound mob.enderman.idle @s
damage @e[type=ender_dragon,c=1] 10 entity_attack entity @p