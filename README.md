# 석암 클래스 모니터

학생이 직접 허용한 화면을 교사가 확인하는 웹 MVP입니다. 실제 getDisplayMedia와 WebRTC를 사용하며 데모 영상은 없습니다. 영상은 서버에 녹화·저장하지 않고 오디오도 수집하지 않습니다.

## 실행

Node.js 22 이상을 권장합니다. 프로젝트 폴더에서 실행합니다.

```powershell
npm install
npx tsx apps/server/src/setup.ts
npm run dev
```

최초 계정은 `data/initial-login.txt`에 임의 비밀번호로 생성됩니다. 이미 계정이 있으면 setup을 다시 실행하지 않습니다. 교사: http://127.0.0.1:5173 / 학생: http://127.0.0.1:5173/student

계정 변경 후에는 서버를 다시 시작하세요. 운영에서는 로컬 계정 파일 대신 `TEACHER_ACCOUNTS_JSON` 비밀 환경변수를 사용합니다.

학교 계정을 추가하거나 비밀번호를 변경하려면 다음 명령을 사용합니다. 실제 비밀번호를 명령 기록에 남기지 않도록 학교 보안 정책에 따라 처리하세요.

```powershell
npm run account -- 교사아이디 "선택한12자이상비밀번호"
```

수업명과 학년·반을 입력하고 수업을 시작합니다. 학생은 코드와 번호/별칭을 입력하고 안내를 확인합니다. 교사가 참여를 승인한 뒤 학생이 화면 공유 시작을 누릅니다. 다른 학생에게 화면은 전송되지 않습니다.

## 검증

```powershell
npm test
npm run build
```

자동 테스트는 실제 별도 서버를 실행해 로그인 실패/성공, 무단 수업 생성, 학생 참여·승인, 승인 전 시그널링 차단, 승인 후 전달, 집중 안내 수신 확인·해제, 메시지, 종료 후 코드 폐기를 검증합니다. 별도 정책 테스트는 교차 수업방·학생 간 시그널링 차단과 안내 시간 범위를 확인합니다. 배포 설정 테스트는 bcrypt 계정 형식, HTTPS origin 및 운영용 세션 비밀값을 검사합니다. 실제 화면 선택 및 영상 재생은 아래 수동 검수가 필요합니다.

GitHub Actions는 push와 pull request에서 테스트와 빌드를 실행합니다.

## GitHub 및 Railway 배포

GitHub Pages는 이 프로그램의 Node.js·Socket.IO 서버를 실행할 수 없으므로 서버를 지원하는 호스팅을 사용해야 합니다. 저장소에는 Railway용 `Dockerfile`과 `railway.json`을 포함했습니다. Docker 빌드 단계에서 TypeScript와 웹 정적 파일을 생성하고, 실행 이미지에는 운영 의존성과 빌드 결과만 넣습니다. 로컬 비밀번호 파일은 Docker 이미지에도 포함하지 않습니다.

1. Railway에서 GitHub 저장소 `kimjs0925/screencheck`의 main 브랜치를 연결합니다. Root Directory는 저장소 루트입니다.
2. Dockerfile을 자동 감지해 빌드합니다. 별도 Build Command는 입력하지 않습니다.
3. 시작 명령과 상태 확인 경로(`/healthz`)는 `railway.json`에 지정되어 있습니다. 서버는 Railway의 PORT와 0.0.0.0을 사용합니다.
4. Variables에서 `NODE_ENV=production`과 32자 이상 임의 `SESSION_SECRET`을 설정합니다.
5. `TEACHER_ACCOUNTS_JSON`을 **비밀 환경변수**로 설정합니다. 값은 교사 아이디를 키, bcrypt 해시를 값으로 하는 JSON 객체입니다. 개발용 accounts.json을 GitHub에 올리지 마세요.
6. Settings → Networking → Generate Domain으로 공개 HTTPS 주소를 생성합니다. 앱은 Railway의 `RAILWAY_PUBLIC_DOMAIN`에 https://를 붙여 허용 출처로 사용합니다. 사용자 도메인을 사용하면 `PUBLIC_ORIGIN=https://실제도메인`도 설정합니다. 개발용 PUBLIC_ORIGIN을 운영 환경에 복사하지 마세요.
7. 인스턴스 수는 1개를 유지하세요. 수업방과 세션은 메모리 상태이므로 다중 인스턴스나 수업 중 재배포를 지원하지 않습니다.

학교망·서로 다른 네트워크의 실영상 연결에는 학교 승인 TURN 서버가 필요할 수 있습니다. 배포 URL이 열리는 것과 실제 영상 연결 검증은 구분해야 합니다.

`.env`, `data/`, 브라우저 테스트 기록은 Git에서 제외됩니다. 비밀값을 GitHub Actions 로그나 저장소 파일에 넣지 마세요.

배포용 비밀값을 처음 생성할 때는 `npx tsx apps/server/src/deployment-credentials.ts`를 실행하세요. `data/deployment-secrets.json`의 각 값을 Railway 환경변수로 설정하고, 로그인 비밀번호는 `data/deployment-login.txt`에서 확인합니다. 이 파일들은 로컬에만 보관합니다. 운영 테스트는 HTTPS 프록시 뒤의 Secure·HttpOnly 쿠키, 환경변수 계정 로그인, 허용되지 않은 Origin 차단과 health 응답을 검증합니다.

## HTTPS 및 배포

직접 서버를 운영한다면 `.env.example`을 `.env`로 복사하고 임의 SESSION_SECRET과 실제 PUBLIC_ORIGIN을 설정하세요. 운영에서는 NODE_ENV=production, HTTPS origin과 `TEACHER_ACCOUNTS_JSON`이 필수입니다.

