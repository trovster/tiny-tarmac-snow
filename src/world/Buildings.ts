import { CREAM, STEEL } from '../models'
import { COTTAGES, DIRS, GRIT, KERB_HEIGHT, POST } from './Village'
import type { Cottage } from './Village'
import { shade } from './Shapes'
import type { Grid } from './Shapes'

type Pick = <T>(list: readonly T[]) => T
/** clean: like solid, but no snow settles on it and it is lit up at night, for whatever has to be recognised. */
export interface Kit { ground: Grid; solid: Grid; clean: Grid; leaves: Grid; glass: Grid; rand: () => number; pick: Pick }
/** Lettering for Scenery.ts to paint: text, colour, width (m), x, z, turn and height. */
export type Label = [text: string, colour: string, width: number, x: number, z: number, ry: number, y: number]

const WINDOW = 0x5f8494
const Y = KERB_HEIGHT
const WALLS = [0xf2ead8, 0xf0c9b8, 0xbfd9dc, 0xf3dc9c, 0xd9e2c2, 0xe9b9a4, 0xdcd3e6], ROOFS = [0x6b7280, 0xb5614a, 0x5f6d7c, 0xa8583f, 0x79808a], DOORS = [0x2f6f9f, 0xc4452f, 0x2f7d5b, 0xe0a030, 0x6b4f8c]

