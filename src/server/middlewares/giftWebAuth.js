const config = require('../../config');

function clientId() {
  return Number(config.botToken?.split(':')[0]);
}

let keys;
async function verify(token, keySet) {
  const { createRemoteJWKSet, jwtVerify } = await import('jose');
  keys ||= createRemoteJWKSet(new URL('https://oauth.telegram.org/.well-known/jwks.json'));
  const { payload } = await jwtVerify(token, keySet || keys, {
    issuer: 'https://oauth.telegram.org', audience: String(clientId()),
    algorithms: ['RS256','ES256'], requiredClaims: ['exp','iat','id'], maxTokenAge: '30m'
  });
  const userId = Number(payload.id);
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error('Invalid user');
  return { userId, username: payload.preferred_username || '', verified: true, web: true };
}

module.exports = { verify, clientId };
