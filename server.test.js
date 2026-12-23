import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { youtubeURL, startSeconds } from './media.js'
import { playableURL, mediaRange, youtubeHandler } from './youtube-server.js'

test('start time from a shared link is applied to the timeline', () => {
  const base = 'https://youtu.be/10s6aEUgdE4'
  for (const [tail, expected] of [['?t=150',150],['?t=1h02m3s',3723],['?start=35',35],['?t=39s',39],['?t=garbage',0],['',0]]) {
    assert.equal(startSeconds(youtubeURL(base+tail)), expected)
  }
})

test('valid byte ranges and Safari-style probes', () => {
  assert.deepEqual(mediaRange(undefined,10),{start:0,end:9})
  assert.deepEqual(mediaRange('bytes=0-1',10),{start:0,end:1})
  assert.deepEqual(mediaRange('bytes=4-',10),{start:4,end:9})
  assert.deepEqual(mediaRange('bytes=-3',10),{start:7,end:9})
  assert.deepEqual(mediaRange('bytes=1-50',10),{start:1,end:9})
  for (const bad of ['bytes=-','bytes=9-4','bytes=10-','bytes=1-2,4-6','bytes=-0']) {
    assert.equal(mediaRange(bad,10),null)
  }
})

test('the proxy only accepts HTTPS media URLs from the YouTube CDN', () => {
  assert.equal(playableURL('https://a.googlevideo.com/videoplayback?q=1').search,'?q=1')
  for (const url of ['http://a.googlevideo.com/videoplayback','https://a.googlevideo.com/other',
    'https://googlevideo.com.example.org/videoplayback','https://user@a.googlevideo.com/videoplayback',
    'https://a.googlevideo.com:8443/videoplayback','http://localhost/']) {
    assert.throws(() => playableURL(url))
  }
})

test('import validates the input, reuses the same stream and keeps upstream URLs private', async t => {
  const seen = []
  const api = youtubeHandler(async (id, signal, progressive) => {
    seen.push({id, progressive})
    return {url:new URL('https://test.googlevideo.com/videoplayback?token=private'), size:100, title:'Test',audio:false}
  })
  const server = createServer((req,res)=>api(req,res,()=>res.writeHead(404).end()))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const request = (url, agent = 'AppleWebKit/537.36 Chrome/131.0 Safari/537.36') =>
    fetch(origin+'/api/youtube',{method:'POST',headers:{'Content-Type':'application/json','User-Agent':agent},body:JSON.stringify({url})})
  assert.equal((await request('https://example.com/watch?v=10s6aEUgdE4')).status,400)
  assert.equal((await request('http://localhost')).status,400)
  assert.equal((await request('https://youtu.be/bad')).status,400)
  const first = await (await request('https://youtu.be/10s6aEUgdE4?t=643')).json()
  const second = await (await request('https://www.youtube.com/watch?v=10s6aEUgdE4&list=ignored')).json()
  assert.deepEqual(seen,[{id:'10s6aEUgdE4',progressive:false}])
  assert.deepEqual(first,second)
  assert.deepEqual(Object.keys(first).sort(),['audio','src','title'])
  assert.match(first.src,/^\/media\/[a-f0-9-]+$/)
  const head = await fetch(origin+first.src,{method:'HEAD',headers:{Range:'bytes=8-'}})
  assert.equal(head.status,206)
  assert.equal(head.headers.get('content-range'),'bytes 8-99/100')
  assert.equal((await fetch(origin+first.src,{headers:{Range:'bytes=120-'}})).status,416)
  assert.equal((await fetch(origin+'/media/unknown')).status,404)
  const link = 'https://youtu.be/10s6aEUgdE4'
  const ipad = await (await request(link, 'AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15')).json()
  assert.notEqual(ipad.src, first.src)
  assert.deepEqual(seen[1],{id:'10s6aEUgdE4',progressive:true})
  assert.deepEqual(await (await request(link, 'AppleWebKit/605.1.15 CriOS/130 Mobile Safari/604.1')).json(), ipad)
  assert.equal(seen.length, 2)
})