/** One painted house with a pitched roof, its front to the south (or the north, turned round). */
function house(kit: Kit, x: number, z: number, w: number, d: number, ry: number, y = Y, colour?: number) {
  const { solid, glass, rand, pick } = kit, b = solid.put({ x, z }, ry, y), g = glass.put({ x, z }, ry, y), H = 3.4 + rand() * 1.2, roof = pick(ROOFS), wall = colour ?? pick(WALLS), door = pick(DOORS), rise = 1.7 + rand() * 0.5
  b.box(wall, w, H, d).gable(roof, wall, w + 0.1, rise, d + 0.8, { y: H }).box(shade(roof, 0.75), w + 0.1, 0.14, 0.24, { y: H + rise - 0.06 })
  for (let k = 1; k < 4; k++) for (const s of [-1, 1]) b.box(shade(roof, 0.86), w + 0.12, 0.05, 0.07, { y: H + rise * (1 - k / 4) - 0.02, z: s * (d + 0.8) / 2 * k / 4, rx: s * Math.atan2(rise, d / 2 + 0.4) })
  const c = (rand() < 0.5 ? -1 : 1) * (w / 2 - 0.5)
  b.box(0xa8604a, 0.7, 1.4, 0.8, { x: c, y: H + rise - 0.6 }).cylinder(0xd08a5c, 0.16, 0.4, { x: c - 0.15, y: H + rise + 0.8 }, 7).cylinder(0xd08a5c, 0.16, 0.4, { x: c + 0.18, y: H + rise + 0.8 }, 7)
  const f = d / 2, u = rand() < 0.5 ? -1 : 1
  b.box(door, 0.9, 2, 0.12, { x: u * w * 0.26, z: f + 0.02 }).box(CREAM, 1.2, 0.14, 0.4, { x: u * w * 0.26, y: 2.1, z: f + 0.1 })
  for (const [a, h] of [[-u * w * 0.2, 0.9], [-0.25 * w, H - 1.3], [0.25 * w, H - 1.3]]) { b.box(0xffffff, 1.3, 1.1, 0.1, { x: a, y: h, z: f }); g.box(WINDOW, 1.05, 0.85, 0.16, { x: a, y: h + 0.12, z: f }) }
  if (rand() < 0.4) g.box(0x8fb9c6, 0.8, 0.06, 0.9, { x: -c * 0.4, y: H + rise * 0.5, z: f * 0.52, rx: Math.atan2(rise, d / 2 + 0.4) })
}
/** Two rows of houses back to back, with gardens and washing in between. */
function terrace(kit: Kit, x0: number, x1: number, z0: number, z1: number) {
  const { solid, ground, rand } = kit, w = x1 - x0 - 2.4, n = Math.round(w / 5.2), a = w / n, mid = (z0 + z1) / 2
  ground.at((x0 + x1) / 2, mid).quad(0x7f9452, w, z1 - z0 - 12, 0, 0, Y + 0.03)
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) house(kit, x0 + 1.2 + a * (i + 0.5), s > 0 ? z1 - 4.4 : z0 + 4.4, a, 5.8, s > 0 ? 0 : Math.PI)
  for (let i = 1; i < n; i++) solid.at(x0 + 1.2 + a * i, mid).box(0xb59a78, 0.1, 1, z1 - z0 - 14)
  for (let i = 0; i < n; i++) { // washing, or a tree
    const x = x0 + 1.2 + a * (i + 0.5)
    if (rand() < 0.45) { pine(kit, x + rand() - 0.5, mid + rand() - 0.5, 0.9 + rand() * 0.3); continue }
    const b = solid.at(x, mid)
    b.box(STEEL, a * 0.7, 0.03, 0.03, { y: 1.9 }); for (const s of [-1, 1]) b.cylinder(STEEL, 0.05, 1.9, { x: s * a * 0.35 }, 5)
    for (let k = 0; k < 4; k++) b.box([0xffffff, 0xe98a7a, 0x4fb0c9, 0xf0d060][k], 0.5, 0.7, 0.05, { x: -a * 0.26 + k * a * 0.17, y: 1.2 })
  }
}
/** A long shed with a ribbed roof, doors along the south (front: -1 for the north) and its name on a board over them, `off` to one side. */
function shed(kit: Kit, labels: Label[], x: number, z: number, w: number, d: number, name: string, wall: number, roof: number, board = 0x2b3f63, size = Math.min(w - 2, name.length * 0.95), front = 1, off = 0) {
  const b = kit.solid.put({ x, z }, 0, Y), g = kit.glass.put({ x, z }, 0, Y), c = kit.clean.put({ x, z }, 0, Y), H = 3.6, rise = 2, f = d / 2
  b.box(wall, w, H, d).gable(roof, wall, w + 0.6, rise, d + 0.8, { y: H }).box(shade(roof, 0.78), w + 0.7, 0.16, 0.4, { y: H + rise - 0.06 })
  const pitch = Math.atan2(rise, f + 0.4), slope = Math.hypot(rise, f + 0.4)
  for (let u = -w / 2 + 0.4; u < w / 2; u += 0.95) for (const s of [-1, 1]) b.box(shade(roof, 1.1), 0.12, 0.05, slope, { x: u, y: H + rise / 2, z: s * (f + 0.4) / 2, rx: s * pitch })
  for (let u = -w / 2 + 3; u < w / 2 - 1; u += 5) g.box(0x9cc3cf, 1.3, 0.08, slope * 0.4, { x: u, y: H + rise * 0.56, z: (f + 0.4) * 0.46, rx: pitch })
  const n = Math.max(2, Math.floor(w / 5.5)), a = w / n
  for (let i = 0; i < n; i++) { const u = -w / 2 + a * (i + 0.5); b.box(shade(board, 1.25), a * 0.6, 2.7, 0.14, { x: u, z: front * (f + 0.02) }); for (let k = 0; k < 4; k++) b.box(shade(board, 0.95), a * 0.6, 0.06, 0.18, { x: u, y: 0.5 + k * 0.6, z: front * (f + 0.02) }) }
  c.box(board, size + 1.1, 0.2, 1.9, { x: off, y: H + 0.5, z: front * (f + 0.55), rx: front * 0.12 }).box(shade(board, 0.7), size + 1.1, 0.3, 0.14, { x: off, y: H + 0.16, z: front * (f + 1.46) })
  labels.push([name, '#fff6e4', size, x + off, z + front * (f + 0.55), 0, Y + H + 0.86])
}

