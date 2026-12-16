/* 센터 자체 서버용 연결 코드: 화면 프로그램이 쓰는 저장·파일·다운로드 기능을 이 서버에 연결합니다. */
(function(){
  try{fetch('/_check-update',{cache:'no-store'}).catch(()=>{});}catch(_){}
  const J={'Content-Type':'application/json'};
  const cache={};            // col -> Map(id -> data)
  const subs={};             // col -> [callback]
  let es=null,connected=false;
  function snap(col){
    const docs=[...(cache[col]||new Map()).entries()].map(([id,d])=>({id,data:()=>d}));
    return {docs};
  }
  function fire(col){(subs[col]||[]).forEach(f=>{try{f.cb(snap(col));}catch(e){console.error(e);}});}
  function connect(){
    if(es)return;
    es=new EventSource('/_events');
    es.addEventListener('snapshot',e=>{
      const o=JSON.parse(e.data);cache[o.col]=new Map(o.docs.map(d=>[d.id,d.data]));fire(o.col);
    });
    es.addEventListener('change',e=>{
      const o=JSON.parse(e.data);const m=cache[o.col]||(cache[o.col]=new Map());
      if(o.data===null)m.delete(o.id);else m.set(o.id,o.data);fire(o.col);
    });
    let firstV=null;
    es.addEventListener('version',e=>{
      let v='';try{v=JSON.parse(e.data).v;}catch(_){}
      if(firstV===null){firstV=v;return;}
      if(v===firstV||document.getElementById('newVer'))return;
      const d=document.createElement('div');d.id='newVer';
      d.style.cssText='position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:99999;background:#1f3a5f;color:#fff;padding:10px 16px;border-radius:10px;font:14px/1.4 "Malgun Gothic",sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3)';
      d.innerHTML='프로그램이 업데이트되었습니다. 작성 중인 내용을 저장한 뒤 <button style="margin-left:8px;padding:4px 10px;border:0;border-radius:6px;cursor:pointer">새로고침</button>';
      d.querySelector('button').onclick=()=>location.reload();document.body.appendChild(d);
    });
    es.onerror=()=>{ /* 브라우저가 자동으로 다시 연결하고, 연결되면 전체를 다시 받습니다 */
      (Object.values(subs).flat()).forEach(f=>{if(f.err&&connected){f.err(new Error('disconnected'));}});connected=false;};
    es.onopen=()=>{connected=true;};
  }
  async function call(method,url,body){
    const r=await fetch(url,{method,headers:J,body:body===undefined?undefined:JSON.stringify(body)});
    if(!r.ok)throw new Error('http '+r.status);
    return r.json().catch(()=>({}));
  }
  const db={
    collection(col){
      return {onSnapshot(cb,err){
        const f={cb,err};(subs[col]||(subs[col]=[])).push(f);connect();
        if(cache[col])setTimeout(()=>cb(snap(col)),0);
        return ()=>{subs[col]=(subs[col]||[]).filter(x=>x!==f);};
      }};
    },
    doc(path){
      const [col,id]=path.split('/');const u='/_api/doc/'+encodeURIComponent(col)+'/'+encodeURIComponent(id);
      return {
        set:d=>call('PUT',u,d),
        update:d=>call('PATCH',u,d),
        delete:()=>call('DELETE',u)
      };
    }
  };
  const assets={async upload(blob){
    const r=await fetch('/_upload',{method:'POST',headers:{'Content-Type':blob.type||'application/octet-stream'},body:blob});
    if(!r.ok)throw new Error('upload');
    return r.json();
  }};
  const downloads={async save({filename,data}){
    const blob=data instanceof Blob?data:new Blob([data]);
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;
    document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},4000);
  }};
  window.claude={use:async k=>k==='db'?db:k==='assets'?assets:k==='downloads'?downloads:null};
})();
