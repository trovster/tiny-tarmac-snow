import { BAY, COTTAGES, exits, GRIT, headingOf, HILL, land, LANE, POST, START, STUCK, tileAt, Village } from '../world/Village'
import type { Bill, Cottage, Point, Thing } from '../world/Village'
import { seeded } from '../world/Shapes'
import { Bus } from './Bus'
import { angle, Car, RING } from './Rope'
import { Traffic } from './Traffic'
import { apart, CAPACITY, TUNING, Vehicle } from './Vehicle'
import type { DriveInput, Wall } from './Vehicle'

export type JobKind = 'grit' | 'parcels' | 'pull'
export type ShiftId = 'hill' | 'round' | 'stuck' | 'night' | 'christmas'
export interface ShiftDef { id: ShiftId; name: string; jobs: JobKind[]; stops: number; traffic: number; seed: number; par: number; fall: number }
/** par: the bot's time (s), checked by tests/sim.test.mjs. Beat it for the second star. stops: cottages in a parcel round. fall: how hard it is snowing, in full covers a minute. */
export const SHIFTS: ShiftDef[] = [
  { id: 'hill', name: 'Gritty Start', jobs: ['grit'], stops: 0, traffic: 1, seed: 1, par: 75, fall: 0 },
  { id: 'round', name: 'Cold Call', jobs: ['parcels'], stops: 5, traffic: 2, seed: 4, par: 130, fall: 0 },
  { id: 'stuck', name: 'Stuck Fast', jobs: ['pull', 'parcels', 'pull'], stops: 3, traffic: 3, seed: 2, par: 200, fall: 0 },
  { id: 'night', name: 'White Night', jobs: ['grit', 'pull', 'parcels'], stops: 4, traffic: 3, seed: 5, par: 240, fall: 0.35 },
  { id: 'christmas', name: 'Christmas', jobs: ['parcels', 'grit', 'pull', 'parcels'], stops: 4, traffic: 4, seed: 9, par: 380, fall: 0.15 },
]
export const KNOCK_SPEED = 4 // a hit harder than this (m/s) loses what you are carrying
const GRACE = 1 // seconds before anything else can be lost
export const LAND = 0.9 // seconds a dropped parcel spends in the air
const HOPPER = 210 // metres that a full load of grit covers
const BLADE = 4.15 // how far in front of the middle of the truck the plough is (m)
export const starsFor = (def: ShiftDef, time: number, lost: number) => [true, time <= def.par, lost === 0]

/** What you pay for hitting, how much (£), and why. */
export const BILLS: Record<Bill, { cost: number; why: string }> = {
  cone: { cost: 5, why: 'That was a cone' },
  snowman: { cost: 20, why: 'He had a carrot and everything' },
  fence: { cost: 30, why: 'That was a garden fence' },
  lamp: { cost: 250, why: 'Bill from the parish council' },
}

/** A parcel. look: which size and label (0 to 4). */
export interface Item { look: number }
/** A parcel lying about. from: where it was thrown from. */
export interface Loose extends Point { id: number; age: number; item: Item; from: Point }
export type TargetKind = 'item' | 'grit' | 'hill' | 'bus' | 'post' | 'cottage' | 'car' | 'out'
export interface ShiftEvent {
  type: 'job' | 'gritted' | 'pickup' | 'load' | 'loaded' | 'drop' | 'knock' | 'bill' | 'bump' | 'honk' | 'nose' | 'hitch' | 'snap' | 'free' | 'spin' | 'going' | 'missed' | 'up' | 'ice' | 'held' | 'done'
  at: Point; power?: number; loose?: Loose; item?: Item; bill?: Bill; car?: Car; cottage?: Cottage
}
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

