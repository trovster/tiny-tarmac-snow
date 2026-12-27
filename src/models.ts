import { Group, Mesh, MeshBasicMaterial } from 'three'
import type { BufferGeometry, Object3D } from 'three'
import type { Item } from './game/Shift'
import { KINDS } from './game/Traffic'
import type { Kind } from './game/Traffic'
import { clamp, CAPACITY, TUNING } from './game/Vehicle'
import type { Vehicle } from './game/Vehicle'
import { land, slopeAt } from './world/Map'
import { Batch, flat, shade } from './world/Shapes'

const RED = 0xdf3b30
export const DARK = 0x26272d, STEEL = 0x8f949c, CREAM = 0xf3ead6, GLASS = 0x2c3f4d
/** How far the bed and cab stand above the chassis (m), and the underside of the bed in the body's own frame. */
const RAISE = 0.4, UNDER = 0.85, WHEEL = 0.52
const paint = flat() // shared by everything that moves
/** Moving things are lifted and warmed at night, so the truck and its boxes still stand out. */
export const vehicleMood = (glow: number) => { paint.color.setRGB(1 + glow * 2.4, 1 + glow * 1.5, 1 + glow * 0.5) }
const lamps = { head: new MeshBasicMaterial({ color: 0xfff2cf }), tail: new MeshBasicMaterial({ color: 0x7a1d1a }) }
export const solid = (b: Batch) => b.mesh(paint)

export function wheel(r: number, w: number, hub: number) {
  const b = new Batch()
  b.cylinder(DARK, r, w, { x: -w / 2, rz: -Math.PI / 2 }, 14).cylinder(hub, r * 0.55, w + 0.05, { x: -w / 2 - 0.025, rz: -Math.PI / 2 }, 8).box(STEEL, w + 0.08, r * 0.9, 0.12, { y: -r * 0.45 })
  return b.geometry()
}
/** Where each box sits on the bed: [x, y, z, size, turn]. Bigger ones at the bottom, so all five show from above. */
const SLOTS: [number, number, number, number, number][] = [
  [0, 1.12, -2.35, 2.4, 0.02], [0, 1.12, 0.1, 2.4, -0.03], [0.08, 2.33, -2.1, 2, 0.14], [-0.05, 2.33, -0.05, 1.95, -0.12], [0.02, 3.34, -1.1, 1.65, 0.3],
]
const LAYER = [0, 0, 1, 1, 2]
export const boxSize = (i: number) => SLOTS[clamp(i, 0, CAPACITY - 1)][3]

/** The tape on each kind of parcel, or its paper at Christmas. The same colours are in ui/UI.ts. */
const TAPE = [0x4fb0c9, 0xf0b43c, 0x74b98a, 0xe98a7a, 0xa58fd0]
const items = new Map<string, BufferGeometry>()
let festive = false
/** Turns every parcel into a present, or back into cardboard. */
export const wrapParcels = (on: boolean) => { festive = on }

function itemGeometry({ look }: Item, size: number) {
  const key = `${look},${size},${festive}`
  let g = items.get(key)
  if (!g) {
    const b = new Batch(), h = size * 0.55, t = size * 0.15, paper = festive ? TAPE[look] : shade(0xb98a57, 0.94 + look * 0.04), tape = festive ? CREAM : TAPE[look], d = size * (look % 2 ? 0.86 : 1)
    b.box(paper, size, h, d).box(tape, t, h + 0.03, d + 0.03).box(tape, size + 0.03, h + 0.025, t)
    if (festive) for (const s of [-1, 1]) b.cone(CREAM, size * 0.15, size * 0.34, { x: s * size * 0.32, y: h + size * 0.07, z: -s * size * 0.1, rz: s * Math.PI / 2, sx: 0.5, ry: 0.3 }, 7) // a bow
    else b.box(0x8d6238, size * 0.24, 0.03, size * 0.15, { x: size * 0.29, y: h + 0.012, z: d * 0.3 }).box(CREAM, size * 0.2, 0.03, size * 0.11, { x: size * 0.29, y: h + 0.02, z: d * 0.3 })
    items.set(key, g = b.geometry())
  }
  return g
}
/** A parcel, `size` across. */
export function itemMesh(item: Item, size: number) {
  const m = new Mesh(itemGeometry(item, size), paint)
  m.castShadow = m.receiveShadow = true
  return m
}

