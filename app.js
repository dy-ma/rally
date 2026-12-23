import {
  createElement, Eye, EyeOff, Film, CircleHelp, Camera, FolderOpen, VolumeX, Volume2,
  RotateCcw, StepBack, Play, Pause, StepForward, RotateCw, ChevronDown, Repeat,
  Maximize, Minimize, Pen, MoveUpRight, Circle, Slash, Eraser, Undo2, Redo2,
  Trash2, X, SquarePlay, Ellipsis, ExternalLink, Mic, Clapperboard, Share2, Download, Video, Check
} from 'lucide'
import { setupClips } from './clips.js'
import { setupLessons } from './lessons.js'
import sampleURL from './assets/rally.mp4?inline'
import { Drawings, dimensions, erase, example, groupTimes, renderInk } from './ink.js'
import { clock, resolveDuration, trackFrames, youtubeURL } from './media.js'

const $ = id => document.getElementById(id)
const icons = { Film, CircleHelp, Camera, FolderOpen, VolumeX, RotateCcw, StepBack,
  Play, StepForward, RotateCw, ChevronDown, Repeat, Maximize, Pen, MoveUpRight,
  Circle, Slash, Eraser, Undo2, Redo2, Trash2, X, SquarePlay, Ellipsis, ExternalLink, Mic, Clapperboard, Share2, Download, Video, Check }
for (const el of document.querySelectorAll('[data-icon]')) el.replaceWith(createElement(icons[el.dataset.icon]))

function action(id, label, icon, key) {
  const button = $(id)
  if (button.ariaLabel === label) return
  button.ariaLabel = label
  button.title = label + ' (' + key + ')'
  button.replaceChildren(createElement(icon))
}

const canvas = $('drawing')
const seek = $('seek')
let media, video, objectURL, stopTracking, loading = 0
let drawings = new Drawings(), size = dimensions(1280,720)
let frameTime = 1/30, tick, messageTimer, drag
let tool = 'pen', color = '#c0fa54', width = 6
let muted = true
const playing = () => video && !video.paused
const time = () => Math.round((video?.currentTime || 0)*1000) / 1000

function notify(text) {
  const notice = $('notice')
  ;(document.querySelector('dialog[open]') || document.body).append(notice)
  notice.textContent = text
  notice.hidden = false
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => notice.hidden = true, 3400)
}

const lessons = setupLessons(() => media, notify)
const clips = setupClips(load)

function fit() {
  const stage = $('stage')
  const scale = Math.min(stage.clientWidth/size.w, stage.clientHeight/size.h)
  const surface = $('surface')
  surface.style.width = size.w*scale + 'px'
  surface.style.height = size.h*scale + 'px'
  const density = Math.min(3, window.devicePixelRatio || 1)
  canvas.width = Math.round(size.w * scale * density)
  canvas.height = Math.round(size.h * scale * density)
  markers()
  refresh()
}
new ResizeObserver(fit).observe($('stage'))

function refresh() {
  const t = time()
  renderInk(canvas, drawings.visible, size)
  const visibility = $('visibility')
  const label = drawings.hidden ? 'Show' : 'Hide'
  if (visibility.textContent !== label) {
    visibility.replaceChildren(createElement(drawings.hidden ? EyeOff : Eye), label)
    visibility.ariaLabel = label + ' drawings'
    visibility.title = label + ' drawings (H)'
  }
  visibility.disabled = !drawings.marks.length
  $('undo').disabled = !drawings.past.length
  $('redo').disabled = !drawings.future.length
  $('clear').disabled = !drawings.visible.length
  $('save').disabled = !media || !!video?.seeking || video?.readyState < 2
  $('record').disabled = $('save').disabled
  for (const el of $('markers').children) {
    el.classList.toggle('active', !playing() && el.times.includes(t))
  }
  action('play', playing() ? 'Pause' : 'Play', playing() ? Pause : Play, 'Space')
  updateTime()
}

