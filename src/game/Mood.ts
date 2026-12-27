import { Color, DirectionalLight, HemisphereLight, PCFShadowMap, Vector3 } from 'three'
import type { Scene, WebGLRenderer } from 'three'
import type { ShiftId } from './Shift'

interface Mood { sun: number; power: number; from: [number, number, number]; sky: number; earth: number; fill: number; back: number; leaves: number; glow: number; haze: string; falling: number }
/** The light for each shift. `from` is where the sun is; `haze` tints the edges of the picture (style.css); `falling` is how much snow is in the air. */
const MOODS: Record<ShiftId, Mood> = {
  hill: { sun: 0xffe0b4, power: 2.9, from: [-0.8, 0.8, -0.45], sky: 0xa9c4f0, earth: 0x8a90b0, fill: 1.35, back: 0xb8cbe6, leaves: 0x4f8a62, glow: 0, haze: '#a9c3e8', falling: 0.12 },
  round: { sun: 0xfff4e2, power: 2.5, from: [0.55, 1.05, -0.45], sky: 0xb4d2f4, earth: 0x9aa4bc, fill: 1.4, back: 0xc4d8ec, leaves: 0x4a8a64, glow: 0, haze: '#8fbbe4', falling: 0.06 },
  stuck: { sun: 0xffa27a, power: 2.5, from: [-0.95, 0.5, -0.3], sky: 0xb0a0dc, earth: 0x8a78a0, fill: 1.4, back: 0xb79ac0, leaves: 0x5a7a68, glow: 0.25, haze: '#c0688c', falling: 0.16 },
  night: { sun: 0x86a6e8, power: 0.75, from: [-0.5, 1.1, -0.5], sky: 0x5f7cc0, earth: 0x2f3a68, fill: 0.85, back: 0x141f42, leaves: 0x4f7a78, glow: 1, haze: '#0a1330', falling: 1 },
  christmas: { sun: 0xffdcc4, power: 1.15, from: [0.66, 0.95, -0.42], sky: 0x9fb2ea, earth: 0x5a5f8c, fill: 1.05, back: 0x4a5f96, leaves: 0x3f7a58, glow: 0.7, haze: '#33468a', falling: 0.6 },
}

export class Light {
  private sun = new DirectionalLight()
  private sky = new HemisphereLight()
  private from = new Vector3()
  private scene: Scene
  current: Mood = MOODS.hill
  constructor(scene: Scene, renderer: WebGLRenderer) {
    this.scene = scene
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap
    this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(2048)
    this.sun.shadow.normalBias = 0.05; this.sun.shadow.bias = -0.0004; this.sun.shadow.radius = 1
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 170
    scene.add(this.sun, this.sun.target, this.sky)
  }
  set(id: ShiftId) {
    const m = this.current = MOODS[id]
    this.sun.color.set(m.sun); this.sun.intensity = m.power; this.from.set(...m.from).normalize()
    this.sky.color.set(m.sky); this.sky.groundColor.set(m.earth); this.sky.intensity = m.fill
    this.scene.background = new Color(m.back)
    document.documentElement.style.setProperty('--haze', m.haze); document.body.dataset.mood = id
    return m
  }
  /** Keeps the shadows sharp by covering only what can be seen. Moves in whole texels so edges don't crawl. */
  follow(focus: Vector3, reach: number) {
    const c = this.sun.shadow.camera, size = Math.ceil(reach / 4) * 4, texel = size * 2 / 2048
    if (c.right !== size) { c.right = c.top = size; c.left = c.bottom = -size; c.updateProjectionMatrix() }
    this.sun.target.position.set(Math.round(focus.x / texel) * texel, focus.y, Math.round(focus.z / texel) * texel)
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.from, 85)
  }
}
