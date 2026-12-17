const test=require('node:test'),assert=require('node:assert/strict');
const env={GOOGLE_CLIENT_ID:'cid.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'S3CRET'};
const load=async()=>(await import('../sync-helper/worker.mjs')).default;
let sent=[];
function stubGoogle(status=200,body={access_token:'at',expires_in:3599,refresh_token:'rt'}){
  sent=[];globalThis.fetch=async(url,init)=>{sent.push({url:String(url),body:new URLSearchParams(String(init.body))});
    return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})};
}
const req=(path,{origin='https://mahirogoto.github.io',method='POST',body}={})=>new Request('https://helper.example'+path,
  {method,headers:{origin,'content-type':'application/json'},body:body&&JSON.stringify(body)});

test('preflight from the app gets CORS headers',async()=>{
  const w=await load();const r=await w.fetch(req('/token',{method:'OPTIONS'}),env);
  assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-origin'),'https://mahirogoto.github.io')});
test('localhost test origin is allowed',async()=>{
  const w=await load();const r=await w.fetch(req('/token',{method:'OPTIONS',origin:'http://localhost:8766'}),env);
  assert.equal(r.headers.get('access-control-allow-origin'),'http://localhost:8766')});
test('other sites are refused',async()=>{
  const w=await load();stubGoogle();const r=await w.fetch(req('/refresh',{origin:'https://evil.example',body:{refresh_token:'x'}}),env);
  assert.equal(r.status,403);assert.equal(sent.length,0)});
test('/token adds the secret and passes Google\'s answer back',async()=>{
  const w=await load();stubGoogle();
  const r=await w.fetch(req('/token',{body:{code:'c1',code_verifier:'v1',redirect_uri:'https://mahirogoto.github.io/MyMemoApp/'}}),env);
  assert.equal(r.status,200);assert.equal((await r.json()).refresh_token,'rt');
  const b=sent[0].body;assert.equal(sent[0].url,'https://oauth2.googleapis.com/token');
  assert.equal(b.get('grant_type'),'authorization_code');assert.equal(b.get('client_secret'),'S3CRET');
  assert.equal(b.get('client_id'),env.GOOGLE_CLIENT_ID);assert.equal(b.get('code'),'c1');assert.equal(b.get('code_verifier'),'v1')});
test('/token never sends the secret back',async()=>{
  const w=await load();stubGoogle();
  const r=await w.fetch(req('/token',{body:{code:'c',code_verifier:'v',redirect_uri:'http://localhost:8766/'}}),env);
  assert.ok(!(await r.text()).includes('S3CRET'))});
test('unknown redirect_uri -> 400, Google not called',async()=>{
  const w=await load();stubGoogle();
  const r=await w.fetch(req('/token',{body:{code:'c',code_verifier:'v',redirect_uri:'https://evil.example/'}}),env);
  assert.equal(r.status,400);assert.equal(sent.length,0)});
test('/refresh forwards a refresh grant',async()=>{
  const w=await load();stubGoogle();
  const r=await w.fetch(req('/refresh',{body:{refresh_token:'rt1'}}),env);
  assert.equal(r.status,200);assert.equal(sent[0].body.get('grant_type'),'refresh_token');assert.equal(sent[0].body.get('refresh_token'),'rt1')});
test('Google error status is passed through (revoked token)',async()=>{
  const w=await load();stubGoogle(400,{error:'invalid_grant'});
  const r=await w.fetch(req('/refresh',{body:{refresh_token:'old'}}),env);
  assert.equal(r.status,400);assert.equal(r.headers.get('access-control-allow-origin'),'https://mahirogoto.github.io')});
test('other paths -> 404',async()=>{
  const w=await load();const r=await w.fetch(req('/memos',{body:{}}),env);assert.equal(r.status,404)});

const APP_RETURN='https://mymemo-sync-helper.mahirogoto.workers.dev/app-return';
const get=path=>new Request('https://helper.example'+path,{method:'GET'});
test('/app-return hands the sign-in answer to the app link (and does not swap it itself)',async()=>{
  const w=await load();stubGoogle();
  const r=await w.fetch(get('/app-return?code=4%2Fab%26c&state=S1"x'),env);
  assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/text\/html/);
  const html=await r.text();
  assert.ok(html.includes('mymemo://signin?code=4%2Fab%26c&amp;state=S1%22x'));
  assert.ok(html.includes('Back to MyMemo'));assert.ok(!html.includes('S1"x'));assert.equal(sent.length,0)});
test('/app-return passes a cancelled sign-in on to the app',async()=>{
  const w=await load();const html=await (await w.fetch(get('/app-return?error=access_denied&state=S2'),env)).text();
  const link=html.match(/href="(mymemo:[^"]*)"/)[1].replace(/&amp;/g,'&');const p=new URL(link).searchParams;
  assert.equal(p.get('error'),'access_denied');assert.equal(p.get('state'),'S2');assert.equal(p.get('code'),null)});
test('/token accepts the app return address',async()=>{
  const w=await load();stubGoogle();
  const r=await w.fetch(req('/token',{origin:'https://localhost',body:{code:'c',code_verifier:'v',redirect_uri:APP_RETURN}}),env);
  assert.equal(r.status,200);assert.equal(sent[0].body.get('redirect_uri'),APP_RETURN)});
test('the Android and Windows apps may call the helper',async()=>{
  const w=await load();
  for(const o of ['https://localhost','http://tauri.localhost'])
    assert.equal((await w.fetch(req('/refresh',{method:'OPTIONS',origin:o}),env)).headers.get('access-control-allow-origin'),o)});