function updateTime() {
  cancelAnimationFrame(tick)
  if (!video) return
  seek.value = video.currentTime
  seek.style.setProperty('--progress', (100*video.currentTime/video.duration) + '%')
  $('elapsed').textContent = clock(video.currentTime)
  $('fraction').textContent = '.' + String(Math.floor(video.currentTime*100)%100).padStart(2, '0')
  seek.ariaValueText = clock(video.currentTime) + ' of ' + clock(video.duration)
  if (playing()) tick = requestAnimationFrame(updateTime)
}

function markers() {
  $('markers').replaceChildren()
  if (!video) return
  for (const times of groupTimes(drawings.times, video.duration, $('markers').clientWidth)) {
    const t = times[0]
    const marker = document.createElement('button')
    marker.style.left = 100*t/video.duration + '%'
    marker.times = times
    marker.ariaLabel = marker.title = 'Drawing at ' + clock(t) + '.' + String(Math.round(t*1000)%1000).padStart(3, '0')
    if (times.length > 1) {
      marker.className = 'cluster'
      marker.title = marker.ariaLabel = 'Cycle through ' + times.length + ' drawings near ' + clock(t)
    }
    marker.onclick = () => {
      const index = (times.indexOf(time()) + 1) % times.length
      go(times[index])
      if (times.length > 1) notify('Drawing ' + (index+1) + ' of ' + times.length + ' · Tap again for the next one')
    }
    $('markers').append(marker)
  }
}

function go(t) {
  if (!video || drag) return
  video.pause()
  video.currentTime = Math.min(video.duration, Math.max(0, t))
  refresh()
}

function togglePlay() {
  if (!video || drag) return
  if (playing()) video.pause()
  else video.play().catch(err => {
    if (err.name !== 'AbortError') notify('Playback failed. Try an MP4 video.')
  })
}

function step(direction) {
  if (!video) return
  go(video.currentTime + direction*frameTime)
}
$('play').onclick = togglePlay
$('prev').onclick = () => step(-1)
$('next').onclick = () => step(1)
$('back').onclick = () => go(time()-5)
$('ahead').onclick = () => go(time()+5)
$('audio').onclick = () => {
  if (!video || lessons.busy || $('audio').hidden) return
  muted = video.muted = !muted
  action('audio', muted ? 'Unmute' : 'Mute', muted ? VolumeX : Volume2, 'M')
}
$('loop').onclick = () => {
  if (video) $('loop').ariaPressed = String(video.loop = !video.loop)
}
seek.oninput = () => go(+seek.value)

function expand(active) {
  document.body.classList.toggle('expanded', active)
  action('full', active ? 'Exit full screen' : 'Full screen', active ? Minimize : Maximize, 'F')
}
$('full').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen()
  else if (document.body.classList.contains('expanded')) expand(false)
  else {
    expand(true)
    try { await document.documentElement.requestFullscreen?.() } catch { /* Keep the in-page view. */ }
  }
}
document.onfullscreenchange = () => expand(!!document.fullscreenElement)

function closeMenus() {
  for (const menu of document.querySelectorAll('.menu')) {
    menu.hidden = true
    menu.previousElementSibling.ariaExpanded = 'false'
  }
}
function toggleMenu(button, menu) {
  $(button).onclick = () => {
    const opening = $(menu).hidden
    closeMenus()
    $(menu).hidden = !opening
    $(button).ariaExpanded = String(opening)
  }
}
toggleMenu('more', 'extras')
$('extras').addEventListener('click', () => {
  closeMenus()
  $('more').focus({preventScroll:true})
}, true)
function picker(button, menu, values, label, onChange) {
  toggleMenu(button, menu)
  for (const value of values) {
    const item = document.createElement('button')
    item.textContent = label(value)
    item.dataset.value = value
    item.onclick = () => {
      onChange(value)
      choose(value)
      closeMenus()
      $(button).focus({preventScroll:true})
    }
    $(menu).append(item)
  }
  function choose(value) {
    for (const item of $(menu).children) item.ariaPressed = String(+item.dataset.value === value)
  }
  return choose
}
const setSpeed = picker('rate','speeds',[.1,.25,.5,.75,1,1.25,1.5,2],v => v+'×',v => {
  if (video) video.playbackRate = v
  $('rate').firstElementChild.textContent = v+'×'
})
const setWidth = picker('width', 'widths', [3,6,10], v => ({3:'Thin',6:'Medium',10:'Thick'})[v], v => {
  width = v
  $('width').style.setProperty('--thickness', v*.75+'px')
})
for (const el of $('widths').children) {
  el.prepend(document.createElement('span'))
  el.style.setProperty('--thickness', el.dataset.value*.75+'px')
}
setWidth(width)
$('width').style.setProperty('--thickness','4.5px')
document.addEventListener('pointerdown', e => { if (!e.target.closest('.picker')) closeMenus() })
document.addEventListener('focusin', e => { if (!e.target.closest('.picker')) closeMenus() })

