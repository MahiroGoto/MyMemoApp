/* MyMemo sync: Google Drive client. Tested in tests/sync-drive.test.js.
   SyncDrive.create({clientId, helper, redirectUri, store, openUrl?}) -> drive object.
   openUrl: in the Android / Windows apps, opens the system browser for sign-in (Google refuses sign-in in an app's web
   view); the answer comes back as a mymemo://signin link through the helper's /app-return page -> finishSignIn(link).
   Sign-in: authorization code + PKCE by full-page redirect; the helper (sync-helper/, Cloudflare Worker) swaps the code
   and refresh token for access tokens. Tokens stay on this device in store['greenmemo.syncAuth'] = {refresh, access, exp}. */
const SyncDrive=(()=>{
  class SyncError extends Error{constructor(kind,status,msg){super(msg||kind+(status?' '+status:''));this.name='SyncError';this.kind=kind;this.status=status}}
  const SCOPE='https://www.googleapis.com/auth/drive.file',API='https://www.googleapis.com/drive/v3',UP='https://www.googleapis.com/upload/drive/v3';
  const KEY='greenmemo.syncAuth',FLOW='mymemo.oauth';
  const b64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const rand=n=>b64url(crypto.getRandomValues(new Uint8Array(n)));

  function create({clientId,helper,redirectUri,store,openUrl}){
    const getAuth=()=>{try{return JSON.parse(store.getItem(KEY))||null}catch(e){return null}};
    const setAuth=a=>a?store.setItem(KEY,JSON.stringify(a)):store.removeItem(KEY);
    // fetch that turns "no connection" into SyncError('offline')
    async function net(url,init){try{return await fetch(url,init)}catch(e){throw new SyncError('offline')}}
    async function helperCall(path,body){
      const r=await net(helper+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      let j={};try{j=await r.json()}catch(e){}
      if(r.status===400||r.status===401)throw new SyncError('auth',r.status,j.error);
      if(!r.ok||!j.access_token)throw new SyncError('http',r.status);
      return j;
    }
    const keep=(j,refresh)=>{const a={refresh:j.refresh_token||refresh,access:j.access_token,exp:Date.now()+(+j.expires_in||3600)*1000};setAuth(a);return a.access};

    async function token(force){
      const a=getAuth();
      if(!a?.refresh)throw new SyncError('auth');
      if(!force&&a.access&&a.exp>Date.now()+60e3)return a.access;
      return keep(await helperCall('/refresh',{refresh_token:a.refresh}),a.refresh);
    }
    // authorised Drive request; one retry with a fresh token after a 401
    async function api(method,url,{body,headers={},raw}={}){
      for(let i=0;i<2;i++){
        const r=await net(url,{method,body,headers:{...headers,authorization:'Bearer '+await token(i>0)}});
        if(r.status===401&&i===0)continue;
        if(r.status===404)return null;
        if(!r.ok)throw new SyncError(r.status===401?'auth':'http',r.status);
        return raw?r:r.json();
      }
    }
    const q=o=>new URLSearchParams(o).toString();

    async function signIn(){
      const verifier=rand(48),state=rand(16);
      const challenge=b64url(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
      store.setItem(FLOW,JSON.stringify({verifier,state}));
      const url='https://accounts.google.com/o/oauth2/v2/auth?'+q({client_id:clientId,redirect_uri:redirectUri,response_type:'code',
        scope:SCOPE,access_type:'offline',prompt:'consent',include_granted_scopes:'true',code_challenge:challenge,code_challenge_method:'S256',state});
      if(openUrl)await openUrl(url);else location.assign(url);
    }
    // finish a sign-in that came back from Google: on page load (web), or from a mymemo://signin link (apps).
    // Returns {email}, or null when there is no sign-in answer.
    async function finishSignIn(link){
      const p=link?new URL(link).searchParams:new URLSearchParams(location.search);if(!p.has('code')&&!p.has('error'))return null;
      let flow=null;try{flow=JSON.parse(store.getItem(FLOW))}catch(e){}
      store.removeItem(FLOW);if(!link)history.replaceState(history.state,'',location.pathname);
      if(p.has('error')||!flow||p.get('state')!==flow.state)throw new SyncError('denied');
      keep(await helperCall('/token',{code:p.get('code'),code_verifier:flow.verifier,redirect_uri:redirectUri}));
      return {email:(await api('GET',API+'/about?fields=user(emailAddress)'))?.user?.emailAddress||''};
    }
    const signedIn=()=>!!getAuth()?.refresh;
    async function signOut(){
      const a=getAuth();setAuth(null);
      if(a?.refresh)try{await fetch('https://oauth2.googleapis.com/revoke?'+q({token:a.refresh}),{method:'POST',mode:'no-cors'})}catch(e){}
    }

    async function ensureFolder(){
      const found=await api('GET',API+'/files?'+q({q:"mimeType='application/vnd.google-apps.folder' and appProperties has { key='mymemo' and value='folder' } and trashed=false",fields:'files(id)',spaces:'drive'}));
      if(found?.files?.length)return found.files[0].id;
      const made=await api('POST',API+'/files?'+q({fields:'id'}),{headers:{'content-type':'application/json'},
        body:JSON.stringify({name:'MyMemo sync',mimeType:'application/vnd.google-apps.folder',appProperties:{mymemo:'folder'}})});
      return made.id;
    }
    // a file's revision = the tag our last upload wrote (appProperties.rev). Drive's own "version" number is not used:
    // Drive raises it by itself a few seconds after an upload, which made a device take its own upload for a change
    // made elsewhere. Files from before the tag fall back to Drive's number.
    const revOf=f=>f.appProperties?.rev||String(f.version);
    // memo files in the folder, changed after sinceIso (all when null)
    async function list(folderId,sinceIso){
      let out=[],pageToken;
      const query=`'${folderId}' in parents and trashed=false`+(sinceIso?` and modifiedTime > '${sinceIso}'`:'');
      do{
        const o={q:query,fields:'nextPageToken,files(id,version,modifiedTime,appProperties)',pageSize:'1000',spaces:'drive'};if(pageToken)o.pageToken=pageToken;
        const r=await api('GET',API+'/files?'+q(o));
        for(const f of r?.files||[])if(f.appProperties?.memoId)out.push({fileId:f.id,memoId:f.appProperties.memoId,version:revOf(f),modifiedTime:f.modifiedTime,deleted:f.appProperties.deleted==='1'});
        pageToken=r?.nextPageToken;
      }while(pageToken);
      return out;
    }
    async function version(fileId){const r=await api('GET',API+'/files/'+fileId+'?'+q({fields:'version,trashed,appProperties'}));return !r||r.trashed?null:revOf(r)}
    async function download(fileId){return api('GET',API+'/files/'+fileId+'?alt=media')}
    async function upload({folderId,fileId,memoId,body,deleted}){
      const meta={name:memoId+'.json',mimeType:'application/json',appProperties:{memoId,deleted:deleted?'1':'0',rev:rand(12)}};
      if(!fileId)meta.parents=[folderId];
      const bd='mymemo'+rand(12);
      const data=`--${bd}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\ncontent-type: application/json\r\n\r\n${JSON.stringify(body)}\r\n--${bd}--`;
      const r=await api(fileId?'PATCH':'POST',UP+'/files'+(fileId?'/'+fileId:'')+'?'+q({uploadType:'multipart',fields:'id,version,modifiedTime'}),
        {headers:{'content-type':'multipart/related; boundary='+bd},body:data});
      if(!r)throw new SyncError('http',404);
      return {fileId:r.id,version:meta.appProperties.rev,modifiedTime:r.modifiedTime};
    }
    return {signIn,finishSignIn,signedIn,signOut,token,ensureFolder,list,version,download,upload};
  }
  return {create,SyncError};
})();
if(typeof module!=='undefined')module.exports=SyncDrive;
