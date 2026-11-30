import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import {compareSync} from 'bcryptjs';
import {createServer} from 'node:http';
import {randomBytes,randomInt,randomUUID,createHmac} from 'node:crypto';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {Server,Socket} from 'socket.io';
import type {Member,RoomView} from '../../../packages/shared/src/types.js';
import {canSignal,focusDuration} from './policy.js';
import {allowedOrigins,loadAccounts} from './config.js';
declare module 'express-session' {interface SessionData {teacher?:string}}
const prod=process.env.NODE_ENV==='production';
const origins=allowedOrigins(prod);
const accounts=loadAccounts();
if(prod&&!Object.keys(accounts).length)throw Error('운영 환경에는 TEACHER_ACCOUNTS_JSON으로 교사 계정을 설정해야 합니다.');
const app=express(); app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{directives:{'script-src':["'self'"],'connect-src':["'self'",'wss:','ws:'],'img-src':["'self'",'data:']}}}));
app.use(express.json({limit:'8kb'}));
const sessionStore=new session.MemoryStore();
const sessionMiddleware=session({store:sessionStore,secret:process.env.SESSION_SECRET||randomBytes(48).toString('hex'),resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'strict',secure:prod,maxAge:8*3600000}});
app.use(sessionMiddleware);
app.get('/healthz',(_req,res)=>res.json({status:'ok'}));
app.use('/api', (req,res,next)=>{const origin=req.headers.origin;if(origin && !origins.has(origin)) return res.sendStatus(403);next();});
app.post('/api/login',rateLimit({windowMs:15*60000,limit:15}), (req,res)=>{const {username,password}=req.body||{};if(typeof username!=='string'||typeof password!=='string'||password.length>256||!Object.hasOwn(accounts,username)||typeof accounts[username]!=='string'||!compareSync(password,accounts[username])) return res.status(401).json({error:'아이디 또는 비밀번호를 확인해 주세요.'});disconnectSession(req.sessionID);req.session.regenerate(err=>{if(err)return res.sendStatus(500);req.session.teacher=username;req.session.save(err=>err?res.sendStatus(500):res.json({ok:true}));});});
app.get('/api/me',(req,res)=>res.json({teacher:req.session.teacher||null}));
app.post('/api/logout',(req,res)=>{disconnectSession(req.sessionID);req.session.destroy(err=>err?res.sendStatus(500):res.json({ok:true}));});
app.get('/api/ice',(req,res)=>{if(!req.session.teacher && ![...io.sockets.sockets.values()].some(s=>s.data.sessionID===req.sessionID && s.data.role==='student' && rooms.get(s.data.roomId)?.members.get(s.id)?.approved))return res.sendStatus(403);const iceServers:any[]=[];if(process.env.TURN_URL && process.env.TURN_SECRET){const username=`${Math.floor(Date.now()/1000)+3600}:${randomUUID()}`;iceServers.push({urls:process.env.TURN_URL.split(','),username,credential:createHmac('sha1',process.env.TURN_SECRET).update(username).digest('base64')});}res.json({iceServers});});
app.get('/api/session',(req,res)=>{req.session.cookie.maxAge=8*3600000;(req.session as any).initialized=true;req.session.save(()=>res.json({ok:true}));});
const http=createServer(app);const io=new Server(http,{maxHttpBufferSize:64000,allowRequest:(req,cb)=>cb(null,!req.headers.origin || origins.has(req.headers.origin))});
io.engine.use(sessionMiddleware);
// Persist anonymous socket sessions too; never authorize events from a cached Session object.
io.use((s,next)=>{const req=s.request as express.Request;req.session.save(err=>{if(err)return next(err);s.data.sessionID=req.sessionID;s.data.teacher=req.session.teacher;next();});});
function disconnectSession(id:string){for(const s of io.sockets.sockets.values())if(s.data.sessionID===id)s.disconnect(true);}
function validateSession(s:Socket,done:(valid:boolean)=>void){sessionStore.get(s.data.sessionID,(err,current)=>{const expires=current?.cookie.expires;const valid=!err&&s.connected&&!!current&&current.teacher===s.data.teacher&&(!expires||new Date(expires).getTime()>Date.now());if(!valid&&s.connected){s.emit('error:notice','로그인 또는 참여 세션이 만료되었습니다. 다시 접속해 주세요.');s.disconnect(true);}done(valid);});}
type Room={id:string;teacher:string;teacherSocket:string;title:string;classLabel:string;code:string;expiresAt:number;members:Map<string,Member>};
const rooms=new Map<string,Room>();
const joinLimits=new Map<string,{count:number;until:number}>();
function view(r:Room):RoomView{return {...r,members:[...r.members.values()].sort((a,b)=>a.alias.localeCompare(b.alias,'ko',{numeric:true})),teacher:undefined,teacherSocket:undefined} as RoomView;}
function publish(r:Room){io.to(r.teacherSocket).emit('room:state',view(r));}
function pruneOffline(r:Room){const offline=[...r.members.values()].filter(m=>!m.online).sort((a,b)=>b.updatedAt-a.updatedAt);for(const m of offline.slice(35))r.members.delete(m.id);}
function end(r:Room){io.to(r.id).emit('room:ended');for(const s of io.sockets.sockets.values())if(s.data.roomId===r.id){s.leave(r.id);s.data.roomId=undefined;s.data.role=undefined;}rooms.delete(r.id);}
io.on('connection',(s:Socket)=>{
 s.data.sessionID=(s.request as any).sessionID;let windowAt=Date.now(),count=0;
 s.use((_packet,next)=>validateSession(s,valid=>valid?next():next(Error('세션 만료'))));
 const sessionCheck=setInterval(()=>validateSession(s,()=>{}),30000);sessionCheck.unref();s.once('disconnect',()=>clearInterval(sessionCheck));
 s.use(([event,payload],next)=>{if(Date.now()-windowAt>10000){windowAt=Date.now();count=0;}if(++count>300)return next(Error('요청이 너무 많습니다.'));if(!['room:end','room:leave'].includes(event)&&(!payload||typeof payload!=='object'||Array.isArray(payload)))return next(Error('잘못된 요청입니다.'));next();});
 const fail=(message:string)=>s.emit('error:notice',message);
 const teacherRoom=()=>{const r=rooms.get(s.data.roomId);return r && s.data.role==='teacher' && r.teacherSocket===s.id?r:undefined;};
 s.on('room:create',(input)=>{const teacher=s.data.teacher;if(!teacher)return fail('교사 로그인이 필요합니다.');if(s.data.roomId)return fail('현재 수업을 먼저 종료해 주세요.');if([...rooms.values()].some(r=>r.teacher===teacher))return fail('다른 창에서 진행 중인 수업이 있습니다.');if(typeof input?.title!=='string'||typeof input.classLabel!=='string'||!input.title.trim()||!input.classLabel.trim())return fail('수업명과 학년·반을 입력해 주세요.');let code:string;do{code=String(randomInt(100000,1000000));}while([...rooms.values()].some(r=>r.code===code));const r:Room={id:randomUUID(),teacher,teacherSocket:s.id,title:input.title.trim().slice(0,60),classLabel:input.classLabel.trim().slice(0,40),code,expiresAt:Date.now()+2*3600000,members:new Map()};rooms.set(r.id,r);s.data.role='teacher';s.data.roomId=r.id;s.join(r.id);publish(r);});
 let joinAttempts=0;
 s.use(([event],next)=>{if(event!=='room:join')return next();const ip=s.handshake.address;let limit=joinLimits.get(ip);if(!limit||limit.until<Date.now()){limit={count:0,until:Date.now()+60000};joinLimits.set(ip,limit);}if(++limit.count>120){s.emit('error:notice','접속 요청이 많습니다. 1분 후 다시 시도해 주세요.');return next(Error('접속 제한'));}next();});
 s.on('room:join',(input)=>{if(s.data.roomId)return fail('이미 수업에 참여 중입니다.');if(++joinAttempts>10)return fail('접속 시도가 너무 많습니다. 잠시 후 다시 접속해 주세요.');const r=[...rooms.values()].find(r=>r.code===input?.code && r.expiresAt>Date.now());if(!r)return fail('유효한 접속 코드를 입력해 주세요.');if(typeof input.alias!=='string'||!input.alias.trim())return fail('번호 또는 별칭을 입력해 주세요.');if([...r.members.values()].filter(m=>m.online).length>=35)return fail('수업 참여 인원 한도입니다.');const alias=input.alias.trim().slice(0,24);if([...r.members.values()].some(m=>m.online&&m.alias===alias))return fail('이미 사용 중인 번호 또는 별칭입니다.');for(const m of r.members.values())if(!m.online&&m.alias===alias)r.members.delete(m.id);s.data.role='student';s.data.roomId=r.id;s.join(r.id);r.members.set(s.id,{id:s.id,alias,approved:false,online:true,sharing:false,updatedAt:Date.now()});s.emit('room:joined',{title:r.title,classLabel:r.classLabel});publish(r);});
 s.on('room:approve',({id,allow}={})=>{const r=teacherRoom(),m=r?.members.get(id);if(!r||!m)return; if(!allow){io.to(id).emit('room:rejected');const other=io.sockets.sockets.get(id);other?.leave(r.id);if(other){other.data.roomId=undefined;other.data.role=undefined;}r.members.delete(id);}else{m.approved=true;io.to(id).emit('room:approved',{teacherId:s.id});}publish(r);});
 s.on('share:status',({sharing}={})=>{const r=rooms.get(s.data.roomId),m=r?.members.get(s.id);if(!r||!m?.approved)return;m.sharing=sharing===true;m.updatedAt=Date.now();publish(r);if(!m.sharing)io.to(r.teacherSocket).emit('share:stopped',{id:s.id});});
 for(const event of ['rtc:offer','rtc:answer','rtc:ice'])s.on(event,({target,payload}={})=>{const other=io.sockets.sockets.get(target),r=rooms.get(s.data.roomId);if(!other||!r)return;const approved=new Set([...r.members.values()].filter(m=>m.approved).map(m=>m.id));if(canSignal({role:s.data.role,roomId:r.id,id:s.id},{role:other.data.role,roomId:other.data.roomId,id:other.id},approved))io.to(target).emit(event,{from:s.id,payload});});
 s.on('quality:set',({id,expanded}={})=>{const r=teacherRoom();if(r?.members.get(id)?.approved)io.to(id).emit('quality:set',{expanded:expanded===true});});
 s.on('focus:on',({id,seconds}={})=>{const r=teacherRoom();if(!r)return;for(const m of r.members.values())if(m.approved&&m.online&&(!id||m.id===id)){m.focus={id:randomUUID(),expiresAt:Date.now()+focusDuration(seconds),ack:false};io.to(m.id).emit('focus:on',m.focus);}publish(r);});
 s.on('focus:off',({id}={})=>{const r=teacherRoom();if(!r)return;for(const m of r.members.values())if(!id||m.id===id){m.focus=undefined;io.to(m.id).emit('focus:off');}publish(r);});
 s.on('focus:ack',({id}={})=>{const r=rooms.get(s.data.roomId),m=r?.members.get(s.id);if(r&&m&&m.focus&&m.focus.id===id && m.focus.expiresAt>Date.now()){m.focus.ack=true;publish(r);}});
 s.on('message:send',({id,text}={})=>{const r=teacherRoom();if(!r||typeof text!=='string'||!text.trim())return;for(const m of r.members.values())if(m.approved&&m.online&&(!id||m.id===id))io.to(m.id).emit('message:received',text.trim().slice(0,500));});
 s.on('room:end',()=>{const r=teacherRoom();if(r)end(r);});
 s.on('room:leave',()=>s.disconnect(true));
 s.on('disconnect',()=>{const r=rooms.get(s.data.roomId);if(!r)return;if(r.teacherSocket===s.id){end(r);return;}const m=r.members.get(s.id);if(m){m.online=false;m.sharing=false;m.focus=undefined;m.updatedAt=Date.now();if(!m.approved)r.members.delete(m.id);pruneOffline(r);io.to(r.teacherSocket).emit('share:stopped',{id:s.id});publish(r);}});
});
setInterval(()=>{for(const [ip,limit] of joinLimits)if(limit.until<Date.now())joinLimits.delete(ip);for(const r of rooms.values()){if(r.expiresAt<=Date.now()){end(r);continue;}let changed=false;for(const m of r.members.values())if(m.focus&&m.focus.expiresAt<=Date.now()){m.focus=undefined;io.to(m.id).emit('focus:off');changed=true;}if(changed)publish(r);}},1000).unref();
app.use('/api',(_req,res)=>res.status(404).json({error:'API를 찾을 수 없습니다.'}));
if(existsSync('dist')){app.use(express.static(resolve('dist')));app.get('/{*path}',(_req,res)=>res.sendFile(resolve('dist/index.html')));}
http.listen(Number(process.env.PORT)||3001,process.env.HOST||(prod?'0.0.0.0':'127.0.0.1'),()=>console.log('Class Monitor listening on port '+ (process.env.PORT||3001)));
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{for(const r of rooms.values())end(r);io.close();http.close(()=>process.exit(0));setTimeout(()=>process.exit(0),5000).unref();});

