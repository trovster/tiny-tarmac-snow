import { dirOf, lane, LANE, route, tileAt, at } from '../world/Village'
import type { Point, Pose, Stuck, Tile, Village } from '../world/Village'
import { clamp } from './Vehicle'
import type { Vehicle, Wall } from './Vehicle'

export const HITCH = 4.1 // the tow hook is this far behind the middle of the truck (m)
export const TAIL = 2 // and the car's this far behind the middle of the car
const ROPE = 4.6, REACH = ROPE + TAIL
export const RING = 3.4 // radius of the ring to stop in (m)
const DRIFT = 5.5 // how far it has to be dragged before it is out of the drift (m)
export const SNAP = 5 // the rope breaks if it goes tight faster than this (m/s)
/** How hard it is to drag (N): in the drift, over snow, and on the road. */
const HEAVY = 5000, SNOWY = 1900, EASY = 900
const CORNERS: Tile[] = [[1, 1], [24, 1], [24, 18], [1, 18]]
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const hitchOf = (v: Vehicle): Point => ({ x: v.position.x - Math.sin(v.yaw) * HITCH, z: v.position.z - Math.cos(v.yaw) * HITCH })

/** A car that has gone nose first into a drift. `yaw` is the way its tail points. */
export class Car implements Pose {
  x: number
  z: number
  yaw: number
  /** leaving: out, and on its way home. gone: out of sight. */
  state: 'stuck' | 'roped' | 'leaving' | 'gone' = 'stuck'
  taut = false
  moved = 0
  v = 0
  readonly who: Stuck
  /** Where to stop the truck to put a rope on it. */
  ring: Point
  readonly wall: Wall = { x0: 0, z0: 0, x1: 0, z1: 0, r: 1.05 }
  private way: Point[] = []
  private wait = 0
  constructor(who: Stuck) { this.who = who; this.ring = who.ring; ({ x: this.x, z: this.z, yaw: this.yaw } = who); this.place() }
  private place() { const s = Math.sin(this.yaw) * 0.95, c = Math.cos(this.yaw) * 0.95; Object.assign(this.wall, { x0: this.x - s, z0: this.z - c, x1: this.x + s, z1: this.z + c }) }
  /** True if the back of the truck is towards it, or at least its side. */
  faces(v: Vehicle) {
    const dx = v.position.x - this.x, dz = v.position.z - this.z, f = v.forward
    return (f.x * dx + f.z * dz) / (Math.hypot(dx, dz) || 1) > -0.65
  }
  /** One step on the rope. A slack one does nothing; a tight one holds the truck back until it pulls hard enough. */
  tow(v: Vehicle, dt: number, village: Village): 'snap' | 'free' | undefined {
    const h = hitchOf(v), dx = h.x - this.x, dz = h.z - this.z, d = Math.hypot(dx, dz) || 1, x = dx / d, z = dz / d
    if (d <= REACH) { this.taut = d > REACH - 0.05 && this.taut; return }
    const away = v.velocity.x * x + v.velocity.z * z
    if (!this.taut && away > SNAP) return 'snap'
    this.taut = true
    const road = at(...tileAt(this.x, this.z)) === '.', hold = Math.min(Math.max(0, away), (this.moved < DRIFT ? HEAVY : road ? EASY : SNOWY) / v.load.mass * dt)
    v.velocity.x -= x * hold; v.velocity.z -= z * hold
    const move = d - REACH
    this.x += x * move; this.z += z * move; this.moved += move
    this.yaw += angle(Math.atan2(x, z) - this.yaw) * Math.min(1, move * 0.45)
    this.tracks(village); this.place()
    return this.moved > DRIFT + 2.5 && road ? 'free' : undefined
  }
  private tracks(village: Village) { for (const s of [-0.8, 0.8]) village.snow.press(s < 0 ? this.way : this.wall, this.x + Math.cos(this.yaw) * s, this.z - Math.sin(this.yaw) * s) }
  /** Drives home, the way it is pointing. */
  leave() {
    const t = tileAt(this.x, this.z), facing = dirOf(this.yaw + Math.PI), home = CORNERS.reduce((a, b) => Math.hypot(b[0] - t[0], b[1] - t[1]) > Math.hypot(a[0] - t[0], a[1] - t[1]) ? b : a)
    this.state = 'leaving'; this.wait = 1.4; this.way = lane(route(t, home, facing) ?? [], LANE).slice(3)
  }
  step(dt: number, truck: Vehicle, others: Wall[], village: Village) {
    if (this.state !== 'leaving') return
    const { x, z } = truck.position, near = Math.hypot(x - this.x, z - this.z)
    while (this.way.length && Math.hypot(this.way[0].x - this.x, this.way[0].z - this.z) < 2.6) this.way.shift()
    const [aim] = this.way
    if (!aim || near > 48) { this.state = 'gone'; return }
    if ((this.wait -= dt) > 0) return
    const heading = this.yaw + Math.PI, turn = angle(Math.atan2(aim.x - this.x, aim.z - this.z) - heading)
    const blocked = [4, 6].some(d => { const px = this.x + Math.sin(heading) * d, pz = this.z + Math.cos(heading) * d; return Math.hypot(px - x, pz - z) < 4.4 || others.some(w => Math.hypot(px - (w.x0 + w.x1) / 2, pz - (w.z0 + w.z1) / 2) < 4) })
    this.v += clamp((blocked ? 0 : Math.abs(turn) > 0.5 ? 2.5 : 6) - this.v, -9 * dt, 3 * dt)
    this.yaw += clamp(turn, -2.2 * dt, 2.2 * dt) * Math.min(1, this.v)
    this.x -= Math.sin(this.yaw) * this.v * dt; this.z -= Math.cos(this.yaw) * this.v * dt
    this.tracks(village); this.place()
  }
}
