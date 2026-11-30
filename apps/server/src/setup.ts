import {randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {hashSync} from 'bcryptjs';
if(existsSync('data/accounts.json'))throw Error('이미 계정 파일이 있습니다. npm run account를 사용하세요.');
mkdirSync('data',{recursive:true});
const password=randomBytes(18).toString('base64url');
writeFileSync('data/accounts.json',JSON.stringify({teacher:hashSync(password,12)},null,2));
writeFileSync('data/initial-login.txt',`석암 클래스 모니터 초기 교사 계정\n주소: http://127.0.0.1:5173\n아이디: teacher\n비밀번호: ${password}\n\n이 파일은 로컬에만 보관하고 운영 전 계정을 변경하세요.\n`);
console.log('임의 비밀번호로 교사 계정을 생성했습니다. data/initial-login.txt를 확인하세요.');
