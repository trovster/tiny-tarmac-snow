import { PerspectiveCamera, Vector3 } from 'three'
import { land } from '../world/Map'
import type { Vehicle } from './Vehicle'

const TILT = 15 * Math.PI / 180, FOV = 40, LOW = 40, HIGH = 53, TOP_SPEED = 14.5
const VIEW = 2 * Math.tan(FOV / 2 * Math.PI / 180) // metres seen from top to bottom, per metre of height
const NARROWEST = 25 // always show at least this many metres across, so portrait pulls back

const ease = (t: number) => t * t * (3 - 2 * t)

/** Looks down on the truck, north up. Rises with speed and looks ahead. */
export class Overhead {
  readonly camera = new PerspectiveCamera(FOV, 1, 8, 260)
  readonly focus = new Vector3()
  /** How far away the edge of the picture is (m), for fitting shadows. */
  reach = 30
  private height = LOW
  private lead = new Vector3()
  private jolt = 0
  private aspect = 1
  resize(width: number, height: number) { this.aspect = width / height; this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix() }
  shake(amount: number) { this.jolt = Math.min(1.1, Math.max(this.jolt, amount)) }
  /** Something to turn to look at, like the bus on the hill. */
  look?: { x: number; z: number }
  private seen = { x: 0, z: 0 }
  private turned = 0
  /** aside: share of the picture's width to shift the truck to the right, for the title screen. Next to nothing, on a tall screen, moves it up between the logo and the shifts. */
  update(v: Vehicle, at: Vector3, dt: number, aside = 0, snap = false) {
    const k = snap ? 1 : 1 - Math.exp(-1.6 * dt), speed = Math.min(1, v.speed / TOP_SPEED)
    const height = Math.max(LOW + (HIGH - LOW) * speed, NARROWEST / (VIEW * this.aspect))
    this.height += (height - this.height) * k
    this.lead.lerp(new Vector3(v.velocity.x, 0, v.velocity.z).multiplyScalar(0.62), k)
    const deep = this.height * VIEW, wide = deep * this.aspect
    this.reach = Math.hypot(deep, wide) / 2 + 4
    // On a narrow screen don't look so far to the side that the truck leaves the picture.
    const lx = Math.max(-wide * 0.3, Math.min(wide * 0.3, this.lead.x)), lz = Math.max(-deep * 0.28, Math.min(deep * 0.28, this.lead.z))
    this.focus.set(at.x + (aside ? lx * 0.3 : lx) - wide * aside, 0, at.z + (aside ? aside < 0.01 ? deep * 0.09 : 0 : lz))
    this.turned = snap ? 0 : this.turned + ((this.look ? 1 : 0) - this.turned) * (1 - Math.exp((this.look ? -1.1 : -2.5) * dt))
    if (this.look) { const { x, z } = this.look; this.seen = { x, z } }
    this.focus.lerp(new Vector3(this.seen.x, 0, this.seen.z), ease(this.turned))
    this.focus.y = land(this.focus.z)
    this.jolt *= Math.exp(-5 * dt)
    const t = performance.now() / 1000, sx = Math.sin(t * 61) * this.jolt * 0.5, sz = Math.cos(t * 47) * this.jolt * 0.5
    this.camera.position.set(this.focus.x + sx, this.focus.y + Math.cos(TILT) * this.height, this.focus.z + Math.sin(TILT) * this.height + sz)
    this.camera.lookAt(this.focus.x + sx, this.focus.y, this.focus.z + sz)
  }
}
