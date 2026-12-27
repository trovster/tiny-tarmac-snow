import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, Group, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Points, RGBAFormat, ShaderMaterial, SRGBColorSpace, Vector2, Vector3 } from 'three'
import type { Material, Object3D } from 'three'
import { pool, Things } from '../game/Effects'
import { buildings, pine } from './Buildings'
import type { Kit } from './Buildings'
import { Batch, flat, Grid, seeded, shade, snowy, lay } from './Shapes'
import type { Colour } from './Shapes'
import { DEEP, WIDE } from './Snow'
import type { Snow } from './Snow'
import { at, centre, COLS, COTTAGES, DIRS, GRIT, KERB, KERB_HEIGHT, land, POST, ROWS, slopeAt, solid, TILE, TREE, TREES } from './Village'
import type { Tile, Village } from './Village'

type XZ = [number, number]
const TARMAC = 0x4c4d58, PAVING = 0xa39a90, KERBSTONE = 0xc4bbae, PAINT = 0xe4dfd2, GRASS = 0x7d8a50, POND = 0x86b4cc
const OUT = 5 // tiles of village drawn round the edge

/** Everything that isn't a vehicle. Colours are neutral: the shift's light sets the mood. */
export class Scenery {
  readonly root = new Group()
  private leaves = flat()
  private clean = flat()
  private names: MeshLambertMaterial[] = []
  private glow = 0
  private glass = new MeshLambertMaterial({ vertexColors: true })
  private pools: InstancedMesh
  private things: Things
  private flakes = flakes()
  private map: DataTexture
  private snow: Snow
  private time = 0

