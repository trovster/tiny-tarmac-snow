import { apart } from '../game/Vehicle'
import type { Ground, Post, Surface, Wall } from '../game/Vehicle'
import { at, centre, COLS, DIRS, KERB, KERB_HEIGHT, land, open, ROWS, slopeAt, solid, TILE, tileAt, tiles } from './Map'
import type { Point, Pose, Tile } from './Map'
import { Snow } from './Snow'

export * from './Map'

// Where things are.
export const START: Pose = { x: 200, z: 130, yaw: -Math.PI / 2 }
export const BAY = 4.6 // radius of a painted bay (m)
/** The grit barn and the post office, both on the bottom road: the bay outside, and the door. */
export const GRIT = { x: 135, z: 145, bay: { x: 140, z: 130 }, door: { x: 140, z: 136.2 } }
export const POST = { x: 55, z: 145, bay: { x: 60, z: 130 }, door: { x: 60, z: 136.2 } }
/** side: the side its door is on, as in DIRS. */
export interface Cottage extends Point { name: string; colour: number; side: number; bay: Point; door: Point }
const cottage = (name: string, colour: number, c: number, r: number, side: number): Cottage => { const [x, z] = DIRS[side]; return { name, colour, side, x: c * TILE, z: r * TILE, bay: { x: (c + x) * TILE, z: (r + z) * TILE }, door: { x: c * TILE + x * 3.4, z: r * TILE + z * 3.4 } } }
/** Everyone who is waiting for a parcel. Some doors are on a road, and some are out across the snow. */
export const COTTAGES: Cottage[] = [
  cottage('Holly Cottage', 0xf2ead8, 2, 2, 2), cottage('Mitten Cottage', 0xf0c9b8, 7, 2, 1), cottage('Chilblain Lodge', 0xbfd9dc, 16, 2, 1), cottage('Icicle House', 0xf3dc9c, 22, 2, 1),
  cottage('Frostbite End', 0xd9e2c2, 2, 5, 2), cottage('Shivering Heights', 0xf0c9b8, 9, 4, 1), cottage('Toggle Cottage', 0xf3dc9c, 16, 4, 1), cottage('Woolly Hat House', 0xf2ead8, 23, 5, 0),
  cottage('The Old Igloo', 0xe9eef2, 9, 14, 1), cottage('Snug End', 0xd9e2c2, 17, 14, 1), cottage('Pond View', 0xbfd9dc, 20, 14, 3), cottage('Hot Water Bottle Hall', 0xf3dc9c, 6, 17, 1), cottage('Thermal Vest Villa', 0xf0c9b8, 14, 17, 1),
]
/** A car that has run off the road, nose first. yaw: the way its tail points, which is the way it has to come out. ring: where to stop. out: where to head once it is on the rope. */
export interface Stuck extends Pose { name: string; colour: number; ring: Point; out: Point }
const stuck = (name: string, colour: number, ring: Point, yaw: number, out: Point): Stuck => ({ name, colour, yaw, ring, out, x: ring.x - Math.sin(yaw) * 8.5, z: ring.z - Math.cos(yaw) * 8.5 })
export const STUCK: Stuck[] = [
  stuck('the vicar', 0x8456b8, { x: 190, z: 130 }, 0, { x: 220, z: 130 }), stuck('the baker', 0x2f9e6e, { x: 50, z: 60 }, Math.PI, { x: 80, z: 60 }),
  stuck('the doctor', 0x3a78c9, { x: 240, z: 40 }, Math.PI / 2, { x: 240, z: 20 }), stuck('the choir', 0xee8a2c, { x: 80, z: 180 }, 0, { x: 110, z: 180 }),
]
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const seeded = (n: number) => () => (n = n * 16807 % 2147483647) / 2147483647
/** Trees out in the fields, in the corners of tiles so that there is always a way between them. */
export const TREES: (Point & { size: number })[] = (() => {
  const rand = seeded(77), list: (Point & { size: number })[] = []
  for (const [c, r] of tiles) {
    if (at(c, r) !== ',' || rand() < 0.45) continue
    const p = { x: c * TILE + (rand() < 0.5 ? -4.1 : 4.1), z: r * TILE + (rand() < 0.5 ? -4.1 : 4.1), size: 1 + rand() * 0.7 }
    const hard = DIRS.some(([x, z]) => at(...tileAt(p.x + x * 2, p.z + z * 2)) !== ',')
    if (!hard && ![...STUCK, ...STUCK.map(s => s.ring), ...COTTAGES.map(h => h.bay)].some(b => far(b, p) < 5.5) && !list.some(o => far(o, p) < 6)) list.push(p)
  }
  return list
})()
const bar = (x0: number, z0: number, x1: number, z1: number, r: number): Wall => ({ x0, z0, x1, z1, r })

