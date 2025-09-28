#Persom, if you are seeing this use this file as start for amulet feature, it dosent work for some reasons

scoreboard objectives add track dummy
execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand}] at @s if entity @e[type=decayed:command_wither] positioned ~~16~ unless entity @e[type=misc:amulet_track,r=5] run summon misc:amulet_track
execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand}] at @s if entity @e[type=decayed:command_wither] positioned ~~16~ facing entity @e[type=decayed:command_wither,c=1] run tp @e[type=misc:amulet_track,r=5] ^^^3
execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand}] at @s unless entity @e[type=decayed:command_wither] positioned ~~16~ if entity @e[type=misc:amulet_track,r=5] run event @e[type=misc:amulet_track,r=5] despawn

execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand}] at @s if entity @e[family=wither_storm,type=ender_dragon] positioned ~~16~ unless entity @e[type=misc:amulet_track,r=5] run summon misc:amulet_track
execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand}] at @s if entity @e[family=wither_storm,type=ender_dragon] positioned ~~16~ facing entity @e[type=decayed:command_wither,c=1] run tp @e[type=misc:amulet_track,r=5] ^^^3
execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand}] at @s unless entity @e[family=wither_storm,type=ender_dragon] positioned ~~16~ if entity @e[type=misc:amulet_track,r=5] run event @e[type=misc:amulet_track,r=5] despawn

execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand}] positioned ~~16~ positioned ^^^3 if entity @e[type=misc:amulet_track,r=4,rm=3] run scoreboard players random @s track 1 10
execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand}] positioned ~~16~ positioned ^^^3 if entity @e[type=misc:amulet_track,r=3,rm=2] run scoreboard players random @s track 1 5
execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand}] positioned ~~16~ positioned ^^^3 if entity @e[type=misc:amulet_track,r=2] run scoreboard players random @s track 1 2

execute as @a[hasitem={item=decayed:amulet,location=slot.weapon.mainhand},scores={track=1}] at @s run particle decayed:blue_glow ^-0.7^1.3^0.5
execute as @a at @s unless entity @s[hasitem={item=decayed:amulet,location=slot.weapon.mainhand},scores={track=1}] run  scoreboard players set @s track 0
