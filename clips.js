import { captureFrame, clock, startSeconds, youtubeURL } from './media.js'
import { recordStream } from './recording.js'

const $ = id => document.getElementById(id)

export function setupClips(load) {
  const dialog = $('sources')
  const preview = $('clipPreview')
  const clip = $('clip'), still = $('capture')
  const hosted = ['http:', 'https:'].includes(location.protocol)
  let current

  function error(message = '') {
    $('clipError').hidden = !message
    $('clipError').textContent = message
  }

  function reset() {
    if (!current) return
    current.controller?.abort()
    $('ytLoading').hidden = true
    clearInterval(current.timer)
    current.session?.stop()
    current.stream?.getTracks().forEach(track => track.stop())
    current = null
    preview.srcObject = null
    clip.disabled = still.disabled = $('finishClip').disabled = false
    $('clipLive').hidden = true
    $('clipSetup').hidden = false
    dialog.querySelector('.tabs').hidden = hosted
    if (hosted) $('local').hidden = $('sample').hidden = false
  }

  function showLive(request) {
    const began = performance.now()
    $('clipTimer').textContent = '0:00'
    request.timer = setInterval(() => {
      $('clipTimer').textContent = clock((performance.now()-began)/1000)
    }, 250)
    dialog.querySelector('.tabs').hidden = true
    $('clipSetup').hidden = true
    $('clipLive').hidden = false
    preview.srcObject = request.stream
  }

  async function capture(singleFrame) {
    if (current) return
    const request = current = {}
    error()
    clip.disabled = still.disabled = true
    let file
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface:'browser', width:{max:1920}, height:{max:1080}, frameRate:{max:30} },
        audio: false, selfBrowserSurface:'exclude', surfaceSwitching:'exclude', monitorTypeSurfaces:'exclude'
      })
      if (request !== current || !dialog.open) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      request.stream = stream
      const track = stream.getVideoTracks()[0]
      const surface = track.getSettings().displaySurface
      if (surface && surface !== 'browser') {
        error('Choose the YouTube tab in the browser’s tab list. Window and screen sharing are off.')
        return
      }
      if (singleFrame) {
        file = await captureFrame(stream)
      } else {
        request.session = recordStream(stream)
        // The browser's own Stop sharing control also finishes the clip.
        track.addEventListener('ended', request.session.stop, {once:true})
        showLive(request)
        const result = await request.session.result
        if (result.warning) throw new Error(result.warning)
        file = new File([result.file], 'YouTube clip.' + result.file.name.split('.').at(-1), {type:result.file.type})
      }
    } catch (err) {
      if (request !== current) return
      if (err.name === 'NotAllowedError') error('No tab shared. Try again and choose the YouTube tab.')
      else if (err.name !== 'AbortError') error('Couldn’t capture the tab. Try desktop Chrome and play a few seconds of video.')
    } finally {
      if (request === current) {
        reset()
        if (file && dialog.open) await load(file)
      }
    }
  }

  async function importVideo(url) {
    if (current) return
    const controller = new AbortController()
    const {signal} = controller
    const request = current = {controller}
    error()
    $('clipSetup').hidden = true
    $('ytLoading').hidden = false
    $('local').hidden = $('sample').hidden = true
    $('link').blur()
    const timeout = setTimeout(() => controller.abort(), 60000)
    try {
      const response = await fetch('/api/youtube', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({url}), signal
      })
      const info = await response.json()
      if (request !== current || !dialog.open) return
      if (!response.ok) return error(info.error || 'Couldn’t open this YouTube video.')
      await load(null, {...info, start:startSeconds(url), signal})
    } catch (err) {
      if (request !== current) return
      if (signal.aborted) error('YouTube took too long to respond. Try again.')
      else error(err instanceof TypeError || err instanceof SyntaxError
        ? 'Couldn’t reach the Rally video server. Check the connection and try again.'
        : err.message)
    } finally {
      clearTimeout(timeout)
      if (request === current) reset()
    }
  }

  $('urlform').onsubmit = e => {
    e.preventDefault()
    const link = $('link').value.trim()
    const url = !hosted && !link ? 'https://www.youtube.com/' : youtubeURL(link)
    if (!url) return error('Paste a link to a YouTube video.')
    error()
    if (hosted) importVideo(url)
    else window.open(url, '_blank', 'noopener,noreferrer')
  }
  if (hosted) {
    $('link').placeholder = 'Paste a YouTube link'
    $('openLink').textContent = 'Open'
    $('openLink').className = 'primary'
    $('clipSteps').hidden = clip.parentElement.hidden = $('captureNote').hidden = true
    dialog.querySelector('.tabs').hidden = true
    $('or').hidden = false
    $('cancelImport').onclick = reset
  } else if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
    clip.hidden = $('clipSteps').hidden = true
    still.hidden = !navigator.mediaDevices?.getDisplayMedia
    $('captureNote').textContent = 'For tab capture, use Chrome on a computer. On a phone, open a screen recording from Photos using From device, or paste a screenshot.'
  }
  clip.onclick = () => capture(false)
  still.onclick = () => capture(true)
  $('finishClip').onclick = () => {
    $('finishClip').disabled = true
    current.session.stop()
  }
  $('cancelClip').onclick = reset
  dialog.addEventListener('close', () => { if (!dialog.open) reset() })
  window.addEventListener('pagehide', reset)
  return { hosted, reset, get busy() { return !!current } }
}
