import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_GOAL,
  DEFAULT_STEP,
  LAP_LIMIT,
  MAX_GOAL,
  MAX_STEP,
  STEP_PRESETS,
  applyStep,
  counterStats,
  elapsedAt,
  formatStopwatch,
  goalPercent,
  goalReached,
  isValidGoal,
  isValidStep,
  lapRows,
  lapSummary,
  makeHistoryEntry,
  pushHistory,
  sanitiseState,
  undoHistory,
} from './counterLogic.js'

const STORAGE_KEY = 'react-counter-stopwatch-v1'

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return sanitiseState(raw ? JSON.parse(raw) : null)
  } catch {
    return sanitiseState(null)
  }
}

const timeOfDay = (at) =>
  new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })

export default function App() {
  const [state, setState] = useState(loadState)
  const [now, setNow] = useState(() => Date.now())
  const [customStep, setCustomStep] = useState('')
  const [goalInput, setGoalInput] = useState('')
  const [message, setMessage] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const messageTimer = useRef(null)

  const { value, step, goal, history, stopwatch } = state
  const running = stopwatch.startedAt !== null
  const elapsed = elapsedAt(stopwatch, now)
  const stats = useMemo(() => counterStats(history), [history])
  const percent = goalPercent(value, goal)
  const reached = goalReached(value, goal)
  const rows = useMemo(() => lapRows(stopwatch.laps), [stopwatch.laps])
  const summary = useMemo(() => lapSummary(stopwatch.laps), [stopwatch.laps])

  // Save everything (counter + stopwatch) whenever it changes.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Storage full/blocked — the app still works for this visit.
    }
  }, [state])

  // Tick while the stopwatch runs; elapsed is always derived from
  // timestamps, so the display never drifts.
  useEffect(() => {
    if (!running) return undefined
    const id = setInterval(() => setNow(Date.now()), 31)
    return () => clearInterval(id)
  }, [running])

  const flash = useCallback((text) => {
    setMessage(text)
    clearTimeout(messageTimer.current)
    messageTimer.current = setTimeout(() => setMessage(''), 3200)
  }, [])

  // -------------------------------------------------------------- counter --

  const changeBy = useCallback(
    (direction) => {
      setState((prev) => {
        const { value: next, changed } = applyStep(prev.value, prev.step, direction)
        if (!changed) {
          flash(
            direction > 0
              ? 'Counter is at the maximum (999,999).'
              : 'Counter is at the minimum (−999,999).',
          )
          return prev
        }
        const entry = makeHistoryEntry(
          prev.nextId,
          `${direction > 0 ? '+' : '−'}${prev.step}`,
          prev.value,
          next,
          Date.now(),
        )
        return {
          ...prev,
          value: next,
          history: pushHistory(prev.history, entry),
          nextId: prev.nextId + 1,
        }
      })
      setConfirmClear(false)
    },
    [flash],
  )

  const resetCounter = () => {
    if (value === 0) {
      flash('Counter is already 0.')
      return
    }
    setState((prev) => ({
      ...prev,
      value: 0,
      history: pushHistory(
        prev.history,
        makeHistoryEntry(prev.nextId, 'Reset', prev.value, 0, Date.now()),
      ),
      nextId: prev.nextId + 1,
    }))
    flash('Counter reset to 0. Undo brings the old value back.')
  }

  const undo = () => {
    const result = undoHistory(history)
    if (!result) {
      flash('Nothing to undo yet.')
      return
    }
    setState((prev) => ({ ...prev, value: result.value, history: result.history }))
    flash(`Undid ${result.undone.action} — back to ${result.value.toLocaleString()}.`)
  }

  const clearHistory = () => {
    setState((prev) => ({ ...prev, history: [] }))
    setConfirmClear(false)
    flash('History cleared. The counter value stays as it is.')
  }

  const chooseStep = (nextStep) => {
    setState((prev) => ({ ...prev, step: nextStep }))
    setCustomStep('')
  }

  const applyCustomStep = () => {
    const parsed = Number(customStep)
    if (!isValidStep(parsed)) {
      flash(`Step must be a whole number from 1 to ${MAX_STEP}.`)
      return
    }
    chooseStep(parsed)
    flash(`Step set to ${parsed}.`)
  }

  const applyGoal = () => {
    const parsed = Number(goalInput)
    if (!isValidGoal(parsed)) {
      flash(`Goal must be a whole number from 1 to ${MAX_GOAL.toLocaleString()}.`)
      return
    }
    setState((prev) => ({ ...prev, goal: parsed }))
    setGoalInput('')
    flash(`Goal set to ${parsed.toLocaleString()}.`)
  }

  // ------------------------------------------------------------ stopwatch --

  const toggleStopwatch = useCallback(() => {
    const at = Date.now()
    setNow(at)
    setState((prev) => {
      const sw = prev.stopwatch
      if (sw.startedAt !== null) {
        // Pause: bank the elapsed time.
        return {
          ...prev,
          stopwatch: { ...sw, banked: elapsedAt(sw, at), startedAt: null },
        }
      }
      return { ...prev, stopwatch: { ...sw, startedAt: at } }
    })
  }, [])

  const addLap = useCallback(() => {
    const at = Date.now()
    setState((prev) => {
      const sw = prev.stopwatch
      if (sw.startedAt === null) return prev
      if (sw.laps.length >= LAP_LIMIT) {
        flash(`Lap limit reached (${LAP_LIMIT}). Reset to start again.`)
        return prev
      }
      const total = elapsedAt(sw, at)
      const last = sw.laps.length ? sw.laps[sw.laps.length - 1].total : 0
      if (total <= last) return prev
      return { ...prev, stopwatch: { ...sw, laps: [...sw.laps, { total }] } }
    })
  }, [flash])

  const resetStopwatch = () => {
    if (running) return
    setState((prev) => ({
      ...prev,
      stopwatch: { banked: 0, startedAt: null, laps: [] },
    }))
    setNow(Date.now())
  }

  const stopwatchStatus = running ? 'Running' : elapsed > 0 ? 'Paused' : 'Ready'

  // ------------------------------------------------------------- keyboard --

  useEffect(() => {
    const onKey = (event) => {
      const tag = event.target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        changeBy(1)
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        changeBy(-1)
      } else if (event.key === ' ' && tag !== 'BUTTON') {
        event.preventDefault()
        toggleStopwatch()
      } else if (event.key.toLowerCase() === 'l') {
        addLap()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [changeBy, toggleStopwatch, addLap])

  return (
    <div className="page">
      <header className="hero">
        <p className="eyebrow">React 19 · Vite · localStorage</p>
        <h1>Counter + Stopwatch</h1>
        <p className="subtitle">
          A counter with step sizes, a goal, undo and a full history — next to a
          stopwatch with lap times. Everything is saved in your browser, and a
          running stopwatch keeps running even after a refresh.
        </p>
      </header>

      <section className="stats" aria-label="Summary">
        <div className="stat">
          <span className="stat-value">{value.toLocaleString()}</span>
          <span className="stat-label">Counter value</span>
        </div>
        <div className="stat">
          <span className="stat-value">±{step}</span>
          <span className="stat-label">Step size</span>
        </div>
        <div className="stat">
          <span className="stat-value">{percent}%</span>
          <span className="stat-label">Of goal {goal.toLocaleString()}</span>
        </div>
        <div className="stat">
          <span className="stat-value">{formatStopwatch(elapsed)}</span>
          <span className="stat-label">Stopwatch · {stopwatchStatus}</span>
        </div>
      </section>

      {message && (
        <p className="message" role="status">
          {message}
        </p>
      )}

      <main className="grid">
        <section className="card" aria-labelledby="counter-heading">
          <div className="card-head">
            <h2 id="counter-heading">Counter</h2>
            {reached && <span className="badge badge-goal">Goal reached 🎉</span>}
          </div>

          <div className="counter-display" aria-live="polite">
            {value.toLocaleString()}
          </div>

          <div className="counter-controls">
            <button type="button" className="btn btn-minus" onClick={() => changeBy(-1)}>
              −{step}
            </button>
            <button type="button" className="btn btn-plus" onClick={() => changeBy(1)}>
              +{step}
            </button>
          </div>
          <div className="counter-secondary">
            <button type="button" className="btn btn-ghost" onClick={resetCounter}>
              Reset to 0
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={undo}
              disabled={history.length === 0}
            >
              Undo last
            </button>
          </div>

          <h3>Step size</h3>
          <div className="chips" role="group" aria-label="Step size presets">
            {STEP_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={step === preset ? 'chip chip-active' : 'chip'}
                onClick={() => chooseStep(preset)}
                aria-pressed={step === preset}
              >
                {preset}
              </button>
            ))}
          </div>
          <div className="inline-form">
            <label htmlFor="custom-step">Custom step (1–{MAX_STEP})</label>
            <div className="inline-row">
              <input
                id="custom-step"
                type="number"
                min="1"
                max={MAX_STEP}
                value={customStep}
                onChange={(e) => setCustomStep(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && applyCustomStep()}
                placeholder="e.g. 7"
              />
              <button type="button" className="btn btn-small" onClick={applyCustomStep}>
                Set step
              </button>
            </div>
          </div>

          <h3>Goal</h3>
          <div
            className="progress"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin="0"
            aria-valuemax="100"
            aria-label={`Progress toward goal of ${goal}`}
          >
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
          <p className="muted">
            {reached
              ? `You reached your goal of ${goal.toLocaleString()}!`
              : value > 0
                ? `${value.toLocaleString()} of ${goal.toLocaleString()} — ${(goal - value).toLocaleString()} to go.`
                : `Count up to ${goal.toLocaleString()} to reach your goal.`}
          </p>
          <div className="inline-form">
            <label htmlFor="goal-input">New goal</label>
            <div className="inline-row">
              <input
                id="goal-input"
                type="number"
                min="1"
                max={MAX_GOAL}
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && applyGoal()}
                placeholder={`e.g. ${DEFAULT_GOAL}`}
              />
              <button type="button" className="btn btn-small" onClick={applyGoal}>
                Set goal
              </button>
            </div>
          </div>

          <div className="card-head history-head">
            <h3>History</h3>
            {history.length > 0 &&
              (confirmClear ? (
                <span className="confirm">
                  Clear all?
                  <button type="button" className="btn btn-small btn-danger" onClick={clearHistory}>
                    Yes, clear
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    onClick={() => setConfirmClear(false)}
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="btn btn-small btn-ghost"
                  onClick={() => setConfirmClear(true)}
                >
                  Clear history
                </button>
              ))}
          </div>
          <p className="muted">
            {stats.actions === 0
              ? 'No actions yet — press + or − to start counting.'
              : `${stats.actions} action${stats.actions === 1 ? '' : 's'} · ${stats.increments} up · ${stats.decrements} down · ${stats.resets} reset${stats.resets === 1 ? '' : 's'} (last 50 kept)`}
          </p>
          {history.length > 0 && (
            <ul className="history-list">
              {history.map((entry) => (
                <li key={entry.id}>
                  <span
                    className={
                      entry.action === 'Reset'
                        ? 'history-action action-reset'
                        : entry.to > entry.from
                          ? 'history-action action-up'
                          : 'history-action action-down'
                    }
                  >
                    {entry.action}
                  </span>
                  <span className="history-change">
                    {entry.from.toLocaleString()} → {entry.to.toLocaleString()}
                  </span>
                  <span className="history-time">{timeOfDay(entry.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="stopwatch-heading">
          <div className="card-head">
            <h2 id="stopwatch-heading">Stopwatch</h2>
            <span className={`badge badge-${stopwatchStatus.toLowerCase()}`}>
              {stopwatchStatus}
            </span>
          </div>

          <div className="stopwatch-display" aria-live="off">
            {formatStopwatch(elapsed)}
          </div>

          <div className="stopwatch-controls">
            <button type="button" className="btn btn-primary" onClick={toggleStopwatch}>
              {running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={addLap}
              disabled={!running}
            >
              Lap
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={resetStopwatch}
              disabled={running || (elapsed === 0 && stopwatch.laps.length === 0)}
            >
              Reset
            </button>
          </div>
          <p className="muted">
            {running
              ? 'Press Lap to record a split time. Pause before resetting.'
              : elapsed > 0
                ? 'Paused — Resume to keep going, or Reset to clear.'
                : 'Press Start, then Lap for split times.'}
          </p>

          <h3>Laps</h3>
          {summary && (
            <p className="muted">
              {summary.count} laps · fastest {formatStopwatch(summary.fastest)} ·
              slowest {formatStopwatch(summary.slowest)} · average{' '}
              {formatStopwatch(summary.average)}
            </p>
          )}
          {rows.length === 0 ? (
            <p className="muted">No laps yet.</p>
          ) : (
            <table className="lap-table">
              <thead>
                <tr>
                  <th>Lap</th>
                  <th>Lap time</th>
                  <th>Total</th>
                  <th aria-label="Tag" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.number}>
                    <td>{row.number}</td>
                    <td>{formatStopwatch(row.split)}</td>
                    <td>{formatStopwatch(row.total)}</td>
                    <td>
                      {row.isFastest && <span className="tag tag-fast">Fastest</span>}
                      {row.isSlowest && <span className="tag tag-slow">Slowest</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>

      <footer className="footer">
        <p>
          Keyboard: <kbd>↑</kbd> / <kbd>↓</kbd> count up/down · <kbd>Space</kbd>{' '}
          start/pause stopwatch · <kbd>L</kbd> lap. Counter, history, goal and
          stopwatch are saved in localStorage on this device.
        </p>
        <p>
          Built by Mirza Zubair with React 19 + Vite. Default step {DEFAULT_STEP},
          default goal {DEFAULT_GOAL}.
        </p>
      </footer>
    </div>
  )
}
