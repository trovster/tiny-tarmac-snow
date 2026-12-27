import { HILL, LANE } from '../world/Village'
import type { Pose, Village } from '../world/Village'
import { clamp } from './Vehicle'
import type { Wall } from './Vehicle'

const WAIT = 143, SUMMIT = HILL.top - 5, STOP = 44 // z of where it waits, where it is safely up, and its stop in the square
const SLOPE = HILL.rise / (HILL.foot - HILL.top) * 9.81
export const BUS = { length: 8.6, width: 2.6, axle: 2.4 }

/** The bus at the bottom of the hill. It goes nowhere on ice, but any grit under its wheels gets it a bit further. */
export class Bus implements Pose {
  x = HILL.x - LANE
  z = WAIT
  yaw = Math.PI
  /** Speed up the hill (m/s), and how fast its wheels are turning, which isn't always the same. */
  v = 0
  wheels = 0
  lean = 0
  /** stuck: at the bottom, having the odd go at it. going: the hill has been gritted. up: at its stop, for good. */
  state: 'stuck' | 'going' | 'up' = 'stuck'
  readonly wall: Wall = { x0: 0, z0: 0, x1: 0, z1: 0, r: BUS.width / 2 }
  private rest = 2.5
  private trying = false
  private time = 0
  constructor() { this.place() }
  /** Already up, on the days when nobody has to grit the hill. */
  home() { this.z = STOP; this.state = 'up'; this.place() }
  private place() {
    const t = clamp((SUMMIT - this.z) / (SUMMIT - STOP), 0, 1), h = (BUS.length - BUS.width) / 2 // it pulls in to the square
    const x = HILL.x - LANE - 7.6 * t * t * (3 - 2 * t), turn = -Math.atan2(7.6 * 6 * t * (1 - t), SUMMIT - STOP)
    this.x = x; this.yaw = Math.PI - turn
    const s = Math.sin(this.yaw) * h, c = Math.cos(this.yaw) * h
    Object.assign(this.wall, { x0: x - s, z0: this.z - c, x1: x + s, z1: this.z + c })
  }
  /** Share of its wheels that are on something they can grip. */
  private traction(village: Village) {
    let n = 0
    for (const w of [-1, -0.7, 0.7, 1]) for (const s of [-0.5, 0.5]) { const { grit, depth, ice } = village.snow.look(this.x + s * 2.1, this.z + w * BUS.axle); if (grit > 0.4 || ice < 0.5 && depth < 0.3) n++ }
    return n / 8
  }
  /** ready: the hill is gritted. clear: nobody has started on it yet, so it can have a go. free: metres to whatever is in front of it. */
  step(dt: number, village: Village, ready: boolean, clear: boolean, free: number): 'spin' | 'going' | 'missed' | 'up' | undefined {
    this.time += dt
    if (this.state === 'up') { this.wheels = this.v = 0; return }
    if (this.state === 'stuck' && ready) { this.state = 'going'; this.trying = false; return 'going' }
    let happened: 'spin' | 'missed' | 'up' | undefined
    if (this.state === 'stuck') { // a run at it, some wheelspin, and back down again
      if (!this.trying && this.z >= WAIT - 0.1 && (this.rest -= dt) < 0 && clear && free > 26) { this.trying = true; this.rest = 5 }
      if (this.trying && (this.z < HILL.foot - 1.5 && this.v < 0.4 || free < 12)) { this.trying = false; happened = 'spin' }
    }
    const climbing = this.z < HILL.foot + BUS.axle && this.z > HILL.top - BUS.axle, go = this.state === 'going' || this.trying
    const want = go ? Math.min(this.trying ? 3 : 6.5, Math.sqrt(8 * Math.max(0, free - 2)), this.state === 'going' ? Math.sqrt(3 * Math.max(0.01, this.z - STOP)) : 9) : this.z < WAIT - 0.1 ? -2.4 : 0
    const hold = climbing ? 0.35 + 2.9 * this.traction(village) : 3.2, slide = climbing ? SLOPE : 0
    const was = this.v
    this.v += clamp((want - this.v) / dt + slide, -hold, hold) * dt - slide * dt
    this.wheels = go && want > 0.5 ? Math.max(this.v, want + (climbing && this.v < want - 0.6 ? 5 : 0)) : this.v
    this.z -= this.v * dt
    if (this.z > WAIT) { this.z = WAIT; this.v = 0 }
    this.lean = this.wheels > this.v + 2 ? Math.sin(this.time * 17) * 0.03 : this.lean * (1 - 4 * dt)
    this.place()
    if (this.state !== 'going') return happened
    if (climbing && was > -0.3 && this.v <= -0.3) return 'missed' // sliding back
    if (this.z < STOP + 0.4) { this.state = 'up'; return }
    return this.z < SUMMIT && this.z + this.v * dt >= SUMMIT ? 'up' : undefined
  }
}
