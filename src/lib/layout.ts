/** A box in points: centre and half size */
export interface Box { x: number, y: number, hw: number, hh: number }

/**
 * Where iOS puts the date and the big clock on the lock screen, in points, for a screen `w` × `h`.
 * Approximate, but shared by the preview overlay and the effects that work round the clock.
 */
export function clockLayout(w: number, h: number) {
  const k = w / 393
  const dateY = h * 0.09
  const dateSize = 19 * k
  /** Middle of the digits; their cap height is about 0.72 of the font size */
  const timeY = h * 0.158
  const timeSize = 106 * k
  const top = dateY - dateSize * 0.7
  const bottom = timeY + timeSize * 0.36
  return {
    dateY, dateSize, timeY, timeSize,
    box: { x: w / 2, y: (top + bottom) / 2, hw: w * 0.36, hh: (bottom - top) / 2 + 8 * k } satisfies Box,
  }
}

/** Clean leaves room for the clock only; widgets also for the widget row and the two lock screen buttons */
export type Arrangement = 'clean' | 'widgets'
export const ARRANGEMENTS: { id: Arrangement, name: string, hint: string }[] = [
  { id: 'clean', name: 'Clean', hint: 'Just the clock' },
  { id: 'widgets', name: 'With widgets', hint: 'Room for widgets and the corner buttons' },
]

/** The widget row under the clock and the two buttons in the bottom corners, in points */
export function lockLayout(w: number, h: number) {
  const k = w / 393
  const button = 25 * k
  return {
    widgets: { x: w / 2, y: h * 0.3, hw: w * 0.45, hh: h * 0.05 } satisfies Box,
    buttons: [0.18, 0.82].map(x => ({ x: w * x, y: h - 73 * k, hw: button, hh: button } satisfies Box)),
  }
}

/** Areas an effect keeps calm, so what iOS draws over them stays readable */
export function calmAreas(w: number, h: number, arrangement: Arrangement): Box[] {
  const { box } = clockLayout(w, h)
  if (arrangement === 'clean') return [box]
  const { widgets, buttons } = lockLayout(w, h)
  return [box, widgets, ...buttons]
}
