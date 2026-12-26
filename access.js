import { createRemoteJWKSet, jwtVerify } from 'jose'

export function serverAuth(host, env) {
  const {RALLY_PASSWORD:password, RALLY_ACCESS_TEAM:team, RALLY_ACCESS_AUD:aud} = env
  const authDisabled = env.RALLY_AUTH_DISABLED === 'true'
  if (authDisabled && (password !== undefined || team !== undefined || aud !== undefined)) {
    throw new Error('RALLY_AUTH_DISABLED=true cannot be combined with RALLY_PASSWORD, RALLY_ACCESS_TEAM or RALLY_ACCESS_AUD.')
  }
  const verify = team || aud ? accessVerifier(team,aud) : null
  if (verify && password) throw new Error('Choose either Cloudflare Access or RALLY_PASSWORD.')
  const loopback = ['127.0.0.1','localhost','::1'].includes(host)
  if (!loopback && !password && !verify && !authDisabled) {
    throw new Error('Configure authentication for network access and use HTTPS.')
  }
  return {loopback, password, verify, authDisabled}
}

// Verify Access on each request, including requests arriving inside the cluster.
export function accessVerifier(team, audience, lookup) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(team || '') || !audience?.trim()) {
    throw new Error('Set both RALLY_ACCESS_TEAM and RALLY_ACCESS_AUD for Cloudflare Access.')
  }
  const issuer = 'https://' + team + '.cloudflareaccess.com'
  const keys = lookup || createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer))
  return async assertion => {
    if (!assertion) return false
    try {
      await jwtVerify(assertion, keys, {issuer, audience, algorithms:['RS256'], requiredClaims:['exp','email']})
      return true
    } catch {
      return false
    }
  }
}
