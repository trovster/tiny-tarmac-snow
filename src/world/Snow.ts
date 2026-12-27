import { at, COLS, HILL, ROWS, TILE, tiles } from './Map'
import type { Point } from './Map'
import type { Surface } from '../game/Vehicle'

export const CELL = 0.4 // metres
export const WIDE = Math.round(COLS * TILE / CELL), DEEP = Math.round(ROWS * TILE / CELL)
const EDGE = TILE / 2 // the map starts half a tile before the middle of its first one
const ENDS = 4 // metres at each end of the hill that don't count, as that is where trucks are still turning
const ROAD = 3.1 // half the width of road that has to be gritted (m)
const FALLS = 240 // steps for a snowfall to work its way across the whole map: two seconds
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/**
 * The snow, as a grid that the truck, the traffic and the weather all write to, and Scenery.ts draws straight from.
 * Four bytes a cell: depth (127 is a full cover, more is a drift), how hard it is packed, grit, and ice underneath.
 */
export class Snow {
  readonly data = new Uint8Array(WIDE * DEEP * 4)
  /** Rows changed since they were last drawn. */
  readonly dirty = new Set(Array(DEEP).keys())
  /** Every cell of the hill road, by lane: up it on the left, then down. */
  readonly hill: [number[], number[]] = [[], []]
  private last = new Map<object, number>()
  private slice = 0
  private readonly fall: number
  private n = 9176
  private rand() { return (this.n = this.n * 16807 % 2147483647) / 2147483647 }

  constructor(fall = 0) {
    this.fall = fall
    const depth: Record<string, number> = { '.': 118, ',': 205, i: 26, t: 170, '#': 150, x: 170 }, d = this.data
    for (let r = 0; r < DEEP; r++) for (let c = 0; c < WIDE; c++) {
      const i = (r * WIDE + c) * 4, { x, z } = middle(c, r), tile = at(Math.round(x / TILE), Math.round(z / TILE))
      const drift = Math.sin(x * 0.21 + Math.sin(z * 0.17) * 2) * Math.sin(z * 0.26 + Math.sin(x * 0.13) * 2)
      d[i] = Math.min(255, depth[tile] * (1 + drift * (tile === 'i' ? 0.9 : 0.16)))
      d[i + 3] = tile === 'i' ? 255 : 0
      if (Math.abs(x - HILL.x) < 4.8 && z > HILL.top - 3 && z < HILL.foot + 2 && tile === '.') {
        d[i + 3] = 255
        if (Math.abs(x - HILL.x) < ROAD && z > HILL.top + ENDS && z < HILL.foot - ENDS) this.hill[x < HILL.x ? 0 : 1].push(i)
      }
    }
    // Black ice: long patches on the roads, under the snow until somebody clears it.
    const roads = tiles.filter(([c, r]) => at(c, r) === '.' && Math.abs(c * TILE - HILL.x) > 25)
    for (let k = 0; k < 17; k++) {
      const [c, r] = roads[Math.floor((k + 0.5) / 17 * roads.length)], a = 2.4 + this.rand() * 1.2, b = 2 + this.rand() * 1.2, x0 = c * TILE + (this.rand() - 0.5) * 3, z0 = r * TILE + (this.rand() - 0.5) * 3
      this.each({ x: x0, z: z0 }, 4.6, (i, x, z) => { if (((x - x0) / a) ** 2 + ((z - z0) / b) ** 2 < 1 + 0.25 * Math.sin(x * 2 + z)) d[i + 3] = 255 })
    }
  }
  private index(x: number, z: number) {
    const c = Math.floor((x + EDGE) / CELL), r = Math.floor((z + EDGE) / CELL)
    return c < 0 || r < 0 || c >= WIDE || r >= DEEP ? 0 : (r * WIDE + c) * 4
  }
  private touch(i: number) { this.dirty.add(Math.floor(i / 4 / WIDE)) }
  /** Every cell within `radius` of a point. */
  private each(p: Point, radius: number, f: (i: number, x: number, z: number) => void) {
    for (let r = Math.floor((p.z + EDGE - radius) / CELL); r <= (p.z + EDGE + radius) / CELL; r++) for (let c = Math.floor((p.x + EDGE - radius) / CELL); c <= (p.x + EDGE + radius) / CELL; c++) {
      if (c < 0 || r < 0 || c >= WIDE || r >= DEEP) continue
      const m = middle(c, r)
      if (Math.hypot(m.x - p.x, m.z - p.z) <= radius) { const i = (r * WIDE + c) * 4; f(i, m.x, m.z); this.touch(i) }
    }
  }
  /** All from 0 to 1, but for depth, which goes up to 2 in a drift. */
  look(x: number, z: number) { const i = this.index(x, z), d = this.data; return { depth: d[i] / 127, pack: d[i + 1] / 255, grit: d[i + 2] / 255, ice: d[i + 3] / 255 } }

