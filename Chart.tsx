import { useEffect, useRef, useState } from 'react'
import { Candle, fmtTime } from './data'
export type ChartType = 'Candles' | 'OHLC' | 'Line' | 'Area'
const AXIS = 66, TIME = 22

export default function Chart({ data, type, theme }: { data: Candle[]; type: ChartType; theme: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  // width per candle, candles hidden at right, price zoom, price shift
  const [view, setView] = useState({ w: 8, off: 0, z: 1, y: 0 })
  const [cross, setCross] = useState<{ x: number; y: number } | null>(null)
  const [size, setSize] = useState({ W: 300, H: 300 })
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const zone = useRef('plot')
  const clampW = (w: number) => Math.min(60, Math.max(1, w))

  useEffect(() => {
    const el = ref.current!
    const ro = new ResizeObserver(() => setSize({ W: el.clientWidth, H: el.clientHeight }))
    ro.observe(el)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      setView(v => ({ ...v, w: clampW(v.w * (e.deltaY > 0 ? 0.9 : 1.1)) }))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { ro.disconnect(); el.removeEventListener('wheel', wheel) }
  }, [])

  useEffect(() => {
    const el = ref.current!, g = el.getContext('2d')!, dpr = devicePixelRatio || 1
    const { W, H } = size
    el.width = W * dpr; el.height = H * dpr; g.scale(dpr, dpr)
    const css = (n: string) => getComputedStyle(el).getPropertyValue(n)
    const [ink, grid, up, down, accent] = ['--ink', '--line', '--up', '--down', '--accent'].map(css)
    g.font = '11px system-ui'
    const pw = W - AXIS, ph = H - TIME, vh = ph * 0.18
    const end = data.length - Math.round(view.off)
    const from = Math.max(0, end - Math.ceil(pw / view.w))
    const shown = data.slice(from, Math.max(from, end))
    if (!shown.length) return
    const hi = Math.max(...shown.map(k => k.h)), lo = Math.min(...shown.map(k => k.l))
    const range = ((hi - lo || 1) * 1.15) / view.z, mid = (hi + lo) / 2 + view.y * range
    const y = (p: number) => ((mid + range / 2 - p) / range) * (ph - vh)
    const x = (i: number) => pw - (shown.length - i - 0.5) * view.w
    const line = (a: number, b: number, c: number, d: number) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke() }

    for (let i = 0; i <= 5; i++) {
      const p = mid + range / 2 - (range * i) / 5
      g.strokeStyle = grid; line(0, y(p), pw, y(p))
      g.fillStyle = ink; g.fillText(p.toFixed(2), pw + 6, y(p) + 4)
    }
    const step = Math.max(1, Math.ceil(120 / view.w))
    for (let i = shown.length - 1; i >= 0; i -= step) g.fillText(fmtTime(shown[i].t).slice(5), x(i) - 30, H - 7)
    const mv = Math.max(...shown.map(k => k.v), 1)
    g.save(); g.beginPath(); g.rect(0, 0, pw, ph); g.clip()
    shown.forEach((k, i) => {
      const col = k.c >= k.o ? up : down, bw = Math.max(1, view.w * 0.7)
      g.fillStyle = g.strokeStyle = col
      g.globalAlpha = 0.35
      g.fillRect(x(i) - bw / 2, ph - (k.v / mv) * vh, bw, (k.v / mv) * vh)
      g.globalAlpha = 1
      if (type === 'Candles') {
        line(x(i), y(k.h), x(i), y(k.l))
        g.fillRect(x(i) - bw / 2, Math.min(y(k.o), y(k.c)), bw, Math.max(1, Math.abs(y(k.o) - y(k.c))))
      } else if (type === 'OHLC') {
        line(x(i), y(k.h), x(i), y(k.l)); line(x(i) - bw / 2, y(k.o), x(i), y(k.o)); line(x(i), y(k.c), x(i) + bw / 2, y(k.c))
      }
    })
    if (type === 'Line' || type === 'Area') {
      g.strokeStyle = g.fillStyle = accent
      g.beginPath()
      shown.forEach((k, i) => (i ? g.lineTo(x(i), y(k.c)) : g.moveTo(x(i), y(k.c))))
      g.stroke()
      if (type === 'Area') { g.lineTo(x(shown.length - 1), ph); g.lineTo(x(0), ph); g.globalAlpha = 0.18; g.fill(); g.globalAlpha = 1 }
    }
    const last = shown[shown.length - 1]
    g.strokeStyle = accent; g.setLineDash([4, 4]); line(0, y(last.c), pw, y(last.c))
    let info = last
    if (cross && cross.x < pw) {
      const i = Math.min(shown.length - 1, Math.max(0, Math.floor((cross.x - x(0)) / view.w + 0.5)))
      info = shown[i]
      g.strokeStyle = ink; line(x(i), 0, x(i), ph); line(0, cross.y, pw, cross.y)
    }
    g.restore()
    g.fillStyle = accent; g.fillText(last.c.toFixed(2), pw + 6, y(last.c) + 4)
    g.fillStyle = ink
    g.fillText(`${fmtTime(info.t)}  O ${info.o}  H ${info.h}  L ${info.l}  C ${info.c}  V ${info.v}`, 8, 14)
  }, [data, type, theme, view, cross, size])

  const pos = (e: React.PointerEvent) => ({ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY })
  return (
    <div className="chart">
      <canvas ref={ref}
        onPointerDown={e => {
          const p = pos(e); pts.current.set(e.pointerId, p); e.currentTarget.setPointerCapture(e.pointerId)
          zone.current = p.x > size.W - AXIS ? 'price' : p.y > size.H - TIME ? 'time' : 'plot'
          setCross(p)
        }}
        onPointerMove={e => {
          const p = pos(e), prev = pts.current.get(e.pointerId)
          setCross(p)
          if (!prev) return
          const other = [...pts.current].find(([id]) => id !== e.pointerId)?.[1]
          pts.current.set(e.pointerId, p)
          const dx = p.x - prev.x, dy = p.y - prev.y
          setView(v => {
            if (other) {
              const was = Math.hypot(prev.x - other.x, prev.y - other.y) || 1
              return { ...v, w: clampW(v.w * Math.hypot(p.x - other.x, p.y - other.y) / was) }
            }
            if (zone.current === 'price') return { ...v, z: Math.min(20, Math.max(0.1, v.z * Math.exp(-dy / 150))) }
            if (zone.current === 'time') return { ...v, w: clampW(v.w * Math.exp(dx / 150)) }
            return { ...v, off: Math.min(Math.max(0, data.length - 2), Math.max(0, v.off + dx / v.w)), y: v.y + dy / size.H / v.z * v.z }
          })
        }}
        onPointerUp={e => pts.current.delete(e.pointerId)}
        onPointerCancel={e => pts.current.delete(e.pointerId)}
        onPointerLeave={() => setCross(null)} />
      <button className="reset" onClick={() => setView({ w: 8, off: 0, z: 1, y: 0 })}>Reset view</button>
    </div>
  )
}
