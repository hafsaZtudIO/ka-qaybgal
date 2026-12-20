import { readdirSync,readFileSync,mkdirSync,writeFileSync,copyFileSync,cpSync } from 'node:fs'
import { join,relative } from 'node:path'
const assets={}
function walk(dir) {
  for(const entry of readdirSync(dir,{withFileTypes:true})) {
    const file=join(dir,entry.name)
    if(entry.isDirectory()) walk(file)
    else {
      const key='/'+relative('dist',file).replaceAll('\\','/')
      const extension=file.split('.').pop()
      const type={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',png:'image/png',ico:'image/x-icon'}[extension]||'application/octet-stream'
      assets[key]={type,data:readFileSync(file).toString('base64')}
    }
  }
}
walk('dist')
mkdirSync('.sites-build',{recursive:true})
writeFileSync('.sites-build/assets.mjs','export default '+JSON.stringify(assets)+';\n')
mkdirSync('dist/.openai',{recursive:true})
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json')
cpSync('drizzle','dist/.openai/drizzle',{recursive:true})
console.log('Embedded '+Object.keys(assets).length+' frontend assets for the Worker.')