const tools = [...document.querySelectorAll('[data-tool]')]
function selectTool(value) {
  tool = value
  for (const el of tools) el.ariaPressed = String(el.dataset.tool === tool)
  canvas.classList.toggle('erasing', tool === 'eraser')
}
for (const el of tools) el.onclick = () => selectTool(el.dataset.tool)
for (const [name, ink] of Object.entries({Lime:color, Yellow:'#ffda51', Red:'#ff625e', Blue:'#53adff', White:'#ffffff'})) {
  const swatch = document.createElement('button')
  swatch.title = swatch.ariaLabel = name
  swatch.ariaPressed = String(ink === color)
  swatch.style.setProperty('--ink', ink)
  swatch.onclick = () => {
    color = ink
    for (const el of $('colors').children) el.ariaPressed = String(el === swatch)
    if (tool === 'eraser') selectTool('pen')
  }
  $('colors').append(swatch)
}

function historyMove(redo) {
  if (drag) return
  drawings.move(redo)
  markers()
  refresh()
}
$('undo').onclick = () => historyMove(false)
$('redo').onclick = () => historyMove(true)
$('visibility').onclick = () => {
  if (drag) return
  drawings.hidden = !drawings.hidden
  refresh()
}
$('clear').onclick = () => {
  if (drag || !drawings.visible.length) return
  drawings.commit([])
  markers()
  refresh()
}

function point(e) {
  const rect = canvas.getBoundingClientRect()
  return { x:(e.clientX-rect.left)*size.w/rect.width, y:(e.clientY-rect.top)*size.h/rect.height }
}
canvas.onpointerdown = e => {
  if (e.button !== 0 || drag || !media || video?.seeking) return
  canvas.setPointerCapture(e.pointerId)
  if (drawings.hidden) {
    drawings.hidden = false
    refresh()
  }
  const t = time()
  const p = point(e)
  drag = { id:e.pointerId, t, wasPlaying:playing(), marks:drawings.marks, stroke:{ tool, color, width, points:[p] } }
  paint(e)
}
function paint(e) {
  if (drag?.id !== e.pointerId) return
  const { stroke } = drag
  const p = point(e)
  if (stroke.tool === 'eraser') {
    drag.marks = erase(canvas, drag.marks, p, size)
    renderInk(canvas, drag.marks, size)
  } else {
    if (stroke.tool === 'pen' || stroke.tool === 'arrow') stroke.points.push(p)
    else stroke.points[1] = p
    renderInk(canvas, [...drag.marks, stroke], size)
  }
}
canvas.onpointermove = paint
canvas.onpointerup = e => {
  if (drag?.id !== e.pointerId) return
  paint(e)
  const { t, marks, stroke, wasPlaying } = drag
  const [start] = stroke.points, end = stroke.points.at(-1)
  // A fingertip can drift a few screen pixels during a tap to pause.
  const threshold = e.pointerType === 'touch' ? 6 * size.w / canvas.clientWidth : 2
  drag = null
  if (stroke.tool === 'eraser') {
    if (marks !== drawings.marks) drawings.commit(marks)
  } else if (stroke.points.some(p => Math.hypot(p.x-start.x, p.y-start.y) > threshold)) {
    drawings.add(stroke, t)
  } else if (wasPlaying) {
    video.pause()
  } else if (stroke.tool === 'pen') {
    end.x += .1
    drawings.add(stroke, t)
  }
  markers()
  refresh()
}
canvas.onlostpointercapture = () => { if (drag) { drag = null; refresh() } }