  constructor(village: Village, christmas: boolean) {
    const rand = seeded(4711), kit: Kit = { ground: new Grid(), solid: new Grid(), clean: new Grid(), leaves: new Grid(), glass: new Grid(), rand, pick: list => list[Math.floor(rand() * list.length)] }, { ground } = kit
    this.snow = village.snow
    this.map = new DataTexture(village.snow.data, WIDE, DEEP, RGBAFormat)
    this.map.minFilter = this.map.magFilter = LinearFilter; this.map.needsUpdate = true
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) (({ '.': road, ',': field, i: pond, t: woods(kit), '#': yard }) as Record<string, typeof road>)[at(c, r)]?.(ground, [c, r], rand)
    markings(ground)
    const labels = buildings(kit)
    for (const t of TREES) pine(kit, t.x, t.z, t.size)
    surroundings(kit)
    this.pools = lights(); this.things = new Things(village.things)
    this.root.add(...ground.meshes(this.covered(), false), ...kit.solid.meshes(snowy()), ...kit.clean.meshes(this.clean), ...kit.leaves.meshes(this.leaves), ...kit.glass.meshes(this.glass, false), this.pools, this.things.root, christmasTree(christmas), this.flakes)
    void document.fonts.load('italic 900 100px Barlow').then(() => {
      const names = labels.map(l => words(...l, 1)), ice = words('NO SKATING', '#3f6f8c', 13, 207, 164, 0)
      this.names = names.map(m => m.material); this.shine()
      this.root.add(...names, ice)
    })
  }
  /** Tarmac, grass and pavement, with whatever the snow grid says is lying on them. */
  private covered() {
    const m = flat()
    m.onBeforeCompile = s => {
      s.uniforms.lying = { value: this.map }; s.uniforms.extent = { value: new Vector2(COLS * TILE, ROWS * TILE) }
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position.xz;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D lying; uniform vec2 extent; varying vec2 vSpot;
        float speck(vec2 p) { return fract(sin(dot(floor(p), vec2(127.1, 311.7))) * 43758.5453); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 uv = (vSpot + 5.0) / extent, e = 0.42 / extent;
        vec4 lie = texture2D(lying, uv);
        float inside = step(0.0, uv.x) * step(0.0, uv.y) * step(uv.x, 1.0) * step(uv.y, 1.0);
        float depth = mix(1.3, lie.r * 2.0, inside), packed = lie.g * inside, grit = lie.b * inside, ice = lie.a * inside;
        float slope = (texture2D(lying, uv + e * vec2(-1.0, -1.0)).r - texture2D(lying, uv + e).r) * inside; // lit from the top left
        float rough = speck(vSpot * 7.0) - 0.5, wander = sin(vSpot.x * 0.9 + sin(vSpot.y * 0.7) * 2.0) * sin(vSpot.y * 1.1 + sin(vSpot.x * 0.6) * 2.0);
        // Black ice: dark, blue and shiny, with the odd streak of sky in it.
        float shine = smoothstep(0.82, 1.0, sin(vSpot.x * 1.5 + vSpot.y * 2.3 + wander * 1.6)) * 0.5 + smoothstep(0.9, 1.0, sin(vSpot.x * 0.6 - vSpot.y * 1.3 + wander * 2.0)) * 0.6;
        vec3 ground = mix(diffuseColor.rgb, vec3(0.045, 0.11, 0.2) + diffuseColor.rgb * 0.45 + shine * vec3(0.2, 0.3, 0.38), ice * (1.0 - grit * 0.85) * 0.9);
        ground = mix(ground, mix(vec3(0.33, 0.17, 0.07), vec3(0.62, 0.38, 0.17), speck(vSpot * 9.0 + 3.0)), grit * (0.22 + 0.7 * step(0.66, speck(vSpot * 11.0))));
        vec3 white = mix(vec3(0.83, 0.885, 0.97), vec3(0.55, 0.65, 0.79), packed * 0.85) * mix(0.84, 1.0, smoothstep(0.9, 1.35, depth)) * (1.0 + clamp(slope, -0.22, 0.3) * 1.1 + rough * 0.05 * (1.0 - packed));
        white = mix(white, vec3(0.52, 0.37, 0.24), grit * 0.45 * step(0.6, speck(vSpot * 11.0)));
        diffuseColor.rgb = mix(ground, white, smoothstep(0.1, 0.42, depth + rough * 0.12 + wander * 0.03));`)
    }
    return m
  }
  /** leaves: tint for every tree. glow: how brightly everything is lit, 0 to 1. falling: how much snow is in the air, 0 to 1. */
  mood(leaves: number, glow: number, falling: number) {
    this.leaves.color.set(leaves).multiplyScalar(1 + glow * 0.6)
    this.glass.color.set(glow ? 0x6b5a48 : 0xffffff); this.glass.emissive.set(0xffb04a).multiplyScalar(glow)
    this.pools.visible = glow > 0; (this.pools.material as MeshBasicMaterial).opacity = glow ** 2
    this.flakes.material.uniforms.level.value = falling
    this.things.mood(glow); this.glow = glow; this.shine()
  }
  /** Names and the things they are on stand out after dark. */
  private shine() { this.clean.color.setRGB(1 + this.glow * 1.5, 1 + this.glow, 1 + this.glow * 0.5); for (const m of this.names) m.emissive.setScalar(this.glow * 0.75) }
  /** at: what the camera is looking at, for the falling snow. */
  update(dt: number, at: Vector3) {
    this.time += dt
    this.things.update(dt)
    const u = this.flakes.material.uniforms; u.time.value = this.time; u.at.value.copy(at)
    const { dirty } = this.snow
    if (dirty.size) { for (const r of dirty) this.map.addUpdateRange(r * WIDE * 4, WIDE * 4); this.map.needsUpdate = true; dirty.clear() } // a range can't be longer than a row
  }
}

/** Falling snow: a box of dots that goes wherever the camera does, and wraps round so that nobody can tell. */
function flakes() {
  const n = 900, rand = seeded(91), g = new BufferGeometry(), box = 90
  g.setAttribute('position', new BufferAttribute(Float32Array.from({ length: n * 3 }, () => rand() * box), 3))
  g.setAttribute('kind', new BufferAttribute(Float32Array.from({ length: n }, () => rand()), 1))
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, level: { value: 0 }, at: { value: new Vector3() } },
    vertexShader: `uniform float time, level; uniform vec3 at; attribute float kind; varying float a;
      void main() {
        vec3 p = position + vec3(time * 1.6 + sin(time * 0.9 + kind * 40.0) * 0.9, -time * (3.0 + kind * 2.5), time * 0.7);
        p.xz = mod(p.xz - at.xz, ${box}.0) - ${box / 2}.0 + at.xz; p.y = at.y + mod(p.y, 34.0);
        a = kind < level ? 0.85 : 0.0;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        gl_PointSize = projectionMatrix[1][1] * (90.0 + 90.0 * kind) / gl_Position.w;
      }`,
    fragmentShader: `varying float a; void main() { if (a == 0.0) discard; float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(0.95, 0.97, 1.0, a * smoothstep(1.0, 0.45, d)); }`,
  })
  const p = new Points(g, m)
  p.frustumCulled = false; p.renderOrder = 6
  return p
}

/** Painted lettering that lies flat, worn unless it is `fresh`. */
function words(text: string, colour: string, width: number, x: number, z: number, ry: number, y = 0.03, fresh = 0) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, font = 'italic 900 150px Barlow, sans-serif'
  ctx.font = font
  canvas.width = Math.ceil(ctx.measureText(text).width) + 30; canvas.height = 150
  ctx.font = font; ctx.fillStyle = colour; ctx.textBaseline = 'middle'; ctx.fillText(text, 15, 80)
  ctx.globalCompositeOperation = 'destination-out'
  const rand = seeded(text.length * 97 + 5)
  if (!fresh) for (let i = 0; i < canvas.width / 5; i++) ctx.fillRect(rand() * canvas.width, rand() * 150, 3 + rand() * 16, 2 + rand() * 4)
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 4
  const m = new Mesh(new PlaneGeometry(width, width * canvas.height / canvas.width).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map, emissive: 0x000000, emissiveMap: map, transparent: true, depthWrite: false, opacity: fresh ? 1 : 0.85 }))
  m.position.set(x, y + land(z), z); m.rotation.y = ry; m.receiveShadow = true
  return m
}
/** Repairs, laid one way or the other, on any hard ground. */
function patches(b: Batch, colour: number, rand: () => number, n: number, along: boolean, deep = 0.18) {
  for (let i = 0; i < n; i++) {
    const l = 1.2 + rand() * 5.5, w = 0.5 + rand() * 2, x = (rand() - 0.5) * (TILE - (along ? l : w)), z = (rand() - 0.5) * (TILE - (along ? w : l))
    b.quad(shade(colour, 1 - deep + rand() * deep * 2), along ? l : w, along ? w : l, x, z, 0.003 + i * 0.0008)
  }
}
const tileOf = (g: Grid, t: Tile) => { const c = centre(t); return g.at(c.x, c.z) }

function field(g: Grid, t: Tile, rand: () => number) {
  const b = tileOf(g, t)
  b.quad(shade(GRASS, 0.95 + rand() * 0.06), TILE, TILE, 0, 0)
  for (let i = 0; i < 12; i++) b.quad(shade(GRASS, 0.75 + rand() * 0.45), 0.5 + rand() * 1.2, 0.15 + rand() * 0.2, (rand() - 0.5) * 8.5, (rand() - 0.5) * 9.4, 0.007, rand() * 0.5)
}
/** Frozen, with a few scratches from people who can't read. */
function pond(g: Grid, t: Tile, rand: () => number) {
  const b = tileOf(g, t)
  b.quad(shade(POND, 0.97 + rand() * 0.06), TILE, TILE, 0, 0)
  for (let i = 0; i < 5; i++) b.quad(0xd9eef8, 1.5 + rand() * 4, 0.07, (rand() - 0.5) * 5, (rand() - 0.5) * 8, 0.008, rand() * 3)
}
const woods = (kit: Kit) => (g: Grid, t: Tile, rand: () => number) => {
  const c = centre(t)
  tileOf(g, t).quad(shade(GRASS, 0.8), TILE, TILE, 0, 0)
  for (const [x, z] of [[-2.4, -2.6], [2.5, -1.9], [-1.9, 2.4], [2.6, 2.7]]) if (rand() < 0.85) pine(kit, c.x + x + rand() - 0.5, c.z + z + rand() - 0.5, 1.1 + rand() * 0.8)
}
/** Under the buildings. */
function yard(g: Grid, t: Tile) { tileOf(g, t).quad(shade(PAVING, 0.9), TILE, TILE, 0, 0, KERB_HEIGHT) }
/** Everything painted on the roads. It only shows where they have been cleared. */
function markings(g: Grid) {
  const bar = (x: number, z: number, w: number, d: number, colour: Colour = PAINT, y = 0.026) => g.at(x, z).quad(colour, w, d, 0, 0, y)
  for (const { bay } of [GRIT, POST]) for (const s of [-1, 1]) { bar(bay.x, bay.z + s * 3.2, 9.6, 0.26, 0xffbe3d); for (const u of [-1, 1]) bar(bay.x + u * 4.7, bay.z + s * 2.4, 0.26, 1.6, 0xffbe3d) }
  for (const c of COTTAGES) if (at(c.bay.x / TILE, c.bay.z / TILE) === '.') for (const s of [-1, 1]) g.at(c.bay.x, c.bay.z).quad(PAINT, c.side % 2 ? 6 : 0.2, c.side % 2 ? 0.2 : 6, c.side % 2 ? 0 : s * 2.6, c.side % 2 ? s * 2.6 : 0, 0.026)
}

/** More fields, woods and cottages all round. */
function surroundings(kit: Kit) {
  const { ground: g, solid: s, rand, pick } = kit
  for (let r = -OUT; r < ROWS + OUT; r++) for (let c = -OUT; c < COLS + OUT; c++) {
    const rim = c >= 0 && r >= 0 && c < COLS && r < ROWS
    if (rim && at(c, r) !== 'x') continue
    const x = c * TILE, z = r * TILE, b = g.at(x, z)
    b.quad(shade(GRASS, 0.9), TILE, TILE, 0, 0, 0.05)
    if (rim) { // a dry stone wall
      const across = r === 0 || r === ROWS - 1, corner = across && (c === 0 || c === COLS - 1)
      if (!corner) s.at(x, z).box(0x9a948c, across ? TILE : 0.5, 0.9, across ? 0.5 : TILE, { x: across ? 0 : c ? -4.4 : 4.4, z: across ? r ? -4.4 : 4.4 : 0 })
      if (rand() < 0.5) pine(kit, x + (across ? (rand() - 0.5) * 7 : c ? 1.6 : -1.6), z + (across ? r ? 1.6 : -1.6 : (rand() - 0.5) * 7), 1 + rand() * 0.7)
      continue
    }
    const what = rand(), hill = slopeAt(z) !== 0
    if (r % 3 === 0 && what < 0.45 && !hill) { // a cottage, side on
      const w = 6 + rand() * 1.5, wall = pick([0xf2ead8, 0xf0c9b8, 0xbfd9dc, 0xf3dc9c, 0xd9e2c2]), roof = pick([0x6b7280, 0xb5614a, 0x5f6d7c, 0xa8583f]), h = s.at(x, z)
      h.box(wall, w, 3.2, 5.4, { y: 0.05 }).gable(roof, wall, w + 0.5, 2, 6.2, { y: 3.25 }).box(0xa8604a, 0.7, 1.3, 0.7, { x: w / 2 - 0.8, y: 4.6 }).box(pick([0x2f6f9f, 0xc4452f, 0x2f7d5b]), 0.9, 2, 0.1, { y: 0.05, z: 2.72 })
      for (const u of [-w * 0.28, w * 0.28]) kit.glass.at(x, z).box(0x5f8494, 1.1, 1, 0.1, { x: u, y: 1, z: 2.72 })
    } else if (what < 0.86) for (let i = 0; i < 3; i++) pine(kit, x + (rand() - 0.5) * 8, z + (i - 1) * 3 + rand() - 0.5, 1.1 + rand() * 0.9)
  }
}

/** The pools of light that windows and doors make after dark. */
function lights() {
  const spots: [number, number, number, number][] = [
    ...COTTAGES.map((c): [number, number, number, number] => [c.door.x + DIRS[c.side][0], c.door.z + DIRS[c.side][1], 6.5, 0xffc27a]),
    [GRIT.bay.x, 133, 12, 0xffe0a0], [POST.bay.x, 133, 12, 0xffc27a], [TREE.x, TREE.z, 14, 0xffc27a], [25, 157, 9, 0xffc27a], [25, 133, 9, 0xffc27a], [205, 160, 16, 0xa9c4ff],
  ]
  const pools = new InstancedMesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), pool(0xffffff), spots.length), m = new Matrix4()
  spots.forEach(([x, z, r, colour], i) => {
    pools.setMatrixAt(i, lay(m, x, z, r, 0.13 + i * 0.0002)); pools.setColorAt(i, new Color(colour).multiplyScalar(r > 10 ? 0.26 : 0.42))
  })
  pools.frustumCulled = false
  return pools
}

/** Patched tarmac, kerbs, pavements and road markings for one tile of service road. */
function road(g: Grid, t: Tile, rand: () => number) {
  const b = tileOf(g, t), h = TILE / 2, side = (TILE - 2 * KERB) / 2, y = KERB_HEIGHT
  const beside = (d: number) => at(t[0] + DIRS[d][0], t[1] + DIRS[d][1]), all = [0, 1, 2, 3], ways = all.filter(d => beside(d) === '.'), shut = all.filter(d => solid(t[0] + DIRS[d][0], t[1] + DIRS[d][1]))
  const straight = ways.length === 2 && (ways[0] + ways[1]) % 2 === 0, eastWest = ways.includes(0) && ways.includes(2)
  b.quad(shade(TARMAC, 0.97 + rand() * 0.06), TILE, TILE, 0, 0); patches(b, TARMAC, rand, 9, eastWest)
  if (straight) for (const lane of [-2.55, -1.0, 1.0, 2.55]) for (let i = 0; i < 2; i++) { // old tyre streaks
    const l = 2 + rand() * 6, a = (rand() - 0.5) * (TILE - l), o = lane + (rand() - 0.5) * 0.3
    b.quad(shade(TARMAC, 0.72), eastWest ? l : 0.14, eastWest ? 0.14 : l, eastWest ? a : o, eastWest ? o : a, 0.011)
  }
  if (rand() < 0.3) { const x = (rand() - 0.5) * 4, z = (rand() - 0.5) * 4; b.disc(shade(TARMAC, 0.6), 0.48, x, z, 0.012).disc(shade(TARMAC, 1.25), 0.38, x, z, 0.0125).disc(shade(TARMAC, 0.75), 0.3, x, z, 0.013) }

  // Pavement along each closed side, a line along each open one, then each corner.
  for (const d of all) {
    const [dx, dz] = DIRS[d], across = dx !== 0, o = KERB + side / 2
    if (!shut.includes(d)) { if (beside(d) !== '.') b.quad(PAINT, across ? 0.2 : TILE, across ? TILE : 0.2, dx * 4.6, dz * 4.6, 0.014); continue }
    b.quad(shade(PAVING, 0.97 + rand() * 0.06), across ? side : 2 * KERB, across ? 2 * KERB : side, dx * o, dz * o, y)
    b.quad(KERBSTONE, across ? 0.22 : 2 * KERB, across ? 2 * KERB : 0.22, dx * (KERB + 0.11), dz * (KERB + 0.11), y + 0.004)
    for (let i = -3; i <= 3; i++) b.quad(shade(PAVING, 0.84), across ? side - 0.3 : 0.05, across ? 0.05 : side - 0.3, dx * (o + 0.13) + (across ? 0 : i), dz * (o + 0.13) + (across ? i : 0), y + 0.003)
    if (rand() < 0.4) b.quad(shade(TARMAC, 0.5), across ? 0.35 : 0.8, across ? 0.8 : 0.35, dx * (KERB - 0.22), dz * (KERB - 0.22), 0.014) // drain
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const ex = !solid(t[0] + sx, t[1]), ez = !solid(t[0], t[1] + sz), o = KERB + side / 2
    const arc = (cx: number, cz: number, r: number, from: number, to: number, n = 7): XZ[] => Array.from({ length: n + 1 }, (_, i) => { const a = from + (to - from) * i / n; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] })
    if (ex && ez) {
      if (!solid(t[0] + sx, t[1] + sz)) continue
      const a = Math.atan2(-sz, -sx), edge = arc(sx * h, sz * h, side, a - Math.PI / 4, a + Math.PI / 4), inner = arc(sx * h, sz * h, side - 0.22, a + Math.PI / 4, a - Math.PI / 4)
      b.poly(KERBSTONE, [...edge, [sx * h, sz * h]], { y }).poly(PAVING, [...inner, [sx * h, sz * h]], { y: y + 0.004 })
      continue
    }
    b.quad(PAVING, side, side, sx * o, sz * o, y)
    if (ex || ez) b.quad(KERBSTONE, ex ? side : 0.22, ex ? 0.22 : side, ex ? sx * o : sx * (KERB + 0.11), ex ? sz * (KERB + 0.11) : sz * o, y + 0.004)
    else { // outside of a bend: round it off
      const r = 2.6, k = KERB - r, a = Math.atan2(sz, sx), edge = arc(sx * k, sz * k, r, a - Math.PI / 4, a + Math.PI / 4), outer = arc(sx * k, sz * k, r + 0.22, a + Math.PI / 4, a - Math.PI / 4)
      const far = KERB + 0.24, ends: XZ[] = [[sx * k, sz * far], [sx * far, sz * far], [sx * far, sz * k]] // wide enough to cover the straight kerbs
      b.poly(PAVING, [...edge, ...(sx === sz ? ends : ends.reverse())], { y: y + 0.006 }).poly(KERBSTONE, [...edge, ...outer], { y: y + 0.008 })
    }
  }

  const dash = (x: number, z: number, l: number, w: number, ew: boolean) => b.quad(shade(PAINT, 0.88 + rand() * 0.16), ew ? l : w, ew ? w : l, x, z, 0.016)
  if (straight) for (const o of [-2.5, 2.5]) dash(eastWest ? o : 0, eastWest ? 0 : o, 2.4, 0.16, eastWest)
  else if (ways.length > 2) for (const d of ways) { // a junction: give way from the side road
    if (ways.length === 3 ? ways.includes((d + 2) % 4) : d % 2 === 0) continue
    const [dx, dz] = DIRS[d]
    if ([-1, 1].some(s => at(t[0] + dz * s, t[1] + dx * s) === '.' && at(t[0] + dx + dz * s, t[1] + dz + dx * s) === '.')) continue // two roads wide
    for (const row of [0, 0.32]) for (let i = 0; i < 4; i++) { const o = 0.55 + i * 0.85; dash(dx * (h - 0.5 + row) + dz * -o, dz * (h - 0.5 + row) + dx * o, 0.5, 0.14, dz !== 0) }
  }
}

/** The tree in the square. It only gets its lights and its star at Christmas. */
function christmasTree(on: boolean) {
  const b = new Batch(), lit = new Batch(), root = new Group(), ring = (n: number, r: number, turn = 0) => Array.from({ length: n }, (_, i) => { const a = turn + i / n * Math.PI * 2; return { x: Math.cos(a) * r, z: Math.sin(a) * r } })
  b.cylinder(0x7d5d43, 1.35, 0.8, {}, 10).cylinder(0x5b4636, 0.25, 1.2, {}, 6)
  for (let i = 0; i < 4; i++) { // green branches with snow on top of each layer
    const r = 2 - i * 0.45, h = 2.2, y = 0.9 + i * 1.4
    b.cone(shade(0x2f6b45, 0.85 + i * 0.09), r, h, { y, ry: i * 0.4 }, 11).cone(0xeaf0ff, r * 0.86, h * 0.86, { y: y + h * 0.14 + 0.05, ry: i * 0.4 }, 11)
    ring(10 - i * 2, r * 0.93, i * 0.5).forEach((p, k) => lit.blob([0xffd27a, 0x7fd4ff, 0xff9ec0, 0xfff6e4][k % 4], 0.14, { ...p, y: y + 0.18 }))
  }
  lit.poly(0xffe08a, ring(10, 1).map(({ x, z }, i): XZ => i % 2 ? [x * 0.38, z * 0.38] : [x * 0.85, z * 0.85]), { y: 7.45 })
  root.add(b.mesh()); if (on) root.add(lit.mesh(new MeshBasicMaterial({ vertexColors: true }), false))
  root.position.set(TREE.x, land(TREE.z), TREE.z); root.scale.setScalar(1.3)
  return root
}
export function dispose(o: Object3D) {
  o.traverse(c => { const m = c as Mesh; m.geometry?.dispose(); (m as InstancedMesh).isInstancedMesh && (m as InstancedMesh).dispose(); for (const x of [m.material ?? []].flat() as Material[]) { (x as MeshBasicMaterial).map?.dispose(); x.dispose() } })
}
