import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { OAuth2Client, CodeChallengeMethod } from 'google-auth-library';

const cookieName = 'district_oauth';
const token = () => randomBytes(32).toString('base64url');
export function googleEnabled() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.APP_ORIGIN);
}

function client() {
  return new OAuth2Client(process.env.GOOGLE_CLIENT_ID,process.env.GOOGLE_CLIENT_SECRET,
    new URL('/api/google-callback',process.env.APP_ORIGIN).href);
}

function cookie(value, age, secure) {
  return `${cookieName}=${value}; Path=/api; Max-Age=${age}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export function startGoogle(secure) {
  const state = token();
  const verifier = token();
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const location = client().generateAuthUrl({
    scope:['openid','profile'],state,code_challenge:challenge,code_challenge_method:CodeChallengeMethod.S256
  });
  return {location,cookie:cookie(state + '.' + verifier,600,secure)};
}

export async function finishGoogle(url, headers, secure) {
  const saved = /(?:^|;\s*)district_oauth=([\w-]{43})\.([\w-]{43})(?:;|$)/.exec(headers.cookie || '');
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  if (!saved || !state || !code || !/^[\w-]{43}$/.test(state)
    || !timingSafeEqual(Buffer.from(state),Buffer.from(saved[1]))) throw new Error('Invalid OAuth state');
  const google = client();
  const {tokens} = await google.getToken({code,codeVerifier:saved[2]});
  if (!tokens.id_token) throw new Error('Missing ID token');
  const identity = (await google.verifyIdToken({idToken:tokens.id_token,audience:process.env.GOOGLE_CLIENT_ID})).getPayload();
  if (!identity?.sub) throw new Error('Missing Google subject');
  return {subject:identity.sub,cookie:cookie('',0,secure)};
}
