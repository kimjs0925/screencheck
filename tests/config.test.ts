import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashSync } from 'bcryptjs';
import { allowedOrigins, loadAccounts } from '../apps/server/src/config.js';
test('배포 계정은 환경변수의 bcrypt 해시만 허용한다',()=>{
 const old=process.env.TEACHER_ACCOUNTS_JSON;
 try {
   const hash=hashSync('test-only-password',4);
   process.env.TEACHER_ACCOUNTS_JSON=JSON.stringify({teacher:hash});
   assert.deepEqual(loadAccounts(),{teacher:hash});
   process.env.TEACHER_ACCOUNTS_JSON=JSON.stringify({teacher:'plaintext'});
   assert.throws(loadAccounts,/bcrypt/);
   process.env.TEACHER_ACCOUNTS_JSON='not-json';
   assert.throws(loadAccounts,/JSON/);
 } finally {if(old===undefined)delete process.env.TEACHER_ACCOUNTS_JSON;else process.env.TEACHER_ACCOUNTS_JSON=old;}
});
test('Render HTTPS 주소를 허용하고 운영 localhost와 짧은 비밀값은 거부한다',()=>{
 const before={...process.env};
 try {
   delete process.env.PUBLIC_ORIGIN;
   delete process.env.RAILWAY_PUBLIC_DOMAIN;
   process.env.RENDER_EXTERNAL_URL='https://example.onrender.com';
   process.env.SESSION_SECRET='x'.repeat(48);
   const origins=allowedOrigins(true);
   assert.equal(origins.has('https://example.onrender.com'),true);
   assert.equal(origins.has('http://127.0.0.1:5173'),false);
   process.env.SESSION_SECRET='short';
   assert.throws(()=>allowedOrigins(true),/SESSION_SECRET/);
 } finally {for(const key of ['PUBLIC_ORIGIN','RAILWAY_PUBLIC_DOMAIN','RENDER_EXTERNAL_URL','SESSION_SECRET']){if(before[key]===undefined)delete process.env[key];else process.env[key]=before[key];}}
});
test('Railway 공개 도메인으로 HTTPS 출처를 구성한다',()=>{
 const before={...process.env};
 try {
  delete process.env.PUBLIC_ORIGIN;
  delete process.env.RENDER_EXTERNAL_URL;
  process.env.RAILWAY_PUBLIC_DOMAIN='screencheck-production.up.railway.app';
  process.env.SESSION_SECRET='s'.repeat(48);
  assert.deepEqual([...allowedOrigins(true)],['https://screencheck-production.up.railway.app']);
 }finally{for(const key of ['PUBLIC_ORIGIN','RAILWAY_PUBLIC_DOMAIN','RENDER_EXTERNAL_URL','SESSION_SECRET']){if(before[key]===undefined)delete process.env[key];else process.env[key]=before[key];}}
});