export class Truck {
  readonly root = new Group()
  private body = new Group()
  private wheels: Object3D[] = []
  private boxes: Mesh[]
  private beacons: Mesh
  private head: Mesh
  private tail: Mesh
  /** The plough, the snow it is pushing, and the heap of grit in the box at the back. */
  private plough = new Group()
  private roll: Mesh
  private grit: Mesh
  private dropped = 0
  private spin = 0
  /** Extra lean of each layer of boxes (rad) and its speed: each follows the one below. */
  private stack = [0, 0, 0]
  private rate = [0, 0, 0]

  constructor() {
    const base = new Batch(), b = new Batch(), head = new Batch(), tail = new Batch(), lift = -0.92
    // Chassis: stays with the wheels while the body sways above it.
    base.box(DARK, 0.3, 0.16, 0.7, { y: 0.45, z: -3.8 }).box(DARK, 1.5, 0.3, 7, { y: 0.45 }).box(DARK, 2.7, 0.34, 0.3, { y: 0.4, z: 3.55 }).box(STEEL, 0.5, 0.45, 1.2, { x: 1.1, y: 0.35, z: 0.2 }).box(STEEL, 0.5, 0.45, 1.2, { x: -1.1, y: 0.35, z: 0.2 })
    // Bed: planks, side rails and a headboard.
    b.box(0x9b3029, 2.9, 0.22, 5.3, { y: 0.85, z: -1.1 })
    for (let i = 0; i < 9; i++) b.box(shade(0x9a7550, 0.9 + (i % 3) * 0.08), 0.29, 0.06, 5.1, { x: -1.24 + i * 0.31, y: 1.06, z: -1.1 })
    for (const s of [-1, 1]) {
      b.box(RED, 0.12, 0.5, 5.3, { x: s * 1.44, y: 1.05, z: -1.1 }).box(shade(RED, 0.72), 0.16, 0.08, 5.3, { x: s * 1.44, y: 1.55, z: -1.1 })
      for (let i = 0; i < 5; i++) b.box(shade(RED, 0.72), 0.17, 0.5, 0.14, { x: s * 1.45, y: 1.05, z: -3.6 + i * 1.25 })
    }
    b.box(RED, 2.9, 0.5, 0.12, { y: 1.05, z: -3.7 }).box(CREAM, 1.6, 0.26, 0.06, { y: 1.16, z: -3.78 })
    b.box(shade(RED, 0.8), 2.9, 1.5, 0.14, { y: 1.05, z: 1.5 })
    // Cab: a fat, round-shouldered box with a big windscreen.
    b.taper(RED, 2.94, 1.15, 2.1, 2.94, 2.1, { y: 0.7, z: 2.68 }).taper(GLASS, 2.84, 0.78, 2.1, 2.5, 1.0, { y: 1.85, z: 2.58 })
    b.taper(0x7fa3b0, 2.3, 0.64, 2.14, 2.06, 1.16, { y: 1.93, z: 2.62 }) // sky in the windscreen
    b.taper(RED, 2.58, 0.24, 1.24, 2.4, 1.02, { y: 2.6, z: 2.42 }).box(CREAM, 0.5, 0.03, 0.96, { y: 2.83, z: 2.42 }).box(CREAM, 2.96, 0.16, 2.12, { y: 1.5, z: 2.68 })
    for (const s of [-1, 1]) {
      b.box(RED, 0.12, 0.85, 0.12, { x: s * 1.32, y: 1.84, z: 3.52, rx: -0.6 }).box(RED, 0.12, 0.85, 0.12, { x: s * 1.3, y: 1.84, z: 1.75 })
      b.box(DARK, 0.4, 0.07, 0.07, { x: s * 1.62, y: 2.1, z: 3.3 }).box(DARK, 0.1, 0.5, 0.34, { x: s * 1.78, y: 1.8, z: 3.3 })
      head.box(0xffffff, 0.5, 0.3, 0.1, { x: s * 1.02, y: 0.98, z: 3.72 })
      tail.box(0xffffff, 0.42, 0.18, 0.08, { x: s * 1.15, y: 0.88, z: -3.78 })
    }
    b.box(DARK, 1.3, 0.42, 0.08, { y: 0.88, z: 3.73 }).cylinder(STEEL, 0.13, 2.1, { x: -1.22, y: 1.1, z: 1.68 }, 8).cylinder(DARK, 0.16, 0.2, { x: -1.22, y: 3.2, z: 1.68 }, 8)
    b.box(DARK, 1.5, 0.08, 0.34, { y: 2.84, z: 2.08 })
    b.box(DARK, 2, RAISE, 6.6, { y: UNDER - RAISE, z: -0.2 }) // the frame, never taller than the bed's floor
    const lights = new Batch()
    for (const s of [-1, 1]) lights.cylinder(0xff9d2e, 0.17, 0.2, { x: s * 0.55, y: 2.92, z: 2.08 }, 8)
    this.beacons = lights.mesh(new MeshBasicMaterial({ vertexColors: true }), false)
    this.head = head.mesh(lamps.head.clone(), false); this.tail = tail.mesh(lamps.tail.clone(), false)
    this.boxes = SLOTS.map(() => new Mesh(undefined, paint))
    for (const m of this.boxes) m.castShadow = m.receiveShadow = true
    // A curved blade, set at an angle so that it throws to the left, on two arms.
    const k = new Batch()
    for (let i = 0; i < 8; i++) k.box(i % 2 ? DARK : 0xffbe3d, 0.52, 0.5, 0.12, { x: -1.82 + i * 0.52, y: 0.02, rx: -0.3 }).box(i % 2 ? DARK : 0xffbe3d, 0.52, 0.52, 0.12, { x: -1.82 + i * 0.52, y: 0.48, z: -0.13, rx: 0.12 })
    k.box(shade(0xffbe3d, 0.8), 4.2, 0.12, 0.3, { y: 0.96, z: -0.02 })
    this.roll = new Mesh(new Batch().blob(0xeaf2ff, 1, { sx: 2.05, sy: 0.55, sz: 0.62 }, 2).geometry(), paint); this.roll.position.set(0.1, 0.12, 0.5)
    const blade = new Group(), arms = new Batch()
    blade.rotation.y = 0.24; blade.add(solid(k), this.roll)
    for (const s of [-0.8, 0.8]) arms.box(0x3b4048, 0.2, 0.2, 1.1, { x: s, y: 0.35, z: -0.55 })
    this.plough.add(blade, solid(arms)); this.plough.position.set(0, 0, 4.3)
    // The gritter: a yellow box on the tail, with a spinner under it.
    b.box(0xffbe3d, 2.5, 0.75, 0.12, { y: 0.95, z: -4.55 }).box(0xffbe3d, 2.5, 0.75, 0.12, { y: 0.95, z: -3.9 }).box(DARK, 2.3, 0.2, 0.6, { y: 0.85, z: -4.22 })
    for (const s of [-1, 1]) b.box(0xffbe3d, 0.12, 0.75, 0.72, { x: s * 1.2, y: 0.95, z: -4.22 })
    for (let i = 0; i < 5; i++) b.box(DARK, 0.26, 0.4, 0.03, { x: -1 + i * 0.5, y: 1.1, z: -4.62, rz: 0.5 })
    base.cylinder(0x3b4048, 0.5, 0.06, { y: 0.35, z: -4.2 }, 10)
    this.grit = new Mesh(new Batch().box(0xa8703c, 2.25, 0.3, 0.56).taper(0xb98046, 2.2, 0.35, 0.54, 0.8, 0.2, { y: 0.3 }).geometry(), paint)
    this.body.add(solid(b), this.head, this.tail, this.beacons, ...this.boxes, this.grit)
    const chassis = solid(base), g = wheel(WHEEL, 0.44, CREAM)
    this.wheels = [[-1, TUNING.rearAxle], [1, TUNING.rearAxle], [-1, TUNING.frontAxle], [1, TUNING.frontAxle]].map(([s, z]) => {
      const pivot = new Group(), m = new Mesh(g, paint)
      m.castShadow = true; pivot.add(m); pivot.position.set(s * TUNING.wheelX, 0, z); return pivot
    })
    chassis.position.y = lift; this.body.position.y = lift + RAISE
    this.root.add(chassis, this.body, this.plough, ...this.wheels)
  }
  /** World position of a box slot, for boxes hopping on and off. */
  slot(i: number) {
    const [x, y, z] = SLOTS[clamp(i, 0, CAPACITY - 1)]
    this.root.updateMatrixWorld()
    return this.body.localToWorld(this.root.position.clone().set(x, y, z))
  }
  /** Headlamps on or off. */
  lights(on: boolean) { (this.head.material as MeshBasicMaterial).color.set(on ? 0xfff2cf : 0x8f8b80) }
  /**
   * The highest a wheel's middle can be drawn: just under the bed as it leans. A hard sway would carry the wheels up through
   * the planks, so past this they sink into the road instead, which can't be seen from above. See "wheels" in tests/sim.test.mjs.
   */
  private ceiling(x: number) {
    const a = this.body.rotation.z, low = x - Math.sign(a) * 0.25 // the edge of the tyre that the bed comes down on
    return this.body.position.y + UNDER * Math.cos(a) + (low + UNDER * Math.sin(a)) * Math.tan(a) - WHEEL - 0.02
  }
  update(v: Vehicle, alpha: number, dt: number, load: Item[], time: number, { blade, shoving, hopper }: { blade: boolean; shoving: number; hopper: number }) {
    const { position, rotation } = v.interpolated(alpha)
    this.root.position.copy(position); this.root.quaternion.copy(rotation)
    this.body.rotation.z = v.roll - v.lean
    this.stack.forEach((_, i) => { // each layer chases the one below: further, and a little later
      const goal = (i ? this.stack[i - 1] : 0) + v.lean * 0.3
      this.rate[i] += ((goal - this.stack[i]) * 90 - this.rate[i] * 7) * dt
      this.stack[i] += this.rate[i] * dt
    })
    this.boxes.forEach((m, i) => {
      const [x, y, z, , turn] = SLOTS[i], tilt = this.stack[LAYER[i]]
      m.visible = i < load.length
      if (m.visible) m.geometry = itemGeometry(load[i], SLOTS[i][3])
      m.position.set(x + Math.sin(tilt) * (0.5 + LAYER[i] * 1.1), y, z)
      m.rotation.set(0, turn, -tilt * 0.8)
    })
    this.dropped += ((blade ? 1 : 0) - this.dropped) * Math.min(1, dt * 9)
    this.plough.position.y = -0.92 + (1 - this.dropped) * 0.72; this.plough.rotation.x = -(1 - this.dropped) * 0.12
    this.roll.scale.setScalar(Math.max(0.001, Math.min(1.25, shoving * 1.1)) * this.dropped + 0.001); this.roll.rotation.x += v.signedSpeed * dt * 0.8
    this.grit.visible = hopper > 0.01; this.grit.position.set(0, 0.62 + 0.55 * hopper, -4.22)
    this.spin += v.signedSpeed * dt / WHEEL
    this.wheels.forEach((w, i) => {
      w.position.y = Math.min(v.wheels[i].mount.y - v.wheels[i].length + 0.09, this.ceiling(w.position.x))
      w.rotation.set(0, i > 1 ? -v.steerAngle : 0, 0); w.children[0].rotation.x = this.spin
    })
    ;(this.tail.material as MeshBasicMaterial).color.set(v.reversing ? 0xffffff : v.braking ? 0xff4a3a : 0x7a1d1a)
    ;(this.beacons.material as MeshBasicMaterial).color.setScalar(blade || v.reversing ? 0.55 + 0.6 * Math.max(0, Math.sin(time * 9)) : 0.6)
  }
}

