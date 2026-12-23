import { createElement, Mic, MicOff } from 'lucide'
import { clock } from './media.js'
import { recordLesson } from './recording.js'

const $ = id => document.getElementById(id)

export function setupLessons(getSource, notify) {
  const setup = $('setup'), review = $('review'), preview = $('preview')
  const voice = $('voice'), start = $('start'), takes = $('takes')
  const lessons = []
  let session, timer, pending, previewURL

  function error(message = '') {
    $('recError').textContent = message
    $('recError').hidden = !message
  }

  function waiting(active) {
    start.disabled = voice.disabled = active
    $('startLabel').textContent = active ? 'Waiting for microphone…' : 'Start recording'
  }

  $('record').onclick = () => {
    const source = getSource()
    if (!source || session || pending) return
    source.pause?.()
    error()
    waiting(false)
    setup.showModal()
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      error('Recording is unavailable in this browser. Try opening Rally in Chrome on a computer.')
      start.disabled = true
    } else if (!navigator.mediaDevices?.getUserMedia) {
      voice.checked = false
      voice.disabled = true
      error('This browser can only record without a microphone.')
    }
  }

  voice.onchange = () => error()
  setup.onclose = () => { if (!setup.open) pending = null }

  start.onclick = async () => {
    if (session || pending) return
    error()
    const source = getSource()
    const request = pending = {}
    let mic
    if (voice.checked) {
      waiting(true)
      try {
        mic = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
        // WebKit can grant permission before the microphone delivers samples.
        // Let it warm up before starting the video clock and showing the timer.
        if (pending === request && setup.open) {
          $('startLabel').textContent = 'Starting microphone…'
          await new Promise(resolve => setTimeout(resolve, 850))
        }
      } catch {
        if (pending === request && setup.open) {
          pending = null
          waiting(false)
          error('Couldn’t use the microphone. Check your mic and browser permissions, or uncheck “Record my voice” to record silently.')
        }
        return
      }
    }
    // Permission may arrive after the user closed the dialog.
    if (pending !== request || !setup.open || source !== getSource()) {
      mic?.getTracks().forEach(track => track.stop())
      return
    }
    pending = null
    if (mic && !mic.getAudioTracks().some(track => track.readyState === 'live')) {
      mic.getTracks().forEach(track => track.stop())
      waiting(false)
      error('Microphone disconnected. Try again or uncheck “Record my voice”.')
      return
    }
    try {
      session = recordLesson(source, $('drawing'), mic)
    } catch {
      mic?.getTracks().forEach(track => track.stop())
      waiting(false)
      error('Couldn’t start the recorder. Try a different browser or record without the microphone.')
      return
    }

    setup.close()
    const wasMuted = source.muted
    if (source instanceof HTMLVideoElement) source.muted = true
    $('mic').hidden = !session.audio
    updateMic()
    $('live').hidden = false
    $('stop').disabled = false
    document.body.classList.add('recording')
    const began = performance.now()
    const elapsed = () => (performance.now()-began)/1000
    $('timer').textContent = '0:00'
    timer = setInterval(() => $('timer').textContent = clock(elapsed()), 250)

    let take
    try {
      const {file, warning} = await session.result
      take = { file, warning, duration: elapsed(), name: $('filename').textContent, saved: false }
    } catch (err) {
      notify(err.message)
    } finally {
      source.pause?.()
      if (source instanceof HTMLVideoElement) source.muted = wasMuted
      clearInterval(timer)
      session = null
      $('live').hidden = true
      document.body.classList.remove('recording')
    }
    if (take) {
      lessons.push(take)
      const title = 'Lesson ' + lessons.length + ' · ' + take.name + ' · ' + clock(take.duration)
      takes.add(new Option(title, lessons.length-1))
      takes.value = String(lessons.length-1)
      takes.hidden = lessons.length < 2
      $('lessons').hidden = false
      openReview()
    }
  }

  function updateMic() {
    if (!session.audio) return
    const on = session.audio.enabled
    $('mic').replaceChildren(createElement(on ? Mic : MicOff))
    $('mic').ariaLabel = $('mic').title = on ? 'Mute microphone' : 'Unmute microphone'
    $('mic').ariaPressed = String(!on)
  }
  $('mic').onclick = () => {
    session.audio.enabled = !session.audio.enabled
    updateMic()
  }
  $('stop').onclick = () => {
    $('stop').disabled = true
    session.stop()
  }

  const selected = () => lessons[+takes.value]
  function showTake() {
    const {file, duration, warning} = selected()
    preview.pause()
    if (previewURL) URL.revokeObjectURL(previewURL)
    preview.src = previewURL = URL.createObjectURL(file)
    $('summary').textContent = [clock(duration), file.type.split('/')[1].toUpperCase(), (file.size/1e6).toFixed(1)+' MB'].join('  ·  ')
    $('recWarning').hidden = !warning
    $('recWarning').textContent = warning || ''
    $('share').hidden = true
    if (navigator.share && navigator.canShare?.({files:[file]})) $('share').hidden = false
  }
  function openReview() {
    getSource()?.pause?.()
    showTake()
    review.showModal()
  }
  takes.onchange = showTake
  $('lessons').onclick = openReview
  review.onclose = () => {
    preview.pause()
    preview.removeAttribute('src')
    preview.load()
    URL.revokeObjectURL(previewURL)
    previewURL = null
  }
  $('download').onclick = () => {
    const link = document.createElement('a')
    link.href = previewURL
    link.download = selected().file.name
    link.click()
    selected().saved = true
  }
  $('share').onclick = async () => {
    const take = selected()
    preview.pause()
    try {
      await navigator.share({files:[take.file], title:'Rally lesson'})
      take.saved = true
    } catch (err) {
      if (err.name !== 'AbortError') notify('Couldn’t share this video. Download it to share from your device.')
    }
  }

  window.addEventListener('beforeunload', e => {
    if (session || lessons.some(lesson => !lesson.saved)) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  window.addEventListener('pagehide', () => session?.stop())
  return { get busy() { return !!session || setup.open || review.open } }
}