$('save').onclick = () => {
  if (!media || video?.seeking) return
  video?.pause()
  refresh()
  const out = document.createElement('canvas')
  out.width = media.videoWidth || media.naturalWidth
  out.height = media.videoHeight || media.naturalHeight
  const ctx = out.getContext('2d')
  ctx.drawImage(media,0,0)
  const ink = document.createElement('canvas')
  ink.width = out.width
  ink.height = out.height
  renderInk(ink, drawings.visible, size)
  ctx.drawImage(ink,0,0)
  const title = $('filename').textContent.replace(/\.[^.]+$/, '') + (video ? '-' + time().toFixed(3) + 's' : '')
  out.toBlob(blob => {
    if (!blob) return notify('Could not save this picture.')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = title + '.png'
    link.click()
    notify('Frame saved as a PNG')
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  })
}

async function load(file, remote) {
  if (lessons.busy || (clips.busy && !remote)) return
  const request = ++loading
  const image = file?.type.startsWith('image/')
  const item = document.createElement(image ? 'img' : 'video')
  const url = remote?.src || (file ? URL.createObjectURL(file) : sampleURL)
  video?.pause()
  $('notice').hidden = true
  try {
    if (image) {
      item.src = url
      await item.decode()
    } else {
      item.playsInline = true
      item.muted = muted
      item.preload = 'auto'
      await new Promise((resolve, reject) => {
        const abort = () => {
          item.removeAttribute('src')
          item.load()
          reject(new Error('Import cancelled'))
        }
        const done = callback => () => {
          remote?.signal.removeEventListener('abort', abort)
          item.onloadedmetadata = item.onloadeddata = item.onerror = null
          callback()
        }
        remote?.signal.addEventListener('abort', abort, {once:true})
        // Safari can defer the first decoded frame until the user taps Play.
        const ready = done(resolve)
        item.onloadedmetadata = () => {
          if (item.videoWidth && Number.isFinite(item.duration) && item.duration > 0) ready()
        }
        item.onloadeddata = ready
        item.onerror = done(reject)
        item.src = url
      })
      await resolveDuration(item)
      if (!item.videoWidth || !Number.isFinite(item.duration) || !item.duration) throw new Error('Invalid video')
      if (remote) {
        if (remote.start && remote.start < item.duration) item.currentTime = remote.start
      } else if (!file) item.currentTime = 11.74
    }
  } catch {
    if (file) URL.revokeObjectURL(url)
    if (remote) throw new Error('Couldn’t play this YouTube video. Try another public link.')
    if (request === loading) notify('Couldn’t open that file. Try an MP4 (H.264) video or a screenshot.')
    return
  }
  if (request !== loading || lessons.busy || remote?.signal.aborted || (clips.busy && !remote)) {
    if (file) URL.revokeObjectURL(url)
    return
  }
  stopTracking?.()
  media?.remove()
  if (video) {
    video.onerror = video.onpause = video.onseeked = video.onloadeddata = null
    video.removeAttribute('src')
    video.load()
  }
  if (image && document.body.classList.contains('expanded')) $('full').click()
  if (objectURL) URL.revokeObjectURL(objectURL)
  objectURL = file ? url : null
  media = item
  video = image ? null : item
  drag = null
  drawings = file || remote ? new Drawings() : example()
  frameTime = file || remote ? 1/30 : 1/25
  document.body.classList.toggle('picture', !!image)
  $('surface').prepend(item)
  $('filename').textContent = remote?.title || file?.name || 'Sample rally'
  $('filename').title = $('filename').textContent
  size = dimensions(item.videoWidth || item.naturalWidth, item.videoHeight || item.naturalHeight)
  if (video) {
    seek.max = video.duration
    $('duration').textContent = clock(video.duration)
    $('loop').ariaPressed = 'false'
    $('rate').firstElementChild.textContent = '1×'
    setSpeed(1)
    $('audio').hidden = remote?.audio === false
    if (file || remote) stopTracking = trackFrames(video, dt => frameTime = dt)
    video.onloadeddata = video.onplay = video.onpause = video.onseeked = video.onended = () => { if (!drag) refresh() }
    video.onerror = () => notify(remote ? 'Playback stopped. Paste the YouTube link again to reconnect.' : 'Playback stopped. Try an MP4 (H.264) video.')
  }
  if (tool === 'eraser') selectTool('pen')
  $('stage').style.setProperty('--ratio', Math.min(16/9, size.w/size.h))
  fit()
  $('sources').close()
  $('guide').close()
}

