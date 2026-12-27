'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
let count=0;
function check(dir,esm=false) {
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const name=path.join(dir,entry.name);
    if(entry.isDirectory())check(name,esm);
    else if(entry.name.endsWith('.js')){
      const result=spawnSync(process.execPath,esm?['--input-type=module','--check']:['--check',name],{input:esm?fs.readFileSync(name):undefined,encoding:'utf8'});
      if(result.status!==0){console.error(name+'\n'+result.stderr);process.exit(1);}count++;
    }
  }
}
check(path.join(__dirname,'../src'));check(path.join(__dirname,'unit'));check(path.join(__dirname,'api'));check(path.join(__dirname,'integration'));check(path.join(__dirname,'agent'));
check(path.join(__dirname,'../../client/js'),true);
console.log(`Syntax checks passed for ${count} JavaScript files.`);
