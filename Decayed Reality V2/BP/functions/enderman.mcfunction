execute as @e[type=enderman,tag=!hate] at @e[type=ender_dragon,r=100] run scriptevent enderman:tp
execute as @e[type=enderman,tag=!hate] at @e[type=ender_dragon,r=100] run playsound mob.wither.hurt @a
execute as @e[type=enderman,tag=!hate] at @e[type=ender_dragon,r=100] run damage @s 9
execute as @e[type=enderman,tag=!hate] at @e[type=ender_dragon,r=100] run playsound sfx.wither.shield @a 
execute as @e[type=enderman,tag=!hate] at @e[type=ender_dragon,r=100] run damage @e[type=ender_dragon,tag=splitted] 4 entity_attack entity @p
execute as @e[type=enderman,tag=!hate] at @e[type=ender_dragon,r=100] run damage @e[type=ender_dragon,tag=s_l] 4 entity_attack entity @p
execute as @e[type=enderman,tag=!hate] at @e[type=ender_dragon,r=100] run damage @e[type=ender_dragon,tag=s_r] 4 entity_attack entity @p
execute as @e[type=enderman,tag=!hate] at @e[type=ender_dragon,r=100] run damage @e[type=ender_dragon,tag=devour] 4 entity_attack entity @p
execute as @e[type=enderman,tag=!hate] at @e[type=ender_dragon,r=100] run summon decayed:blockspread 
execute as @e[type=enderman,tag=!hate] at @e[type=ender_dragon,r=100] run tag @s add hate
