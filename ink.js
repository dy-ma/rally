// Use one coordinate system for the preview, eraser hit tests and exported image.
export function dimensions(w, h) {
  const scale = 1280 / Math.max(w, h)
  return { w: w * scale, h: h * scale }
}

// Fit a smooth arc to the gesture. Ignore small deviations from a straight line.
export function arrowControl(points) {
  const a = points[0], b = points.at(-1)
  const dx = b.x-a.x, dy = b.y-a.y
  const length = Math.hypot(dx,dy)
  if (length < 20) return a
  const nx = -dy/length, ny = dx/length
  let bend = 0, weight = 0
  for (const p of points) {
    const t = ((p.x-a.x)*dx + (p.y-a.y)*dy) / (length*length)
    if (t <= 0 || t >= 1) continue
    const factor = 2*t*(1-t)
    bend += factor*((p.x-a.x)*nx + (p.y-a.y)*ny)
    weight += factor*factor
  }
  if (!weight) return a
  const offset = Math.max(-length, Math.min(length, bend/weight))
  if (Math.abs(offset) < Math.max(15, length*.15)) return a
  return {x:(a.x+b.x)/2 + nx*offset, y:(a.y+b.y)/2 + ny*offset}
}

function pathFor({ tool, points, width }) {
  const path = new Path2D()
  const start = points[0]
  const end = points.at(-1)
  const dx = end.x - start.x, dy = end.y - start.y
  if (tool === 'circle') {
    path.ellipse(start.x + dx/2, start.y + dy/2, Math.abs(dx/2), Math.abs(dy/2), 0, 0, Math.PI*2)
    return path
  }
  path.moveTo(start.x, start.y)
  if (tool === 'pen') {
    for (let i=1; i<points.length-1; i++) {
      const p = points[i], q = points[i+1]
      path.quadraticCurveTo(p.x, p.y, (p.x+q.x)/2, (p.y+q.y)/2)
    }
  }
  if (tool === 'arrow') {
    const prev = arrowControl(points)
    path.quadraticCurveTo(prev.x, prev.y, end.x, end.y)
    const angle = Math.atan2(end.y-prev.y, end.x-prev.x)
    const len = Math.min(Math.hypot(dx,dy)*.45, 18 + width*2)
    for (const sign of [-1,1]) {
      path.moveTo(end.x, end.y)
      path.lineTo(end.x - Math.cos(angle+sign*.54)*len, end.y - Math.sin(angle+sign*.54)*len)
    }
  } else path.lineTo(end.x, end.y)
  return path
}

export function renderInk(canvas, marks, size) {
  const ctx = canvas.getContext('2d')
  ctx.setTransform(canvas.width/size.w, 0, 0, canvas.height/size.h, 0, 0)
  ctx.clearRect(0, 0, size.w, size.h)
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.shadowColor = '#0006'
  ctx.shadowBlur = canvas.width / size.w * 3
  for (const mark of marks) {
    ctx.strokeStyle = mark.color
    ctx.lineWidth = mark.width
    ctx.stroke(pathFor(mark))
  }
}

export function erase(canvas, marks, point, size) {
  const ctx = canvas.getContext('2d')
  const radius = 10 * size.w / canvas.clientWidth
  const index = marks.findLastIndex(mark => {
    ctx.lineWidth = mark.width + radius*2
    return ctx.isPointInStroke(pathFor(mark), point.x * canvas.width/size.w, point.y * canvas.height/size.h)
  })
  return index < 0 ? marks : marks.filter((_, i) => i !== index)
}

// One overlay for the whole clip. Times are bookmarks, never visibility limits.
export class Drawings {
  marks = []
  past = []
  future = []
  hidden = false

  get visible() {
    return this.hidden ? [] : this.marks
  }

  get times() {
    return new Set(this.marks.map(mark => mark.time))
  }

  add(stroke, time) {
    this.commit([...this.marks, { ...stroke, time }])
  }

  commit(marks) {
    this.past.push(this.marks)
    this.future.length = 0
    this.marks = marks
    this.hidden = false
  }

  move(redo) {
    const from = redo ? this.future : this.past
    const to = redo ? this.past : this.future
    if (!from.length) return
    to.push(this.marks)
    this.marks = from.pop()
    this.hidden = false
  }
}

export function example() {
  const d = new Drawings()
  const color = '#c0fa54', width = 6
  const ring = { tool: 'circle', color, width, points: [{x:406,y:242}, {x:554,y:374}] }
  const arrow = { tool: 'arrow', color, width, points: [
    {x:579,y:274}, {x:633,y:237}, {x:710,y:225}, {x:779,y:239}, {x:835,y:280}, {x:866,y:326}
  ] }
  d.add(ring, 11.74)
  d.add(arrow, 11.74)
  return d
}

// Combine markers whose hit areas would otherwise overlap on this screen.
export function groupTimes(times, duration, pixels) {
  const groups = []
  for (const time of [...times].sort((a,b) => a-b)) {
    const prev = groups.at(-1)
    if (prev && (time-prev[0])*pixels/duration < 23) prev.push(time)
    else groups.push([time])
  }
  return groups
}
