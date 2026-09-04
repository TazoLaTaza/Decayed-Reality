import { readdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const output=resolve("Decayed_Reality_BP/scripts");
const clean=async directory=>{
  for(const entry of await readdir(directory,{withFileTypes:true})){
    const path=resolve(directory,entry.name);
    if(entry.isDirectory()){await clean(path);continue}
    if(entry.isFile()&&entry.name.endsWith(".js"))await rm(path);
  }
};
await clean(output);