/** Runs of closed tiles along each side of a free row (or column), each as one long wall. */
function edges(free: (c: number, r: number) => boolean): Wall[] {
  const walls: Wall[] = [], h = TILE / 2
  for (const [across, length, width] of [[false, COLS, ROWS], [true, ROWS, COLS]] as const) {
    const test = (i: number, j: number) => across ? free(j, i) : free(i, j)
    for (let j = 0; j < width; j++) for (const s of [-1, 1]) {
      let start = -1
      for (let i = 0; i <= length; i++) {
        const edge = i < length && test(i, j) && !test(i, j + s)
        if (edge && start < 0) start = i
        if (!edge && start >= 0) {
          const a = start * TILE - h, b = i * TILE - h, k = j * TILE + s * h
          walls.push(across ? bar(k, a, k, b, 0.05) : bar(a, k, b, k, 0.05))
          start = -1
        }
      }
    }
  }
  return walls
}
/** The village Christmas tree, in the square at the top of the hill. */
export const TREE = { x: 135, z: 45, r: 1.8 }
const BAYS = [GRIT.bay, POST.bay, ...COTTAGES.map(h => h.bay), ...STUCK.map(s => s.ring)]
/** Every solid thing that never moves. */
export const WALLS: Wall[] = [...edges(open), ...TREES.map(t => bar(t.x, t.z, t.x, t.z, 0.45)), bar(TREE.x, TREE.z, TREE.x, TREE.z, TREE.r)]
/** Room between a line and the nearest of some walls (m). */
export const room = (a: Point, b: Point, walls: Wall[] = WALLS) => walls.reduce((d, w) => Math.min(d, apart(a.x, a.z, b.x, b.z, w)), Infinity)

/** Room either side of the way from the middle of each tile to the middle of the next, in each direction. Negative if it is shut. */
const gaps = new Map(tiles.map(t => [t[1] * COLS + t[0], DIRS.map(([x, z]) => { const n: Tile = [t[0] + x, t[1] + z]; return open(...n) ? room(centre(t), centre(n)) : -1 })]))
const NARROW = 2.1 // the truck needs this much each side
/** Ways out of a tile for the truck. */
export const exits = (t: Tile) => (gaps.get(t[1] * COLS + t[0]) ?? []).flatMap((g, d) => g > NARROW ? [d] : [])
/** Tiles with room to stop, turn and be found in: where the truck is put back and dropped things land. */
export const roomy = tiles.filter(t => at(...t) === '.' && room(centre(t), centre(t)) > 3.4 && exits(t).length > 1)

/** Best way from one tile to another without turning round. `dir` is the way the driver is facing. Keeps to the roads if it can, and out of the tiles in `shut`. */
export function route(from: Tile, to: Tile, dir: number, shut: Tile[] = []): [Tile, number][] | undefined {
  interface State { tile: Tile; dir: number; cost: number; last?: State }
  const key = (t: Tile, d: number) => (t[1] * COLS + t[0]) * 4 + d, best = new Map<number, number>([[key(from, dir), 0]]), edge: State[] = [{ tile: from, dir, cost: 0 }]
  while (edge.length) {
    let k = 0
    for (let i = 1; i < edge.length; i++) if (edge[i].cost < edge[k].cost) k = i
    const [s] = edge.splice(k, 1), { tile: t, dir: d } = s
    if (s.cost > best.get(key(t, d))!) continue
    if (t[0] === to[0] && t[1] === to[1]) {
      const path: [Tile, number][] = []
      for (let q: State | undefined = s; q; q = q.last) path.unshift([q.tile, q.dir])
      return path
    }
    const gap = gaps.get(t[1] * COLS + t[0])
    for (const n of exits(t)) {
      if (n === (d + 2) % 4) continue
      const next: Tile = [t[0] + DIRS[n][0], t[1] + DIRS[n][1]], g = gap![n], ground = at(...next)
      if (shut.some(q => q[0] === next[0] && q[1] === next[1])) continue
      const cost = s.cost + (ground === ',' ? 2.4 : ground === 'i' ? 5 : 1) + (n === d ? 0 : 0.4) + (g < 3.6 ? 1.5 : 0)
      if (cost < (best.get(key(next, n)) ?? Infinity)) { best.set(key(next, n), cost); edge.push({ tile: next, dir: n, cost, last: s }) }
    }
  }
}

/** A smooth line through a list of [tile, direction entered], `off` metres left of the middle of the road. */
export function lane(path: [Tile, number][], off: number, loop = false): Point[] {
  const points: Point[] = [], last = path.length - 1
  path.forEach(([tile, into], i) => {
    const out = i < last ? path[i + 1][1] : loop ? path[0][1] : into, c = centre(tile)
    const [ix, iz] = DIRS[into], [ox, oz] = DIRS[out], h = TILE / 2
    // Left of a direction (x, z) is (z, -x).
    const a = { x: c.x - ix * h + iz * off, z: c.z - iz * h - ix * off }, b = { x: c.x + ox * h + oz * off, z: c.z + oz * h - ox * off }
    const m = into === out ? { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 } : { x: c.x + (iz + oz) * off, z: c.z - (ix + ox) * off }
    for (let k = 0; k < 6; k++) {
      const t = k / 6, u = 1 - t
      points.push({ x: u * u * a.x + 2 * u * t * m.x + t * t * b.x, z: u * u * a.z + 2 * u * t * m.z + t * t * b.z })
    }
    if (i === last && !loop) points.push(b)
  })
  return points
}

