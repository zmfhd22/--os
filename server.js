// 센터 인포데스크 OS - 자체 서버 (Node.js 22.13 이상, 별도 설치 패키지 없음)
'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {DatabaseSync}=require('node:sqlite');
const ROOT=__dirname,PUB=path.join(ROOT,'public'),DATA=path.join(ROOT,'data'),BAK=path.join(ROOT,'backups');
let cfg={port:3000,password:''};
try{cfg={...cfg,...JSON.parse(fs.readFileSync(path.join(ROOT,'config.json'),'utf8'))};}catch(e){}
if(process.env.PORT)cfg.port=+process.env.PORT;
if(process.env.APP_PASSWORD!==undefined)cfg.password=process.env.APP_PASSWORD;
const COLS=['worklog','complaints','bookings','seats','billing','repairs','sauna','staff','drafts','inspections','settings','undolog'];
fs.mkdirSync(DATA,{recursive:true});fs.mkdirSync(BAK,{recursive:true});
const db=new DatabaseSync(process.env.DB_FILE||path.join(DATA,'center.db'));
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS docs(col TEXT NOT NULL,id TEXT NOT NULL,json TEXT NOT NULL,PRIMARY KEY(col,id));
CREATE TABLE IF NOT EXISTS blobs(id TEXT PRIMARY KEY,type TEXT,data BLOB NOT NULL,created INTEGER);`);
const q={
  all:db.prepare('SELECT id,json FROM docs WHERE col=?'),
  get:db.prepare('SELECT json FROM docs WHERE col=? AND id=?'),
  put:db.prepare('INSERT INTO docs(col,id,json) VALUES(?,?,?) ON CONFLICT(col,id) DO UPDATE SET json=excluded.json'),
  del:db.prepare('DELETE FROM docs WHERE col=? AND id=?'),
  bput:db.prepare('INSERT INTO blobs(id,type,data,created) VALUES(?,?,?,?)'),
  bget:db.prepare('SELECT type,data FROM blobs WHERE id=?')
};
const clients=new Set();
let VERSION=(()=>{try{return fs.readFileSync(path.join(DATA,'.version'),'utf8').trim();}catch(e){return String(Date.now());}})();
const send=(res,ev,obj)=>res.write(`event: ${ev}\ndata: ${JSON.stringify(obj)}\n\n`);
const broadcast=(ev,obj)=>clients.forEach(r=>send(r,ev,obj));
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.json':'application/json','.ico':'image/x-icon'};

function authed(req){
  if(!cfg.password)return true;
  const h=req.headers.authorization||'';if(!h.startsWith('Basic '))return false;
  const p=Buffer.from(h.slice(6),'base64').toString('utf8');const pw=p.slice(p.indexOf(':')+1);
  const a=Buffer.from(pw),b=Buffer.from(cfg.password);
  return a.length===b.length&&crypto.timingSafeEqual(a,b);
}
function body(req,limit){return new Promise((res,rej)=>{const ch=[];let n=0;req.on('data',c=>{n+=c.length;if(n>limit){rej(new Error('big'));req.destroy();return;}ch.push(c);});req.on('end',()=>res(Buffer.concat(ch)));req.on('error',rej);});}
const json=(res,code,o)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(o));};

const server=http.createServer(async(req,res)=>{
  try{
    if(!authed(req)){res.writeHead(401,{'WWW-Authenticate':'Basic realm="Center OS", charset="UTF-8"'});return res.end('로그인이 필요합니다.');}
    const u=new URL(req.url,'http://x');const p=decodeURIComponent(u.pathname);
    if(p==='/_check-update'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({started:!!(UPD&&UPD.now())}));}
    if(p==='/_events'){
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});
      res.write('retry: 2000\n\n');
      send(res,'version',{v:VERSION});
      for(const c of COLS)send(res,'snapshot',{col:c,docs:q.all.all(c).map(r=>({id:r.id,data:JSON.parse(r.json)}))});
      clients.add(res);const hb=setInterval(()=>res.write(': hb\n\n'),20000);
      req.on('close',()=>{clients.delete(res);clearInterval(hb);});return;
    }
    let m;
    if((m=p.match(/^\/_api\/doc\/([^/]+)\/([^/]+)$/))){
      const [,col,id]=m;if(!COLS.includes(col))return json(res,400,{error:'col'});
      if(req.method==='DELETE'){q.del.run(col,id);broadcast('change',{col,id,data:null});return json(res,200,{ok:1});}
      if(req.method==='PUT'||req.method==='PATCH'){
        const d=JSON.parse((await body(req,5e6)).toString('utf8')||'{}');
        let out=d;
        if(req.method==='PATCH'){const r=q.get.get(col,id);out={...(r?JSON.parse(r.json):{}),...d};}
        out.id=out.id||id;q.put.run(col,id,JSON.stringify(out));broadcast('change',{col,id,data:out});return json(res,200,{ok:1});
      }
      return json(res,405,{});
    }
    if(p==='/_upload'&&req.method==='POST'){
      const buf=await body(req,60e6);const id=crypto.randomUUID();const type=req.headers['content-type']||'application/octet-stream';
      q.bput.run(id,type,buf,Date.now());return json(res,200,{id,url:'/_blob/'+id,contentType:type});
    }
    if((m=p.match(/^\/_blob\/([\w-]+)$/))){
      const r=q.bget.get(m[1]);if(!r){res.writeHead(404);return res.end();}
      res.writeHead(200,{'Content-Type':r.type,'Cache-Control':'private, max-age=31536000'});return res.end(Buffer.from(r.data));
    }
    // 정적 파일
    let f=path.normalize(path.join(PUB,p==='/'?'index.html':p));
    if(!f.startsWith(PUB)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('Not found');}
    res.writeHead(200,{'Content-Type':MIME[path.extname(f).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache'});
    fs.createReadStream(f).pipe(res);
  }catch(e){console.error(e);try{json(res,500,{error:'server'});}catch(_){}}
});

// 하루 한 번 자동 백업 (최근 30개 보관)
function backup(){
  try{
    const d=new Date();const name=`center-${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}.db`;
    const f=path.join(BAK,name);if(fs.existsSync(f))return;
    db.exec(`VACUUM INTO '${f.replace(/'/g,"''")}'`);
    const olds=fs.readdirSync(BAK).filter(x=>/^center-.*\.db$/.test(x)).sort();
    while(olds.length>30)fs.unlinkSync(path.join(BAK,olds.shift()));
    console.log('백업 완료:',name);
  }catch(e){console.error('백업 실패',e.message);}
}
backup();setInterval(backup,6*3600*1000);
// 화면 파일(index.html)이 바뀌면 접속 중인 모든 PC에 "새 버전" 안내를 띄웁니다.
fs.watchFile(path.join(PUB,'index.html'),{interval:3000},(cur,prev)=>{if(cur.mtimeMs!==prev.mtimeMs){VERSION='m'+cur.mtimeMs;broadcast('version',{v:VERSION});}});
server.listen(cfg.port,'0.0.0.0',()=>{
  const ips=Object.values(require('os').networkInterfaces()).flat().filter(i=>i.family==='IPv4'&&!i.internal).map(i=>i.address);
  console.log('센터 인포데스크 OS 실행 중');
  console.log('  이 컴퓨터:  http://localhost:'+cfg.port);
  ips.forEach(ip=>console.log('  다른 PC에서: http://'+ip+':'+cfg.port));
  console.log(cfg.password?'  비밀번호 사용 중':'  ※ 비밀번호 없음 (config.json 에서 설정할 수 있습니다)');
});
const UPD=require('./updater')({root:ROOT,cfg,db,log:m=>console.log(m),onApplied:(sha,serverChanged)=>{
  VERSION=sha;broadcast('version',{v:VERSION});
  if(serverChanged){console.log('서버 프로그램이 바뀌어 다시 시작합니다...');setTimeout(()=>{db.close();process.exit(42);},1500);}
}});
process.on('SIGINT',()=>{db.close();process.exit(0);});
