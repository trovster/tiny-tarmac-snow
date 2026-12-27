/**
 * One character per 10 m tile, north up: `.` road, `,` open field, `i` frozen pond, `t` woods, `#` building or garden, `x` outside.
 * Rows 7 to 12 are the hill: everything north of it is HILL.rise metres higher.
 */
export const MAP = [
  'xxxxxxxxxxxxxxxxxxxxxxxxxx',
  'x........................x',
  'x.#,,,,#,,,,.,,,#,,,,,#,.x',
  'x.,,,tt,,,,,.,,,,tt,,,,,.x',
  'x.,,,,,,,#,....,#,,,,,,,.x',
  'x.#,,,,,,,,....,,,,,,,,#.x',
  'x........................x',
  'x.tt,,,,tt,,.,,tt,,,,,tt.x',
  'x.t,,,,,,t,,.,,t,,,,,,,t.x',
  'x.t,,,,,,,,,.,,,,,,,,,,t.x',
  'x.t,,,,,,t,,.,,t,,,,,,,t.x',
  'x.tt,,,,tt,,.,,tt,,,,,tt.x',
  'x.ttt,,,ttt,.,ttt,,,,ttt.x',
  'x........................x',
  'x.##.##.,#,,.##.,#,,#,,,.x',
  'x.##.##.,,,,.##.,,,iii,,.x',
  'x...............,,iiiii,.x',
  'x.##,,#,,##,.,#,,,,iiii,.x',
  'x........................x',
  'xxxxxxxxxxxxxxxxxxxxxxxxxx',
]
export const TILE = 10
export const KERB = 3.5 // half the width of a carriageway (m); beyond it is pavement, on sides with a building or the edge of the map
export const LANE = 1.75 // middle of the left-hand lane, from the centre line (m)
export const KERB_HEIGHT = 0.1
export const COLS = MAP[0].length, ROWS = MAP.length
export type Tile = readonly [col: number, row: number]
export interface Point { x: number; z: number }
export interface Pose extends Point { yaw: number }
/** East, south, west, north: turning right adds one. */
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const

/** The hill, and the road up the middle of it that has to be gritted. */
export const HILL = { x: 120, top: 65, foot: 125, rise: 7 }
const SLOPE = -HILL.rise / (HILL.foot - HILL.top)
/** How high the land is, and how steeply it rises towards +z: never up, as the hill faces south. */
export const land = (z: number) => HILL.rise * Math.min(1, Math.max(0, (HILL.foot - z) / (HILL.foot - HILL.top)))
export const slopeAt = (z: number) => z > HILL.top && z < HILL.foot ? SLOPE : 0

export const at = (col: number, row: number) => MAP[row]?.[col] ?? 'x'
/** Somewhere to drive. */
export const open = (col: number, row: number) => !'#xt'.includes(at(col, row))
/** Has a pavement along it. */
export const solid = (col: number, row: number) => '#x'.includes(at(col, row))
export const centre = ([col, row]: Tile): Point => ({ x: col * TILE, z: row * TILE })
export const tileAt = (x: number, z: number): Tile => [Math.round(x / TILE), Math.round(z / TILE)]
export const headingOf = (d: number) => Math.atan2(DIRS[d][0], DIRS[d][1])
/** Nearest compass direction to a heading (atan2(x, z)). */
export const dirOf = (yaw: number) => DIRS.reduce((best, [x, z], d) =>
  x * Math.sin(yaw) + z * Math.cos(yaw) > DIRS[best][0] * Math.sin(yaw) + DIRS[best][1] * Math.cos(yaw) ? d : best, 0)
export const tiles: Tile[] = MAP.flatMap((row, r) => [...row].flatMap((_, c) => open(c, r) ? [[c, r] as Tile] : []))
