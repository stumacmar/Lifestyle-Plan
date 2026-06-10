# Compass · Lifestyle Plan

A private, local-first lifestyle planner in a single static page. Rate your life balance on a wheel of life, set goals for the areas that need attention, and build the weekly habits that get you there — all stored in your browser, nothing sent anywhere.

**No build step, no frameworks, no dependencies.** Just open `index.html`.

## Features

- **Today (dashboard)** — a one-screen summary: today's habit checklist with one-tap completion, a mini balance wheel with a nudge about your weakest area, your goals in motion, and weekly stats (habit target %, longest streak, goals completed).
- **Balance (wheel of life)** — rate your satisfaction 1–10 across eight life areas (Health, Career, Finances, Relationships, Growth, Leisure, Environment, Purpose) on an interactive hand-rolled SVG wheel. Save dated snapshots and overlay any past snapshot as a dashed outline to see how your balance shifts over time. Areas can be renamed to suit your language.
- **Goals** — one card per goal with its life area, an optional "why it matters" note, a target date with due/overdue countdown, and a progress slider. Filter by area, mark complete, reopen, edit, delete.
- **Weekly habits** — a Monday-to-Sunday grid with tap-to-toggle circles, a flexible target (1–7 days per week), current and best streaks, and week-by-week navigation through your history.
- **Data ownership** — export your entire plan as JSON, import it on another device, load sample data to explore, or erase everything. Persistence is `localStorage` only.

## Design

- Light and dark themes (follows your system by default, toggleable).
- Mobile-first and responsive — the navigation becomes a bottom tab bar on small screens.
- Accessible: semantic HTML, ARIA labels and pressed states, keyboard-operable controls (sliders mirror the wheel), visible focus rings, `prefers-reduced-motion` respected.
- Restrained micro-interactions: check-off pops, toasts, animated view transitions.

## Usage

1. Open `index.html` in any modern browser (or serve the folder with any static server, e.g. `python3 -m http.server`).
2. On first run, choose **Explore with sample data** or **Start from scratch**.
3. Suggested rhythm:
   - **Daily** — open *Today* and tick off habits.
   - **Weekly** — review the habit grid; adjust goal progress.
   - **Monthly** — re-rate the wheel in *Balance* and save a snapshot, then compare it against the last one.
4. Back up occasionally via **Settings → Export JSON**.

## Structure

```
index.html      Markup: views, dialogs, navigation
css/style.css   Design tokens, themes, components
js/app.js       State, localStorage persistence, SVG wheel, rendering
```

Your data never leaves the browser. Clearing site data clears your plan — export first.
