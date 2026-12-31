# React Counter + Stopwatch

A counter and a stopwatch side by side, built with **React 19 + Vite**. The
counter has step sizes, a goal with a progress bar, undo and a full action
history; the stopwatch records lap split times with fastest/slowest tags.
Everything is saved in `localStorage`, so your count, history and laps are
still there after a refresh — a running stopwatch even keeps running.

## Features

### Counter
- Big **+step / −step** buttons (the counter can go below zero, down to
  −999,999 and up to 999,999)
- Step presets **1, 2, 5, 10, 25, 50, 100** plus a custom step (1–1000)
- **Goal** (default 100) with a progress bar, percentage and "Goal reached"
  badge
- **Reset to 0** and **Undo last** — undo also reverses a reset
- **History** of the last 50 actions (`+5`, `−1`, `Reset`) with the value
  change and time, plus up/down/reset counts and a clear-history option

### Stopwatch
- Start / Pause / Resume, **Lap** split times and Reset (pause first)
- Display `MM:SS.cc`, growing to `H:MM:SS.cc` after an hour; elapsed time is
  always derived from timestamps, so it never drifts
- Lap table (newest first) with lap time + total, **Fastest** / **Slowest**
  tags and a fastest/slowest/average summary

### General
- Summary cards: counter value, step, goal %, stopwatch time + status
- Keyboard: `↑` / `↓` count up/down, `Space` start/pause the stopwatch,
  `L` records a lap
- All state saved in `localStorage` and sanitised on load, so corrupt or
  hand-edited saved data can never break the app
- Responsive layout (cards stack on mobile) and reduced-motion support

## Tech used

- React 19 (hooks: `useState`, `useEffect`, `useMemo`, `useCallback`)
- Vite 8 for dev server and build
- Plain CSS (navy / teal / orange theme), no UI library
- Pure logic in `src/counterLogic.js`, unit-tested in Node

## How to run

```bash
npm install
npm run dev      # start the dev server
npm run build    # production build into dist/
npm test         # run the logic tests (node test_counter.mjs)
```

## Project structure

```
src/
  App.jsx           UI: counter card + stopwatch card
  counterLogic.js   pure logic (steps, goal, history, laps, sanitising)
  index.css         styles
  main.jsx          React entry point
test_counter.mjs    Node tests for counterLogic.js
```

Built by **Mirza Zubair** as part of a daily GitHub portfolio series.
