
execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand}] at @s facing entity @e[type=decayed:command_wither,c=1] positioned ^^16^3 if entity @e[type=misc:amulet_detect,r=3] run scoreboard players random @s track 1 10
