import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair, SignJWT } from 'jose'
import { accessVerifier } from './access.js'

test('Access requires a complete configuration', () => {
  assert.throws(() => accessVerifier('lab'))
  assert.throws(() => accessVerifier('invalid.team','rally'))
})

test('Access accepts only current signed user assertions issued for Rally', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const check = accessVerifier('lab','rally',publicKey)
  const token = (claims={}) => new SignJWT({email:'coach@example.org',iss:'https://lab.cloudflareaccess.com',
    aud:['rally'],exp:Math.floor(Date.now()/1000)+60,...claims})
    .setProtectedHeader({alg:'RS256'}).sign(privateKey)
  assert.equal(await check(await token()), true)
  assert.equal(await check(), false)
  assert.equal(await check('unverified'), false)
  for (const claim of [{aud:['other']},{iss:'https://other.cloudflareaccess.com'},{exp:1},{email:undefined}]) {
    assert.equal(await check(await token(claim)), false)
  }
})
