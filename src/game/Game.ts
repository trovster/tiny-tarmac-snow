import { Group, Mesh, MeshBasicMaterial, Scene, Vector3, WebGLRenderer } from 'three'
import { boxSize, itemMesh, solid, TrafficModel, Truck, vehicleMood, wrapParcels } from '../models'
import { BAY, COTTAGES, DIRS, GRIT, KERB_HEIGHT, land, POST, slopeAt } from '../world/Village'
import { dispose, Scenery } from '../world/Scenery'
import { Batch, snow } from '../world/Shapes'
import { billed, UI, unlocked } from '../ui/UI'
import { Bot } from './Bot'
import { Overhead } from './Camera'
import { headlights, Puffs, SkidMarks } from './Effects'
import { Input } from './Input'
import { Light } from './Mood'
import { hitchOf, RING, TAIL } from './Rope'
import { SHIFTS, Shift, starsFor } from './Shift'
import type { Item, Loose, ShiftEvent } from './Shift'
import { Sound } from './Sound'
import { loadMuted, saveMuted, saveBest } from './Storage'
import { CAPACITY } from './Vehicle'

const STEP = 1 / 120, WHITE = 0xfff6e4, YELLOW = 0xffbe3d, INK = 0x24262c
const FLAKE = 0xeef4ff, SAND = 0xb98046, ORANGE = 0xff8a2e

interface Flight { mesh: Mesh; from: Vector3; to: () => Vector3; age: number; length: number; height: number; spin: number; size: [number, number]; done: () => void }

/** A dashed yellow ring on the ground, with a dark edge so it shows on concrete and snow. */
function ring(radius: number) {
  const g = new Batch(), n = Math.round(radius * 3) * 2, r = (a: number, d: number): [number, number] => [Math.cos(a) * d, Math.sin(a) * d]
  for (const [colour, grow, y] of [[INK, 0.1, 0], [YELLOW, 0, 0.012]]) for (let i = 0; i < n; i += 2) {
    const e = grow / radius, a = i / n * Math.PI * 2 - e, b = (i + 1.3) / n * Math.PI * 2 + e
    g.poly(colour, [r(a, radius - 0.42 - grow), r(b, radius - 0.42 - grow), r(b, radius + grow), r(a, radius + grow)], { y })
  }
  return new Mesh(g.geometry(), new MeshBasicMaterial({ vertexColors: true }))
}

