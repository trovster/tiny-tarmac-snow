import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three'
import { KERB_HEIGHT, land } from '../world/Village'
import type { Thing } from '../world/Village'
import { Batch, lay, snowy } from '../world/Shapes'
import type { Vehicle } from './Vehicle'

const m4 = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), axis = new Vector3(), lean = new Quaternion()

/** Ring buffer of tyre marks: the oldest are overwritten. Black where a tyre slides on bare road. The ruts are in the snow itself. */
const MARKS = 2600
export class SkidMarks {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>
  private positions = new Float32Array(MARKS * 12)
  private shades = new Float32Array(MARKS * 16)
  private next = 0
  private trails = new Map<number, { x: number; z: number; sx: number; sz: number }>()
  constructor() {
    const g = new BufferGeometry(), index: number[] = []
    for (let i = 0; i < MARKS; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
    g.setIndex(index); g.setAttribute('position', new BufferAttribute(this.positions, 3)); g.setAttribute('color', new BufferAttribute(this.shades, 4))
    this.mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }))
    this.mesh.frustumCulled = false
  }
  update(v: Vehicle) {
    v.wheels.forEach((w, key) => {
      const skid = w.skid >= 0.2 && w.surface.drag < 1.6 && w.surface.grip > 0.5
      if (!w.grounded || !skid) { this.trails.delete(key); return }
      const { x, z } = w.point, y = w.point.y + 0.068, last = this.trails.get(key)
      if (!last) { this.trails.set(key, { x, z, sx: 0, sz: 0 }); return }
      const dx = x - last.x, dz = z - last.z, d = Math.hypot(dx, dz)
      if (d < 0.3) return
      const sx = -dz / d * 0.19, sz = dx / d * 0.19, px = last.sx || sx, pz = last.sz || sz
      if (d < 3 && (last.sx || last.sz)) { // not for a single twitch
        this.positions.set([last.x - px, y, last.z - pz, last.x + px, y, last.z + pz, x + sx, y, z + sz, x - sx, y, z - sz], this.next * 12)
        for (let i = 0; i < 4; i++) this.shades.set([0.02, 0.02, 0.025, 0.62], this.next * 16 + i * 4)
        this.next = (this.next + 1) % MARKS
        this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.color.needsUpdate = true
      }
      this.trails.set(key, { x, z, sx, sz })
    })
  }
  clear() { this.positions.fill(0); this.trails.clear(); this.mesh.geometry.attributes.position.needsUpdate = true }
}

/** Chunky round puffs: tyre smoke, dust and sparks. */
const PUFFS = 120
export class Puffs {
  readonly mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshLambertMaterial({ flatShading: true, emissive: 0xffffff, emissiveIntensity: 0.12 }), PUFFS)
  private list = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 9, life: 1, size: 0, fall: 0 }))
  private next = 0
  private colour = new Color()
  constructor() { this.mesh.frustumCulled = false; this.mesh.castShadow = true; for (let i = 0; i < PUFFS; i++) this.mesh.setColorAt(i, this.colour.set(0xffffff)); this.update(0) }
  add(x: number, y: number, z: number, colour: number, size: number, life: number, vx = 0, vy = 0.6, vz = 0, fall = 0) {
    const i = this.next; this.next = (i + 1) % PUFFS
    Object.assign(this.list[i], { x, y, z, vx, vy, vz, age: 0, life, size, fall })
    this.mesh.setColorAt(i, this.colour.set(colour)); this.mesh.instanceColor!.needsUpdate = true
  }
  burst(x: number, y: number, z: number, colours: number[], n: number, size: number, speed: number, fall = 9) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8); this.add(x, y, z, colours[i % colours.length], size * (0.5 + Math.random()), 0.45 + Math.random() * 0.45, Math.cos(a) * v, 1 + Math.random() * speed * 0.7, Math.sin(a) * v, fall) }
  }
  update(dt: number) {
    this.list.forEach((o, i) => {
      o.age += dt
      const t = o.age / o.life
      if (t < 1) {
        o.x += o.vx * dt; o.y = Math.max(land(o.z) + 0.05, o.y + o.vy * dt); o.z += o.vz * dt; o.vy -= o.fall * dt
        if (!o.fall) { o.vx *= 1 - 2 * dt; o.vz *= 1 - 2 * dt }
      }
      const r = t < 1 ? o.size * (o.fall ? 1 - t * 0.7 : Math.sin(Math.PI * Math.min(1, t * 0.82 + 0.18))) : 0
      this.mesh.setMatrixAt(i, m4.compose(p.set(o.x, o.y, o.z), q.identity(), s.setScalar(r)))
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

/** A picture made from a brightness (0 to 1) for each point (0 to 1 across and down), added to whatever it is drawn over. */
export function glow(w: number, h: number, colour: number, level: (u: number, v: number) => number) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, image = ctx.createImageData(w, h)
  canvas.width = w; canvas.height = h
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = level((x + 0.5) / w, (y + 0.5) / h) * 255; image.data.set([v, v, v, 255], (y * w + x) * 4) }
  ctx.putImageData(image, 0, 0)
  return new MeshBasicMaterial({ map: new CanvasTexture(canvas), color: colour, transparent: true, blending: AdditiveBlending, depthWrite: false })
}

/** A fan of light on the road ahead of the truck. */
export function headlights() {
  const beam = (x: number, far: number) => { const spread = 0.05 + far * 0.2, across = Math.abs(x) / spread; return Math.exp(-across * across) }
  const material = glow(128, 256, 0xffdf9e, (u, v) => { const far = 1 - v; return Math.min(1, 0.42 * (beam(u - 0.44 + far * 0.08, far) + beam(u - 0.56 - far * 0.08, far)) * (1 - far) ** 1.5 * Math.min(1, far * 8)) })
  const m = new Mesh(new PlaneGeometry(17, 18).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.14, 13.6), material)
  material.depthTest = false; m.renderOrder = 1 // it has to bend over the brow of the hill, so it shines through it instead
  return m
}

