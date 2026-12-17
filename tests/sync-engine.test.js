const test=require('node:test'),assert=require('node:assert/strict');
const SyncCore=require('../src/sync-core.js'),SyncEngine=require('../src/sync-engine.js');
const {SyncError}=require('../src/sync-drive.js');
let clock=1000;const tick=()=>++clock;

// one Google Drive shared by the pretend devices
function fakeDrive(){
  const files=new Map();let n=0;
  const d={files,fail:null,onDownload:null,
    signedIn:()=>true,
    async ensureFolder(){if(d.fail)throw d.fail;return 'F'},
    async list(folder,since){if(d.fail)throw d.fail;
      return [...files.entries()].filter(([,f])=>!since||f.modifiedTime>since).map(([id,f])=>({fileId:id,memoId:f.memoId,version:f.version,modifiedTime:f.modifiedTime,deleted:f.deleted}))},
    async version(id){if(d.fail)throw d.fail;return files.has(id)?files.get(id).version:null},
    async download(id){if(d.fail)throw d.fail;const b=structuredClone(files.get(id).body);if(d.onDownload){const h=d.onDownload;d.onDownload=null;h()}return b},
    async upload({fileId,memoId,body,deleted}){if(d.fail)throw d.fail;
      if(fileId&&!files.has(fileId))throw new SyncError('http',404);
      const id=fileId||'file'+(++n),old=files.get(id);
      files.set(id,{memoId,body:structuredClone(body),deleted:!!deleted,version:String(old?+old.version+1:1),modifiedTime:new Date(tick()*1000).toISOString()});
      const f=files.get(id);return {fileId:id,version:f.version,modifiedTime:f.modifiedTime}}};
  return d;
}
// a pretend device: its own memos, sync records and settings
function device(drive,clean=m=>m&&typeof m.id==='string'?m:null){
  const memos=new Map(),st=new Map(),applied=[];let settings={on:true,folderId:null,lastPoll:null},state=null,ids=0;
  const e=SyncEngine.create({drive,core:SyncCore,
    // like the page: the sync loop only sees memos whose switch is on
    getMemo:id=>{const m=memos.get(id);return m&&m.sync!==false?m:undefined},allMemos:()=>[...memos.values()].filter(m=>m.sync!==false),
    putMemo:m=>{memos.set(m.id,structuredClone(m))},deleteMemo:id=>{memos.delete(id)},
    clean,
    stGet:async id=>structuredClone(st.get(id)),stPut:async r=>{st.set(r.id,structuredClone(r))},stDel:async id=>{st.delete(id)},stAll:async()=>[...st.values()].map(r=>structuredClone(r)),
    loadSettings:()=>({...settings}),saveSettings:o=>{settings={...o}},
    newId:()=>'copy'+(++ids)+Math.random().toString(36).slice(2,5),now:tick,
    onState:s=>{state=s},onApplied:a=>applied.push(a)});
  return {e,memos,st,applied,get state(){return state},
    add(id,title){const m={id,title,html:'',layers:[],created:tick(),updated:tick()};memos.set(id,m);return m},
    edit(id,title){const m=memos.get(id);m.title=title;m.updated=tick()},
    remove(id){memos.delete(id);return e.removed(id)}};
}
const titles=dev=>[...dev.memos.values()].map(m=>m.title).sort();

test('a memo made on A appears on B',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);
  A.add('m1','Hello');await A.e.syncOnce();await B.e.syncOnce();
  assert.deepEqual(titles(B),['Hello']);assert.equal(B.state,'ok')});
test('an edit on B reaches A and is reported',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);
  A.add('m1','v1');await A.e.syncOnce();await B.e.syncOnce();
  B.edit('m1','v2');await B.e.syncOnce();await A.e.syncOnce();
  assert.deepEqual(titles(A),['v2']);assert.ok(A.applied.some(a=>a.id==='m1'&&a.kind==='apply'))});
test('syncing twice with no change uploads nothing',async()=>{
  const g=fakeDrive(),A=device(g);A.add('m1','x');await A.e.syncOnce();const v=[...g.files.values()][0].version;
  await A.e.syncOnce();assert.equal([...g.files.values()][0].version,v)});
test('a delete on A removes the memo on B',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);
  A.add('m1','x');await A.e.syncOnce();await B.e.syncOnce();
  await A.remove('m1');await A.e.syncOnce();await B.e.syncOnce();
  assert.deepEqual(titles(B),[]);assert.ok(B.applied.some(a=>a.id==='m1'&&a.kind==='delete'));
  assert.equal([...g.files.values()][0].deleted,true)});
test('a memo never synced and then removed leaves nothing in Drive',async()=>{
  const g=fakeDrive(),A=device(g);A.add('m1','');await A.remove('m1');await A.e.syncOnce();assert.equal(g.files.size,0)});