/** The arrow round the truck, the marker over the target, and whatever is lying about. All drawn, never felt. */
class Pointers {
  readonly root = new Group()
  private arrow = new Group()
  private marker = new Group()
  private rings = { item: ring(2.4), car: ring(RING), bay: ring(BAY) }
  private way: Mesh
  private tint = new MeshBasicMaterial({ color: WHITE, depthTest: false, transparent: true })
  private items = new Map<number, Mesh>()
  constructor() {
    const arrow = (grow: number): [number, number][] => [[0, 1.5 + grow * 1.5], [1.25 + grow * 1.3, -0.35 - grow * 0.4], [0.5 + grow, -0.35 - grow * 0.4], [0.5 + grow, -1.2 - grow], [-0.5 - grow, -1.2 - grow], [-0.5 - grow, -0.35 - grow * 0.4], [-1.25 - grow * 1.3, -0.35 - grow * 0.4]]
    const dark = new MeshBasicMaterial({ color: INK, depthTest: false, transparent: true })
    const outline = new Mesh(new Batch().poly(INK, arrow(0.24)).geometry(), dark), face = new Mesh(new Batch().poly(WHITE, arrow(0)).geometry(), this.tint)
    outline.renderOrder = 20; face.renderOrder = 21
    this.arrow.add(outline, face)
    const cone = new Mesh(new Batch().cone(WHITE, 1, 1.5, { y: 1.5, rx: Math.PI }, 4).geometry(), this.tint), shell = new Mesh(new Batch().cone(INK, 1.32, 1.95, { y: 1.72, rx: Math.PI }, 4).geometry(), dark)
    shell.renderOrder = 18; cone.renderOrder = 19
    this.marker.add(shell, cone)
    // Which way to point the truck to rope up: away from the car. On the hill it shows the way to drive.
    const v = new Batch()
    for (const [colour, grow, y] of [[INK, 0.12, 0], [YELLOW, 0, 0.012]]) for (const z of [-1, 0.6]) v.poly(colour, [[0, z + 1.3 + grow * 1.6], [1.5 + grow, z - grow], [1.5 + grow, z - 0.7 - grow], [0, z + 0.55 - grow * 1.6], [-1.5 - grow, z - 0.7 - grow], [-1.5 - grow, z - grow]], { y })
    this.way = new Mesh(v.geometry(), new MeshBasicMaterial({ vertexColors: true }))
    this.root.add(this.arrow, this.marker, this.way, ...Object.values(this.rings))
  }
  update(run: Shift, truck: Vector3, time: number, visible: boolean) {
    const t = run.target, y = land(t.z), pick = t.kind === 'item' || t.kind === 'car', bay = t.kind === 'item' || t.kind === 'car' ? t.kind : t.kind === 'hill' || t.kind === 'bus' ? '' : 'bay'
    const distance = Math.hypot(t.x - truck.x, t.z - truck.z) || 1, dx = (t.x - truck.x) / distance, dz = (t.z - truck.z) / distance, near = distance < 11 || run.done || t.kind === 'bus'
    this.arrow.visible = visible && !near; this.marker.visible = visible && !run.done && !run.busy && t.kind !== 'bus'
    this.tint.color.set(pick ? WHITE : YELLOW)
    this.arrow.position.set(truck.x + dx * 6.4, truck.y + 3.5, truck.z + dz * 6.4)
    this.arrow.rotation.y = Math.atan2(dx, dz); this.arrow.scale.setScalar(1.05 + Math.sin(time * 6) * 0.06)
    this.marker.position.set(t.x, y + (pick ? 2.6 : 4.4) + Math.abs(Math.sin(time * 4)) * 0.9, t.z); this.marker.rotation.y = time * 2
    for (const [name, m] of Object.entries(this.rings)) {
      m.visible = visible && !run.done && name === bay // over the pavement, as a bay is wider than the road
      m.position.set(t.x, y + KERB_HEIGHT + 0.04, t.z); m.rotation.y = -time * (name === 'bay' ? 0.4 : 1); m.scale.setScalar(1 + Math.sin(time * 5) * 0.03)
    }
    this.way.visible = visible && !run.done && (t.kind === 'car' || t.kind === 'hill')
    this.way.position.set(t.x, y + 0.12, t.z); this.way.rotation.set(t.kind === 'hill' ? Math.atan(-slopeAt(t.z) * (t.lane ? 1 : -1)) : 0, t.kind === 'hill' ? t.lane ? 0 : Math.PI : run.car?.yaw ?? 0, 0, 'YXZ'); this.way.scale.setScalar(1 + Math.sin(time * 5) * 0.06)
    const live: Loose[] = run.dropped
    for (const [id, m] of this.items) if (!live.some(b => b.id === id)) { m.removeFromParent(); this.items.delete(id) }
    for (const b of live) {
      let m = this.items.get(b.id)
      if (!m) { this.items.set(b.id, m = itemMesh(b.item, LYING)); this.root.add(m) }
      m.visible = b.age > 0.9
      m.position.set(b.x, land(b.z) + 0.02, b.z); m.rotation.y = b.id * 1.3
    }
    return near || !visible ? null : { x: this.arrow.position.x + dx * 2.6, y: this.arrow.position.y, z: this.arrow.position.z + dz * 2.6, metres: Math.max(10, Math.round(distance / 10) * 10) }
  }
  clear() { for (const m of this.items.values()) m.removeFromParent(); this.items.clear() }
}
const LYING = 2.1 // how big a parcel on the ground is drawn (m)

type Mode = 'title' | 'playing' | 'paused' | 'results'

