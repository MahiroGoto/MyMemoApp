/* MyMemo sync: the pure decision rules (no Drive, no DOM). Tested in tests/sync-core.test.js.
   st = this device's sync record for a memo: {id, fileId, rev, sentUpdated}
   remote = what Drive lists for the memo's file: {version, deleted} */
const SyncCore=(()=>{
  // changed here since it was last sent to (or taken from) Drive
  const isDirty=(memo,st)=>!st||memo.updated>st.sentUpdated;
  function pullAction(local,st,remote){
    if(st&&st.rev===remote.version)return 'skip';
    if(!local)return remote.deleted?'record-tombstone':'apply';
    if(!isDirty(local,st))return remote.deleted?'delete':'apply';
    return remote.deleted?'reupload':'conflict'; // edits beat deletes
  }
  function pushAction(memo,st,remoteVersion){
    if(!isDirty(memo,st))return 'skip';
    if(remoteVersion==null)return 'upload';
    return st&&remoteVersion===st.rev?'upload':'conflict';
  }
  // stable JSON (sorted keys) of a memo without its "updated" stamp
  const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']'
    :v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>k!=='updated'&&k!=='sync').sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}'
    :JSON.stringify(v);
  const sameContent=(a,b)=>canon(a)===canon(b);
  // both sides changed: the newer keeps the memo, the other is kept as a new "(conflict copy)" memo
  function resolveConflict(local,remote,newId,now){
    if(sameContent(local,remote))return {keep:remote,copy:null};
    const [keep,old]=local.updated>remote.updated?[local,remote]:[remote,local];
    const copy=JSON.parse(JSON.stringify(old));
    // named like the memo list names it: the title, else the first line of text, else "Untitled"
    const first=String(old.plain||'').split('\n').map(t=>t.trim()).find(Boolean)||'';
    copy.id=newId;copy.title=((old.title||'').trim()||first.slice(0,40)||'Untitled')+' (conflict copy)';copy.updated=now;
    return {keep,copy};
  }
  const tombstone=(id,now)=>({id,deleted:true,updated:now});
  return {isDirty,pullAction,pushAction,sameContent,resolveConflict,tombstone};
})();
if(typeof module!=='undefined')module.exports=SyncCore;
