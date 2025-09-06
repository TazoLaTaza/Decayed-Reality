kill @e[type=item]
kill @e[type=decayed:storm_head]
tag @e[type=decayed:wither_storm] add lagged
tellraw @a {"rawtext":[{"text":"§a<!>§r The lag has been fixed!"}]}
execute at @e[type=decayed:wither_storm] run summon decayed:wither_storm
tp @e[type=decayed:wither_storm,tag=lagged] 9999999 999 9999999
effect @e[type=decayed:wither_storm,tag=lagged] invisibility 9999 255 true
kill @e[type=decayed:wither_storm,tag=lagged]
