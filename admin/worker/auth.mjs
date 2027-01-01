import { createRemoteJWKSet, jwtVerify } from 'jose';

/** 팀 주소별 공개키 묶음. 키가 바뀌면 jose 가 알아서 다시 받는다. */
const keySets = new Map();

/**
 * 본인인지 확인한다. 통과하면 이메일을, 아니면 null 을 돌려준다.
 *
 * Cloudflare Access 가 앞에서 이미 막지만, Access 설정이 실수로 꺼져도
 * 열리지 않도록 서명·대상·이메일을 여기서 다시 본다.
 * 설정이 하나라도 비어 있으면 아무도 통과시키지 않는다.
 */
export async function whoIs(request, env) {
  const { TEAM_DOMAIN, POLICY_AUD, ALLOWED_EMAIL } = env;
  if (!TEAM_DOMAIN || !POLICY_AUD || !ALLOWED_EMAIL) return null;

  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) return null;

  const issuer = TEAM_DOMAIN.trim().replace(/\/+$/, '');
  if (!keySets.has(issuer)) {
    keySets.set(issuer, createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`)));
  }

  try {
    const { payload } = await jwtVerify(token, keySets.get(issuer), {
      issuer,
      audience: POLICY_AUD.trim(),
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'email'],
    });
    const email = String(payload.email).trim().toLowerCase();
    return email === ALLOWED_EMAIL.trim().toLowerCase() ? email : null;
  } catch (err) {
    console.warn('[auth]', err?.code ?? err?.message);
    return null;
  }
}
