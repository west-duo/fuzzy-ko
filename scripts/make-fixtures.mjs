import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const [g, o] = process.argv.slice(2)
if (!g || !o) throw new Error('Usage: npm run fixtures -- <poe-game-data repo> <poe-loot-overlay repo>')
const root = fileURLToPath(new URL('../test/fixtures/', import.meta.url))
const rev = p => execFileSync('git', ['-C', p, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
for (const p of [g,o]) {
  if (execFileSync('git', ['-C',p,'status','--porcelain'], {encoding:'utf8'}).trim()) throw new Error('Source checkout must be clean: '+p)
}
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const O = path.join(o,'src/shared/data')
function names(game) {
  const seen = new Set(), out = []
  for (const f of ['currency','uniques','items']) {
    for (const [ko,raw] of Object.entries(read(path.join(g,game,'dict',f+'.json')))) {
      if(seen.has(ko)) continue
      seen.add(ko)
      out.push({id: game+':'+f+':'+out.length,name:ko,en:Array.isArray(raw)?raw[0]:String(raw),effects:[],src:f})
    }
  }
  return out
}
function affixes(game) {
  if(game==='poe1') return read(path.join(O,'poe1-map-affixes.json')).affixes.map((a,i)=>({id:'m1:'+i,name:a.name,en:a.en,effects:a.effects['전체']??[],src:'map'}))
  const w=read(path.join(O,'poe2-map-affixes.json')).affixes.map((a,i)=>({id:'w:'+i,name:a.name,en:a.en,effects:a.effects['상위']??Object.values(a.effects)[0]??[],src:'waystone'}))
  const t=read(path.join(O,'poe2-tablet-affixes.json')).affixes.map((a,i)=>({id:'t:'+i,name:a.name??a.effects[0]??'',en:a.en??'',effects:a.name?a.effects:a.effects.slice(1),src:'tablet'}))
  return [...w,...t]
}
function stats(game) {
  return Object.entries(read(path.join(g,game,'dict','stats.json'))).map(([ko,en],i)=>({id:'s:'+i,name:ko,en:String(en),effects:[],src:'stat'}))
}
const corpora={n1:names('poe1'),n2:names('poe2'),a1:affixes('poe1'),a2:affixes('poe2'),s1:stats('poe1'),s2:stats('poe2')}
fs.mkdirSync(root,{recursive:true})
for(const [key,rows] of Object.entries(corpora)) fs.writeFileSync(path.join(root,key+'.json'),JSON.stringify(rows)+'\n')
const manifest={sources:{'poe-game-data':{repo:'https://github.com/west-duo/poe-game-data',commit:rev(g),paths:['poe1/dict/{currency,uniques,items,stats}.json','poe2/dict/{currency,uniques,items,stats}.json']},'poe-loot-overlay':{repo:'https://github.com/west-duo/poe-loot-overlay',commit:rev(o),paths:['src/shared/data/poe1-map-affixes.json','src/shared/data/poe2-map-affixes.json','src/shared/data/poe2-tablet-affixes.json']}},counts:Object.fromEntries(Object.entries(corpora).map(([k,v])=>[k,v.length]))}
fs.writeFileSync(path.join(root,'manifest.json'),JSON.stringify(manifest,null,2)+'\n')
console.log(manifest)
