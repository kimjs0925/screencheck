import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {hashSync} from 'bcryptjs';
import {io,Socket} from 'socket.io-client';

const password=randomBytes(24).toString('hex');
function event(s:Socket,name:string){return new Promise<any>((resolve,reject)=>{const timer=setTimeout(()=>{s.off(name,handler);reject(Error('timeout '+name));},5000);const handler=(value:any)=>{clearTimeout(timer);resolve(value);};s.once(name,handler);});}
async function fixture(port:number){
 const base=`http://127.0.0.1:${port}`;
 const child=spawn(process.execPath,['--import',pathToFileURL(resolve('node_modules/tsx/dist/loader.mjs')).href,resolve('apps/server/src/index.ts')],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',NODE_ENV:'test',TEACHER_ACCOUNTS_JSON:JSON.stringify({teacher:hashSync(password,4)})},stdio:['ignore','pipe','pipe']});
 const sockets:Socket[]=[];
 await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('server timeout')),10000);child.stdout.once('data',()=>{clearTimeout(timer);resolve();});child.once('exit',()=>{clearTimeout(timer);reject(Error('server exited'));});});
 return {
  base,
  async login(cookie?:string){const r=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify({username:'teacher',password})});assert.equal(r.status,200);return r.headers.get('set-cookie')!.split(';')[0];},
  async socket(cookie?:string){const s=io(base,{transports:['websocket'],extraHeaders:cookie?{Cookie:cookie}:{},autoConnect:false,reconnection:false});sockets.push(s);const p=event(s,'connect');s.connect();await p;return s;},
  async close(){for(const s of sockets)s.disconnect();child.kill();await new Promise<void>(r=>{if(child.exitCode!==null)r();else child.once('exit',()=>r());});}
 };
}

test('재로그인으로 무효화된 소켓은 끊기고 기존 수업도 종료된다',{timeout:15000},async()=>{
 const f=await fixture(3201);
 try{
  const cookie=await f.login();const teacher=await f.socket(cookie);
  let p=event(teacher,'room:state');teacher.emit('room:create',{title:'회귀시험',classLabel:'합성 학급'});const room=await p;
  const student=await f.socket();p=event(student,'room:joined');student.emit('room:join',{code:room.code,alias:'01'});await p;
  const disconnected=event(teacher,'disconnect');const ended=event(student,'room:ended');
  const nextCookie=await f.login(cookie);
  await Promise.race([disconnected,new Promise((_,reject)=>setTimeout(()=>reject(Error('old authenticated socket survived regeneration')),1000))]);
  await ended;assert.equal(teacher.connected,false);
  const fresh=await f.socket(nextCookie);p=event(fresh,'room:state');fresh.emit('room:create',{title:'새 수업',classLabel:'합성 학급'});await p;
  const loggedOut=event(fresh,'disconnect');await fetch(f.base+'/api/logout',{method:'POST',headers:{Cookie:nextCookie}});await loggedOut;
 }finally{await f.close();}
});

test('접속 종료 40회 후에도 참여 가능하고 같은 별칭은 승인 없이 복구되지 않는다',{timeout:15000},async()=>{
 const f=await fixture(3202);
 try{
  const teacher=await f.socket(await f.login());let p=event(teacher,'room:state');teacher.emit('room:create',{title:'재참여 시험',classLabel:'합성 학급'});const room=await p;
  for(let i=0;i<40;i++){
   const student=await f.socket();p=event(student,'room:joined');student.emit('room:join',{code:room.code,alias:'합성-'+i});await p;
   p=event(student,'room:approved');teacher.emit('room:approve',{id:student.id,allow:true});await p;
   const id=student.id;
   await new Promise<void>(resolve=>{const handler=(state:any)=>{if(state.members.some((m:any)=>m.id===id&&!m.online)){teacher.off('room:state',handler);resolve();}};teacher.on('room:state',handler);student.disconnect();});
  }
  const next=await f.socket();p=event(next,'room:joined');next.emit('room:join',{code:room.code,alias:'合成-new'});await p;
  const same=await f.socket();const state=new Promise<any>(resolve=>{const handler=(value:any)=>{if(value.members.some((m:any)=>m.id===same.id)){teacher.off('room:state',handler);resolve(value);}};teacher.on('room:state',handler);});
  p=event(same,'room:joined');same.emit('room:join',{code:room.code,alias:'합성-39'});await p;const result=await state;
  assert.equal(result.members.filter((m:any)=>m.alias==='합성-39').length,1);
  assert.equal(result.members.find((m:any)=>m.id===same.id).approved,false);
  assert.ok(result.members.length<=70);
  for(let i=0;i<33;i++){const s=await f.socket();p=event(s,'room:joined');s.emit('room:join',{code:room.code,alias:'접속중-'+i});await p;}
  const overflow=await f.socket();p=event(overflow,'error:notice');overflow.emit('room:join',{code:room.code,alias:'한도초과'});assert.match(await p,/인원 한도/);
 }finally{await f.close();}
});
