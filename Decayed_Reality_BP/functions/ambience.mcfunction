#Close
execute as @e[type=ender_dragon,family=wither_storm] at @s run playsound mob.wither_storm.close_ambience @a[r=100]
execute as @e[type=ender_dragon,family=wither_storm] at @s run stopsound @a[rm=100] mob.wither_storm.close_ambience
#Closing