/** Lampposts, cones, snowmen and fences: they wobble when nudged, and go over when they are hit. All but the lamps go for a slide as well. */
export class Things {
  readonly root = new Group()
  private things: Thing[]
  private meshes: Record<Thing['kind'], InstancedMesh>
  private heads: InstancedMesh
  private pools: InstancedMesh
  private index: number[]
  private state: { tilt: number; speed: number; slide: number }[]
  private lit = 0
  constructor(things: Thing[]) {
    this.things = things
    const count = { lamp: 0, cone: 0, snowman: 0, fence: 0 }
    this.index = things.map(o => count[o.kind]++)
    const b = new Batch(), h = new Batch(), c = new Batch(), m = new Batch(), f = new Batch() // the arm of a lamp reaches out over the road, along +z
    b.cylinder(0x3b4048, 0.24, 0.5, {}, 8).cylinder(0x4a515c, 0.12, 4.9, { y: 0.4 }, 8, 0.09).box(0x4a515c, 0.12, 0.12, 1.5, { y: 5.2, z: 0.62 }).taper(0x3b4048, 0.62, 0.24, 1.05, 0.4, 0.8, { y: 5.22, z: 1.5 })
    for (let i = 0; i < 3; i++) b.cylinder(i % 2 ? 0xe9e2d2 : 0x3b4048, 0.145, 0.32, { y: 0.55 + i * 0.32 }, 8)
    h.box(0xffffff, 0.5, 0.1, 0.9, { y: 5.12, z: 1.5 })
    c.box(0x2f3138, 0.74, 0.08, 0.74).cylinder(0xf07a22, 0.28, 0.4, { y: 0.08 }, 9, 0.2).cylinder(0xf6f1e4, 0.21, 0.24, { y: 0.44 }, 9, 0.15).cylinder(0xf07a22, 0.15, 0.3, { y: 0.66 }, 9, 0.06)
    // He leans back, so that he can be seen from above.
    m.blob(0xf4f8ff, 0.95, { y: 0.6, sy: 0.85 }).blob(0xf4f8ff, 0.68, { y: 1.6, z: -0.1 }).blob(0xf4f8ff, 0.5, { y: 2.4, z: -0.18 }).cone(0xf07a22, 0.12, 0.7, { y: 2.5, z: 0.2, rx: 1.2 }, 6)
    m.cylinder(0xd8332a, 0.52, 0.22, { y: 1.98, z: -0.14 }, 10).box(0xd8332a, 0.24, 0.7, 0.14, { x: 0.25, y: 1.4, z: 0.55 }).cylinder(0x26272d, 0.62, 0.08, { y: 2.78, z: -0.24, rx: -0.25 }, 12).cylinder(0x26272d, 0.38, 0.5, { y: 2.84, z: -0.24, rx: -0.25 }, 12)
    for (const s of [-1, 1]) m.box(0x26272d, 0.1, 0.1, 0.06, { x: s * 0.17, y: 2.56, z: 0.26 }).box(0x5b4636, 1.1, 0.08, 0.08, { x: s * 1.05, y: 1.75, rz: s * 0.45 })
    for (const x of [-1.5, 1.5]) f.box(0x7a5f47, 0.16, 1.1, 0.16, { x })
    for (const y of [0.35, 0.75]) f.box(0x9a7a5c, 3.3, 0.16, 0.08, { y })
    const make = (g: Batch, n: number) => { const o = new InstancedMesh(g.geometry(), snowy(), n); o.castShadow = o.receiveShadow = true; return o }
    this.meshes = { lamp: make(b, count.lamp), cone: make(c, count.cone), snowman: make(m, count.snowman), fence: make(f, count.fence) }
    this.heads = new InstancedMesh(h.geometry(), new MeshBasicMaterial({ color: 0xd9d4c8 }), count.lamp)
    this.pools = new InstancedMesh(new PlaneGeometry(17, 17).rotateX(-Math.PI / 2), pool(0xffa03c), count.lamp)
    this.state = things.map(() => ({ tilt: 0, speed: 0, slide: 0 }))
    this.root.add(...this.all)
    for (const o of this.all) o.frustumCulled = false
    this.update(0, true)
  }
  private get all() { return [...Object.values(this.meshes), this.heads, this.pools] }
  /** glow: 0 by day, 1 at night. */
  mood(glow: number) {
    this.lit = glow; this.pools.visible = glow > 0
    ;(this.heads.material as MeshBasicMaterial).color.set(glow ? 0xffe3a6 : 0xd9d4c8);(this.pools.material as MeshBasicMaterial).opacity = glow ** 2 * 0.62 // snow is bright already
    this.update(0, true)
  }
  update(dt: number, all = false) {
    let changed = all
    this.things.forEach((o, n) => {
      const t = this.state[n], i = this.index[n], slides = o.kind !== 'lamp', y0 = land(o.z)
      if (o.wobble) { t.speed += Math.min(3, o.wobble); o.wobble = 0 }
      if (!all && !o.down && !t.tilt && !t.speed) return
      if (o.down) { // over it goes, with one bounce
        if (slides) t.slide = Math.min(1, t.slide + dt * 1.6)
        if (t.tilt < 1.5 || t.speed < 0) {
          t.speed += (5 + 16 * Math.sin(Math.min(1.5, t.tilt))) * dt * (o.soft ? 2.5 : 1); t.tilt += t.speed * dt
          if (t.tilt > 1.5) { t.tilt = 1.5; t.speed = t.speed > 2 ? -t.speed * 0.28 : 0 }
        }
      } else {
        t.speed += (-t.tilt * 260 - t.speed * 3.2) * dt; t.tilt += t.speed * dt
        if (Math.abs(t.tilt) + Math.abs(t.speed) < 0.004) t.tilt = t.speed = 0
      }
      changed = true
      q.setFromAxisAngle(axis.set(0, 1, 0), o.facing + t.slide * (o.kind === 'fence' ? 1 : 5))
      lean.setFromAxisAngle(axis.set(o.dz, 0, -o.dx).normalize(), o.dx || o.dz ? t.tilt : 0)
      const far = t.slide * (2 - t.slide) * 3, y = y0 + (slides ? Math.sin(Math.PI * t.slide) * 1.1 + (o.down ? 0.2 * t.slide : 0) : 0)
      m4.compose(p.set(o.x + o.dx * far, y, o.z + o.dz * far), lean.multiply(q), s.setScalar(1))
      this.meshes[o.kind].setMatrixAt(i, m4)
      if (slides) return
      this.heads.setMatrixAt(i, o.down ? m4.clone().scale(s.setScalar(0)) : m4)
      lay(m4, o.x + Math.sin(o.facing) * 1.7, o.z + Math.cos(o.facing) * 1.7, 8.5, KERB_HEIGHT + 0.03, o.down || !this.lit ? 0 : 1)
      this.pools.setMatrixAt(i, m4)
    })
    if (changed) for (const m of this.all) m.instanceMatrix.needsUpdate = true
  }
}
/** A round pool of light on the ground. */
export const pool = (colour: number) => glow(128, 128, colour, (u, v) => 0.8 * Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) * 2) ** 1.8)
