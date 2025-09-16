#Close
execute as @e[type=ender_dragon,family=wither_storm] at @s run playsound mob.wither_storm.close_ambience @a[r=100,scores={ambience=1}]
execute as @e[type=ender_dragon,family=wither_storm] at @s run stopsound @a[rm=100] mob.wither_storm.close_ambience
execute as @e[type=ender_dragon,family=wither_storm] at @s run scoreboard players set @a[r=100,scores={music=}] 1000
#Closing
execute as @e[type=ender_dragon,family=wither_storm] at @s run playsound mob.wither_storm.closing_ambience @a[rm=101,r=300,scores={ambience=1}]
execute as @e[type=ender_dragon,family=wither_storm] at @s run stopsound @a[rm=301] mob.wither_storm.closing_ambience
execute as @e[type=ender_dragon,family=wither_storm] at @s run stopsound @a[r=100] mob.wither_storm.closing_ambience
#Near
execute as @e[type=ender_dragon,family=wither_storm] at @s run playsound mob.wither_storm.near_ambience @a[rm=301,r=500,scores={ambience=1}]
execute as @e[type=ender_dragon,family=wither_storm] at @s run stopsound @a[rm=501] mob.wither_storm.near_ambience
execute as @e[type=ender_dragon,family=wither_storm] at @s run stopsound @a[r=300] mob.wither_storm.near_ambience
#Far
execute as @e[type=ender_dragon,family=wither_storm] at @s run playsound mob.wither_storm.near_ambience @a[rm=501,r=700,scores={ambience=1}]
execute as @e[type=ender_dragon,family=wither_storm] at @s run stopsound @a[rm=701] mob.wither_storm.near_ambience
execute as @e[type=ender_dragon,family=wither_storm] at @s run stopsound @a[r=500] mob.wither_storm.near_ambience

#Cooldown
scoreboard players add @a[scores={music=1..}] music 1