/** One shift: the whole game without any drawing. */
export class Shift {
  readonly def: ShiftDef
  readonly village: Village
  readonly vehicle = new Vehicle()
  readonly traffic: Traffic
  readonly bus = new Bus()
  /** Only the ones for this shift. */
  readonly cars: Car[]
  events: ShiftEvent[] = []
  time = 0
  running = false
  done = false
  /** Index of the job being done. */
  job = 0
  /** Standing in a bay while parcels are loaded or unloaded: the truck can't be driven. */
  busy = false
  /** The plough is down, and grit is being spread if there is any. */
  blade = false
  /** How much snow is in front of the plough, 0 to 1 or so, for drawing and sound. */
  shoving = 0
  /** How full of grit the truck is, 0 to 1. */
  hopper = 0
  /** On the truck, from the bottom up. The last is the first to come off, or to be lost. */
  stack: Item[] = []
  dropped: Loose[] = []
  /** The car for this job, and the cottages for this round. */
  car?: Car
  round: Cottage[] = []
  delivered = 0
  /** Parcels thrown off, and ropes snapped. */
  lost = 0
  /** How many of each thing you have hit and have to pay for. */
  readonly hits: Record<Bill, number> = { cone: 0, snowman: 0, fence: 0, lamp: 0 }
  /** The next bit of the hill that needs grit, or undefined once it is all done. */
  private gap?: { lane: 0 | 1; z: number }
  /** Standing under the chute. */
  filling = false
  private parcels = 0 // still at the post office
  private pulled = 0
  private grace = 0
  private wait = 0
  private toppled = 0
  private told = false
  private skated = 0
  private strain = 0
  private ids = 0
  private ticks = 0
  private body: Wall = { x0: 0, z0: 0, x1: 0, z1: 0, r: TUNING.halfWidth }

  constructor(def: ShiftDef) {
    this.def = def
    this.village = new Village(def.fall)
    this.cars = def.jobs.filter(j => j === 'pull').map((_, i) => new Car(STUCK[(def.seed + i) % STUCK.length]))
    for (const c of this.cars) this.village.snow.heap(c, 3.4)
    this.traffic = new Traffic(def.traffic)
    this.vehicle.reset(START.x, START.z, START.yaw, land(START.z))
    if (!def.jobs.includes('grit')) this.bus.home() // it got up yesterday
    this.look(); this.begin()
  }
  get kind(): JobKind { return this.def.jobs[Math.min(this.job, this.def.jobs.length - 1)] }
  get onboard() { return this.stack.length }
  get towing() { return this.car?.state === 'roped' }
  /** Everything you have to pay (£). */
  get owed() { return (Object.keys(BILLS) as Bill[]).reduce((sum, b) => sum + this.hits[b] * BILLS[b].cost, 0) }
  /** How much of the hill is done, 0 to 1. It is only 1 when the bus agrees. */
  get gritted() { return this.gap ? Math.min(0.99, this.village.snow.cover()) : 1 }
  get stop(): Cottage | undefined { return this.round[this.delivered] }
  /** Where the arrow points: something dropped first, then whatever the job needs next. */
  get target(): Point & { kind: TargetKind; lane?: 0 | 1 } {
    const [p] = this.dropped
    if (p) return { x: p.x, z: p.z, kind: 'item' }
    if (this.kind === 'grit') {
      if (!this.gap) return { x: this.bus.x, z: this.bus.z, kind: 'bus' }
      return this.hopper > 0.01 && !this.filling ? { x: HILL.x + (this.gap.lane ? LANE : -LANE), z: this.gap.z, kind: 'hill', lane: this.gap.lane } : { ...GRIT.bay, kind: 'grit' }
    }
    if (this.kind === 'parcels') return this.parcels ? { ...POST.bay, kind: 'post' } : { ...(this.stop ?? POST).bay, kind: 'cottage' }
    return this.towing ? { ...this.car!.who.out, kind: 'out' } : { ...this.car!.ring, kind: 'car' }
  }
  private emit(type: ShiftEvent['type'], more: Partial<ShiftEvent> = {}) { this.events.push({ type, at: { x: this.vehicle.position.x, z: this.vehicle.position.z }, ...more }) }
  private carry() { this.vehicle.setBoxes(this.stack.length) }