function tab(youtube) {
  clips.reset()
  $('clipError').hidden = true
  $('localTab').ariaPressed = String(!youtube)
  $('tubeTab').ariaPressed = String(youtube)
  $('tube').hidden = !clips.hosted && !youtube
  $('local').hidden = $('sample').hidden = !clips.hosted && youtube
  $('notice').hidden = true
}
$('tubeTab').onclick = () => { tab(true); $('link').focus() }
$('localTab').onclick = () => tab(false)
$('help').onclick = () => { video?.pause(); $('guide').showModal() }
$('open').onclick = () => {
  video?.pause()
  tab(false)
  $('link').value = ''
  $('sources').showModal()
}
$('browse').onclick = () => $('file').click()
$('file').onchange = e => {
  if (e.target.files[0]) load(e.target.files[0])
  e.target.value = ''
}
$('sample').onclick = () => load()
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').onclick = () => dialog.close()
  dialog.onclick = e => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  }
}
document.onpaste = e => {
  if (lessons.busy || clips.busy) return
  const file = e.clipboardData.files[0]
  if (file) { e.preventDefault(); load(file); return }
  if ($('guide').open) return
  const link = e.clipboardData.getData('text/plain').trim()
  if (youtubeURL(link)) {
    e.preventDefault()
    if (!$('sources').open) $('open').click()
    tab(true)
    $('link').value = link
    if (clips.hosted) $('urlform').requestSubmit()
    else $('openLink').focus()
  }
}
document.ondragover = e => {
  if (!e.dataTransfer.types.includes('Files')) return
  e.preventDefault()
  if (!lessons.busy && !document.querySelector('dialog[open]')) $('drop').hidden = false
}
document.ondragleave = e => { if (!e.relatedTarget) $('drop').hidden = true }
document.ondrop = e => {
  e.preventDefault()
  $('drop').hidden = true
  if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0])
}

let fromKeyboard = false
document.addEventListener('pointerdown', () => fromKeyboard = false)
document.addEventListener('keydown', e => {
  if (e.key === 'Tab') fromKeyboard = true
  if (document.querySelector('dialog[open]') || drag || e.altKey) return
  const key = e.key.toLowerCase()
  if (e.metaKey || e.ctrlKey) {
    if (key === 'z') { e.preventDefault(); historyMove(e.shiftKey) }
    return
  }
  if (key === 'escape') {
    const activeMenu = document.querySelector('.menu:not([hidden])')
    if (activeMenu) {
      closeMenus()
      activeMenu.previousElementSibling.focus({preventScroll:true})
    }
    else if (!document.fullscreenElement) expand(false)
    return
  }
  if (key === ' ' && e.target.matches('button') && fromKeyboard && e.target !== $('play')) return
  const direction = key === 'arrowleft' ? -1 : key === 'arrowright' ? 1 : 0
  if (direction) {
    e.preventDefault()
    if (e.shiftKey) go(time() + direction*5)
    else step(direction)
    return
  }
  const commands = { ' ': 'play', s:'save', f:'full', l:'loop', h:'visibility', m:'audio', '?':'help', backspace:'clear', delete:'clear' }
  const pen = {p:'pen', a:'arrow', c:'circle', i:'line', e:'eraser'}[key]
  if (pen) selectTool(pen)
  if (lessons.busy && ['s','?'].includes(key)) return
  if (commands[key] && (key !== 'f' || video)) {
    e.preventDefault()
    if (!e.repeat) $(commands[key]).click()
  }
})
load()
