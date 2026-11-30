import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {hashSync} from 'bcryptjs';
import {randomBytes} from 'node:crypto';
import {io,Socket} from 'socket.io-client';
function event(s:Socket,name:string){return new Promise<any>((resolve,reject)=>{const t=setTimeout(()=>reject(Error('timeout: '+name)),5000);s.once(name,data=>{clearTimeout(t);resolve(data);});});}
test('실제 서버: 인증, 참여 승인, 시그널링 권한, 집중 안내, 수업 종료',async()=>{
 const password=randomBytes(24).toString('hex');
 const dir=mkdtempSync(join(tmpdir(),'class-monitor-'));mkdirSync(join(dir,'data'));writeFileSync(join(dir,'data/accounts.json'),JSON.stringify({teacher:hashSync(password,4)}));
 const child=spawn(process.execPath,['--import',pathToFileURL(resolve('node_modules/tsx/dist/loader.mjs')).href,resolve('apps/server/src/index.ts')],{cwd:dir,env:{...process.env,PORT:'3198',NODE_ENV:'test',PUBLIC_ORIGIN:'http://localhost:5173'},stdio:['ignore','pipe','pipe']});
 const clients:Socket[]=[];const base='http://127.0.0.1:3198';
 async function client(cookie?:string){const s=io(base,{transports:['websocket'],extraHeaders:cookie?{Cookie:cookie}:{},autoConnect:false});clients.push(s);const p=event(s,'connect');s.connect();await p;return s;}
 try{await new Promise<void>((resolve,reject)=>{const t=setTimeout(()=>reject(Error('server start timeout')),10000);child.stdout.on('data',()=>{clearTimeout(t);resolve();});child.on('exit',()=>{clearTimeout(t);reject(Error('server exited'));});});
 const denied=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'teacher',password:'wrong'})});assert.equal(denied.status,401);
 const auth=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'teacher',password})});assert.equal(auth.status,200);const cookie=auth.headers.get('set-cookie')!.split(';')[0];
 const t=await client(cookie),s=await client(),other=await client();
 let p=event(other,'error:notice');other.emit('room:create',{title:'무단',classLabel:'1반'});assert.match(await p,/로그인/);
 p=event(t,'room:state');t.emit('room:create',{title:'과학',classLabel:'3학년 2반'});const room=await p;assert.match(room.code,/^\d{6}$/);
 p=event(s,'room:joined');s.emit('room:join',{code:room.code,alias:'01번'});assert.equal((await p).classLabel,'3학년 2반');
 let offers=0;t.on('rtc:offer',()=>offers++);s.emit('rtc:offer',{target:t.id,payload:{type:'offer',sdp:'blocked'}});await new Promise(r=>setTimeout(r,80));assert.equal(offers,0);
 p=event(s,'room:approved');t.emit('room:approve',{id:s.id,allow:true});await p;
 p=event(t,'rtc:offer');s.emit('rtc:offer',{target:t.id,payload:{type:'offer',sdp:'allowed'}});assert.equal((await p).payload.sdp,'allowed');
 p=event(s,'focus:on');t.emit('focus:on',{seconds:15});const focus=await p;assert.ok(focus.expiresAt>Date.now());
 p=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('ack timeout')),5000);const listener=(state:any)=>{if(state.members[0]?.focus?.ack){clearTimeout(timer);t.off('room:state',listener);resolve(state);}};t.on('room:state',listener);});s.emit('focus:ack',{id:focus.id});const acknowledged=await p;assert.equal(acknowledged.members[0].focus.ack,true);
 p=event(s,'message:received');t.emit('message:send',{text:'함께 집중해요'});assert.equal(await p,'함께 집중해요');
 p=event(s,'focus:off');t.emit('focus:off',{});await p;
 p=event(s,'room:ended');t.emit('room:end');await p;
 p=event(other,'error:notice');other.emit('room:join',{code:room.code,alias:'02번'});assert.match(await p,/유효한/);
 }finally{for(const s of clients)s.disconnect();child.kill();await new Promise<void>(r=>{if(child.exitCode!==null)r();else child.once('exit',()=>r());});rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});