  /** Deep snow is slow, packed snow is quick, bare road is quicker, and ice is only quick. Grit cures everything but deep snow. */
  surface(x: number, z: number, tile: string): Surface {
    const { depth, pack, grit, ice } = this.look(x, z), field = tile === ',', cover = Math.min(1, depth * 2.2), base = field ? 0.78 : 0.97
    const bare = lerp(base, 0.17, ice), snowy = lerp(0.6 + 0.14 * pack, 0.42, ice), grip = lerp(bare, snowy, cover)
    return { grip: lerp(grip, base, grit * (1 - Math.min(1, depth * 0.8))), drag: (field ? 2.6 : 1) + depth * (1.2 + 14 * (1 - pack) ** 1.4) }
  }
  /** A wheel rolls over it. Counts once for each cell, however slowly it goes. */
  press(wheel: object, x: number, z: number) {
    const i = this.index(x, z)
    if (this.last.get(wheel) === i) return
    this.last.set(wheel, i)
    this.each({ x, z }, 0.42, k => { const d = this.data; if (d[k] < 6) return; d[k + 1] += (255 - d[k + 1]) * 0.24; d[k] = Math.max(Math.min(d[k], 46), d[k] * 0.94) })
  }
  /** Pushes it off to the left. Returns how much was in the way: 1 is a full cover all along the blade. */
  plough(x: number, z: number, yaw: number) {
    const s = Math.sin(yaw), c = Math.cos(yaw), d = this.data
    let sum = 0
    for (let u = -1.9; u <= 1.91; u += 0.19) {
      const i = this.index(x + c * u, z - s * u), keep = 0
      sum += d[i]; d[i] = keep; d[i + 1] = 0; this.touch(i)
    }
    const mean = sum / 21 / 127
    if (mean > 0.02) for (const u of [2.15, 2.5, 2.85]) { const i = this.index(x + c * u, z - s * u); d[i] = Math.min(250, d[i] + mean * 34); d[i + 1] *= 0.8; this.touch(i) }
    return mean
  }
  /** Scatters grit across the lane behind. It melts all but the drifts. */
  grit(x: number, z: number, yaw: number) {
    const s = Math.sin(yaw), c = Math.cos(yaw), d = this.data
    for (let u = -2.3; u <= 2.31; u += 0.19) for (const v of [0, -0.3]) {
      const i = this.index(x + c * u + s * v, z - s * u + c * v)
      d[i + 2] = Math.max(d[i + 2], 215 + this.rand() * 40); d[i] = d[i] < 132 ? d[i] * 0.4 : d[i]; this.touch(i)
    }
  }
  /** A heap, where a car has gone in. */
  heap(p: Point, radius: number) { this.each(p, radius, i => { this.data[i] = Math.max(this.data[i], 235); this.data[i + 1] = 0 }) }
  gritted(i: number) { return this.data[i + 2] > 110 && this.data[i] < 64 }
  /** How much of the hill road is gritted, 0 to 1: one lane, or all of it. */
  cover(lane?: 0 | 1) { const list = lane === undefined ? [...this.hill[0], ...this.hill[1]] : this.hill[lane]; return list.filter(i => this.gritted(i)).length / list.length }
  /** The first ten metres of a lane that still need grit, in the order they are driven. */
  missed(lane: 0 | 1): number | undefined {
    const n = (HILL.foot - HILL.top) / TILE, left = Array(n).fill(0), all = Array(n).fill(0)
    for (const i of this.hill[lane]) { const k = Math.floor((middle(0, Math.floor(i / 4 / WIDE)).z - HILL.top) / TILE); all[k]++; if (!this.gritted(i)) left[k]++ }
    const order = left.map((_, k) => lane ? k : n - 1 - k).find(k => left[k] > all[k] * 0.2)
    return order === undefined ? undefined : HILL.top + (order + 0.5) * TILE
  }
  /** Snowfall, a strip at a time. Grit holds it off. */
  step(dt: number) {
    if (!this.fall) return
    const d = this.data, k = this.slice = (this.slice + 1) % FALLS, from = Math.floor(DEEP * k / FALLS), to = Math.floor(DEEP * (k + 1) / FALLS), full = this.fall / 60 * dt * FALLS * 127
    for (let i = from * WIDE * 4; i < to * WIDE * 4; i += 4) {
      const more = full * (d[i + 2] > 110 ? 0.12 : 1)
      if (d[i] < 110) { const n = Math.floor(more + this.rand()); d[i] += n; if (n && d[i + 1]) d[i + 1] -= Math.min(d[i + 1], n * 2) }
    }
    for (let r = from; r < to; r++) this.dirty.add(r)
  }
}
const middle = (c: number, r: number): Point => ({ x: (c + 0.5) * CELL - EDGE, z: (r + 0.5) * CELL - EDGE })
