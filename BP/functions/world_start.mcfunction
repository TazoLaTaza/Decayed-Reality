playsound block.bell.hit @a
tellraw @a {"rawtext":[{"text":"§6Ticking area removing started..."}]}
tickingarea remove_all
playsound block.bell.hit @a
tellraw @a {"rawtext":[{"text":"§6New ticking area placing started..."}]}
tickingarea add circle 100124 269 2 4
tickingarea add circle 100123 287 -194 4
tickingarea add circle 100173 294 -206 4
tickingarea add circle 100075 251 -111 4
tickingarea add circle 100146 270 -111 4
tickingarea add circle 100216 263 -170 4
tickingarea add circle 100102 291 -171 4
tickingarea add circle 100052 290 -199 4
playsound block.bell.hit @a
tellraw @a {"rawtext":[{"text":"§aTicking area placed with success! §6Starting to place structures..."}]}
execute if block 100052 290 -199 air run structure load mystructure:city_11 100014 200 -256
execute if block 100123 287 -194 air run structure load mystructure:city_12 100078 200 -256
execute if block 100173 294 -206 air run structure load mystructure:city_13 100142 200 -256
execute if block 100208 258 -203 air run structure load mystructure:city14  100206 200 -256
execute if block 100050 272 -159 air run structure load mystructure:city_21 100014 200 -192
execute if block 100102 291 -171 air run structure load mystructure:city_22 100078 200 -192
execute if block 100147 289 -171 air run structure load mystructure:city_23 100142 200 -192
execute if block 100216 263 -170 air run structure load mystructure:city_24 100206 200 -192
execute if block 100075 251 -111 air run structure load mystructure:city_31 100014 200 -128
execute if block 100102 252 -113 air run structure load mystructure:city_32 100078 200 -128
execute if block 100146 270 -111 air run structure load mystructure:city_33 100142 200 -128
execute if block 100124 269 2 air run structure load mystructure:city_floating_island 100118 200 -5
playsound block.bell.hit @a
tellraw @a {"rawtext":[{"text":"§aStrucutres placed with success! §6Removing strucutre blocks..."}]}
execute if block 100141 260 -129 structure_block run setblock 100141 260 -129 air
execute if block 100077 260 -129 structure_block run setblock 100077 260 -129 air
execute if block 100077 260 -193 structure_block run setblock 100077 260 -193 air
execute if block 100205 260 -193 structure_block run setblock 100205 260 -193 air
playsound block.bell.hit @a
tellraw @a {"rawtext":[{"text":"§aRemoved strucutre blocks!"}]}
