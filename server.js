import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { timingSafeEqual } from 'node:crypto'
import { youtubeHandler } from './youtube-server.js'
import { accessVerifier } from './access.js'

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 4317)
const password = process.env.RALLY_PASSWORD
const {RALLY_ACCESS_TEAM:team, RALLY_ACCESS_AUD:aud} = process.env
const verify = team || aud ? accessVerifier(team,aud) : null
if (verify && password) throw new Error('Choose either Cloudflare Access or RALLY_PASSWORD.')
const loopback = ['127.0.0.1','localhost','::1'].includes(host)
if (!loopback && !password && !verify) throw new Error('Configure authentication for network access and use HTTPS.')
const expected = Buffer.from('Basic ' + Buffer.from('rally:' + password).toString('base64'))
const html = await readFile(new URL('./dist/index.html',import.meta.url))
const api = youtubeHandler()
const server = createServer(async (req,res) => {
  res.setHeader('Cache-Control','private, no-store')
  if (loopback && !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host || '')) {
    return res.writeHead(403).end()
  }
  if (verify && !await verify(req.headers['cf-access-jwt-assertion'])) {
    return res.writeHead(403).end()
  }
  if (password) {
    const auth = Buffer.from(req.headers.authorization || '')
    if (auth.length !== expected.length || !timingSafeEqual(auth,expected)) {
      return res.writeHead(401,{'WWW-Authenticate':'Basic realm="Rally", charset="UTF-8"'}).end()
    }
  }
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Frame-Options','DENY')
  api(req,res,() => {
    if (!['GET','HEAD'].includes(req.method) || !['/','/index.html','/Rally.html'].includes(req.url)) {
      return res.writeHead(404).end()
    }
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html)
  })
})
server.listen(port,host,()=>console.log('Rally is listening at http://'+host+':'+server.address().port))