const SNOW = 0xf1f6ff
type Build = (b: Batch, colour: number) => void
const windows = (b: Batch, w: number, l: number, y: number, h: number) => { for (const s of [-1, 1]) for (let z = -l / 2 + 0.6; z < l / 2 - 0.3; z += 1.15) b.box(GLASS, 0.06, h, 0.85, { x: s * w / 2, y, z }) }
const BODIES: Record<Kind, Build> = {
  bus(b, c) { // the village bus, with last night's snow on its roof
    b.box(c, 2.6, 1.15, 8.5, { y: 0.4 }).box(CREAM, 2.6, 1.1, 8.5, { y: 1.55 }).box(c, 2.62, 0.14, 8.52, { y: 1.5 }).taper(CREAM, 2.6, 0.3, 8.5, 2.3, 8.1, { y: 2.65 })
    windows(b, 2.62, 8, 1.72, 0.75)
    b.box(GLASS, 2.3, 0.9, 0.08, { y: 1.6, z: 4.23 }).box(GLASS, 2.1, 0.7, 0.08, { y: 1.7, z: -4.23 }).box(0x1d1e23, 1.7, 0.34, 0.1, { y: 2.5, z: 4.22 }).box(0xffd27a, 1.4, 0.2, 0.12, { y: 2.57, z: 4.22 })
    for (const [x, z, r] of [[-0.3, 2.6, 1.05], [0.3, 1, 1.2], [-0.25, -0.9, 1.15], [0.2, -2.7, 1.1]]) b.blob(SNOW, r, { x, y: 2.9, z, sy: 0.24, sz: 1.25 })
    b.box(c, 0.9, 0.05, 1.2, { x: 0.5, y: 3.02, z: 3.4 }).box(0xb0392e, 0.7, 0.5, 1, { x: -0.6, y: 3, z: -3.5 }).box(0x3f7fc1, 0.6, 0.4, 0.8, { x: 0.4, y: 3, z: -3.6 }) // luggage
  },
  van(b, c) { // hot chocolate, with a mug of it on the roof
    b.box(CREAM, 2.2, 1, 5.5, { y: 0.4 }).box(c, 2.2, 1.3, 3.8, { y: 1.4, z: -0.85 }).taper(GLASS, 2.1, 0.8, 1.5, 1.8, 0.7, { y: 1.4, z: 1.75 }).box(CREAM, 1.9, 0.12, 3.9, { y: 2.7, z: -0.8 }).box(c, 2.22, 0.3, 5.52, { y: 0.75 })
    for (const s of [-1, 1]) { b.box(GLASS, 0.06, 0.8, 1.9, { x: s * 1.1, y: 1.6, z: -0.7 }); for (let i = 0; i < 6; i++) b.box(i % 2 ? CREAM : 0xdf5a4a, 0.6, 0.06, 0.36, { x: s * 1.35, y: 2.45, z: -1.6 + i * 0.36, rz: s * -0.35 }) }
    b.cylinder(0xd8332a, 0.8, 1, { y: 2.8, z: -0.8 }, 14).cylinder(0x5a3422, 0.7, 0.04, { y: 3.8, z: -0.8 }, 14).box(0xd8332a, 0.24, 0.7, 0.24, { x: 1.1, y: 2.95, z: -0.8 })
    for (const [x, z] of [[-0.25, -0.6], [0.3, -0.75], [0, -1.15]]) b.box(0xffffff, 0.34, 0.2, 0.34, { x, y: 3.82, z, ry: x * 4 }) // marshmallows
  },
  lorry(b, c) { // Christmas trees, netted
    b.box(c, 2.4, 1.6, 1.8, { y: 0.5, z: 2.7 }).taper(GLASS, 2.3, 0.7, 1.6, 2, 1.1, { y: 2.1, z: 2.7 }).box(shade(c, 1.15), 2.1, 0.14, 1.1, { y: 2.8, z: 2.7 }).blob(SNOW, 0.8, { y: 2.92, z: 2.6, sy: 0.22 }).box(DARK, 2.2, 0.4, 7.2, { y: 0.5 }).box(0x9a7550, 2.5, 0.2, 5.1, { y: 0.9, z: -1.05 })
    for (const [x, y] of [[-0.75, 1.5], [0.05, 1.5], [0.8, 1.5], [-0.35, 2.15], [0.42, 2.15]]) b.cone(shade(0x2f6b45, 0.85 + (y - 1.5) * 0.5), 0.5, 4.6, { x, y, z: -3.4, rx: Math.PI / 2 }, 9).cylinder(CREAM, 0.42, 0.1, { x, y, z: -2.2, rx: Math.PI / 2 }, 9)
    for (const s of [-1, 1]) for (const z of [-3.4, -1.1, 1.2]) b.box(c, 0.12, 1.3, 0.12, { x: s * 1.2, y: 1, z })
  },
  car(b, c) { // with a sledge on the roof
    b.taper(c, 2.1, 0.75, 3.9, 1.98, 3.7, { y: 0.35 }).taper(GLASS, 1.86, 0.55, 2.3, 1.45, 1.45, { y: 1.1, z: -0.25 }).taper(c, 1.5, 0.14, 1.5, 1.25, 1.2, { y: 1.64, z: -0.25 })
    b.box(STEEL, 2, 0.2, 0.16, { y: 0.4, z: 1.97 }).box(STEEL, 2, 0.2, 0.16, { y: 0.4, z: -1.97 }).blob(SNOW, 0.7, { y: 1.16, z: 1.35, sy: 0.16, sz: 0.7 }).blob(SNOW, 0.6, { x: -0.2, y: 1.16, z: -1.5, sy: 0.16, sz: 0.5 })
    for (let i = 0; i < 4; i++) b.box(shade(0xb98a57, 0.95 + i * 0.05), 0.17, 0.06, 1.6, { x: -0.3 + i * 0.2, y: 1.95, z: -0.25 })
    for (const s of [-1, 1]) b.box(0xd8332a, 0.07, 0.07, 1.9, { x: s * 0.36, y: 1.82, z: -0.2 }).box(0xd8332a, 0.07, 0.3, 0.07, { x: s * 0.36, y: 1.84, z: 0.75, rx: 0.5 })
  },
  tractor(b, c) {
    b.box(c, 1, 0.8, 2.2, { y: 0.8, z: 0.8 }).box(shade(c, 1.2), 0.9, 0.06, 2, { y: 1.6, z: 0.8 }).box(DARK, 1, 0.5, 0.1, { y: 0.9, z: 1.92 }).cylinder(DARK, 0.09, 1.1, { x: 0.3, y: 1.6, z: 1.3 }, 7)
    b.box(c, 1.5, 0.5, 1.4, { y: 0.8, z: -0.9 }).box(DARK, 0.7, 0.6, 0.2, { y: 1.3, z: -1.3 }).box(CREAM, 1.6, 0.12, 1.7, { y: 2.6, z: -0.8 })
    for (const x of [-0.7, 0.7]) for (const z of [-1.5, -0.1]) b.box(DARK, 0.08, 1.4, 0.08, { x, y: 1.25, z })
    for (const s of [-1, 1]) b.cylinder(DARK, 0.85, 0.42, { x: s * 0.9 - 0.21, y: 0.85, z: -0.9, rz: -Math.PI / 2 }, 14).cylinder(0xe9b43a, 0.42, 0.48, { x: s * 0.9 - 0.24, y: 0.85, z: -0.9, rz: -Math.PI / 2 }, 9)
  },
}
/** The other vehicles: oversized, and they sway too. */
export class TrafficModel {
  readonly root = new Group()
  private body = new Group()
  private wheels: Mesh[] = []
  private brakes: Mesh
  private spin = 0
  constructor(m: { kind: Kind; colour: number }) {
    const { length, width, axle } = KINDS[m.kind], head = new Batch(), tail = new Batch(), small = m.kind === 'car' || m.kind === 'tractor', r = small ? 0.4 : 0.48, g = wheel(r, 0.34, STEEL)
    const add = (to: Group, x: number, z: number) => { const w = new Mesh(g, paint); w.position.set(x, r, z); w.castShadow = true; this.wheels.push(w); to.add(w) }
    const lights = (w: number, l: number) => { for (const s of [-1, 1]) { head.box(0xffffff, 0.42, 0.24, 0.08, { x: s * (w / 2 - 0.36), y: 0.72, z: l / 2 + 0.02 }); tail.box(0xffffff, 0.34, 0.2, 0.08, { x: s * (w / 2 - 0.3), y: 0.75, z: -l / 2 - 0.02 }) } }
    const b = new Batch()
    BODIES[m.kind](b, m.colour); lights(width, length)
    this.body.add(solid(b))
    for (const s of [-1, 1]) for (const z of m.kind === 'tractor' ? [axle] : [-axle, axle]) add(this.root, s * (width / 2 - 0.2), z)
    this.root.add(this.body)
    this.brakes = tail.mesh(lamps.tail.clone(), false)
    this.body.add(head.mesh(lamps.head, false), this.brakes)
  }
  /** wheels: how fast they are turning (m/s), if that isn't how fast it is going. dive: nose down, in a drift (rad). */
  update(m: { x: number; z: number; yaw: number; v: number; lean: number; wheels?: number }, dt: number, dive = 0) {
    this.root.position.set(m.x, land(m.z) - dive * 1.2, m.z); this.root.rotation.set(Math.atan(-slopeAt(m.z) * Math.cos(m.yaw)) + dive, m.yaw, 0, 'YXZ'); this.body.rotation.z = -m.lean
    this.spin += (m.wheels ?? m.v) * dt / 0.48
    for (const w of this.wheels) w.rotation.x = this.spin
    ;(this.brakes.material as MeshBasicMaterial).color.set(m.v < 0.3 ? 0xff4a3a : 0x7a1d1a)
  }
}
