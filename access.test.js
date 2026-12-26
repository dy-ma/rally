import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair, SignJWT } from 'jose'
import { accessVerifier, serverAuth } from './access.js'

test('network access without authentication requires an explicit opt-out', () => {
  const host = '0.0.0.0'
  for (const value of [undefined, '', 'false', '1', 'TRUE', 'true ']) {
    assert.throws(() => serverAuth(host,{RALLY_AUTH_DISABLED:value}), /Configure authentication/)
  }
  const disabled = {RALLY_AUTH_DISABLED:'true'}
  assert.deepEqual(serverAuth(host,disabled), {loopback:false, password:undefined, verify:null, authDisabled:true})
  for (const local of ['127.0.0.1','localhost','::1']) {
    assert.equal(serverAuth(local,{}).loopback, true)
    assert.equal(serverAuth(local,disabled).loopback, true)
  }
})

test('disabling authentication cannot override password or Cloudflare settings', () => {
  const host = '0.0.0.0'
  const access = {RALLY_ACCESS_TEAM:'lab', RALLY_ACCESS_AUD:'rally'}
  const basic = {RALLY_PASSWORD:'test'}
  for (const settings of [basic, access, {RALLY_ACCESS_TEAM:'lab'}, {RALLY_ACCESS_AUD:'rally'}, {RALLY_PASSWORD:''}]) {
    assert.throws(() => serverAuth(host,{...settings,RALLY_AUTH_DISABLED:'true'}), /cannot be combined/)
  }
  assert.equal(serverAuth(host,{...basic,RALLY_AUTH_DISABLED:'false'}).password, 'test')
  assert.equal(typeof serverAuth(host,access).verify, 'function')
  assert.throws(() => serverAuth(host,{...basic,...access}), /Choose either/)
})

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
