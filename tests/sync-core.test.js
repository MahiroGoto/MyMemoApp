const test=require('node:test'),assert=require('node:assert/strict');
const {isDirty,pullAction,pushAction,sameContent,resolveConflict,tombstone}=require('../src/sync-core.js');

test('no sync record -> dirty',()=>assert.equal(isDirty({updated:1},undefined),true));
test('changed since last send -> dirty',()=>assert.equal(isDirty({updated:5},{sentUpdated:4}),true));
test('unchanged since last send -> clean',()=>assert.equal(isDirty({updated:4},{sentUpdated:4}),false));

test('same revision -> skip',()=>assert.equal(pullAction({updated:9},{rev:'3',sentUpdated:1},{version:'3',deleted:false}),'skip'));
test('new remote memo -> apply',()=>assert.equal(pullAction(undefined,undefined,{version:'1',deleted:false}),'apply'));
test('remote tombstone for unknown memo -> record-tombstone',()=>assert.equal(pullAction(undefined,undefined,{version:'2',deleted:true}),'record-tombstone'));
test('clean local + newer remote -> apply',()=>assert.equal(pullAction({updated:4},{rev:'3',sentUpdated:4},{version:'4',deleted:false}),'apply'));
test('clean local + remote tombstone -> delete',()=>assert.equal(pullAction({updated:4},{rev:'3',sentUpdated:4},{version:'4',deleted:true}),'delete'));
test('dirty local + newer remote -> conflict',()=>assert.equal(pullAction({updated:5},{rev:'3',sentUpdated:4},{version:'4',deleted:false}),'conflict'));
test('dirty local + remote tombstone -> reupload',()=>assert.equal(pullAction({updated:5},{rev:'3',sentUpdated:4},{version:'4',deleted:true}),'reupload'));

test('clean memo is not pushed',()=>assert.equal(pushAction({updated:4},{rev:'3',sentUpdated:4},'3'),'skip'));
test('new memo with no remote file -> upload',()=>assert.equal(pushAction({updated:4},undefined,null),'upload'));
test('dirty memo, remote unchanged -> upload',()=>assert.equal(pushAction({updated:5},{rev:'3',sentUpdated:4},'3'),'upload'));
test('dirty memo, remote changed -> conflict',()=>assert.equal(pushAction({updated:5},{rev:'3',sentUpdated:4},'4'),'conflict'));
test('dirty memo, remote exists but never synced here -> conflict',()=>assert.equal(pushAction({updated:5},undefined,'2'),'conflict'));

test('sameContent ignores the updated stamp',()=>assert.equal(sameContent({id:'a',t:1,updated:1},{t:1,id:'a',updated:2}),true));
test('sameContent sees a real difference',()=>assert.equal(sameContent({id:'a',t:1},{id:'a',t:2}),false));

test('identical memos never make a conflict copy',()=>{
  const a={id:'m1',title:'A',updated:1,layers:[]},b={...a,updated:9};
  assert.deepEqual(resolveConflict(a,b,'m2',100),{keep:b,copy:null})});
test('older side becomes the conflict copy',()=>{
  const r=resolveConflict({id:'m1',title:'',updated:9,layers:[1]},{id:'m1',title:'',updated:5,layers:[2]},'m2',100);
  assert.equal(r.keep.updated,9);assert.deepEqual(r.keep.layers,[1]);
  assert.equal(r.copy.id,'m2');assert.equal(r.copy.title,'Untitled (conflict copy)');assert.equal(r.copy.updated,100);assert.deepEqual(r.copy.layers,[2])});
test('newer remote keeps the id, local becomes the copy',()=>{
  const r=resolveConflict({id:'m1',title:'Plan',updated:3,layers:[1]},{id:'m1',title:'Plan',updated:7,layers:[2]},'m2',100);
  assert.equal(r.keep.id,'m1');assert.deepEqual(r.keep.layers,[2]);assert.equal(r.copy.title,'Plan (conflict copy)');assert.deepEqual(r.copy.layers,[1])});
test('conflict copy does not change the inputs',()=>{
  const l={id:'m1',title:'X',updated:3,layers:[1]};resolveConflict(l,{id:'m1',title:'X',updated:7,layers:[2]},'m2',100);
  assert.equal(l.id,'m1');assert.equal(l.title,'X')});

test('tombstone shape',()=>assert.deepEqual(tombstone('m1',42),{id:'m1',deleted:true,updated:42}));

test('an untitled conflict copy is named after its first line',()=>{
  const r=resolveConflict({id:'m1',title:'',plain:'new text',updated:9,layers:[1]},{id:'m1',title:'',plain:'Shopping list\nmilk',updated:5,layers:[2]},'m2',100);
  assert.equal(r.copy.title,'Shopping list (conflict copy)')});

test('sameContent ignores the sync flag',()=>{
  assert.equal(sameContent({id:'m',title:'a',sync:true},{id:'m',title:'a'}),true)});
