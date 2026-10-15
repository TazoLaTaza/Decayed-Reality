import { existsSync, readFileSync, writeFileSync } from "node:fs";
export const writeGeneratedText=(path:string,content:string)=>{
 if(!existsSync(path)||readFileSync(path,"utf8")!==content)writeFileSync(path,content);
};
