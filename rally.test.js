import test from 'node:test'
import assert from 'node:assert/strict'
import { Drawings, arrowControl, dimensions, groupTimes } from './ink.js'
import { clock, trackFrames, youtubeURL } from './media.js'
import { recordingSize, recordingTypes } from './recording.js'

test('drawings from different times share a single overlay and retain their bookmarks', () => {
  const d = new Drawings()
  d.add({tool:'pen'}, 0)
  d.add({tool:'arrow'}, 5.31)
  d.add({tool:'circle'}, 5.31)
  assert.deepEqual(d.visible.map(m => m.tool), ['pen', 'arrow', 'circle'])
  assert.deepEqual([...d.times], [0, 5.31])
  d.hidden = true
  assert.deepEqual(d.visible, [])
  assert.equal(d.marks.length, 3)
  d.hidden = false
  assert.equal(d.visible.length, 3)
})

test('erasing, clearing and undoing affect the full overlay without changing time', () => {
  const d = new Drawings()
  d.add({tool:'pen'}, 0)
  d.add({tool:'arrow'}, 5.31)
  d.commit(d.marks.slice(1))
  assert.deepEqual([...d.times], [5.31])
  d.commit([])
  assert.deepEqual([...d.times], [])
  d.move(false)
  assert.deepEqual([...d.times], [5.31])
  d.move(false)
  assert.deepEqual([...d.times], [0, 5.31])
  d.move(true)
  assert.deepEqual([...d.times], [5.31])
  d.add({tool:'line'}, 2)
  assert.equal(d.future.length, 0)
  assert.deepEqual(d.visible.map(m => m.tool), ['arrow', 'line'])
})

test('nearby drawings cluster by available width and remain in playback order', () => {
  const times = [20,0,.2,.3,5,10]
  assert.deepEqual(groupTimes(times,20,320),[[0,.2,.3],[5],[10],[20]])
  assert.deepEqual(groupTimes(times,20,2400),[[0],[.2,.3],[5],[10],[20]])
})

test('arrows tolerate jitter and follow a deliberate curve', () => {
  const a = {x:0,y:0}, b = {x:100,y:0}
  assert.deepEqual(arrowControl([a,a]),a)
  assert.deepEqual(arrowControl([a,{x:46,y:-2},b]),a)
  assert.deepEqual(arrowControl([a,{x:50,y:-20},b]),{x:50,y:-40})
})

test('orientation is preserved when scaling to the drawing surface', () => {
  assert.deepEqual(dimensions(1080,1920),{w:720,h:1280})
  assert.deepEqual(dimensions(3840,2160),{w:1280,h:720})
})

test('frame estimation skips dropped frames and seeks', () => {
  let next, observed
  const video = { requestVideoFrameCallback: cb => { next = cb } }
  trackFrames(video, dt => observed = dt)
  for (const [presentedFrames,mediaTime] of [[1,0],[2,1/60],[4,3/60],[5,4/60],[6,4],[7,4+1/60]]) {
    next(null,{presentedFrames,mediaTime})
  }
  assert.ok(Math.abs(observed - 1/60) < 1e-6)
  assert.equal(clock(3740.75),'1:02:20')
})

test('YouTube links retain the video and start time and discard unrelated parameters', () => {
  const id = '10s6aEUgdE4'
  const url = 'https://www.youtube.com/watch?v=' + id
  assert.equal(youtubeURL('youtu.be/' + id + '?t=1m4s&si=abcd'),url + '&t=1m4s')
  assert.equal(youtubeURL('https://m.youtube.com/shorts/' + id),url)
  assert.equal(youtubeURL(url),url)
  for (const bad of ['javascript:alert(1)',url.replace('.com','.com.example.com'),'youtube.com/redirect','https://youtu.be/short']) {
    assert.equal(youtubeURL(bad),undefined)
  }
})

test('recordings keep the source orientation and fit within the encoder budget', () => {
  assert.deepEqual(recordingSize(1280,720), {width:1280, height:720})
  assert.deepEqual(recordingSize(3840,2160), {width:1920, height:1080})
  assert.deepEqual(recordingSize(2160,3840), {width:1080, height:1920})
  assert.deepEqual(recordingSize(3000,3000), {width:1440, height:1440})
  assert.deepEqual(recordingSize(359,641), {width:360, height:642})
})

test('recording prefers MP4 with optional narration and includes a WebM fallback', () => {
  assert.match(recordingTypes(true)[0], /^video\/mp4;.*mp4a/)
  assert.match(recordingTypes(true)[1], /^video\/webm;.*opus/)
  assert.ok(recordingTypes(false).every(type => !/mp4a|opus/.test(type)))
})
