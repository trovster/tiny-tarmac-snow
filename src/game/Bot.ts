import { centre, dirOf, DIRS, exits, GRIT, HILL, lane, route, TILE, tileAt } from '../world/Village'
import type { Point, Tile } from '../world/Village'
import type { Shift } from './Shift'
import { angle } from './Rope'
import { apart, clamp } from './Vehicle'
import type { DriveInput } from './Vehicle'

const OFFSET = 1.5 // metres left of the middle of the road: any less and oncoming traffic stops for it, any more and it clips corners
const STOP = 22 // metres from a bay where it starts to aim for the middle of it
const FOOT: Tile = [HILL.x / TILE, 13], TOP: Tile = [HILL.x / TILE, 6]
/** Short cuts that would miss the ends of the hill, and where the bus waits. */
const CUTS: Tile[] = [[11, 7], [13, 7], [11, 12], [13, 12], [12, 14], [11, 14]]

/** Drives a shift carefully. It proves every shift can be finished, sets the par times and drives behind the title screen. */
export class Bot {
  private line: Point[] = []
  private corners: Point[] = []
  private goal = ''
  private i = 0
  private slow = 0
  private back = 0
  private shift: Shift
  constructor(shift: Shift) { this.shift = shift }

  /** Out of the way of the bus while it climbs. */
  private target() { const t = this.shift.target; return t.kind === 'bus' ? { ...GRIT.bay, kind: 'grit' as const, lane: undefined } : t }
  private plan() {
    const { vehicle: v } = this.shift, target = this.target(), facing = dirOf(v.yaw), hill = target.kind === 'hill'
    // From the next tile if it is too late to turn in this one.
    let from = tileAt(v.position.x, v.position.z)
    const [x, z] = DIRS[facing]
    for (let d = 5 - v.speed * 0.9; d < 0 && exits(from).includes(facing); d += TILE) from = [from[0] + x, from[1] + z]
    const shut = this.shift.cars.filter(c => c.state === 'stuck').map(c => tileAt(c.x, c.z))
    if (hill) shut.push(...CUTS)
    const way = (a: Tile, b: Tile, d: number) => route(a, b, d, shut) ?? route(a, b, exits(a)[0] ?? 0) ?? []
    let states: [Tile, number][]
    if (hill) { // to one end of the hill, then all the way to the other
      const [a, b] = target.lane ? [TOP, FOOT] : [FOOT, TOP], first = way(from, a, facing)
      states = [...first.slice(0, -1), ...way(a, b, first.at(-1)?.[1] ?? facing)]
    } else states = way(from, tileAt(target.x, target.z), facing)
    this.line = lane(states, OFFSET); this.i = 0
    if (target.kind !== 'item' && !hill) this.line = [...this.line.filter(p => Math.hypot(p.x - target.x, p.z - target.z) > 6), target]
    this.corners = states.flatMap(([t, into], i) => (i < states.length - 1 ? states[i + 1][1] !== into : !exits(t).includes(into)) ? [centre(t)] : []) // or a wall
  }
  input(dt: number): DriveInput {
    const { vehicle: v, village, towing } = this.shift, target = this.target(), p = v.position
    const hill = target.kind === 'hill', goal = hill ? `hill${target.lane}` : `${target.kind}${target.x},${target.z}`, stop = target.kind !== 'item' && !hill
    const from = (q: Point) => Math.hypot(q.x - p.x, q.z - p.z)
    if (goal !== this.goal || !this.line.length || from(this.line[this.i]) > 9) { this.goal = goal; this.plan() }
    while (this.i < this.line.length - 1 && from(this.line[this.i + 1]) <= from(this.line[this.i])) this.i++
    if (this.i >= this.line.length - 1 && !stop) this.plan()
    let k = this.i
    const look = 4.5 + v.speed * 0.25
    while (k < this.line.length - 1 && from(this.line[k]) < look) k++
    const aim = this.line[k] ?? target, yaw = v.yaw, error = from(aim) < 1.5 ? 0 : angle(Math.atan2(aim.x - p.x, aim.z - p.z) - yaw) // positive to the left
    const near = Math.abs(p.x - HILL.x) < 4 && p.z > HILL.top - 8 && p.z < HILL.foot + 8
    this.shift.blade = hill && near
    let want = towing ? this.shift.car!.taut ? 7 : 2.5 : hill && near ? 9 : 12
    // The slipperiest ground from here to as far as it takes to stop.
    let grip = Math.min(1, village.surfaceAt(p.x, p.z).grip)
    for (let j = this.i; j < this.line.length && from(this.line[j]) < 4 + v.speed * 1.2; j++) grip = Math.min(grip, village.surfaceAt(this.line[j].x, this.line[j].z).grip)
    grip = Math.max(grip, 0.25)
    for (const c of this.corners) {
      const ahead = (c.x - p.x) * Math.sin(yaw) + (c.z - p.z) * Math.cos(yaw)
      if (ahead > -3 && from(c) < 40) want = Math.min(want, Math.sqrt((25 + 10 * Math.max(0, from(c) - 6)) * grip))
    }
    if (Math.abs(error) > 0.6) want = Math.min(want, 4.5)
    if (stop && target.kind !== 'out' && from(target) < STOP) want = Math.min(want, from(target) < 2.2 || this.shift.busy ? 0 : Math.sqrt(8 * grip * Math.max(0.3, from(target) - 1.5)))
    // Anything in the way within braking distance?
    let blocked = false
    for (let j = this.i, d = 0; j < this.line.length - 1 && d < 6 + v.speed * 1.4; j++) {
      const q = this.line[j]; d = from(q)
      if (d > 3 && village.movers.some(w => apart(q.x, q.z, q.x, q.z, w) < 1.7)) { want = Math.min(want, Math.sqrt(8 * grip * Math.max(0, d - 7))); blocked = d < 9; break }
    }
    // Stuck against something: back up for a moment with the wheels turned the other way.
    this.slow = v.speed < 0.4 && this.shift.running && !this.shift.busy && !towing && want > (blocked ? -1 : 0.5) ? this.slow + dt : 0
    if (this.slow > (blocked ? 5 : 1.5)) { this.back = 1.8; this.slow = 0 }
    if ((this.back -= dt) > 0) return { steer: Math.sign(error), throttle: 0, brake: 1, handbrake: 0 }
    if (stop && !towing && Math.abs(error) > 1.1 && from(target) < 7 && from(target) > 2.2) this.back = 1.2 // too close to turn in to it
    const speed = v.signedSpeed
    return { steer: clamp(-error * 2.2, -1, 1), throttle: speed < want ? 1 : 0, brake: speed > want + 1 || !want && speed > 0.3 ? 1 : 0, handbrake: want ? 0 : 1 }
  }
}