test('edits on both devices keep both versions',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);
  A.add('m1','base');await A.e.syncOnce();await B.e.syncOnce();
  A.edit('m1','from A');B.edit('m1','from B');
  await A.e.syncOnce();await B.e.syncOnce();await A.e.syncOnce();
  assert.deepEqual(titles(B),['from A (conflict copy)','from B']);assert.deepEqual(titles(A),titles(B));
  assert.ok(B.applied.some(a=>a.kind==='conflict'))});
test('first join with identical memos makes no copies',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);
  const m=A.add('m1','same');B.memos.set('m1',structuredClone(m));
  await A.e.syncOnce();await B.e.syncOnce();assert.deepEqual(titles(B),['same']);assert.equal(g.files.size,1)});
test('edit beats delete',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);
  A.add('m1','x');await A.e.syncOnce();await B.e.syncOnce();
  A.edit('m1','kept');await B.remove('m1');await B.e.syncOnce();await A.e.syncOnce();await B.e.syncOnce();
  assert.deepEqual(titles(A),['kept']);assert.deepEqual(titles(B),['kept'])});
test('typing during a download is never overwritten',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);
  A.add('m1','v1');await A.e.syncOnce();await B.e.syncOnce();
  A.edit('m1','v2 from A');await A.e.syncOnce();
  g.onDownload=()=>B.edit('m1','typed on B meanwhile');
  await B.e.syncOnce();
  assert.ok(titles(B).includes('typed on B meanwhile'));assert.ok(titles(B).some(t=>t.startsWith('v2 from A')))});
test('a revoked sign-in gives state auth and keeps the memos',async()=>{
  const g=fakeDrive(),A=device(g);A.add('m1','x');g.fail=new SyncError('auth');
  await A.e.syncOnce();assert.equal(A.state,'auth');assert.deepEqual(titles(A),['x'])});
test('offline: state offline, then the edit goes up later',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);A.add('m1','x');g.fail=new SyncError('offline');
  await A.e.syncOnce();assert.equal(A.state,'offline');
  g.fail=null;await A.e.syncOnce();await B.e.syncOnce();assert.deepEqual(titles(B),['x'])});
test('a memo file deleted by hand in Drive is uploaded again',async()=>{
  const g=fakeDrive(),A=device(g);A.add('m1','x');await A.e.syncOnce();g.files.clear();
  A.edit('m1','y');await A.e.syncOnce();assert.equal(g.files.size,1);assert.equal([...g.files.values()][0].body.title,'y')});

test('a memo that differs only by tidying is not a conflict',async()=>{
  // like the page's cleanMemo: memos from Drive get a default value added
  const tidy=m=>{if(!m||typeof m.id!=='string')return null;m.layers.forEach(l=>{if(l.top===undefined)l.top=0});return m};
  const g=fakeDrive(),A=device(g,tidy),B=device(g,tidy);
  A.memos.set('m1',{id:'m1',title:'',html:'hi',layers:[{id:'t'}],created:tick(),updated:tick()});
  await A.e.syncOnce();await B.e.syncOnce();
  // both devices stamp the memo without changing what it says
  A.memos.get('m1').updated=tick();B.memos.get('m1').updated=tick();
  await B.e.syncOnce();await A.e.syncOnce();await B.e.syncOnce();
  assert.equal(A.memos.size,1);assert.equal(B.memos.size,1)});

test('a memo switched off leaves Drive and the other device, and stays here',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);
  A.add('m1','Private');await A.e.syncOnce();await B.e.syncOnce();assert.deepEqual(titles(B),['Private']);
  A.memos.get('m1').sync=false;await A.e.removed('m1');await A.e.syncOnce();await B.e.syncOnce();
  assert.deepEqual(titles(B),[]);assert.deepEqual(titles(A),['Private'])});
test('a memo switched back on returns to the other device',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);
  A.add('m1','Back');await A.e.syncOnce();await B.e.syncOnce();
  A.memos.get('m1').sync=false;await A.e.removed('m1');await A.e.syncOnce();await B.e.syncOnce();
  A.memos.get('m1').sync=true;await A.e.shared('m1');await A.e.syncOnce();await B.e.syncOnce();
  assert.deepEqual(titles(B),['Back'])});
test('off then on before a sync sends no delete',async()=>{
  const g=fakeDrive(),A=device(g),B=device(g);
  A.add('m1','Kept');await A.e.syncOnce();await B.e.syncOnce();
  A.memos.get('m1').sync=false;await A.e.removed('m1');A.memos.get('m1').sync=true;await A.e.shared('m1');
  await A.e.syncOnce();await B.e.syncOnce();
  assert.deepEqual(titles(B),['Kept']);assert.equal(A.st.get('m1').pendingDelete,undefined)});
