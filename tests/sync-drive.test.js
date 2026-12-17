const test=require('node:test'),assert=require('node:assert/strict');
const SyncDrive=require('../src/sync-drive.js');
// in-memory stand-in for localStorage
const mem=()=>{const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
let calls;
// routes: [regex on "METHOD url", (call)=>Response]
function stub(routes){calls=[];globalThis.fetch=async(url,init={})=>{
  const c={method:(init.method||'GET'),url:String(url),init};calls.push(c);
  for(const [re,fn] of routes)if(re.test(c.method+' '+c.url))return fn(c);
  throw new Error('unrouted '+c.method+' '+c.url)}}
const J=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
function fresh(auth){const store=mem();if(auth)store.setItem('greenmemo.syncAuth',JSON.stringify(auth));
  const d=SyncDrive.create({clientId:'cid',helper:'https://helper.test',redirectUri:'http://localhost:8766/',store});return {d,store}}
const valid={refresh:'rt',access:'at',exp:Date.now()+3600e3};

test('revoked refresh token -> SyncError auth',async()=>{
  stub([[/POST https:\/\/helper\.test\/refresh/,()=>J({error:'invalid_grant'},400)]]);
  const {d}=fresh({refresh:'rt',access:'old',exp:0});
  await assert.rejects(d.token(),e=>e.name==='SyncError'&&e.kind==='auth')});
test('no refresh token at all -> auth',async()=>{
  stub([]);const {d}=fresh(null);await assert.rejects(d.token(),e=>e.kind==='auth')});
test('valid access token is reused without a request',async()=>{
  stub([]);const {d}=fresh(valid);assert.equal(await d.token(),'at');assert.equal(calls.length,0)});
test('expired access token is refreshed and stored',async()=>{
  stub([[/POST https:\/\/helper\.test\/refresh/,c=>{assert.equal(JSON.parse(c.init.body).refresh_token,'rt');return J({access_token:'at2',expires_in:3599})}]]);
  const {d,store}=fresh({refresh:'rt',access:'old',exp:0});
  assert.equal(await d.token(),'at2');assert.equal(JSON.parse(store.getItem('greenmemo.syncAuth')).access,'at2');
  assert.equal(JSON.parse(store.getItem('greenmemo.syncAuth')).refresh,'rt')});
test('network failure -> offline',async()=>{
  globalThis.fetch=async()=>{throw new TypeError('Failed to fetch')};
  const {d}=fresh({refresh:'rt',access:'old',exp:0});await assert.rejects(d.token(),e=>e.kind==='offline')});
test('list follows pages, maps fields, skips foreign files',async()=>{
  stub([[/GET https:\/\/www\.googleapis\.com\/drive\/v3\/files\?/,c=>{
    const u=new URL(c.url);assert.match(u.searchParams.get('q'),/'F1' in parents and trashed=false and modifiedTime > '2026-12-17T00:00:00.000Z'/);
    return u.searchParams.get('pageToken')
      ?J({files:[{id:'b',version:'7',modifiedTime:'t2',appProperties:{memoId:'m2',deleted:'1'}}]})
      :J({nextPageToken:'p2',files:[{id:'a',version:'3',modifiedTime:'t1',appProperties:{memoId:'m1',deleted:'0'}},{id:'x',version:'1',modifiedTime:'t0'}]})}]]);
  const {d}=fresh(valid);
  assert.deepEqual(await d.list('F1','2026-12-17T00:00:00.000Z'),[
    {fileId:'a',memoId:'m1',version:'3',modifiedTime:'t1',deleted:false},{fileId:'b',memoId:'m2',version:'7',modifiedTime:'t2',deleted:true}])});
test('a 401 is retried once with a fresh token',async()=>{
  let n=0;stub([[/POST https:\/\/helper\.test\/refresh/,()=>J({access_token:'at2',expires_in:3599})],
    [/GET .*files\/f1\?/,c=>{n++;return c.init.headers.authorization==='Bearer at2'?J({version:'5',trashed:false}):J({},401)}]]);
  const {d}=fresh(valid);assert.equal(await d.version('f1'),'5');assert.equal(n,2)});
test('version of a missing or trashed file is null',async()=>{
  stub([[/files\/gone\?/,()=>J({},404)],[/files\/bin\?/,()=>J({version:'2',trashed:true})]]);
  const {d}=fresh(valid);assert.equal(await d.version('gone'),null);assert.equal(await d.version('bin'),null)});
test('upload of a new memo: POST multipart with folder + appProperties',async()=>{
  stub([[/POST https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files\?uploadType=multipart/,c=>{
    const b=c.init.body;assert.match(c.init.headers['content-type'],/^multipart\/related; boundary=/);
    assert.ok(b.includes('"parents":["F1"]'));assert.ok(b.includes('"name":"m1.json"'));assert.ok(b.includes('"deleted":"0"'));assert.ok(b.includes('"title":"Hi"'));
    return J({id:'new',version:'1',modifiedTime:'t'})}]]);
  const {d}=fresh(valid);
  const up=await d.upload({folderId:'F1',fileId:null,memoId:'m1',body:{id:'m1',title:'Hi'},deleted:false});
  assert.equal(up.fileId,'new');assert.equal(up.modifiedTime,'t');assert.match(up.version,/^[\w-]{16}$/)});
test('upload over an existing file: PATCH, no parents, tombstone flag',async()=>{
  stub([[/PATCH https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files\/f9\?uploadType=multipart/,c=>{
    assert.ok(!c.init.body.includes('parents'));assert.ok(c.init.body.includes('"deleted":"1"'));return J({id:'f9',version:'4',modifiedTime:'t'})}]]);
  const {d}=fresh(valid);assert.equal((await d.upload({folderId:'F1',fileId:'f9',memoId:'m1',body:{id:'m1',deleted:true},deleted:true})).version.length,16)});
test('ensureFolder finds the app folder, else creates it',async()=>{
  stub([[/GET .*drive\/v3\/files\?/,()=>J({files:[]})],[/POST https:\/\/www\.googleapis\.com\/drive\/v3\/files\?/,c=>{
    const m=JSON.parse(c.init.body);assert.equal(m.name,'MyMemo sync');assert.equal(m.appProperties.mymemo,'folder');return J({id:'NEWF'})}]]);
  const {d}=fresh(valid);assert.equal(await d.ensureFolder(),'NEWF');
  stub([[/GET .*drive\/v3\/files\?/,()=>J({files:[{id:'OLDF'}]})]]);assert.equal(await d.ensureFolder(),'OLDF')});

test('sign-in finishes from the app storage (survives a different browser view)',async()=>{
  const {d,store}=fresh(null);store.setItem('mymemo.oauth',JSON.stringify({verifier:'V1',state:'S1'}));
  let replaced=null;globalThis.location={search:'?state=S1&code=C1',pathname:'/MyMemoApp/'};globalThis.history={state:null,replaceState:(a,b,u)=>{replaced=u}};
  stub([[/POST https:\/\/helper\.test\/token/,c=>{const b=JSON.parse(c.init.body);assert.equal(b.code_verifier,'V1');assert.equal(b.code,'C1');return J({access_token:'at',refresh_token:'rt',expires_in:3599})}],
        [/GET .*\/about\?/,()=>J({user:{emailAddress:'me@example.com'}})]]);
  assert.deepEqual(await d.finishSignIn(),{email:'me@example.com'});
  assert.equal(replaced,'/MyMemoApp/');assert.equal(store.getItem('mymemo.oauth'),null);assert.equal(d.signedIn(),true)});
test('a sign-in answer with the wrong state is refused',async()=>{
  const {d,store}=fresh(null);store.setItem('mymemo.oauth',JSON.stringify({verifier:'V1',state:'S1'}));
  globalThis.location={search:'?state=EVIL&code=C1',pathname:'/'};globalThis.history={state:null,replaceState(){}};stub([]);
  await assert.rejects(d.finishSignIn(),e=>e.kind==='denied');assert.equal(calls.length,0)});

test('the revision is our own tag, not Drive\'s number (Drive raises that by itself after an upload)',async()=>{
  let sent=null;
  stub([[/POST .*upload/,c=>{sent=c.init.body;return J({id:'new',version:'1',modifiedTime:'t'})}],
        [/GET .*files\/new\?/,()=>J({version:'2',trashed:false,appProperties:{memoId:'m1',deleted:'0',rev:'TAG'}})],
        [/GET .*files\?/,()=>J({files:[{id:'new',version:'2',modifiedTime:'t',appProperties:{memoId:'m1',deleted:'0',rev:'TAG'}},{id:'old',version:'5',modifiedTime:'t',appProperties:{memoId:'m2',deleted:'0'}}]})]]);
  const {d}=fresh(valid);
  const up=await d.upload({folderId:'F1',fileId:null,memoId:'m1',body:{id:'m1'},deleted:false});
  const tag=JSON.parse(sent.split('\r\n\r\n')[1].split('\r\n')[0]).appProperties.rev;
  assert.ok(tag&&tag.length>=8);assert.equal(up.version,tag);
  assert.equal(await d.version('new'),'TAG');
  assert.deepEqual((await d.list('F1',null)).map(f=>f.version),['TAG','5'])});

const APPR='https://mymemo-sync-helper.mahirogoto.workers.dev/app-return';
function appDrive(){const store=mem(),opened=[];
  const d=SyncDrive.create({clientId:'cid',helper:'https://helper.test',redirectUri:APPR,store,openUrl:u=>opened.push(u)});return {d,store,opened}}
test('in the apps, sign-in opens the browser instead of leaving the page',async()=>{
  const {d,store,opened}=appDrive();globalThis.location={assign(){throw new Error('page left')}};
  await d.signIn();
  assert.equal(opened.length,1);const u=new URL(opened[0]);
  assert.equal(u.searchParams.get('redirect_uri'),APPR);
  assert.equal(u.searchParams.get('state'),JSON.parse(store.getItem('mymemo.oauth')).state)});
test('in the apps, sign-in finishes from the app link (the page address is not touched)',async()=>{
  const {d,store}=appDrive();store.setItem('mymemo.oauth',JSON.stringify({verifier:'V',state:'S'}));
  globalThis.location={search:'',pathname:'/'};globalThis.history={state:null,replaceState(){throw new Error('history touched')}};
  stub([[/POST https:\/\/helper\.test\/token/,c=>{const b=JSON.parse(c.init.body);assert.equal(b.redirect_uri,APPR);assert.equal(b.code,'C');return J({access_token:'at',refresh_token:'rt',expires_in:3599})}],
        [/GET .*\/about\?/,()=>J({user:{emailAddress:'me@example.com'}})]]);
  assert.deepEqual(await d.finishSignIn('mymemo://signin?code=C&state=S'),{email:'me@example.com'});
  assert.equal(d.signedIn(),true)});
test('an app link with the wrong state is refused',async()=>{
  const {d,store}=appDrive();store.setItem('mymemo.oauth',JSON.stringify({verifier:'V',state:'S'}));stub([]);
  await assert.rejects(d.finishSignIn('mymemo://signin?code=C&state=BAD'),e=>e.kind==='denied');assert.equal(calls.length,0)});
