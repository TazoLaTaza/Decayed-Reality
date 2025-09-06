execute as @e[family=wither_storm_body,tag=head_break1,tag=!head_break2] unless entity @s[tag=head_break3] at @s run playanimation @s animation.headbreak1
execute as @e[family=wither_storm_body,tag=head_break2,tag=!break1] unless entity @s[tag=head_break3] at @s run playanimation @s animation.headbreak2
execute as @e[family=wither_storm_body,tag=head_break3,tag=!break1] unless entity @s[tag=head_break2] at @s run playanimation @s animation.headbreak3
execute as @e[family=wither_storm_body,tag=head_break3,tag=head_break2] at @s run playanimation @s animation.headbreak4
execute as @e[family=wither_storm_body,tag=head_break1,tag=head_break3] at @s run playanimation @s animation.headbreak5
execute as @e[family=wither_storm_body,tag=head_break1,tag=head_break2] at @s run playanimation @s animation.headbreak6
execute as @e[family=wither_storm_body,tag=head_break1,tag=head_break2,tag=head_break3] at @s run playanimation @s animation.headbreak7