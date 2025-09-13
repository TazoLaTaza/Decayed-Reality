execute as @e[type=decayed:cluster,hasitem={item=oak_planks,location=slot.weapon.mainhand},tag=!beam] at @s unless entity @e[type=misc:target] run summon misc:target

execute as @e[type=decayed:cluster,hasitem={item=cobblestone,location=slot.weapon.mainhand},tag=!beam] at @s unless entity @e[type=misc:target] run summon misc:target

execute as @e[type=decayed:cluster,hasitem={item=oak_stairs,location=slot.weapon.mainhand},tag=!beam] at @s unless entity @e[type=misc:target] run summon misc:target

execute as @e[type=decayed:cluster,hasitem={item=crafting_table,location=slot.weapon.mainhand},tag=!beam] at @s unless entity @e[type=misc:target] run summon misc:target

execute as @e[type=decayed:cluster,hasitem={item=dark_oak_planks,location=slot.weapon.mainhand},tag=!beam] at @s unless entity @e[type=misc:target] run summon misc:target

execute as @e[type=decayed:cluster,hasitem={item=spruce_planks,location=slot.weapon.mainhand},tag=!beam] at @s unless entity @e[type=misc:target] run summon misc:target

execute as @e[type=decayed:cluster,hasitem={item=acacia_planks,location=slot.weapon.mainhand},tag=!beam] at @s unless entity @e[type=misc:target] run summon misc:target

execute as @e[type=misc:target] at @s run tp ~~~

scoreboard objectives add build dummy
scoreboard players random @e[type=misc:target] build 1 10
scoreboard players set @e[type=misc:target,tag=stop] build 0
execute as @e[type=misc:target] at @s run event entity @e[type=decayed:storm_head,c=1] distracted
execute as @e[type=decayed:storm_head,tag=distracted] at @s unless entity @e[type=misc:target] run event entity @s not_distracted


execute as @e[type=misc:target,scores={build=1}] at @s run summon decayed:cluster ~~~1 ~~ decayed:beam
execute as @e[type=misc:target,scores={build=2}] at @s run summon decayed:cluster ~1~~1 ~~ decayed:beam
execute as @e[type=misc:target,scores={build=3}] at @s run summon decayed:cluster ~~~2 ~~ decayed:beam
execute as @e[type=misc:target,scores={build=4}] at @s run summon decayed:cluster ~-1~1~1 ~~ decayed:beam
execute as @e[type=misc:target,scores={build=5}] at @s run summon decayed:cluster ~1~1~-1 ~~ decayed:beam
execute as @e[type=misc:target,scores={build=6}] at @s run summon decayed:cluster ~2~2~1 ~~ decayed:beam
execute as @e[type=misc:target,scores={build=7}] at @s run summon decayed:cluster ~-2~2~2 ~~ decayed:beam
execute as @e[type=misc:target,scores={build=8}] at @s run summon decayed:cluster ~-2~1~-1 ~~ decayed:beam
execute as @e[type=misc:target,scores={build=9}] at @s run summon decayed:cluster ~~~ ~~ decayed:beam_spread
execute as @e[type=misc:target,scores={build=10}] at @s run summon decayed:cluster ~~~ ~~ decayed:beam_spread
execute as @e[type=misc:target,scores={build=10}] at @s run summon decayed:cluster ~~~ ~~ decayed:beam_spread
