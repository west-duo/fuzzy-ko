import test from 'node:test'
import assert from 'node:assert/strict'
import {createFuzzyIndex,highlight,normalize,parseQuery} from '../dist/index.js'
const rows=[
 {id:1,name:'푸른 수정',en:'Blue Crystal',effects:['밝기 25% 증가']},
 {id:2,name:'붉은 수정',en:'Red Crystal',effects:['밝기 2.5% 증가']},
 {id:3,name:'은빛 나침반',en:'Silver Compass',effects:['무게 -5% 감소']},
 {id:4,name:'얼룩 종이',en:"Maker's Paper",effects:['무게 5% 증가']},
 {id:5,name:'나리, 북쪽 여행자',en:'Nari, Northern Traveler',effects:['길 안내']}
]
const ix=createFuzzyIndex(rows,{fields:r=>[r.name,r.en,...r.effects],primary:2})
const ids=q=>ix.search(q).map(x=>x.item.id)
test('Korean initials, spacing and mixed fields',()=>{
 assert.equal(ids('ㅍㄹ ㅅㅈ')[0],1)
 assert.equal(ids('푸른수정')[0],1)
 assert.equal(ids('푸른 brightness').length,0)
 assert.equal(ids('푸른 밝기')[0],1)
})
test('English and Korean typo recovery, punctuation',()=>{
 assert.equal(ids('blue crystl')[0],1)
 assert.equal(ids('푸룬 수정')[0],1)
 assert.equal(ids('makers paper')[0],4)
})
test('exact numeric values and sign',()=>{
 assert.deepEqual(ids('2.5%'),[2]); assert.deepEqual(ids('25%'),[1])
 assert.deepEqual(ids('-5%'),[3]); assert.deepEqual(ids('5%'),[4])
})
test('normalization and OR interleave',()=>{
 assert.equal(normalize('ＰＵＲＥ　Text'),'pure text')
 assert.equal(normalize('ㅍㄹ'),'ㅍㄹ')
 assert.equal(normalize('ΟΣ'),'ος')
 assert.equal(normalize('𐐀'),'𐐨')
 assert.deepEqual(parseQuery('~blue ｜ red， silver'),[['blue'],['red'],['silver']])
 assert.deepEqual(ids('blue|red').slice(0,2),[1,2])
 assert.deepEqual(ids('blue｜red'),ids('blue|red'))
 assert.deepEqual(ids(' | '),[])
})
test('full comma name pin and boost',()=>{
 const first=ix.search('Nari, Northern Traveler')[0]
 assert.equal(first.item.id,5);assert.equal(first.alt,-1);assert.equal(first.score,Infinity)
 const p=createFuzzyIndex([{n:'a,b',boost:0},{n:'a,b',boost:10}],{fields:r=>[r.n],boost:r=>r.boost})
 assert.equal(p.search('a,b')[0].item.boost,10)
})
test('highlight preserves raw punctuation and contextual casing',()=>{
 assert.deepEqual(highlight("Maker's Paper",'makers'),[{text:"Maker's",match:true},{text:' Paper',match:false}])
 assert.deepEqual(highlight('𐐀','𐐨'),[{text:'𐐀',match:true}])
 assert.deepEqual(highlight('Weight -2.5%','-2.5%'),[{text:'Weight ',match:false},{text:'-2.5%',match:true}])
})
test('count, limit and update',()=>{
 assert.equal(ix.count('수정|수정'),2)
 assert.equal(ix.count('crystlx'),0)
 assert.equal(ix.search('수정',{limit:1}).length,1)
 const p=createFuzzyIndex(rows,{fields:r=>[r.name]})
 p.update([rows[0]])
 assert.equal(p.count('수정'),1)
 p.update([])
 assert.deepEqual(p.search('수정'),[])
})
