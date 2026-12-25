# src/components/start

The start screen components.

- `Start.vue` — the landing page: era selection (date range + presets), the
  portfolio draft grid with a "Random 5" picker, and the start button. On mount
  it restores the last drafted portfolio from localStorage and only draws a
  random 5 when nothing is saved; the draft is re-saved on every change, and
  the era defaults to the "Last year" preset so the page is ready to play
  immediately.
- `DatePicker.vue` — a reusable dark-themed calendar date picker (month/year
  navigation, min/max bounds, "Today" shortcut, click-outside to close) used
  for the From/To range. Emits `update:modelValue` with a `yyyy-mm-dd` string.