/** A pine with snow on every layer. It is as wide as `size` metres. */
export function pine({ solid, leaves, rand }: Kit, x: number, z: number, size: number) {
  solid.at(x, z).cylinder(0x5b4636, 0.2, size * 0.9, {}, 6)
  const b = leaves.at(x, z), light = 0.85 + rand() * 0.3, turn = rand() * 6
  for (let i = 0; i < 3; i++) { const r = size * (1.15 - i * 0.3), y = size * (0.5 + i * 0.85); b.cone(shade(0xffffff, light * (0.8 + i * 0.12)), r, size * 1.35, { y, ry: turn + i }, 9); solid.at(x, z).cone(0xf4f8ff, r * 0.66, size * 0.92, { x: -size * 0.05, y: y + size * 0.47, z: -size * 0.05, ry: turn + i + 0.35 }, 7) }
}
/** Somewhere to deliver to: a cottage with its door on the right side, a garden and a hedge. */
function cottage(kit: Kit, c: Cottage) {
  const [dx, dz] = DIRS[c.side], ry = Math.atan2(dx, dz), b = kit.solid.put(c, ry), wide = 6.6
  kit.ground.at(c.x, c.z).quad(0x9b9188, dx ? 5 : 1.3, dx ? 1.3 : 5, dx * 3.4, dz * 3.4, Y + 0.01)
  house(kit, c.x - dx * 0.6, c.z - dz * 0.6, wide, 5.4, ry, 0, c.colour)
  for (const s of [-1, 1]) b.box(0x4f7448, 0.8, 0.9, 8.8, { x: s * 4.4 }).box(0x4f7448, 3.2, 0.9, 0.8, { x: s * 2.9, z: 4.4 })
  b.box(0x4f7448, 9, 0.9, 0.8, { z: -4.4 }).box(0xd8332a, 0.3, 0.42, 0.4, { x: 1.25, y: 0.9, z: 4.5 }).box(0x5b4636, 0.12, 0.9, 0.12, { x: 1.25, z: 4.5 }) // and a letterbox
}
/** Full of grit, with a chute that reaches out over the bay. */
function barn(kit: Kit, labels: Label[]) {
  const { x, z } = GRIT, b = kit.solid.put({ x, z }, 0, Y), c = kit.clean.put({ x, z }, 0, Y)
  shed(kit, labels, x, z + 0.6, 17.4, 13, 'GRIT', 0xb5614a, 0x4f545c, 0x26272d, 4.8, -1, -4)
  const u = GRIT.bay.x - x, end = GRIT.bay.z - z
  c.box(0xf0b43c, 1.1, 0.5, 9.4, { x: u, y: 4.5, z: end + 5.2, rx: -0.09 }).box(0x3b4048, 0.9, 0.06, 9.4, { x: u, y: 5.02, z: end + 5.2, rx: -0.09 }).taper(0xf0b43c, 1.3, 1, 1.3, 2, 2, { x: u, y: 3.7, z: end + 0.4 })
  for (const s of [-1, 1]) b.box(0x3b4048, 0.16, 4.5, 0.16, { x: u + s * 0.5, z: end + 5.2 })
  for (const [a, d, r] of [[-6.6, 8.6, 1.7], [-4.2, 8.8, 1.2]]) b.cone(0xa8703c, r, r * 1.1, { x: a, z: d }, 9)
}

/** Everything built, and the names to paint on it. */
export function buildings(kit: Kit): Label[] {
  const labels: Label[] = []
  terrace(kit, 15, 35, 135, 155)
  for (let i = 0; i < 3; i++) house(kit, 18.6 + i * 6.4, 170, 6.2, 5.6, 0)
  shed(kit, labels, POST.x, POST.z - 0.4, 17.4, 14, 'POST OFFICE', 0xf2ead8, 0x6b7280, 0xb0392e, 12.4, -1)
  const b = kit.clean.put({ x: POST.bay.x + 4, z: 135.6 }, 0, Y) // a pillar box
  b.cylinder(0x26272d, 0.42, 0.24, {}, 10).cylinder(0xd8332a, 0.36, 1.3, { y: 0.24 }, 10).cylinder(0xd8332a, 0.44, 0.16, { y: 1.5 }, 10).blob(0xd8332a, 0.34, { y: 1.62, sy: 0.4 }).box(0x26272d, 0.4, 0.07, 0.1, { y: 1.3, z: -0.35 })
  barn(kit, labels)
  for (const c of COTTAGES) cottage(kit, c)
  return labels
}