```powershell
npm run build
$env:NODE_ENV="production"
npm start
```

운영 서버는 기본 0.0.0.0:3001(PORT 지정 시 해당 포트)에서 정적 프런트엔드와 API를 함께 제공합니다. 개발 서버는 127.0.0.1에만 바인딩합니다. 직접 운영할 때는 학교 승인 TLS 리버스 프록시로 공개하고 WebSocket 업그레이드를 전달하세요. 프록시는 인터넷에서 전달된 X-Forwarded-*를 덮어쓰는 단일 신뢰 프록시로 구성해야 합니다. 배포 예:

```nginx
server {
    listen 443 ssl;
    server_name class.school.example;
    ssl_certificate /etc/ssl/class/fullchain.pem;
    ssl_certificate_key /etc/ssl/class/privkey.pem;
    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Origin $http_origin;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
    }
}
```

학생 기기에서 교사 PC의 일반 HTTP IP 주소로 접속하면 화면 공유가 제한됩니다. localhost 개발 환경 외에는 신뢰된 HTTPS 인증서가 필요합니다. 개발 서버는 로컬에만 바인딩되어 있습니다.

학교 승인 TURN 서비스가 필요하면 TURN_URL(쉼표 구분 turn:/turns: URL)과 TURN_SECRET(HMAC 공유 비밀값)을 설정하세요. 승인된 세션에 1시간 자격증명을 발급합니다. 기본 외부 STUN/TURN은 사용하지 않습니다. NAT/방화벽 환경에서 TURN 없이 영상 연결이 실패할 수 있습니다. TURN 서버의 인증·포트·방화벽 설정은 학교 IT 담당자가 별도로 구성해야 합니다.

## 수동 검수 체크리스트

- [ ] 교사와 학생을 다른 브라우저 프로필/기기에서 열고 승인 전 공유가 불가능한지 확인
- [ ] 화면 선택창 취소, 탭/창/전체 화면 선택, 브라우저의 공유 중지 버튼 확인
- [ ] 실제 교사 영상 수신, 확대·복원, 학생 간 영상 비노출 확인
- [ ] 개별/전체 안내, 전체 적용 확인창, 15~180초 자동 해제 및 메시지 확인
- [ ] 같은 탭 공유 시 안내가 영상에 나타날 수 있고 다른 창 공유 시 유지됨을 확인
- [ ] 안내 중 공유 중지와 긴급 종료가 항상 가능한지 확인
- [ ] 학생/교사 탭 닫기, 네트워크 단절, 수업 종료 시 영상 종료 및 안내 해제 확인
- [ ] Windows Chrome/Edge와 학교 기기에서 권한·재접속 확인
- [ ] 실제 학교망에서 5→15→30명 CPU·메모리·대역폭·지연 측정 후 허용 인원 결정
- [ ] 관리자 승인, 개인정보 담당자 검토, 보호자·학생 안내 및 대체 참여 방법 확인

## MVP 제약과 운영 경계

- 집중 안내는 학생 웹페이지 내부에만 표시합니다. OS 전체 차단, 강제 전체화면, 입력 가로채기, 몰래 감시는 없습니다. 수신 확인도 OS 차단을 의미하지 않습니다.
- 교사 연결 단절 또는 서버 재시작 시 수업을 종료합니다. 교사가 같은 세션에서 다시 로그인하거나 로그아웃해도 기존 연결과 수업을 종료합니다. 모든 소켓 이벤트에서 현재 세션 유효성을 확인하며 유휴 연결도 30초마다 점검합니다.
- 학생 재접속 시 코드 입력과 교사 승인 및 자발적 화면 공유가 다시 필요합니다. 현재 접속 인원은 승인 대기 포함 최대 35명입니다. 연결 끊김 기록은 최근 35개까지만 유지하며 참여 한도를 차지하지 않습니다. 같은 번호·별칭으로 재접속하면 이전 오프라인 카드를 교체하고 새 승인을 기다립니다. 승인 전 종료된 참여 요청은 제거합니다.
- 수업은 2시간 후 종료되고 코드도 폐기됩니다. 코드 요청은 연결별 및 IP별로 제한하고 같은 방에서 온라인 별칭 중복을 방지합니다.
- 상태와 세션은 메모리에 있습니다. 단일 서버 MVP이며 운영 확장 시 공유 세션 저장소, 계정 관리·비밀번호 재설정 UI, 수업 복구 정책이 필요합니다. 학교 SSO와 SFU는 미구현입니다.
- 로컬 계정 해시는 data/accounts.json에 저장됩니다. 폴더 접근 권한과 백업을 학교 정책으로 제한하세요. 비밀값, 계정 파일과 초기 비밀번호는 Git에서 제외됩니다. 데모/기본 공통 비밀번호는 제공하지 않습니다.
- 썸네일은 480×270/3fps, 확대는 720p/10fps를 요청하지만 브라우저가 적용하는 실제 품질은 다를 수 있습니다. 30명 성능과 브라우저 실영상 검수는 아직 확인하지 않았습니다.
- 녹화·스크린샷·검색 기록·키 입력·음성·개인 파일·외부 AI 분석·자동 평가는 수집하거나 구현하지 않습니다. 애플리케이션은 시그널링/학생 원문 로그를 남기지 않습니다. 프록시 접근 로그와 오류 보존 정책은 학교에서 별도 설정하세요.
- 배포 전 학교 관리자 승인과 개인정보 검토가 필요하며, 수업 목적 외 사용과 방과 후 상시 감시는 금지합니다.
