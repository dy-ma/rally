import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { get } from 'node:https'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { youtubeURL } from './media.js'

const run = promisify(execFile)
const chunkSize = 4 * 1024 * 1024
const unavailable = 'Couldn’t open this video. Try a public YouTube video that plays without signing in.'

export function playableURL(raw) {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.googlevideo.com') ||
      url.username || url.password || url.port || url.pathname !== '/videoplayback') {
    throw new Error('Unexpected media provider')
  }
  return url
}

// Only give the extractor a reconstructed watch URL, never raw user input.
async function resolveVideo(id, signal, progressive) {
  // WebKit may scan an entire fragmented DASH file and double its duration.
  const hd = 'bv*[ext=mp4][vcodec^=avc1][height<=720][protocol=https]'
  const combined = 'b[ext=mp4][vcodec^=avc1][protocol=https]'
  const {stdout} = await run(process.env.YT_DLP || 'yt-dlp', [
    '--ignore-config', '--no-plugin-dirs', '--no-cache-dir', '--no-playlist', '--skip-download',
    '--no-warnings', '--socket-timeout', '12', '--retries', '1', '--js-runtimes', 'node',
    '-f', progressive ? combined + '/' + hd : hd + '/' + combined,
    '--print', '%(.{id,title,filesize,url,height,live_status,http_headers,acodec})j',
    '--', 'https://www.youtube.com/watch?v=' + id
  ], {signal, timeout:45000, maxBuffer:256*1024})
  const info = JSON.parse(stdout)
  if (info.id !== id || ['is_live','is_upcoming'].includes(info.live_status)) throw new Error(unavailable)
  const url = playableURL(info.url)
  const agent = info.http_headers?.['User-Agent']
  let size = Number(info.filesize || url.searchParams.get('clen'))
  if (!size) {
    // Progressive MP4 links often omit the file size. Ask for one byte.
    const probe = await upstream({url,agent}, 0, 0, signal)
    probe.destroy()
    if (probe.statusCode === 206) size = Number(probe.headers['content-range']?.match(/^bytes 0-0\/(\d+)$/)?.[1])
  }
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error('Missing video size')
  return {url, size, title:info.title, audio:info.acodec !== 'none', agent}
}

export function mediaRange(header, size) {
  if (!header) return { start:0, end:size-1 }
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || !(match[1] || match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(size-Number(match[2]),0)
  const end = match[1] && match[2] ? Math.min(size-1,Number(match[2])) : size-1
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start>end) return null
  return {start, end}
}

function upstream(video, start, end, signal) {
  const headers = {Range: 'bytes=' + start + '-' + end}
  if (video.agent) headers['User-Agent'] = video.agent
  return new Promise((resolve, reject) => {
    const request = get(video.url, {headers,signal}, resolve)
    request.setTimeout(20000, () => request.destroy(new Error('Media timeout')))
    request.on('error', reject)
  })
}

// Forward just the bytes being viewed. Stop fetching when the browser seeks
// elsewhere or closes the player. Do not expose signed URLs to the client.
async function serveMedia(req, res, video, signal) {
  const {size} = video
  res.setHeader('Accept-Ranges', 'bytes')
  const range = mediaRange(req.headers.range, size)
  if (!range) {
    res.writeHead(416, {'Content-Range':'bytes */' + size}).end()
    return
  }
  const {start, end} = range
  const status = req.headers.range ? 206 : 200
  const headers = {'Content-Type':'video/mp4', 'Content-Length':end-start+1}
  if (status === 206) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size
  if (req.method === 'HEAD') return res.writeHead(status, headers).end()

  for (let offset=start; offset<=end; offset+=chunkSize) {
    const last = Math.min(offset+chunkSize-1,end)
    const response = await upstream(video, offset, last, signal)
    if (response.statusCode !== 206 || response.headers['content-range'] !== 'bytes '+offset+'-'+last+'/'+size) {
      response.destroy()
      throw new Error('Media unavailable')
    }
    if (offset === start) res.writeHead(status,headers)
    await pipeline(response, res, {end:false, signal})
  }
  res.end()
}

function json(res, status, value) {
  res.writeHead(status, {'Content-Type':'application/json'}).end(JSON.stringify(value))
}

async function readId(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') return
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 4096) return
  }
  try {
    const {url} = JSON.parse(body)
    const watch = typeof url === 'string' && youtubeURL(url)
    if (watch) return new URL(watch).searchParams.get('v')
  } catch { return }
}

export function youtubeHandler(resolve = resolveVideo) {
  const videos = new Map()
  let resolving = 0
  return async function handle(req,res,next) {
    if (req.url !== '/api/youtube' && !req.url.startsWith('/media/')) return next()
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') {
      return json(res,403,{error:'Open Rally directly to load videos.'})
    }
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    const {signal} = controller
    try {
      for (const [key,video] of videos) if (Date.now() >= video.expires) videos.delete(key)
      if (req.url.startsWith('/media/')) {
        const video = videos.get(req.url)
        if (!video || !['GET','HEAD'].includes(req.method)) return res.writeHead(404).end()
        await serveMedia(req,res,video,signal)
        return
      }
      if (req.method !== 'POST') return res.writeHead(405).end()
      const id = await readId(req)
      if (!id) return json(res,400,{error:'Paste a YouTube video link.'})
      const ua = req.headers['user-agent'] || ''
      const progressive = /AppleWebKit/.test(ua) && !/Chrome\/|Chromium\//.test(ua)
      let video = [...videos.values()].find(item => item.id === id && item.progressive === progressive)
      if (!video) {
        if (resolving >= 3) return json(res,429,{error:'Rally is opening other videos. Try again shortly.'})
        resolving++
        try {
          const info = await resolve(id,signal,progressive)
          const expiry = Number(info.url.searchParams.get('expire'))*1000
          const expires = Math.min(Date.now()+3*60*60*1000, expiry ? expiry-60000 : Infinity)
          const src = '/media/'+randomUUID()
          video = {...info,id,src,expires,progressive}
          if (videos.size >= 64) videos.delete(videos.keys().next().value)
          videos.set(src,video)
        } finally { resolving-- }
      }
      const {src,title,audio} = video
      json(res,200,{src,title,audio})
    } catch (err) {
      if (signal.aborted) return
      if (res.headersSent) return res.destroy()
      json(res,502,{error:err.code === 'ENOENT' ? 'The server needs yt-dlp installed.' : unavailable})
    }
  }
}
