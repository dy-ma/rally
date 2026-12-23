import { createRemoteJWKSet, jwtVerify } from 'jose'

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
