
import { useEffect, useMemo, useState } from 'react'
import Chart, { ChartType } from './Chart'
import Panels, { Sim } from './Panels'
import { aggregate, Candle, fmtTime, parseCSV, TF, TFS, visible } from './data'
import { Exit, Position } from './trade'
import { load, save } from './store'

type Theme = 'system' | 'light' | 'dark'

export type Workspace = {
  theme: Theme
  tf: TF
  type: ChartType
  now: number
  speed: number
  from: string
  to: string
  sim: Sim
  positions: Position[]
  exits: Exit[]
}

const initial: Workspace = {
  theme: 'system',
  tf: '1m',
  type: 'Candles',
  now: 0,
  speed: 2,
  from: '',
  to: '',
  sim: {
    side: 'CE',
    strike: 80000,
    base: 200,
    sens: 0.5,
    lots: 1,
    lot: 20,
    anchor: 0,
  },
  positions: [],
  exits: [],
}

export default function App() {
  const [ws, setWs] = useState<Workspace>(initial)
  const [data, setData] = useState<Candle[]>([])
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [full, setFull] = useState(false)
  const [msg, setMsg] = useState('')

  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
  )

  const set = (p: Partial<Workspace>) => {
    setWs(w => ({ ...w, ...p }))
  }

  // Follow the device theme when System is selected.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const updateTheme = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light')
    }

    setSystemTheme(media.matches ? 'dark' : 'light')
    media.addEventListener('change', updateTheme)

    return () => {
      media.removeEventListener('change', updateTheme)
    }
  }, [])

  const resolvedTheme =
    ws.theme === 'system' ? systemTheme : ws.theme

  // Load saved candles and workspace.
  useEffect(() => {
    Promise.all([
      load<Candle[]>('data'),
      load<Workspace>('ws'),
    ])
      .then(([d, w]) => {
        if (d) setData(d)

        if (w) {
          // Keep compatibility with previously saved workspaces.
          setWs({ ...initial, ...w })
        }

        setReady(true)
      })
      .catch(() => {
        setMsg('Saved workspace read panna mudiyala. Autosave off.')
      })
  }, [])

  // Automatically save workspace changes.
  useEffect(() => {
    if (ready) {
      save('ws', ws).catch(() => setMsg('Save fail aachu.'))
    }
  }, [ws, ready])

  // Apply the resolved theme to the complete application.
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
  }, [resolvedTheme])

  // Apply date filters to uploaded candles.
  const base = useMemo(
    () =>
      data.filter(k => {
        const d = fmtTime(k.t).slice(0, 10)

        return (
          (!ws.from || d >= ws.from) &&
          (!ws.to || d <= ws.to)
        )
      }),
    [data, ws.from, ws.to]
  )

  // Aggregate candles according to selected timeframe.
  const agg = useMemo(
    () => aggregate(base, TFS[ws.tf]),
    [base, ws.tf]
  )

  // Find the current replay candle.
  let i = 0

  for (let lo = 0, hi = base.length - 1; lo <= hi;) {
    const m = (lo + hi) >> 1

    if (base[m].t <= ws.now) {
      i = m
      lo = m + 1
    } else {
      hi = m - 1
    }
  }

  const shown = useMemo(
    () => visible(base, agg, i),
    [base, agg, i]
  )

  const go = (j: number) => {
    if (!base.length) return

    set({
      now: base[
        Math.max(0, Math.min(base.length - 1, j))
      ].t,
    })
  }

  const endOf = (k: number) =>
    (agg.start[k + 1] ?? base.length) - 1

  const next = () => {
    if (!base.length) return

    const k = agg.of[i]

    go(
      i < endOf(k)
        ? endOf(k)
        : endOf(Math.min(k + 1, agg.out.length - 1))
    )
  }

  const prev = () => {
    if (!base.length) return
    go(agg.start[agg.of[i]] - 1)
  }

  // Replay timer.
  useEffect(() => {
    if (!playing) return

    if (i >= base.length - 1) {
      setPlaying(false)
      return
    }

    const id = setTimeout(next, 1000 / ws.speed)

    return () => clearTimeout(id)
  }, [playing, i, ws.speed, agg])

  // CSV upload.
  async function upload(file?: File) {
    if (!file) return

    try {
      const { candles, bad } = parseCSV(await file.text())

      setPlaying(false)
      setData(candles)

      await save('data', candles)

      set({
        now: candles[0].t,
        from: '',
        to: '',
        positions: [],
        exits: [],
        sim: {
          ...ws.sim,
          anchor: candles[0].c,
        },
      })

      setMsg(
        `${candles.length} candles loaded, ${bad} invalid rows skipped.`
      )
    } catch (e) {
      setMsg((e as Error).message)
    }
  }

  // Browser fullscreen mode.
  const toggleFull = () => {
    setFull(!full)

    if (!full) {
      document.documentElement.requestFullscreen?.().catch(() => {})
    } else if (document.fullscreenElement) {
      document.exitFullscreen()
    }
  }

  return (
    <div className={full ? 'app full' : 'app'}>

      {/* FIRST SCREEN: CHART WORKSPACE */}
      <main className="chart-screen">

        <header className="topbar">
          <div className="brand">
            <strong>INDEX REPLAY</strong>
            <span className="brand-tag">PAPER TRADING</span>
          </div>

          {!full && (
            <label className="btn upload-btn">
              Upload CSV
              <input
                type="file"
                accept=".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel"
                hidden
                onChange={e => {
                  upload(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
          )}

          <div className="topbar-controls">
            <label className="control-label">
              Timeframe
              <select
                aria-label="Timeframe"
                value={ws.tf}
                onChange={e => set({ tf: e.target.value as TF })}
              >
                {Object.keys(TFS).map(t => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>

            <label className="control-label">
              Chart
              <select
                aria-label="Chart type"
                value={ws.type}
                onChange={e =>
                  set({ type: e.target.value as ChartType })
                }
              >
                {['Candles', 'OHLC', 'Line', 'Area'].map(t => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>

            {!full && (
              <>
                <label className="control-label">
                  From
                  <input
                    type="date"
                    value={ws.from}
                    onChange={e => set({ from: e.target.value })}
                  />
                </label>

                <label className="control-label">
                  To
                  <input
                    type="date"
                    value={ws.to}
                    onChange={e => set({ to: e.target.value })}
                  />
                </label>
              </>
            )}

            <label className="control-label theme-control">
              Theme
              <select
                aria-label="Theme"
                value={ws.theme}
                onChange={e =>
                  set({ theme: e.target.value as Theme })
                }
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>

            <button className="fullscreen-btn" onClick={toggleFull}>
              {full ? 'Exit fullscreen' : 'Fullscreen'}
            </button>
          </div>
        </header>

        {msg && !full && (
          <p className="status-message" role="status">
            {msg}
          </p>
        )}

        {/* CHART TAKES THE REMAINING SCREEN SPACE */}
        {base.length ? (
          <Chart
            data={shown}
            type={ws.type}
            theme={resolvedTheme}
          />
        ) : (
          <div className="chart empty">
            <div className="empty-content">
              <strong>INDEX REPLAY</strong>
              <p>Upload a CSV file to start chart replay.</p>
              <span>
                Supported data: Open, High, Low, Close and Timestamp
              </span>
            </div>
          </div>
        )}

        {/* REPLAY CONTROLS STAY WITH THE CHART */}
        <nav className="replay-controls">
          <button onClick={() => go(0)}>First</button>

          <button onClick={prev}>Previous</button>

          <button
            className="primary play-button"
            onClick={() => setPlaying(!playing)}
          >
            {playing ? 'Pause' : 'Play'}
          </button>

          <button onClick={next}>Next</button>

          <button
            onClick={() => {
              setPlaying(false)
              prev()
            }}
          >
            Reverse 1
          </button>

          <button onClick={() => go(base.length - 1)}>
            Latest
          </button>

          <label className="speed-control">
            Speed
            <select
              aria-label="Speed"
              value={ws.speed}
              onChange={e => set({ speed: +e.target.value })}
            >
              {[1, 2, 5, 10].map(s => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>
          </label>
        </nav>

      </main>

      {/* SECOND SCREEN AND BELOW: TRADING PANELS */}
      {!full && base.length > 0 && (
        <div className="below-chart">
          <div className="section-heading">
            <span>TRADING WORKSPACE</span>
            <small>Scroll down to trade and view history</small>
          </div>

          <Panels
            ws={ws}
            set={set}
            now={base[i].t}
            index={base[i].c}
          />
        </div>
      )}

    </div>
  )
}
