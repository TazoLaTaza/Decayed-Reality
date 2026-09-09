camerashake add @a[r=256] 0.2 5 positional
camera @a[r=256,tag=!noScreenFlash] fade time 1 10 5 color 255 255 255
particle minecraft:huge_explosion_emitter ~~~
playsound block.fbomb.explode @a[r=256]
playsound block.fbomb.explode.distant @a[rm=256,r=1024]
execute unless entity @e[family=wither_storm_body] run structure load formidi_explosion ~-47 ~-32 ~-47
stopsound @a block.fbomb.fuse
execute if entity @e[tag=formidiable,r=128] run function explode