import fs from 'node:fs'
import { cases, realQueries } from '../test/cases.mjs'
import { createIndex } from '../research/u.mjs'
const read = c => JSON.parse(fs.readFileSync(new URL('../test/fixtures/'+c+'.json',import.meta.url),'utf8'))
const engines = Object.fromEntries(['n1','n2','a1','a2'].map(c=>[c,createIndex(read(c),{fields:i=>[i.name,i.en,...i.effects],primary:2})]))
const snap = (c,q) => {const hits=engines[c].search(q);return {c,q,count:hits.length,top:hits.slice(0,5).map(r=>({id:r.item.id,name:r.item.name,score:r.score,typo:r.typo,alt:r.alt}))}}
const output={golden:cases.map(({c,q})=>snap(c,q)),real:Object.entries(realQueries).flatMap(([c,qs])=>qs.map(q=>snap(c,q)))}
fs.writeFileSync(new URL('../test/fixtures/u-snapshot.json',import.meta.url),JSON.stringify(output,null,2)+'\n')
