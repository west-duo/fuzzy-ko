import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createFuzzyIndex,highlight,normalize,parseQuery} from '../dist/index.js'
import {createIndex} from '../research/u.mjs'
import {cases,realQueries} from './cases.mjs'
const read=c=>JSON.parse(fs.readFileSync(new URL('./fixtures/'+c+'.json',import.meta.url),'utf8'))
const fields=i=>[i.name,i.en,...i.effects]
const corpora=Object.fromEntries(['n1','n2','a1','a2'].map(c=>[c,read(c)]))
const current=Object.fromEntries(Object.entries(corpora).map(([c,items])=>[c,createFuzzyIndex(items,{fields,primary:2})]))
const original=Object.fromEntries(Object.entries(corpora).map(([c,items])=>[c,createIndex(items,{fields,primary:2})]))
const snap=(c,q)=>{const hits=current[c].search(q);return {c,q,count:hits.length,top:hits.slice(0,5).map(r=>({id:r.item.id,name:r.item.name,score:r.score,typo:r.typo,alt:r.alt}))}}
const comparable=h=>[h.item.id,h.score,h.typo,h.alt]
// Single deliberate delta: comma-containing exact name is pinned (U had normal score).
const expected=(c,q,h)=>c==='n1'&&q==='붓, 물감과 팔레트'&&h.item.name===q? [h.item.id,Infinity,false,-1]:comparable(h)
for (const [i,cs] of cases.entries()) test('golden '+(i+1)+' '+cs.c+' '+cs.q,()=>{
  for(const w of [...cs.want,...(cs.not??[])]) assert.ok(corpora[cs.c].some(it=>it.name===w),'fixture misses '+w)
  const hits=current[cs.c].search(cs.q),names=hits.map(h=>h.item.name)
  for(const w of cs.want) assert.ok(names.indexOf(w)>=0&&names.indexOf(w)<cs.k,w+' not in top '+cs.k)
  for(const w of cs.not??[]) assert.ok(!names.includes(w),'unexpected '+w)
  if(cs.maxCount!==undefined) assert.ok(names.length<=cs.maxCount)
  assert.deepEqual(hits.map(comparable),original[cs.c].search(cs.q).map(h=>expected(cs.c,cs.q,h)))
})
test('37 actual queries preserve entire U ranking and committed top-five snapshots',()=>{
  const stored=read('u-snapshot')
  assert.equal(cases.length,78)
  assert.equal(Object.values(realQueries).flat().length,37)
  const expectedGolden=stored.golden.map(r=>r.c==='n1'&&r.q==='붓, 물감과 팔레트'?{...r,top:r.top.map(h=>h.name===r.q?{...h,score:Infinity,typo:false,alt:-1}:h)}:r)
  assert.deepEqual(cases.map(({c,q})=>snap(c,q)),expectedGolden)
  assert.deepEqual(Object.entries(realQueries).flatMap(([c,qs])=>qs.map(q=>snap(c,q))),stored.real)
  for(const [c,qs] of Object.entries(realQueries)) for(const q of qs)
    assert.deepEqual(current[c].search(q).map(comparable),original[c].search(q).map(comparable),q)
})
test('normalization and query syntax',()=>{
  assert.equal(normalize('Ｃｈａｏｓ　 Orb'),'chaos orb')
  assert.equal(normalize('ㅋㅇㅅ'),'ㅋㅇㅅ')
  assert.equal(normalize("Rogue's"),'rogues')
  assert.deepEqual(parseQuery('~chaos | divine, orb'),[['chaos'],['divine'],['orb']])
  assert.deepEqual(parseQuery(' | '),[])
})
test('highlight preserves source NFC and stripped punctuation',()=>{
  const p=highlight("Rogue's Mark",'rogues')
  assert.deepEqual(p,[{text:"Rogue's",match:true},{text:' Mark',match:false}])
  const s='카오스 오브'
  assert.equal(highlight(s,'ㅋㅇㅅ').map(p=>p.text).join(''),s.normalize('NFC'))
  assert.deepEqual(highlight('hello','zzzz'),[{text:'hello',match:false}])
})
test('comma-containing full name pinned, literal separator modes',()=>{
  const index=current.n1,h=index.search('Jack, the Axe')[0]
  assert.equal(h.item.name,'도끼마 잭')
  assert.equal(h.alt,-1)
  assert.equal(h.score,Infinity)
  assert.equal(h.typo,false)
  assert.ok(index.count('Jack, the Axe')>=1)
  const items=[{name:'Jack, the Axe',en:'',effects:[],id:'x'},{name:'Jack',en:'',effects:[],id:'y'}]
  const literal=createFuzzyIndex(items,{fields,primary:1,separators:null})
  assert.equal(literal.search('Jack, the Axe')[0].item.id,'x')
  assert.notEqual(literal.search('Jack, the Axe')[0].alt,-1)
})
test('boost resolves equal score, count deduplicates and excludes typos, update replaces items',()=>{
  const a={name:'chaos',id:'a',en:'',effects:[],boost:0},b={...a,id:'b',boost:10}
  const idx=createFuzzyIndex([a,b],{fields,boost:i=>i.boost})
  assert.deepEqual(idx.search('chaos|chaos').map(h=>h.item.id),['b','a'])
  assert.equal(idx.count('chaos|chaos'),2)
  assert.equal(idx.count('chaosx'),0)
  assert.ok(idx.search('chaosx').every(h=>h.typo))
  assert.equal(idx.search('chaos',{limit:1}).length,1)
  idx.update([a])
  assert.equal(idx.count('chaos'),1)
  idx.update([])
  assert.deepEqual(idx.search('chaos'),[])
})
test('performance smoke 14824 stats: broadly bounded p95',()=>{
  const rows=read('s2')
  assert.equal(rows.length,14824)
  const ix=createFuzzyIndex(rows,{fields,primary:2})
  const queries=['카오스','chaos orv','치명타 확률|치명타 피해','공격 속도','생명력 회복','최대 생명력']
  for(const q of queries) ix.search(q)
  const times=[]
  for(let i=0;i<3;i++) for(const q of queries){const t=performance.now();ix.search(q);times.push(performance.now()-t)}
  times.sort((a,b)=>a-b)
  assert.ok(times[Math.ceil(times.length*.95)-1]<500,'p95 '+times[Math.ceil(times.length*.95)-1]+'ms')
})

