import { existsSync, readFileSync } from 'node:fs';

export function loadAccounts(): Record<string, string> {
  const raw = process.env.TEACHER_ACCOUNTS_JSON || (existsSync('data/accounts.json') ? readFileSync('data/accounts.json', 'utf8') : '{}');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('교사 계정 설정 JSON 형식이 올바르지 않습니다.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.values(value).some(hash => typeof hash !== 'string' || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash))) {
    throw new Error('교사 계정에는 bcrypt 비밀번호 해시만 사용할 수 있습니다.');
  }
  return value as Record<string, string>;
}

export function allowedOrigins(production: boolean): Set<string> {
  const configured = process.env.PUBLIC_ORIGIN || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : undefined) || process.env.RENDER_EXTERNAL_URL;
  if (production && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32 || !configured?.startsWith('https://'))) {
    throw new Error('운영 환경에는 32자 이상 SESSION_SECRET과 HTTPS 접속 주소(PUBLIC_ORIGIN 또는 호스팅 도메인)가 필요합니다.');
  }
  const origins = new Set<string>();
  if (configured) origins.add(new URL(configured).origin);
  if (!production) {
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
    origins.add('http://localhost:3001');
    origins.add('http://127.0.0.1:3001');
  }
  return origins;
}
