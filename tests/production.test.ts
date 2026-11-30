import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {hashSync} from 'bcryptjs';
import {randomBytes} from 'node:crypto';
test('운영: HTTPS 프록시 쿠키, 비밀 환경변수 계정, 출처 차단, health 검사',async()=>{
 const base='http://127.0.0.1:3199';
 const password=randomBytes(24).toString('hex');
 const child=spawn(process.execPath,['--import',pathToFileURL(resolve('node_modules/tsx/dist/loader.mjs')).href,resolve('apps/server/src/index.ts')],{env:{...process.env,HOST:'127.0.0.1',PORT:'3199',NODE_ENV:'production',PUBLIC_ORIGIN:'',RENDER_EXTERNAL_URL:'https://test.example',SESSION_SECRET:randomBytes(48).toString('hex'),TEACHER_ACCOUNTS_JSON:JSON.stringify({teacher:hashSync(password,4)})},stdio:['ignore','pipe','pipe']});
 try {
  await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('production start timeout')),10000);child.stdout.on('data',()=>{clearTimeout(timer);resolve();});child.once('exit',()=>{clearTimeout(timer);reject(Error('production server exited'));});});
  assert.equal((await fetch(base+'/healthz')).status,200);
  assert.equal((await fetch(base+'/api/me',{headers:{Origin:'https://attacker.example'}})).status,403);
  assert.equal((await fetch(base+'/api/me',{headers:{Origin:'http://127.0.0.1:5173'}})).status,403);
  const login=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-Proto':'https',Origin:'https://test.example'},body:JSON.stringify({username:'teacher',password})});
  assert.equal(login.status,200);const cookie=login.headers.get('set-cookie')!;
  assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/SameSite=Strict/);
  const me=await fetch(base+'/api/me',{headers:{Cookie:cookie.split(';')[0],'X-Forwarded-Proto':'https'}});
  assert.equal((await me.json()).teacher,'teacher');
  assert.equal((await fetch(base+'/api/unknown')).status,404);
 } finally {child.kill();await new Promise<void>(r=>{if(child.exitCode!==null)r();else child.once('exit',()=>r());});}
});
