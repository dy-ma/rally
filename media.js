export function clock(t) {
  const seconds = Math.floor(t || 0)
  const pair = n => String(n).padStart(2, '0')
  const hours = Math.floor(seconds/3600)
  const minutes = Math.floor(seconds/60) % 60
  return (hours ? hours + ':' + pair(minutes) : minutes) + ':' + pair(seconds % 60)
}

export function youtubeURL(text) {
  try {
    const url = new URL(text.includes('://') ? text : 'https://' + text)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return
    if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'music.youtube.com'].includes(url.hostname)) return
    const id = url.hostname === 'youtu.be' ? url.pathname.slice(1)
      : url.pathname === '/watch' ? url.searchParams.get('v')
      : url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/)?.[1]
    if (!/^[\w-]{11}$/.test(id || '')) return
    const video = new URL('https://www.youtube.com/watch')
    video.searchParams.set('v', id)
    const t = url.searchParams.get('t') || url.searchParams.get('start')
    if (t && /^[\dhms]+$/.test(t)) video.searchParams.set('t', t)
    return video.href
  } catch { return }
}

export function startSeconds(url) {
  const timestamp = new URL(url).searchParams.get('t') || ''
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(timestamp)
  if (!match) return 0
  const seconds = Number(match[1] || 0)*3600 + Number(match[2] || 0)*60 + Number(match[3] || 0)
  return Number.isSafeInteger(seconds) ? seconds : 0
}

// Estimate the frame duration from consecutive presented frames, ignoring seeks and drops.
export function trackFrames(video, update) {
  if (!video.requestVideoFrameCallback) return () => {}
  let last, callback
  const samples = []
  function frame(_, current) {
    if (last && current.presentedFrames === last.presentedFrames+1 && !video.seeking) {
      const dt = current.mediaTime - last.mediaTime
      if (dt >= 1/125 && dt < .1) {
        samples.push(dt)
        if (samples.length > 21) samples.shift()
        if (samples.length >= 3) update([...samples].sort((a,b) => a-b)[Math.floor(samples.length/2)])
      }
    }
    last = current
    callback = video.requestVideoFrameCallback(frame)
  }
  callback = video.requestVideoFrameCallback(frame)
  return () => video.cancelVideoFrameCallback(callback)
}

export async function captureFrame(stream) {
  try {
    const input = document.createElement('video')
    input.muted = true
    input.playsInline = true
    input.srcObject = stream
    await input.play()
    const frame = document.createElement('canvas')
    frame.width = input.videoWidth
    frame.height = input.videoHeight
    frame.getContext('2d').drawImage(input, 0, 0)
    return await new Promise((resolve, reject) => frame.toBlob(blob => {
      if (blob) resolve(new File([blob], 'Captured frame.png', {type:'image/png'}))
      else reject(new Error('No picture'))
    }))
  } finally {
    stream.getTracks().forEach(track => track.stop())
  }
}

// Live WebM recordings may omit duration. A seek beyond the end makes the
// browser read the last timestamp before we construct the playback timeline.
export async function resolveDuration(video) {
  if (video.duration !== Infinity) return
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(true), 8000)
    function finish(failed) {
      clearTimeout(timer)
      video.onseeked = null
      video.onerror = null
      if (failed) reject(new Error('Unreadable video duration'))
      else resolve()
    }
    video.onseeked = () => finish(false)
    video.onerror = () => finish(true)
    video.currentTime = Number.MAX_SAFE_INTEGER
  })
  video.currentTime = 0
}