test('review regression: numbers preserve decimal, negative sign and range endpoints',()=>{
 const items=['2.5%','25%','-5%','5%','10-20%']
 const ix=createFuzzyIndex(items,{fields:x=>[x]})
 for(const q of ['2.5%','25%','-5%','5%']) assert.deepEqual(ix.search(q).map(h=>h.item),[q])
 assert.deepEqual(ix.search('20%').map(h=>h.item),['10-20%'])
 assert.equal(ix.count('2.5%'),1)
 assert.deepEqual(highlight('Damage -2.5%','-2.5%'),[{text:'Damage ',match:false},{text:'-2.5%',match:true}])
})
test('review regression: fullwidth OR and pinned boost',()=>{
 const items=[{name:'alpha,beta',boost:0},{name:'alpha,beta',boost:9},{name:'alpha',boost:0},{name:'beta',boost:0}]
 const ix=createFuzzyIndex(items,{fields:i=>[i.name],boost:i=>i.boost})
 assert.deepEqual(ix.search('alpha，beta'),ix.search('alpha,beta'))
 assert.deepEqual(ix.search('alpha｜beta'),ix.search('alpha|beta'))
 assert.equal(ix.search('alpha,beta')[0].item.boost,9)
 assert.equal(ix.search('alpha,beta')[0].alt,-1)
})
test('review regression: contextual and astral Unicode case normalization and emphasis',()=>{
 assert.equal(normalize('ΟΣ'),'ος')
 assert.equal(normalize('𐐀'),'𐐨')
 assert.deepEqual(highlight('𐐀','𐐨'),[{text:'𐐀',match:true}])
 assert.deepEqual(highlight('İ','i'),[{text:'İ',match:true}])
})