export class Game {
  readonly renderer: WebGLRenderer
  readonly input = new Input()
  readonly ui: UI
  run!: Shift
  mode: Mode = 'title'
  private scene = new Scene()
  private view = new Overhead()
  private light: Light
  private scenery?: Scenery
  private truck = new Truck()
  private beams = headlights()
  private pointers = new Pointers()
  private skids = new SkidMarks()
  private puffs = new Puffs()
  private flights: Flight[] = []
  private dock = new Group()
  private bus = new TrafficModel({ kind: 'bus', colour: 0x2f7d5b })
  private cars: TrafficModel[] = []
  /** Two halves, so that it can sag in the middle. */
  private rope = [0, 1].map(() => solid(new Batch().box(ORANGE, 0.14, 0.14, 1, { z: 0.5 })))
  private traffic: TrafficModel[] = []
  private smokes = 0
  private sound?: Sound
  private muted = loadMuted()
  private bot?: Bot
  private index = 0
  private shown = 0
  private accumulator = 0
  private last = 0
  private time = 0
  private ending = 0
  private iced = false
  private ratio = Math.min(devicePixelRatio, 2)
  private slow = 0
  private controller = new AbortController()
  private canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement, parent: HTMLElement) {
    this.canvas = canvas
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.light = new Light(this.scene, this.renderer)
    this.scene.add(this.truck.root, this.pointers.root, this.beams, this.skids.mesh, this.puffs.mesh, this.dock, this.bus.root, ...this.rope)
    this.ui = new UI(parent, this.input, {
      start: i => this.start(i), resume: () => this.pause(), restart: () => this.start(this.index), menu: () => this.title(), pause: () => this.pause(), mute: () => this.mute(), preview: i => this.mood(i),
    })
    this.ui.muted(this.muted)
    const { signal } = this.controller
    const sizer = new ResizeObserver(() => this.resize())
    sizer.observe(canvas); signal.addEventListener('abort', () => sizer.disconnect())
    addEventListener('blur', () => { if (this.mode === 'playing') this.pause() }, { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'playing') this.pause() }, { signal })
    // Tapping the road sounds the horn.
    canvas.addEventListener('pointerdown', e => { if (this.mode === 'playing') this.input.press('horn', 'tap' + e.pointerId) }, { signal })
    for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) canvas.addEventListener(type, e => this.input.release('horn', 'tap' + e.pointerId), { signal })
    // Sound needs a tap or key press first, which ?shift= skips.
    const wake = () => { if (this.mode === 'playing') this.wake() }
    addEventListener('pointerdown', wake, { signal }); addEventListener('keydown', wake, { signal })
    snow.value = 1 // on every roof, tree and lamp
    this.title()
    this.resize()
    this.renderer.setAnimationLoop(() => this.frame())
  }
  private resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false)
    this.view.resize(w, h); this.view.update(this.run.vehicle, this.run.vehicle.position, 0, this.aside, true)
    this.draw()
  }
  private get aside() { return this.mode === 'title' ? innerWidth > innerHeight ? 0.2 : 0.0001 : 0 }
  private wake() {
    try { this.sound ??= new Sound(this.muted); this.sound.setActive(true) } catch { /* sound is optional */ }
  }
  /** The truck's headlamps. They come on by themselves after dark, and L switches them. */
  private lights(on: boolean) { this.beams.visible = on; this.truck.lights(on) }
  private mood(i: number) {
    const { id } = SHIFTS[i], m = this.light.set(id)
    this.scenery?.mood(m.leaves, m.glow, m.falling); vehicleMood(m.glow)
    this.lights(m.glow > 0); this.beams.material.opacity = m.glow ? m.glow ** 2 : 0.6
    wrapParcels(id === 'christmas')
  }
  private load(run: Shift) {
    this.run = run
    if (this.scenery) { this.scenery.root.removeFromParent(); dispose(this.scenery.root) }
    this.scenery = new Scenery(run.village, run.def.id === 'christmas')
    for (const m of [...this.traffic, ...this.cars]) m.root.removeFromParent()
    this.cars = run.cars.map(c => new TrafficModel({ kind: 'car', colour: c.who.colour }))
    this.traffic = run.traffic.movers.map(m => new TrafficModel(m))
    this.scene.add(this.scenery.root, ...[...this.traffic, ...this.cars].map(m => m.root))
    this.flights.forEach(f => f.mesh.removeFromParent()); this.flights = []
    this.dock.clear(); this.pointers.clear(); this.skids.clear()
    this.shown = run.onboard; this.accumulator = 0; this.ending = 0; this.last = performance.now()
    this.input.clear()
  }
  title() { this.mode = 'title'; this.sound?.setActive(false); this.demo(); this.ui.title() }
  /** The bot drives the latest shift behind the title, over and over. */
  private demo() {
    const i = Math.max(0, SHIFTS.findLastIndex((_, i) => unlocked(i)))
    this.load(new Shift(SHIFTS[i])); this.bot = new Bot(this.run)
    for (let t = 0; t < 45 && !this.run.towing && !this.run.onboard && this.run.hopper < 1; t += STEP) this.run.step(STEP, this.bot.input(STEP)) // start with something on board
    this.run.events = []; this.shown = this.run.onboard; this.mood(i)
    this.view.update(this.run.vehicle, this.run.vehicle.position, 0, this.aside, true)
  }
  start(i: number) {
    this.mode = 'playing'; this.index = i; this.bot = undefined
    this.wake(); this.sound?.play('tap')
    this.load(new Shift(SHIFTS[i])); this.mood(i); this.ui.play(this.run)
    this.view.update(this.run.vehicle, this.run.vehicle.position, 0, 0, true)
    setTimeout(() => { if (this.mode === 'playing' && this.run.time < 1) this.brief() }, 500)
  }
  pause() {
    if (this.mode === 'playing') { this.mode = 'paused'; this.ui.pause(); this.sound?.setActive(false) }
    else if (this.mode === 'paused') { this.mode = 'playing'; this.ui.play(this.run); this.sound?.setActive(true); this.last = performance.now() }
    this.input.clear()
  }
  private mute() { this.muted = !this.muted; saveMuted(this.muted); this.sound?.setMuted(this.muted); this.ui.muted(this.muted) }
  /** Says what the job is. */
  private brief() {
    const { kind, car, hopper } = this.run
    this.ui.toast(kind === 'grit' ? hopper > 0.3 ? 'Grit the hill for the bus' : 'The bus is stuck! Fetch some grit' : kind === 'parcels' ? 'Collect the parcels from the post office' : `Pull ${car!.who.name} out of a snowdrift`)
  }
  /** How to use the plough, on whatever is being played with. */
  private get lower() { return document.body.classList.contains('touch') ? 'Tap Plough' : 'Press E for the plough' }
  private finish() {
    const { def, time, lost } = this.run, stars = starsFor(def, time, lost), { best, record } = saveBest(def.id, time, stars)
    this.mode = 'results'
    this.ui.results(this.index, this.run, stars, best, record, i => this.sound?.play('star', i))
    this.input.clear()
  }

  private fly(item: Item, size: number, from: Vector3, to: () => Vector3, length: number, height: number, done: () => void, end = size, spin = 0) {
    const mesh = itemMesh(item, size); mesh.position.copy(from); this.scene.add(mesh)
    this.flights.push({ mesh, from, to, age: 0, length, height, spin, size: [1, end / size], done })
  }
  private react(e: ShiftEvent) {
    const { x, z } = e.at, s = this.run, n = s.onboard, quiet = this.mode === 'title', near = Math.max(0, 1 - Math.hypot(x - s.vehicle.position.x, z - s.vehicle.position.z) / 70)
    const say = (text: string, warn = false) => { if (!quiet) this.ui.toast(text, warn) }, sound = (...a: Parameters<Sound['play']>) => { if (!quiet) this.sound?.play(...a) }
    const lands = (slot: number) => () => { this.shown = Math.max(this.shown, Math.min(slot + 1, s.onboard)) }
    if (['bump', 'done', 'honk', 'hitch', 'snap', 'spin', 'ice', 'gritted'].includes(e.type)) sound(e.type as 'bump', e.power, near)
    switch (e.type) {
      case 'job': this.later(2.2); break
      case 'pickup': {
        const slot = n - 1
        this.fly(e.item!, LYING, new Vector3(e.loose!.x, land(z) + 0.1, e.loose!.z), () => this.truck.slot(slot), 0.34, 2.6, lands(slot), boxSize(slot))
        this.puffs.burst(e.loose!.x, 0.6, e.loose!.z, [YELLOW, WHITE], 8, 0.2, 5)
        sound('pickup', n); break
      }
      case 'load': { // thrown from the door
        const slot = n - 1, { door } = POST
        this.fly(e.item!, boxSize(slot), new Vector3(door.x, 1.2, door.z), () => this.truck.slot(slot), 0.45, 3, () => { lands(slot)(); sound('pickup', slot + 1); const p = this.truck.slot(slot); this.puffs.burst(p.x, p.y + 1, p.z, [YELLOW, WHITE], 6, 0.16, 4) }, boxSize(slot), 3)
        break
      }
      case 'loaded': say(`First stop: ${s.stop!.name}`); sound('full'); break
      case 'gritted': if (s.kind === 'grit') say(s.blade ? 'Full of grit! Cover both sides of the hill' : `Full of grit! ${this.lower} on the hill`); break
      case 'ice': if (!this.iced) say('Black ice!', true); this.iced = true; break
      case 'spin': if (near > 0.3) say("The bus can't get up the ice!", true); break
      case 'going': say('All gritted! Here comes the bus'); break
      case 'missed': say('You missed a bit!', true); break
      case 'up': this.puffs.burst(x, 3, z, [YELLOW, WHITE, 0x74b98a], 24, 0.26, 8); sound('full'); if (!s.done) say('The bus is up! Everybody cheers'); break
      case 'knock': {
        this.shown = Math.min(this.shown, n)
        const b = e.loose!
        this.fly(e.item!, boxSize(n), this.truck.slot(n), () => new Vector3(b.x, land(b.z) + 0.05, b.z), 0.9, 6, () => { this.puffs.burst(b.x, land(b.z) + 0.2, b.z, [FLAKE], 12, 0.36, 4, 0); sound('land') }, LYING, 9)
        sound('knock'); if (!quiet) this.view.shake(0.8)
        say('You dropped a parcel! Go back for it', true); break
      }
      case 'bump': if (!quiet && e.power! > 2) this.view.shake(e.power! * 0.09); break
      case 'drop': {
        this.shown = n
        const c = e.cottage!, [dx, dz] = DIRS[c.side], spot = new Vector3(c.door.x + dx * 0.3 + dz * 1.5, land(c.door.z) + 0.1, c.door.z + dz * 0.3 + dx * 1.5)
        this.fly(e.item!, boxSize(n), this.truck.slot(n), () => spot, 0.55, 4, () => {
          const m = itemMesh(e.item!, 1.5); m.position.copy(spot); m.rotation.y = n * 0.4; this.dock.add(m); this.puffs.burst(spot.x, spot.y + 1, spot.z, [YELLOW, WHITE, FLAKE], 12, 0.2, 5); sound('drop', n)
        }, 1.5, 4)
        if (n) say(`Thank you! Next: ${s.stop!.name}`)
        break
      }
      case 'bill':
        this.puffs.burst(x, land(z) + 1, z, e.bill === 'lamp' ? [0x8f949c, 0xffe3a6] : e.bill === 'snowman' ? [FLAKE, FLAKE, 0xf07a22] : e.bill === 'fence' ? [0x9a7a5c, FLAKE] : [0xf07a22, WHITE], e.bill === 'cone' ? 6 : e.bill === 'snowman' ? 26 : 14, e.bill === 'snowman' ? 0.4 : 0.2, 6)
        sound(e.bill === 'lamp' ? 'felled' : 'knock'); if (!quiet) this.view.shake(e.bill === 'cone' ? 0.15 : 0.5)
        say(billed(e.bill!), true); break
      case 'nose': say('Turn round: the rope is at the back', true); break
      case 'hitch': say('Roped up! Pull away gently'); break
      case 'snap': this.puffs.burst(e.car!.x, land(z) + 1, e.car!.z, [ORANGE, FLAKE], 14, 0.24, 7); if (!quiet) this.view.shake(0.7); say('The rope snapped! Go back, and be gentle', true); break
      case 'held': say("Wheels spinning? Clear the snow you're on", true); break
      case 'free': sound('honk', 1, 1); this.puffs.burst(e.car!.x, land(z) + 0.6, e.car!.z, [FLAKE], 24, 0.4, 7); say(`${e.car!.who.name[0].toUpperCase()}${e.car!.who.name.slice(1)} is on the way home`); break
      case 'done':
        this.puffs.burst(x, 2, z, [YELLOW, WHITE, 0x4fb0c9, 0xe5772e], 40, 0.28, 11)
        this.ending = s.kind === 'parcels' ? 1.8 : 3.4 // stay to see the bus or the car on its way
        break
    }
  }
  /** Gives the last thing that was said time to be read before the next job. */
  private later(seconds: number) { const s = this.run; setTimeout(() => { if (this.run === s && this.mode === 'playing' && !s.done) this.brief() }, seconds * 1000) }

  private frame() {
    const now = performance.now(), raw = (now - this.last) / 1000, dt = Math.min(0.1, raw)
    this.last = now
    if (this.input.consume('mute')) this.mute()
    if (this.input.consume('pause') && (this.mode === 'playing' || this.mode === 'paused')) this.pause()
    if (this.mode === 'paused' || document.hidden) return
    if (this.input.consume('lights') && this.mode === 'playing') { this.lights(!this.beams.visible); this.sound?.play('tap') }
    if (this.input.consume('plough') && this.mode === 'playing') { this.run.blade = !this.run.blade; this.sound?.play('plough', this.run.blade ? 1 : 0) }
    if (this.input.consume('reset') && this.mode === 'playing') { this.run.recover(); this.view.update(this.run.vehicle, this.run.vehicle.position, 0, 0, true) }
    const s = this.run, v = s.vehicle
    this.time += dt; this.accumulator += dt
    while (this.accumulator >= STEP) {
      this.input.update(STEP, v.yaw)
      s.step(STEP, this.bot ? this.bot.input(STEP) : this.input)
      this.accumulator -= STEP
    }
    for (const e of s.events.splice(0)) this.react(e)

    const at = this.truck.root.position
    this.truck.update(v, this.accumulator / STEP, dt, s.stack.slice(0, this.shown), this.time, s)
    this.beams.position.set(at.x, land(at.z), at.z); this.beams.rotation.set(Math.atan(-slopeAt(at.z) * Math.cos(v.yaw)), v.yaw, 0, 'YXZ')
    this.scenery!.update(dt, this.view.focus)
    s.traffic.movers.forEach((m, i) => this.traffic[i].update(m, dt))
    this.bus.update(s.bus, dt)
    s.cars.forEach((c, i) => {
      this.cars[i].root.visible = c.state !== 'gone'
      this.cars[i].update({ x: c.x, z: c.z, yaw: c.yaw + Math.PI, v: c.v, lean: 0, wheels: c.state === 'roped' && c.taut ? 6 : c.v }, dt, Math.max(0, 0.16 * (1 - c.moved / 5)))
    })
    this.roped()
    this.skids.update(v)
    this.smoke(dt)
    this.puffs.update(dt)
    const landed: Flight[] = []
    this.flights = this.flights.filter(f => {
      f.age += dt
      const t = Math.min(1, f.age / f.length), to = f.to()
      f.mesh.position.lerpVectors(f.from, to, t); f.mesh.position.y += Math.sin(Math.PI * t) * f.height
      f.mesh.rotation.set(f.spin * t * 0.7, f.spin * t, 0); f.mesh.scale.setScalar(f.size[0] + (f.size[1] - f.size[0]) * t)
      if (t < 1) return true
      f.mesh.removeFromParent(); landed.push(f); return false
    })
    for (const f of landed) f.done() // which may send it off again
    this.view.look = s.bus.state === 'going' ? s.bus : s.done && s.kind === 'pull' ? s.car : undefined // watch it climb
    this.view.update(v, at, dt, this.aside)
    const label = this.pointers.update(s, at, this.time, this.mode === 'playing')
    if (this.mode === 'playing') {
      this.sound?.update(v, this.input.throttle, this.input.isHeld('horn'), this.noises())
      const p = label && new Vector3(label.x, label.y, label.z).project(this.view.camera)
      this.ui.update(s, this.shown, p && { x: (p.x + 1) / 2 * this.canvas.clientWidth, y: (1 - p.y) / 2 * this.canvas.clientHeight, metres: label.metres })
      if (s.done && (this.ending -= dt) <= 0) this.finish()
    } else this.sound?.update(v, 0, false, { scrape: 0, patter: 0, bus: 0, revs: 0, wind: 0 })
    if (this.mode === 'title' && s.done && (this.ending -= dt) <= 0) this.demo()
    this.draw()
    this.adapt(raw)
  }
  /** The rope between the truck and the car: straight when it is tight, on the ground in the middle when it isn't. */
  private roped() {
    const s = this.run, c = s.car
    for (const m of this.rope) m.visible = s.towing
    if (!c || !s.towing) return
    const h = hitchOf(s.vehicle), a = new Vector3(h.x, land(h.z) + 0.55, h.z), b = new Vector3(c.x + Math.sin(c.yaw) * TAIL, 0, c.z + Math.cos(c.yaw) * TAIL)
    b.y = land(b.z) + 0.5
    const m = a.clone().lerp(b, 0.5); if (!c.taut) m.y -= 0.4
    ;[[a, m], [m, b]].forEach(([p, q], i) => { this.rope[i].position.copy(p); this.rope[i].lookAt(q); this.rope[i].scale.set(1, 1, p.distanceTo(q)) })
  }
  private near(x: number, z: number, reach: number) { const p = this.run.vehicle.position; return Math.max(0, 1 - Math.hypot(x - p.x, z - p.z) / reach) }
  private noises() {
    const { blade, hopper, vehicle: v, bus, def } = this.run, speed = Math.min(1, Math.max(0, v.signedSpeed) / 9)
    return { scrape: blade ? speed : 0, patter: blade && hopper > 0 ? speed : 0, bus: bus.state === 'up' ? 0 : (0.35 + 0.65 * Math.min(1, bus.wheels / 6)) * this.near(bus.x, bus.z, bus.state === 'going' ? 140 : 60), revs: Math.min(1, Math.abs(bus.wheels) / 8), wind: def.fall > 0.2 ? 1 : 0.35 }
  }
  private smoke(dt: number) {
    const s = this.run, v = s.vehicle, f = v.forward, { x, z } = v.position, y = land(z)
    v.wheels.forEach((w, i) => {
      const side = i % 2 ? 1 : -1, high = land(w.point.z)
      if (w.grounded && w.surface.drag > 3 && v.speed > 2.5 && Math.random() < dt * v.speed * 0.9) this.puffs.add(w.point.x, high + 0.2, w.point.z, FLAKE, 0.25 + Math.random() * 0.4, 0.7, v.velocity.x * 0.1 + side * f.z, 0.8, v.velocity.z * 0.1 - side * f.x)
      if (w.skid > 0.25 && w.grounded && Math.random() < dt * 20) this.puffs.add(w.point.x, high + 0.2, w.point.z, w.surface.drag > 1.6 ? FLAKE : 0xdfe6f0, 0.25 + Math.random() * 0.3, 0.6, v.velocity.x * 0.18 + side * f.z * 0.6, 0.7, v.velocity.z * 0.18 - side * f.x * 0.6)
    })
    if (s.blade && s.shoving > 0.1 && v.signedSpeed > 1) for (let i = 0; i < 2; i++) if (Math.random() < dt * 34 * Math.min(1, s.shoving)) { // off the end of the blade
      const u = 1.2 + Math.random(), far = 4.4 - Math.random() * 0.6
      this.puffs.add(x + f.x * far + f.z * u, y + 0.35, z + f.z * far - f.x * u, FLAKE, 0.2 + Math.random() * 0.4, 0.65, v.velocity.x * 0.4 + f.z * 3.4, 1.8 + Math.random(), v.velocity.z * 0.4 - f.x * 3.4, 7)
    }
    if (s.blade && s.hopper > 0 && v.signedSpeed > 0.8) for (let i = 0; i < 2; i++) if (Math.random() < dt * 40) { // round the spinner
      const u = (Math.random() - 0.5) * 4.6
      this.puffs.add(x - f.x * 4.3, y + 0.4, z - f.z * 4.3, i ? SAND : 0x7a4f28, 0.07 + Math.random() * 0.07, 0.4, f.z * u * 1.6 - f.x, 0.7, -f.x * u * 1.6 - f.z, 5)
    }
    if (s.filling && Math.random() < dt * 50) this.puffs.add(GRIT.bay.x + (Math.random() - 0.5) * 0.7, 3.7, GRIT.bay.z + 0.4 + (Math.random() - 0.5) * 0.7, Math.random() < 0.5 ? SAND : 0x7a4f28, 0.12 + Math.random() * 0.12, 0.7, (x - f.x * 4.2 - GRIT.bay.x) * 1.4, -1, (z - f.z * 4.2 - GRIT.bay.z) * 1.4, 6)
    if (s.bus.wheels > s.bus.v + 2 && Math.random() < dt * 24) this.puffs.add(s.bus.x + (Math.random() < 0.5 ? 1.1 : -1.1), land(s.bus.z + 2.4) + 0.3, s.bus.z + 2.8, FLAKE, 0.3 + Math.random() * 0.4, 0.8, 0, 1.4, 3) // wheelspin
    if ((this.smokes -= dt) < 0) { // chimneys, wherever anybody can see them
      this.smokes = 0.3
      for (const c of COTTAGES) if (Math.hypot(c.x - x, c.z - z) < 48) this.puffs.add(c.x - DIRS[c.side][0], land(c.z) + 6.6, c.z - DIRS[c.side][1], 0xdde3ee, 0.36 + Math.random() * 0.25, 2.2, 0.7, 1.1, 0.2)
    }
    if (Math.random() < dt * (this.input.throttle && this.mode === 'playing' ? 9 : 2.5)) { // exhaust, from the stack behind the cab
      this.puffs.add(x + f.x * 1.68 - f.z * 1.22, y + 3.3, z + f.z * 1.68 + f.x * 1.22, 0x8d8a88, 0.2 + Math.random() * 0.14, 0.7, 0, 1.4, 0)
    }
  }
  private draw() { this.light.follow(this.view.focus, this.view.reach); this.renderer.render(this.scene, this.view.camera) }
  /** Lowers the resolution, a step at a time, if the device can't keep up. */
  private adapt(raw: number) {
    this.slow = raw > 0.2 ? this.slow : this.slow * 0.98 + raw * 0.02
    if (this.slow > 1 / 45 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.25); this.slow = 1 / 60; this.renderer.setPixelRatio(this.ratio); this.draw() } // not resize(), which makes the camera jump
  }
  /** For development and artwork: puts this many parcels on board. */
  boxes(n: number) { this.run.stack = Array.from({ length: Math.min(CAPACITY, n) }, (_, look) => ({ look })); this.run.vehicle.setBoxes(n); this.shown = this.run.onboard }
  dispose() { this.controller.abort(); this.renderer.setAnimationLoop(null); this.input.dispose(); this.sound?.dispose(); if (this.scenery) dispose(this.scenery.root); this.renderer.dispose(); this.ui.root.remove() }
}