  /** Sets up the current job. */
  private begin() {
    this.car = undefined; this.told = false; this.wait = 0
    if (this.kind === 'parcels') {
      // Pick the cottages, then visit whichever is nearest next.
      const rand = seeded(this.def.seed * 7919 + this.job * 104729 + 1), left = COTTAGES.map(c => ({ c, k: (rand(), rand()) })).sort((a, b) => a.k - b.k).slice(0, this.def.stops).map(o => o.c)
      this.round = []; this.delivered = 0; this.parcels = left.length
      for (let from: Point = POST.bay; left.length;) { left.sort((a, b) => far(from, a.bay) - far(from, b.bay)); const next = left.shift()!; this.round.push(next); from = next.bay }
    } else if (this.kind === 'pull') this.car = this.cars[this.pulled]
  }
  private finish() {
    this.job++
    this.done = this.job === this.def.jobs.length
    if (!this.done) this.begin()
    this.emit(this.done ? 'done' : 'job')
  }
  /** Standing within `r` of a place. */
  private at(p: Point, r: number, slow = 1.3) { return far(this.vehicle.position, p) < r && this.vehicle.speed < slow }
  private look() {
    const { snow } = this.village, up = snow.missed(0), down = snow.missed(1)
    this.gap = up !== undefined ? { lane: 0, z: up } : down !== undefined ? { lane: 1, z: down } : undefined
  }

  step(dt: number, input: DriveInput) {
    const v = this.vehicle, { village, traffic, bus } = this, { snow } = village
    if (this.busy || this.done) input = { steer: 0, throttle: 0, brake: 0, handbrake: 1 }
    else if (input.throttle || input.brake) this.running = true
    if (this.running && !this.done) this.time += dt
    const cars = this.cars.filter(c => c.state !== 'gone')
    village.movers = [...traffic.movers.map(m => m.wall), bus.wall, ...cars.flatMap(c => c === this.car && c.state === 'roped' ? [] : [c.wall])]
    v.step(dt, input, village)
    this.clear(dt)
    const s = Math.sin(v.yaw) * 2.5, c = Math.cos(v.yaw) * 2.5, { x, z } = v.position
    Object.assign(this.body, { x0: x - s, z0: z - c, x1: x + s, z1: z + c })
    traffic.step(dt, v, [bus.wall, ...cars.map(c => c.wall)])
    for (const m of traffic.movers) if (m.v > 0.2) for (const f of [-1, 1]) for (const w of [-1, 1]) {
      const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw), across = w * (m.size.width / 2 - 0.25)
      snow.press(m.path.points[(f + 1) * 2 + (w + 1) / 2], // any object will do to tell one wheel from another
         m.x + sin * f * m.size.axle + cos * across, m.z + cos * f * m.size.axle - sin * across)
    }
    for (const m of traffic.honks) this.emit('honk', { at: { x: m.x, z: m.z } })
    snow.step(dt)
    this.climb(dt)
    for (const c of cars) c.step(dt, v, village.movers.filter(w => w !== c.wall), village)
    this.toppled = v.up.y < 0.4 ? this.toppled + dt : 0
    if (this.toppled > 1.5 || !Number.isFinite(v.position.x)) this.recover()
    this.grace -= dt; this.skated -= dt
    for (const b of this.dropped) b.age += dt
    if (this.done) return

    const { wall, bump, post } = v.events, felled = v.events.felled as Thing[]
    for (const p of felled) { this.hits[p.kind]++; this.emit('bill', { bill: p.kind, at: { x: p.x, z: p.z } }) }
    if (wall > 1) {
      this.emit('bump', { power: wall })
      for (const m of traffic.movers) if (far(m, v.position) < 8) m.leanSpeed += wall * 0.12
    } else if (post > 1 && !felled.length) this.emit('bump', { power: post })
    else if (bump > 0.8) this.emit('bump', { power: bump * 0.5 })
    if (wall > KNOCK_SPEED || felled.some(p => p.kind === 'lamp')) this.knock()
    if (v.skid > 0.4 && this.skated < 0 && v.speed > 4 && v.wheels.filter(w => w.surface.grip < 0.3).length > 1) { this.skated = 9; this.emit('ice') }

