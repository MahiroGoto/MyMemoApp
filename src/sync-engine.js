/* MyMemo sync: the sync loop (pull from Drive, push to Drive), with the page's storage passed in.
   Tested with a fake Drive and two pretend devices in tests/sync-engine.test.js.
   SyncEngine.create(io) -> {syncOnce, start, stop, touch, removed, shared, now}
   io: drive, core (SyncCore), getMemo, allMemos, putMemo (store locally, no new stamp), deleteMemo (local only), clean,
       stGet, stPut, stDel, stAll, loadSettings, saveSettings, newId, now, onState(state), onApplied({id, kind}),
       isActive() (page visible + online; optional) */
const SyncEngine=(()=>{
  const PUSH_DELAY=2000,POLL=15000,BACKOFF=[15000,60000,300000],MARGIN=60000;
  function create(io){
    const {drive,core}=io;
    let busy=null,again=false,errors=0,timer=null,running=false;

    async function folder(){
      const s=io.loadSettings();
      if(!s.folderId){s.folderId=await drive.ensureFolder();io.saveSettings(s)}
      return s.folderId;
    }
    const recordFrom=(r,sentUpdated,extra)=>({id:r.memoId,fileId:r.fileId,rev:r.version,sentUpdated,...extra});

    async function applyRemote(r,st){
      const body=await drive.download(r.fileId);
      const remote=io.clean(body);
      if(!remote||body.deleted)return io.stPut(recordFrom(r,0,{tomb:true}));
      const local=io.getMemo(r.memoId);
      // the memo may have been edited here while it downloaded: then it is a conflict, never an overwrite
      if(local&&core.isDirty(local,st))return conflict(r,local,remote);
      io.putMemo(remote);await io.stPut(recordFrom(r,remote.updated));io.onApplied({id:r.memoId,kind:'apply'});
    }
    async function conflict(r,local,remote){
      // compare like with like: this device's copy gets the same tidying as the one from Drive,
      // so a difference that is only tidying never makes a "(conflict copy)"
      const tidied=io.clean(JSON.parse(JSON.stringify(local)))||local;
      const {keep,copy}=core.sameContent(tidied,remote)?{keep:remote,copy:null}:core.resolveConflict(local,remote,io.newId(),io.now());
      io.putMemo(keep);
      // if this device's version stays, it is still "dirty" against the new remote revision and goes up on push
      await io.stPut(recordFrom(r,keep===remote?keep.updated:-1));
      if(copy)io.putMemo(copy);
      io.onApplied({id:r.memoId,kind:copy?'conflict':'apply',copyId:copy&&copy.id});
    }
    async function pull(folderId){
      const s=io.loadSettings();
      const since=s.lastPoll?new Date(Date.parse(s.lastPoll)-MARGIN).toISOString():null;
      const files=await drive.list(folderId,since);
      let last=s.lastPoll;
      for(const r of files){
        if(!last||r.modifiedTime>last)last=r.modifiedTime;
        const st=await io.stGet(r.memoId);
        if(st?.pendingDelete){
          if(st.rev===r.version)continue;           // our tombstone goes up on push
          delete st.pendingDelete;                   // edited elsewhere meanwhile: edits beat deletes
        }
        const local=io.getMemo(r.memoId);
        switch(core.pullAction(local,st,r)){
          case 'skip':break;
          case 'record-tombstone':await io.stPut(recordFrom(r,0,{tomb:true}));break;
          case 'apply':await applyRemote(r,st);break;
          case 'delete':io.deleteMemo(r.memoId);await io.stPut(recordFrom(r,0,{tomb:true}));io.onApplied({id:r.memoId,kind:'delete'});break;
          case 'conflict':{const remote=io.clean(await drive.download(r.fileId));if(remote)await conflict(r,local,remote);break}
          case 'reupload':await io.stPut({...st,fileId:r.fileId,rev:r.version});break;
        }
      }
      const s2=io.loadSettings();s2.lastPoll=last;io.saveSettings(s2);
    }
    async function send(folderId,st,memoId,body,deleted){
      let res;
      try{res=await drive.upload({folderId,fileId:st?.fileId||null,memoId,body,deleted})}
      catch(e){if(e?.status!==404||!st?.fileId)throw e;   // the file was removed in Drive by hand: make a new one
        res=await drive.upload({folderId,fileId:null,memoId,body,deleted})}
      return res;
    }
    async function push(folderId){
      for(const m of io.allMemos()){
        const st=await io.stGet(m.id);
        if(!core.isDirty(m,st))continue;
        const remoteVersion=st?.fileId?await drive.version(st.fileId):null;
        if(core.pushAction(m,st,remoteVersion)!=='upload'){again=true;continue}   // changed in Drive too: the next pull sorts it out
        const snap=JSON.parse(JSON.stringify(m));
        const res=await send(folderId,remoteVersion==null?null:st,m.id,snap,false);
        await io.stPut({id:m.id,fileId:res.fileId,rev:res.version,sentUpdated:snap.updated});
      }
      for(const st of await io.stAll()){
        if(!st.pendingDelete||io.getMemo(st.id))continue;
        const v=await drive.version(st.fileId);
        if(v!=null&&v!==st.rev){again=true;continue}
        const res=await send(folderId,v==null?null:st,st.id,core.tombstone(st.id,st.pendingDelete),true);
        await io.stPut({id:st.id,fileId:res.fileId,rev:res.version,sentUpdated:0,tomb:true});
      }
    }
    async function run(){
      io.onState('busy');
      try{
        const f=await folder();
        // a second round settles what the first could not (a change in Drive found while pushing)
        for(let round=0;round<3;round++){again=false;await pull(f);await push(f);if(!again)break}
        errors=0;io.onState('ok');
      }catch(e){
        errors++;io.onState(e?.kind==='auth'?'auth':'offline');
        if(e?.kind!=='auth'&&e?.kind!=='offline'&&typeof console!=='undefined')console.warn('MyMemo sync:',e);
      }
    }
    // one full round (pull, then push); calls during a round wait for it and then run once more
    async function syncOnce(){
      if(busy){again=true;return busy}
      busy=run().finally(()=>{busy=null});
      return busy;
    }
    function schedule(ms){
      clearTimeout(timer);if(!running)return;
      timer=setTimeout(async()=>{
        if(!io.isActive||io.isActive())await syncOnce();
        schedule(errors?BACKOFF[Math.min(errors,BACKOFF.length)-1]:POLL);
      },ms);
    }
    return {
      syncOnce,
      start(){running=true;schedule(0)},
      stop(){running=false;clearTimeout(timer);io.onState('off')},
      now(){if(running)schedule(0)},
      touch(){if(running)schedule(PUSH_DELAY)},          // a memo changed here
      async removed(id){                                 // a memo was deleted here
        const st=await io.stGet(id);
        if(st&&!st.tomb){st.pendingDelete=io.now();await io.stPut(st);if(running)schedule(PUSH_DELAY)}
      },
      async shared(id){                                  // a memo's sync switch was turned on here
        const st=await io.stGet(id);
        if(st?.pendingDelete){delete st.pendingDelete;await io.stPut(st)}   // its delete had not gone up yet: cancel it
        if(running)schedule(PUSH_DELAY);
      },
    };
  }
  return {create};
})();
if(typeof module!=='undefined')module.exports=SyncEngine;
