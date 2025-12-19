execute as @e[name=s_l] at @e[name=s_l] run summon decayed:attack_tentacle ~~15~ facing ^50^^
execute as @e[tag=splitted] at @e[tag=splitted] run summon decayed:attack_tentacle ~~15~ facing ^50^^
execute as @e[type=decayed:attack_tentacle] run scriptevent attack_tentacle:run
