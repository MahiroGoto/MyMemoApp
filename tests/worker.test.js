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