    this.collect()
    // Anybody can fill up with grit, whatever they are meant to be doing.
    this.filling = this.hopper < 1 && this.at(GRIT.bay, BAY)
    if (this.filling) { this.hopper = Math.min(1, this.hopper + dt / 2.2); if (this.hopper === 1) { this.filling = false; this.emit('gritted') } }
    if (this.kind === 'parcels') this.trade(dt)
    else if (this.kind === 'pull') this.pull(dt)
  }

  /** What the truck does to the snow: its tyres pack it, the plough shoves it aside, and the grit goes down in front of the back wheels, so it can climb on what it spreads. */
  private clear(dt: number) {
    const v = this.vehicle, { snow } = this.village, { x, z } = v.position, yaw = v.yaw, s = Math.sin(yaw), c = Math.cos(yaw), speed = v.signedSpeed
    if (Math.abs(speed) > 0.2) for (const w of v.wheels) if (w.grounded) snow.press(w, w.point.x, w.point.z)
    if (!this.blade || speed < 0.4 || v.up.y < 0.7) { this.shoving *= 1 - 6 * dt; return }
    const depth = snow.plough(x + s * BLADE, z + c * BLADE, yaw)
    this.shoving += (depth - this.shoving) * Math.min(1, dt * 8)
    v.velocity.multiplyScalar(1 - Math.min(0.5, (1.1 / Math.max(2, speed) + 0.3 * this.shoving) * dt))
    if (this.hopper > 0 && speed > 0.8) { snow.grit(x - s * 0.8, z - c * 0.8, yaw); this.hopper = Math.max(0, this.hopper - speed * dt / HOPPER) }
  }
  /** The hill, and the bus that wants to go up it. */
  private climb(dt: number) {
    const { bus, vehicle: v } = this, grit = this.kind === 'grit' && !this.done
    if (this.ticks++ % 15 === 0 && this.gap) this.look()
    // How far ahead of the bus the truck is, if it is in the way.
    let free = 99
    for (const w of [this.body, ...this.traffic.movers.map(m => m.wall)]) for (let d = 0; d < 28; d += 1.5) if (bus.z - 4.3 - d > 60 && apart(bus.x, bus.z - 4.3 - d, bus.x, bus.z - 4.3 - d, w) < 1.5) { free = Math.min(free, d); break }
    const e = bus.step(dt, this.village, !this.gap && grit, v.position.z > HILL.foot - 4 && this.village.snow.cover(0) < 0.02, free)
    if (!e) return
    this.emit(e, { at: { x: bus.x, z: bus.z } })
    if (e === 'up') this.finish()
  }
  /** The truck is filled at the post office; each cottage gets the parcel on top. */
  private trade(dt: number) {
    if (this.parcels) {
      if (!this.busy && this.at(POST.bay, BAY)) { this.busy = true; this.wait = 0.5 }
      if (!this.busy || (this.wait -= dt) > 0) return
      this.wait = 0.45
      const item: Item = { look: (this.parcels-- + this.def.seed) % CAPACITY }
      this.stack.push(item); this.carry(); this.emit('load', { item })
      if (!this.parcels) { this.busy = false; this.emit('loaded') }
      return
    }
    const stop = this.stop
    if (!stop || !this.onboard) return
    if (!this.busy && this.at(stop.bay, BAY)) { this.busy = true; this.wait = 0.45 }
    if (!this.busy || (this.wait -= dt) > 0) return
    const item = this.stack.pop()!
    this.busy = false; this.carry(); this.delivered++
    this.emit('drop', { item, cottage: stop })
    if (this.delivered === this.round.length) this.finish()
  }
  /** A rope on the back of the car, and a long, steady pull. */
  private pull(dt: number) {
    const car = this.car!, v = this.vehicle
    if (car.state === 'stuck') {
      const here = this.at(car.ring, RING), faces = car.faces(v)
      if (here && !faces) { if (!this.told) this.emit('nose'); this.told = true } else if (far(v.position, car.ring) > RING * 2) this.told = false
      this.wait = here && faces ? this.wait + dt : 0
      if (this.wait > 0.35) { this.wait = 0; car.state = 'roped'; car.taut = false; this.emit('hitch', { car }) }
      return
    }
    const e = car.tow(v, dt, this.village)
    this.strain = car.taut && v.speed < 0.25 && this.running ? this.strain + dt : 0
    if (this.strain > 4) { this.strain = -6; this.emit('held') }
    if (e === 'snap') { car.state = 'stuck'; this.lost++; this.wait = -1; this.emit('snap', { car }); car.ring = this.ring(car) }
    if (e === 'free') { car.leave(); this.pulled++; this.emit('free', { car }); this.finish() }
  }
  /** Where to stop for a car that has been dragged part of the way: at the end of the rope, on clear ground. */
  private ring(car: Car): Point { return car.moved < 1 ? car.who.ring : { x: car.x + Math.sin(car.yaw) * 8.5, z: car.z + Math.cos(car.yaw) * 8.5 } }
  private collect() {
    const v = this.vehicle, f = v.forward
    for (const b of [...this.dropped]) {
      if (b.age < LAND || this.onboard === CAPACITY || this.busy) continue
      const dx = b.x - v.position.x, dz = b.z - v.position.z
      if (Math.abs(dx * f.x + dz * f.z) > TUNING.halfLength + 0.9 || Math.abs(dx * f.z - dz * f.x) > TUNING.halfWidth + 0.9) continue
      this.dropped.splice(this.dropped.indexOf(b), 1)
      this.stack.push(b.item); this.carry(); this.emit('pickup', { loose: b, item: b.item })
    }
  }
  /** Throws the top parcel on to a clear spot near by, away from the truck and from anything else lying about. */
  private knock() {
    if (this.grace > 0 || !this.onboard || this.busy) return
    const { x, z } = this.vehicle.position
    const spot = this.village.clearNear(x, z, 7, p => !this.dropped.some(b => far(b, p) < 3) && this.space(p))
    const loose: Loose = { ...spot, id: ++this.ids, age: 0, from: { x, z }, item: this.stack.pop()! }
    this.dropped.push(loose); this.carry()
    this.grace = GRACE; this.lost++
    this.emit('knock', { loose, item: loose.item })
  }
  /** Nowhere near the bus or a car. */
  private space(p: Point) { return [this.bus.wall, ...this.cars.filter(c => c.state !== 'gone').map(c => c.wall)].every(w => apart(p.x, p.z, p.x, p.z, w) > 4.2) }
  /** Puts the truck back in the middle of the nearest clear spot, facing a way it can go. The rope comes off. */
  recover(yaw = this.vehicle.yaw || 0) {
    const v = this.vehicle, x = Number.isFinite(v.position.x) ? v.position.x : START.x, z = Number.isFinite(v.position.z) ? v.position.z : START.z
    let ways: number[] = []
    const turn = (a: number) => Math.abs(angle(a - yaw)), p = this.village.clearNear(x, z, 0, q => {
      const list = exits(tileAt(q.x, q.z)).map(headingOf)
      if (list.length) ways = list
      return list.length > 0 && this.space(q) && !this.dropped.some(d => far(d, q) < 6)
    })
    if (this.towing) { this.car!.state = 'stuck'; this.car!.ring = this.ring(this.car!); this.wait = 0 }
    v.reset(p.x, p.z, ways.reduce((a, b) => turn(b) < turn(a) ? b : a, ways[0] ?? START.yaw), land(p.z))
    this.toppled = 0
  }
}
