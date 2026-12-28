import { useState } from 'react'
import type { Workspace } from './App'
import { fmtTime } from './data'
import { book, Pricing, premium, Side } from './trade'

export type Sim = Pricing & { side: Side; strike: number; lots: number; lot: number }
const money = (n: number) => n.toFixed(2)

export default function Panels({ ws, set, now, index }: { ws: Workspace; set: (p: Partial<Workspace>) => void; now: number; index: number }) {
  const s = ws.sim
  const [qty, setQty] = useState<Record<number, number>>({})
  const [tab, setTab] = useState<'Options' | 'Positions' | 'History'>('Options')
  const rows = book(ws.positions, ws.exits, now, index)
  const future = ws.positions.some(p => p.t > now) || ws.exits.some(e => e.t > now)
  const cur = premium(s, index)
  const edit = (p: Partial<Sim>) => set({ sim: { ...s, ...p } })
  const field = (label: string, key: 'strike' | 'base' | 'sens' | 'lots' | 'lot') => (
    <label>{label}<input type="number" min="0" value={s[key]}
      onChange={e => edit({ [key]: +e.target.value, ...(key === 'base' || key === 'strike' ? { anchor: index } : {}) })} /></label>
  )
  const buy = () => {
    if (future || !Number.isInteger(s.lots) || s.lots < 1 || s.lot < 1) return
    set({ positions: [...ws.positions, { id: Date.now(), side: s.side, strike: s.strike, lot: s.lot, lots: s.lots, t: now, base: cur, sens: s.sens, anchor: index }] })
  }
  const exit = (list: { id: number; left: number; cur: number }[], lots?: number) => {
    if (future) return
    const add = list.map(p => ({ pos: p.id, lots: Math.min(p.left, lots ?? p.left), premium: p.cur, t: now }))
      .filter(e => Number.isInteger(e.lots) && e.lots > 0)
    set({ exits: [...ws.exits, ...add] })
  }
  const open = rows.filter(r => r.left > 0)
  const total = rows.reduce((a, r) => a + r.realized + r.unrealized, 0)

  return (
    <section>
      <div className="tabs">{(['Options', 'Positions', 'History'] as const).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
      <div className="total">Total P&amp;L <b className={total >= 0 ? 'up' : 'down'}>{money(total)}</b><span>Open: {open.length}</span></div>
      {future && <p>Indha time-ku apparam trades irukku. Trade panna Latest pakkam poonga, illa reset pannunga.</p>}
      {tab === 'Options' && <div className="form">
        <label>Type<select value={s.side} onChange={e => edit({ side: e.target.value as Side, anchor: index })}><option>CE</option><option>PE</option></select></label>
        {field('Strike', 'strike')}{field('Base premium', 'base')}{field('Sensitivity', 'sens')}{field('Lots', 'lots')}{field('Lot size', 'lot')}
        <div className="buy"><output>Premium {money(cur)} ({money(cur - s.base)}, {money(s.base ? (cur / s.base - 1) * 100 : 0)}%)</output>
        <button className="primary" disabled={future} onClick={buy}>Buy</button></div>
      </div>}
      {tab === 'Positions' && <>
      <div className="scroll"><table>
        <thead><tr>{['Option', 'Entry', 'Current', 'Change', 'Left / bought', 'Unrealized', 'Realized', 'Exit lots', ''].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{open.map(r => (
          <tr key={r.id}>
            <td>{r.strike} {r.side}</td><td>{money(r.base)}</td><td>{money(r.cur)}</td>
            <td className={r.cur >= r.base ? 'up' : 'down'}>{money(r.cur - r.base)} ({money((r.cur / r.base - 1) * 100)}%)</td>
            <td>{r.left} / {r.lots}</td><td>{money(r.unrealized)}</td><td>{money(r.realized)}</td>
            <td><input type="number" min="1" max={r.left} value={qty[r.id] ?? 1} onChange={e => setQty({ ...qty, [r.id]: +e.target.value })} /></td>
            <td><button disabled={future} onClick={() => exit([r], qty[r.id] ?? 1)}>Exit</button></td>
          </tr>))}</tbody>
      </table></div>
      <button disabled={future || !open.length} onClick={() => exit(open)}>Exit all</button>
      </>}
      {tab === 'History' && <>
      <div className="scroll"><table>
        <thead><tr>{['Option', 'Status', 'Entry time', 'Entry', 'Lots', 'Exit time', 'Exit', 'Exited', 'Remaining', 'Realized', 'Unrealized'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.flatMap(r => (r.done.length ? r.done : [null]).map((e, i) => {
          const left = r.lots - r.done.slice(0, i + 1).reduce((a, d) => a + d.lots, 0)
          return (
            <tr key={`${r.id}-${i}`}>
              <td>{r.strike} {r.side}</td><td><em className={r.left ? 'open' : 'closed'}>{r.status}</em></td><td>{fmtTime(r.t)}</td><td>{money(r.base)}</td><td>{r.lots}</td>
              <td>{e ? fmtTime(e.t) : '-'}</td><td>{e ? money(e.premium) : '-'}</td><td>{e?.lots ?? 0}</td><td>{left}</td>
              <td>{money(e ? (e.premium - r.base) * e.lots * r.lot : 0)}</td><td>{money(r.unrealized)}</td>
            </tr>)
        }))}</tbody>
      </table></div>
      <button onClick={() => confirm('Ella trades-um delete pannava?') && set({ positions: [], exits: [] })}>Reset trades</button>
      </>}
    </section>
  )
}