/** True on the flat, false on the pavement beside a road. */
export function flatAt(x: number, z: number) {
  const [c, r] = tileAt(x, z)
  if (at(c, r) !== '.') return !solid(c, r)
  const dx = x - c * TILE, dz = z - r * TILE, ex = Math.abs(dx) > KERB ? Math.sign(dx) : 0, ez = Math.abs(dz) > KERB ? Math.sign(dz) : 0
  if (ex && ez) return !solid(c + ex, r) && !solid(c, r + ez) && !solid(c + ex, r + ez)
  return !solid(c + ex, r + ez)
}

export type Bill = 'cone' | 'snowman' | 'fence' | 'lamp'
/** Something that gives way when it is hit. `facing`: the way a lamp's arm or a snowman's nose points. */
export interface Thing extends Post { kind: Bill; facing: number }
const RADIUS = { cone: 0.3, snowman: 0.7, fence: 0.5, lamp: 0.12 }
const thing = (kind: Bill, x: number, z: number, facing = 0): Thing => ({ kind, x, z, facing, r: RADIUS[kind], dx: 0, dz: 0, down: false, wobble: 0, soft: kind !== 'lamp' })
/** Beside every other stretch of road that has a building or the edge of the map along it, half a metre behind the kerb. */
const lamps = () => tiles.filter(([c, r]) => at(c, r) === '.').flatMap(([c, r], i) => {
  const sides = DIRS.map((_, d) => d).filter(d => solid(c + DIRS[d][0], r + DIRS[d][1]))
  if (i % 2 || !sides.length || sides.length > 2 || sides.length === 2 && (sides[0] + sides[1]) % 2) return []
  const d = sides[(i / 2) % sides.length], [x, z] = DIRS[d]
  return BAYS.some(b => far(b, { x: c * TILE, z: r * TILE }) < 8) ? [] : [thing('lamp', c * TILE + x * (KERB + 0.5), r * TILE + z * (KERB + 0.5), Math.atan2(-x, -z))]
})
/** Up the hill, and round the square. */
const MORE: [number, number, number][] = [[115.6, 118, Math.PI / 2], [124.4, 103, -Math.PI / 2], [115.6, 88, Math.PI / 2], [124.4, 73, -Math.PI / 2], [105.6, 53, Math.PI / 2], [144.6, 47, -Math.PI / 2]]
const SNOWMEN: [number, number][] = [[34, 34], [62, 46], [108, 27], [136, 26], [186, 45], [207, 28], [88, 98], [152, 97], [206, 92], [58, 92], [108, 172], [165, 163], [226, 143], [168, 172.5]]
const CONES: [number, number][] = [[133.6, 126.2], [146.4, 126.2], [53.6, 126.2], [66.4, 126.2], [115.2, 126.2]]
/** Along the south side of the pond, and across the top fields. */
const FENCES = [...Array.from({ length: 12 }, (_, i): [number, number] => [177.6 + i * 3.4, 174.6]), ...Array.from({ length: 9 }, (_, i): [number, number] => [166 + i * 3.4, 14.4])]

/** The village as the truck feels it. `movers` holds whatever is solid and moves. */
export class Village implements Ground {
  readonly things: Thing[] = [...lamps(), ...MORE.map(([x, z, a]) => thing('lamp', x, z, a)), ...SNOWMEN.map(([x, z], i) => thing('snowman', x, z, i * 1.7)), ...CONES.map(([x, z]) => thing('cone', x, z)), ...FENCES.map(([x, z]) => thing('fence', x, z))]
  readonly snow: Snow
  movers: Wall[] = []
  /** fall: how fast it is snowing, in full covers a minute. */
  constructor(fall = 0) { this.snow = new Snow(fall) }
  surfaceAt(x: number, z: number): Surface { return this.snow.surface(x, z, at(...tileAt(x, z))) }
  heightAt(x: number, z: number) { return land(z) + (flatAt(x, z) ? 0 : KERB_HEIGHT) }
  slopeAt(_: number, z: number) { return slopeAt(z) }
  postsNear(x: number, z: number) { return this.things.filter(p => !p.down && Math.abs(p.x - x) < 7 && Math.abs(p.z - z) < 7) }
  wallsNear(x: number, z: number, reach = 5) {
    const near = (w: Wall) => x > Math.min(w.x0, w.x1) - w.r - reach && x < Math.max(w.x0, w.x1) + w.r + reach && z > Math.min(w.z0, w.z1) - w.r - reach && z < Math.max(w.z0, w.z1) + w.r + reach
    return [...WALLS, ...this.movers].filter(near)
  }
  /** Middle of the closest roomy tile that is at least `min` metres away and passes the test. */
  clearNear(x: number, z: number, min = 0, ok: (p: Point) => boolean = () => true): Point {
    let best: Point = START, distance = Infinity
    for (const t of roomy) {
      const p = centre(t), d = Math.hypot(p.x - x, p.z - z)
      if (d >= min && d < distance && ok(p)) { best = p; distance = d }
    }
    return best
  }
}
