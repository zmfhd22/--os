// GitHub 자동 업데이트: 저장소의 manifest.json 에 적힌 파일을 몇 분마다 확인해 새 버전이면 교체합니다.
// 기록(data 폴더)과 config.json 은 절대 건드리지 않습니다.
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
module.exports=function start({root,cfg,db,onApplied,log}){
  const repo=cfg.repo;if(!repo){log('자동 업데이트: config.json 에 repo 가 없어 사용하지 않습니다.');return;}
  const branch=cfg.branch||'main',mins=Math.max(1,+cfg.updateMinutes||5);
  const API=process.env.UPDATE_API||'https://api.github.com',RAW=process.env.UPDATE_RAW||'https://raw.githubusercontent.com';
  const verFile=path.join(root,'data','.version');
  const PROTECT=/^(data|backups|config\.json)(\/|$)/;
  const sha1=b=>crypto.createHash('sha1').update(b).digest('hex');
  const state=()=>{try{const t=fs.readFileSync(verFile,'utf8').trim();return t.startsWith('{')?JSON.parse(t):{sha:t,files:{}};}catch(e){return {sha:'',files:{}};}};
  const cur=()=>state().sha;
  // 같은 버전이어도 수동으로 옛 파일을 덮어쓴 경우 감지: 적용했던 파일의 해시와 현재 파일을 비교
  const modified=()=>{const st=state();for(const [f,h] of Object.entries(st.files||{})){try{if(sha1(fs.readFileSync(path.join(root,f)))!==h)return true;}catch(e){return true;}}return false;};
  let busy=false;
  async function get(url,asJson){const r=await fetch(url,{headers:{'User-Agent':'center-os-updater','Accept':asJson?'application/vnd.github+json':'*/*'}});if(!r.ok)throw new Error(url+' '+r.status);return asJson?r.json():Buffer.from(await r.arrayBuffer());}
  async function check(){
    if(busy)return;busy=true;
    try{
      const c=await get(`${API}/repos/${repo}/commits/${branch}`,true);const sha=c.sha;if(!sha)throw new Error('no sha');
      if(sha===cur()&&!modified())return;
      const mf=JSON.parse((await get(`${RAW}/${repo}/${sha}/manifest.json`)).toString('utf8'));
      const files=(mf.files||[]).filter(f=>typeof f==='string'&&!f.includes('..')&&!path.isAbsolute(f)&&!PROTECT.test(f));
      if(!files.length)throw new Error('manifest empty');
      const got=[];
      for(const f of files){const b=await get(`${RAW}/${repo}/${sha}/${f}`);if(!b.length)throw new Error('empty '+f);got.push([f,b]);}
      // 교체 전 기록 백업
      try{const d=new Date(),p=n=>String(n).padStart(2,'0');const name=`pre-update-${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.db`;
        db.exec(`VACUUM INTO '${path.join(root,'backups',name).replace(/'/g,"''")}'`);
        const olds=fs.readdirSync(path.join(root,'backups')).filter(x=>x.startsWith('pre-update-')).sort();while(olds.length>10)fs.unlinkSync(path.join(root,'backups',olds.shift()));}catch(e){log('백업 실패(계속 진행): '+e.message);}
      let serverChanged=false;
      for(const [f,b] of got){
        const dest=path.join(root,f);fs.mkdirSync(path.dirname(dest),{recursive:true});
        let same=false;try{same=fs.readFileSync(dest).equals(b);}catch(e){}
        if(same)continue;
        fs.writeFileSync(dest+'.new',b);fs.renameSync(dest+'.new',dest);
        if(/^(server|updater)\.js$/.test(f))serverChanged=true;
      }
      const hs={};for(const [f,b] of got)hs[f]=sha1(b);
      fs.writeFileSync(verFile,JSON.stringify({sha,files:hs}));
      log(`업데이트 적용: ${sha.slice(0,7)} (${files.length}개 파일)`);
      onApplied(sha,serverChanged);
    }catch(e){log('업데이트 확인 실패(다음에 다시 시도): '+e.message);}
    finally{busy=false;}
  }
  setTimeout(check,15000);setInterval(check,mins*60*1000);
  let last=0;const now=()=>{if(Date.now()-last<20000)return false;last=Date.now();check();return true;};
  log(`자동 업데이트 사용: ${repo} (${branch}) ${mins}분마다 확인`);
  return {now};
};
