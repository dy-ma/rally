// Composite the visible ink over the source, independent of the player's clock.
// A paused rally must still produce frames while the coach talks and draws.
export function recordingSize(width, height) {
  const scale = Math.min(1, 1920 / Math.max(width, height), Math.sqrt(1920*1080 / (width*height)))
  const even = value => Math.max(2, 2*Math.round(value*scale/2))
  return { width: even(width), height: even(height) }
}

export function recordingTypes(withAudio) {
  return [
    'video/mp4;codecs=avc1.42E028' + (withAudio ? ',mp4a.40.2' : ''),
    'video/webm;codecs=vp8' + (withAudio ? ',opus' : ''),
    'video/mp4',
    'video/webm'
  ]
}

function encoder(stream) {
  for (const mimeType of recordingTypes(stream.getAudioTracks().length > 0)) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue
    try {
      return new MediaRecorder(stream, {mimeType, videoBitsPerSecond: 5_000_000})
    } catch {
      // A browser may support the container but lack a matching hardware encoder.
    }
  }
  return new MediaRecorder(stream)
}

export function recordLesson(source, ink, mic) {
  const output = document.createElement('canvas')
  const {width, height} = recordingSize(source.videoWidth || source.naturalWidth, source.videoHeight || source.naturalHeight)
  output.width = width
  output.height = height
  const ctx = output.getContext('2d', {alpha:false})
  const draw = () => {
    if (source.readyState < 2) return // Keep the previous picture during seeks.
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(source, 0, 0, width, height)
    ctx.drawImage(ink, 0, 0, width, height)
  }
  draw()
  const stream = output.captureStream(30)
  const audio = mic?.getAudioTracks()[0]
  if (audio) stream.addTrack(audio)
  const session = recordStream(stream)
  const timer = setInterval(draw, 1000/30)
  return {
    audio,
    stop: session.stop,
    result: session.result.finally(() => clearInterval(timer))
  }
}

// Record a shared tab directly so capture continues when the user switches
// to that tab and the browser throttles timers in Rally.
export function recordStream(stream) {
  const audio = stream.getAudioTracks()[0]
  const chunks = []
  let recorder, warning
  function release() {
    for (const track of stream.getTracks()) track.stop()
  }
  function stop() {
    if (recorder.state !== 'inactive') recorder.stop()
    release()
  }
  try {
    recorder = encoder(stream)
    const result = new Promise((resolve, reject) => {
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      recorder.onerror = () => {
        warning = 'Recording was interrupted. Check the preview before sharing.'
        stop()
      }
      recorder.onstop = () => {
        release()
        if (!chunks.length) {
          reject(new Error('No video was recorded. Try recording for a few seconds.'))
          return
        }
        const type = (chunks[0].type || recorder.mimeType).split(';')[0]
        const ext = type === 'video/mp4' ? 'mp4' : 'webm'
        const stamp = new Date().toISOString().replace(/[:.]/g, '-')
        const file = new File(chunks, 'Rally-' + stamp + '.' + ext, {type})
        resolve({file, warning})
      }
    })
    if (audio) audio.onended = () => {
      warning = 'Recording stopped because the microphone disconnected.'
      stop()
    }
    recorder.start(1000)
    return { stop, result }
  } catch (error) {
    release()
    throw error
  }
}
