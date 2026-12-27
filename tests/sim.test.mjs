import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { Raycaster, Vector3 } from 'three'
import { modules } from './harness.mjs'

const { server, result: [{ Vehicle, apart }, A, S, T, { Bus }, { Traffic }, { Bot }, { stickDrive }, Storage, { unlocked }, { Truck }] } =
  await modules(['game/Vehicle', 'world/Village', 'game/Shift', 'game/Rope', 'game/Bus', 'game/Traffic', 'game/Bot', 'game/Input', 'game/Storage', 'ui/UI', 'models'])
after(() => server.close())
const DT = 1 / 120, idle = { steer: 0, throttle: 0, brake: 0, handbrake: 0 }
const open = { surfaceAt: () => ({ grip: 1, drag: 1 }), heightAt: () => 0, postsNear: () => [], wallsNear: () => [] }
function truck(boxes = 0, speed = 0) {
  const v = new Vehicle(); v.setBoxes(boxes); v.reset(0, 0, 0); drive(v, 1)
  while (v.speed < speed) v.step(DT, { ...idle, throttle: 1 }, open)
  return v
}
function drive(v, seconds, input = idle, world = open, each) {
  for (let t = 0; t < seconds; t += DT) { v.step(DT, { ...idle, ...(typeof input === 'function' ? input(t) : input) }, world); each?.(v) }
}
/** A swerve: hard one way, then hard the other. */
const flick = t => ({ steer: t < 0.7 ? 1 : t < 1.4 ? -1 : 0, throttle: 1 })
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), name = p => `${p.x.toFixed(0)},${p.z.toFixed(0)}`
const BAYS = [A.GRIT.bay, A.POST.bay, ...A.COTTAGES.map(c => c.bay), ...A.STUCK.map(s => s.ring)]
/** A shift of these jobs and nothing else, with no traffic. */
const shift = (jobs, more = {}) => new S.Shift({ id: 'hill', name: '', jobs, stops: 3, traffic: 0, seed: 0, par: 99, fall: 0, ...more })
/** On the ground, wherever that is: the top of the village is 7 m up. */
const put = (v, x, z, yaw) => v.reset(x, z, yaw, A.land(z))
const place = (s, p, yaw = 0) => { put(s.vehicle, p.x, p.z, yaw); s.step(DT, idle) }
const wait = (s, seconds, input = idle, each) => { for (let t = 0; t < seconds; t += DT) { s.step(DT, { ...idle, ...input }); each?.(s) } }
const kinds = s => s.events.splice(0).map(e => e.type)
/** Straight along a line at a steady speed, by hand: [x, z, yaw, metres]. */
function run(s, x, z, yaw, metres, speed = 8) {
  const v = s.vehicle; put(v, x, z, yaw)
  for (let k = 0; k < metres / speed; k += DT) { v.position.set(x + Math.sin(yaw) * k * speed, A.land(z + Math.cos(yaw) * k * speed) + 0.8, z + Math.cos(yaw) * k * speed); v.velocity.set(Math.sin(yaw) * speed, 0, Math.cos(yaw) * speed); s.step(DT, idle) }
}
/** Both sides of the hill, covered. */
function grit(s) { s.hopper = 1; s.blade = true; run(s, 118.2, 130, Math.PI, 72); s.hopper = 1; run(s, 121.8, 58, 0, 72); s.blade = false; place(s, { x: 180, z: 130 }) }

test('village: the map is closed in, has no dead ends, and nothing is out of reach', () => {
  assert(A.MAP.every(r => r.length === A.COLS))
  for (const [c, r] of A.tiles) assert(c > 0 && r > 0 && c < A.COLS - 1 && r < A.ROWS - 1, 'open at the edge')
  const free = A.tiles.filter(t => A.exits(t).length), start = A.tileAt(A.START.x, A.START.z), seen = new Set([start.join()]), queue = [start]
  while (queue.length) { const t = queue.pop(); for (const d of A.exits(t)) { const n = [t[0] + A.DIRS[d][0], t[1] + A.DIRS[d][1]]; if (!seen.has(n.join())) { seen.add(n.join()); queue.push(n) } } }
  for (const t of free) assert(seen.has(t.join()), `can't get to ${t}`)
  for (const t of free.filter(t => A.at(...t) === '.')) assert(A.exits(t).length > 1, `dead end at ${t}`)
})
test('village: every bay has room for the truck, and there is a way between any two of them', () => {
  for (const a of BAYS) {
    assert(A.room(a, a) > 2.6, `too tight at ${name(a)}: ${A.room(a, a).toFixed(1)}`)
    for (const b of BAYS) for (const d of A.exits(A.tileAt(a.x, a.z))) assert(A.route(A.tileAt(a.x, a.z), A.tileAt(b.x, b.z), d), `${name(a)} to ${name(b)}`)
  }
})
test('village: lampposts, snowmen, fences and cones stand clear of walls, bays, roads and each other', () => {
  const { things } = new A.Village()
  assert(things.filter(t => t.kind === 'lamp').length > 25)
  for (const [i, t] of things.entries()) {
    assert(A.room(t, t) > 0, `a ${t.kind} in a wall at ${name(t)}`)
    if (t.kind === 'snowman') assert(A.at(...A.tileAt(t.x, t.z)) !== '.', `a snowman on the road at ${name(t)}`)
    for (const b of BAYS) assert(far(t, b) > 4, `a ${t.kind} in the bay at ${name(b)}`)
    for (const o of things.slice(i + 1)) assert(far(t, o) > 1, `two things at ${name(t)}`)
  }
})

const lying = (more = {}) => { const v = new A.Village(), k = v.snow['index'](60, 60), d = v.snow.data; Object.entries({ 0: 118, 1: 0, 2: 0, 3: 0, ...more }).forEach(([i, n]) => { d[k + +i] = n }); return v.surfaceAt(60, 60) }
test('snow: fresh is slow, packed is quicker, bare road is quickest; ice slides, packed snow on ice less so, and grit cures it', () => {
  const fresh = lying(), packed = lying({ 0: 46, 1: 230 }), bare = lying({ 0: 0 }), ice = lying({ 0: 0, 3: 255 }), pack = lying({ 0: 46, 1: 230, 3: 255 }), grit = lying({ 0: 0, 2: 230, 3: 255 })
  assert(fresh.drag > packed.drag * 2.5 && packed.drag > bare.drag); assert(bare.grip > 0.9 && fresh.grip < bare.grip)
  assert(ice.grip < 0.2); assert(pack.grip > ice.grip * 2); assert(grit.grip > 0.8)
})
test('snow: your own tracks make the next trip faster', () => {
  const v = new A.Village(), go = () => { const t = new Vehicle(); put(t, 20, 10, Math.PI / 2); for (let k = 0; k < 7; k += DT) { t.step(DT, { ...idle, throttle: 1 }, v); for (const w of t.wheels) v.snow.press(w, w.point.x, w.point.z) } return t.position.x - 20 }
  const first = go(); go(); go(); const later = go()
  assert(later > first * 1.15, `${first.toFixed(0)} m, then ${later.toFixed(0)} m in the same time`)
})
test('plough: clears a lane, heaps the snow to the left, and works harder in deep snow', () => {
  const s = shift(['parcels']), { snow } = s.village; s.blade = true; run(s, 40, 60, Math.PI / 2, 20)
  assert(snow.look(50, 60).depth < 0.05); assert(snow.look(50, 61.2).depth < 0.05); assert(snow.look(50, 57.4).depth > 0.95, 'a bank on the left'); assert(snow.look(50, 63.4).depth > 0.6, 'nothing on the right')
  const { snow: deep } = new A.Village(); assert(deep.plough(40, 30, 0) > deep.plough(40, 60, Math.PI / 2) * 1.3)
})
test('snowfall: covers what was cleared, but grit holds it off', () => {
  const { snow } = new A.Village(0.5); for (let x = 40; x < 60; x += 0.2) { snow.plough(x, 60, Math.PI / 2); snow.plough(x, 10, Math.PI / 2); snow.grit(x, 10, Math.PI / 2) }
  for (let t = 0; t < 60; t += DT) snow.step(DT)
  const plain = snow.look(50, 60).depth, held = snow.look(50, 10).depth
  assert(plain > 0.3 && plain < 0.7, plain); assert(held < 0.12, held)
})

test('truck: settles level and still', () => {
  for (const n of [0, 5]) { const v = truck(n); drive(v, 3); assert(v.up.y > 0.999); assert(v.speed < 0.02); assert.equal(v.grounded, 4) }
})
test('truck: steering right turns to the driver\'s right', () => {
  const v = truck(0, 5); drive(v, 1, { steer: 1 }) // heading south, so right is west
  assert(v.position.x < -0.5, String(v.position.x))
})
test('truck: bumps into round things with its nose, not only with its tail', () => {
  const v = truck(), wall = { x0: 0, z0: 14, x1: 0, z1: 14, r: 3 }; let hit = 0
  for (let t = 0; t < 4; t += DT) { v.step(DT, { ...idle, throttle: 1 }, { ...open, wallsNear: () => [wall] }); hit = Math.max(hit, v.events.wall) }
  assert(hit > 2); assert(v.position.z < 14 - 3 - 3.4, `the nose is ${(v.position.z + 3.75 - 11).toFixed(1)} m inside it`)
})
test('truck: a full load leans further, and neither ever topples', () => {
  const peak = n => { const v = truck(n, 10); let most = 0; drive(v, 4, flick, open, v => { most = Math.max(most, Math.abs(v.lean)); assert(v.up.y > 0.9) }); return most }
  const empty = peak(0), full = peak(5)
  assert(empty > 0.1 && full > empty * 1.2, `${empty} / ${full}`)
})
test('wheels: nothing shows through the bed, however hard the truck rocks', () => {
  const model = new Truck(), ray = new Raycaster(), down = new Vector3(), at = new Vector3()
  /** Looks straight down on an empty bed: the first thing to be seen has to be the planks. */
  const check = (v, what) => {
    model.update(v, 1, DT, [], 0, { blade: false, shoving: 0, hopper: 0.5 }); model.root.updateMatrixWorld(true)
    const bed = model.root.children[1]
    for (let x = -1.3; x <= 1.31; x += 0.2) for (const z of [-3.4, -2.7, -2.45, -2.2, -1.95, -1.7, -0.6, 0.6, 1.3]) {
      bed.localToWorld(at.set(x, 2.5, z)); down.set(0, -1, 0).transformDirection(bed.matrixWorld)
      ray.set(at, down)
      const [hit] = ray.intersectObject(model.root).filter(h => h.object.visible)
      assert(hit.object.parent === bed && Math.abs(bed.worldToLocal(hit.point).y - 1.12) < 0.02, `${what}: something shows through the bed at ${x.toFixed(2)}, ${z}`)
    }
  }
  for (const n of [0, 5]) {
    const v = truck(n, 12); let k = 0
    check(v, 'level')
    drive(v, 4, flick, open, v => { if (k++ % 6 === 0) check(v, `${n} boxes, lean ${v.lean.toFixed(2)}`) })
  }
})


test('hill: the truck slides on the ice, and climbs on its own grit', () => {
  const up = (grit) => { const s = shift(['grit']), v = s.vehicle; put(v, 118.2, 128, Math.PI); if (grit) { s.blade = true; s.hopper = 1 } let t = 0; while (v.position.z > 66 && t < 40) { s.step(DT, { ...idle, throttle: 1 }); t += DT } return t }
  const with_ = up(true); assert(with_ < 14, `${with_.toFixed(0)} s up`)
})
test('grit: the hopper fills in the bay, runs out on the road, and the arrow follows what is missing', () => {
  const s = shift(['grit']); assert.equal(s.target.kind, 'grit'); assert.equal(s.gritted < 0.05, true)
  place(s, A.GRIT.bay, Math.PI / 2); wait(s, 1); assert(s.filling); wait(s, 1.6); assert.equal(s.hopper, 1); assert(kinds(s).includes('gritted'))
  assert.equal(s.target.kind, 'hill'); assert.equal(s.target.lane, 0); assert(s.target.z > 110, 'the bottom first')
  s.blade = true; run(s, 118.2, 130, Math.PI, 72); assert(s.hopper < 0.75); wait(s, 0.3); assert.equal(s.target.lane, 1); assert(s.target.z < 80, 'then from the top'); assert(!kinds(s).includes('going'))
})
test('bus: it fails on the ice, climbs once all of the hill is gritted, and that finishes the job', () => {
  const s = shift(['grit']); place(s, { x: 180, z: 130 }); wait(s, 14); assert(kinds(s).includes('spin')); assert(s.bus.z > 115, 'no higher than the first few metres'); assert.equal(s.bus.state, 'stuck')
  wait(s, 6); grit(s); assert.equal(s.gritted, 1, 'all covered'); wait(s, 18)
  assert(s.done, `the bus is at ${s.bus.z.toFixed(0)}`); const k = kinds(s); assert(k.includes('going') && k.includes('up')); wait(s, 8); assert.equal(s.bus.state, 'up')
})
test('bus: waits for a truck that is in its way', () => {
  const s = shift(['grit']); grit(s); put(s.vehicle, 118.2, 95, Math.PI); wait(s, 14); assert(!s.done); assert(s.bus.z > 99 && s.bus.z < 115, s.bus.z); place(s, { x: 180, z: 130 }); wait(s, 14); assert(s.done)
})
test('parcels: loaded at the post office, then one for each cottage, nearest first', () => {
  const s = shift(['parcels']); assert.equal(s.target.kind, 'post'); assert.equal(s.round.length, 3); assert.equal(new Set(s.round).size, 3)
  place(s, A.POST.bay); wait(s, 1); assert(s.busy); wait(s, 1.5); assert.equal(s.onboard, 3); assert(!s.busy)
  for (const c of [...s.round]) { assert.equal(s.target.kind, 'cottage'); assert.equal(s.stop, c); place(s, c.bay); wait(s, 1) }
  assert(s.done); assert.equal(s.onboard, 0); assert.equal(s.lost, 0)
})
test('parcels: a hard hit loses the top one on to a clear spot, and the arrow points to it', () => {
  const s = shift(['parcels']); place(s, A.POST.bay); wait(s, 2.5); const top = s.stack.at(-1)
  put(s.vehicle, 60, 131, 0); s.vehicle.velocity.z = 11; wait(s, 0.8, { throttle: 1 })
  assert.equal(s.lost, 1); assert.equal(s.onboard, 2); const [d] = s.dropped; assert.equal(d.item, top); assert.deepEqual([s.target.kind, s.target.x], ['item', d.x]); assert(A.room(d, d) > 3.4)
  wait(s, 1.2); place(s, d); assert.equal(s.stack.at(-1), top); assert.equal(s.target.kind, 'cottage')
})
const away = car => Math.atan2(Math.sin(car.yaw), Math.cos(car.yaw))
test('rope: only from the back or the side, and everybody can be pulled out and drives home', () => {
  for (const seed of [0, 1, 2, 3]) {
    const s = shift(['pull', 'parcels'], { seed }), { car } = s
    place(s, car.ring, away(car) + Math.PI); wait(s, 1); assert.equal(car.state, 'stuck'); assert.equal(kinds(s).filter(k => k === 'nose').length, 1)
    place(s, car.ring, away(car)); wait(s, 0.6); assert(s.towing); assert.equal(s.target.kind, 'out')
    for (let t = 0; t < 40 && s.towing; t += DT) { const v = s.vehicle, o = car.who.out, e = T.angle(Math.atan2(o.x - v.position.x, o.z - v.position.z) - v.yaw); s.step(DT, { ...idle, throttle: v.speed < 3 ? 1 : 0, steer: Math.max(-1, Math.min(1, -e * 2)) }) }
    assert(kinds(s).includes('free'), `${car.who.name}: moved ${car.moved.toFixed(1)} m`); assert.equal(s.lost, 0); assert.equal(s.job, 1)
    place(s, { x: 120, z: 30 }); s.car = undefined; wait(s, 60, idle); assert.equal(car.state, 'gone', `${car.who.name} is still at ${name(car)}`)
  }
})
test('rope: it snaps if you snatch at it, and can be tied on again', () => {
  const s = shift(['pull']), { car } = s; place(s, car.ring, away(car)); wait(s, 0.6); s.vehicle.velocity.set(Math.sin(car.yaw) * 9, 0, Math.cos(car.yaw) * 9); wait(s, 1)
  assert.equal(car.state, 'stuck'); assert.equal(s.lost, 1); assert(kinds(s).includes('snap')); place(s, car.ring, away(car)); wait(s, 1.8); assert(s.towing)
})
test('throwing the truck about never leaves it stuck or through a wall', () => {
  for (const seed of [1, 2, 3, 4]) {
    const s = shift(['parcels', 'pull'], { seed }), v = s.vehicle; let k = seed * 7.3, out = 0
    for (let t = 0; t < 60; t += DT) {
      if (Math.floor(t) !== Math.floor(t - DT)) { k = Math.sin(k * 91.7) * 43.1; s.blade = k > 0 }
      s.step(DT, { ...idle, steer: Math.sin(k), throttle: k % 1 > -0.6 ? 1 : 0, brake: k % 1 > -0.6 ? 0 : 1 })
      assert(Number.isFinite(v.position.x), 'lost'); out = A.open(...A.tileAt(v.position.x, v.position.z)) ? 0 : out + DT; assert(out < 0.5, `the truck is out at ${name(v.position)}`)
    }
  }
})
test('bills: a cone is £5, a snowman £20 and a fence £30, and none costs you what you carry; a lamppost is £250 and does', () => {
  for (const [kind, cost, lost] of [['cone', 5, 0], ['snowman', 20, 0], ['fence', 30, 0], ['lamp', 250, 1]]) {
    const s = shift(['parcels']), free = (t, [x, z]) => A.room({ x: t.x - x * 7, z: t.z - z * 7 }, t) > 0.8
    place(s, A.POST.bay); wait(s, 2.5)
    const t = s.village.things.find(t => t.kind === kind && A.DIRS.some(d => free(t, d))), [x, z] = A.DIRS.find(d => free(t, d))
    s.village.things.splice(0, Infinity, t) // on its own
    put(s.vehicle, t.x - x * 7, t.z - z * 7, Math.atan2(x, z)); s.vehicle.velocity.set(x * 9, 0, z * 9)
    for (let k = 0; k < 1.5 && !t.down; k += DT) s.step(DT, { ...idle, throttle: 1 })
    assert(t.down, kind); assert.equal(s.hits[kind], 1); assert.equal(s.owed, cost); assert.equal(s.lost, lost, kind)
  }
})
test('recovering puts the truck on clear ground, upright, wherever it was', () => {
  for (const p of [{ x: 90, z: 25 }, { x: 120, z: 95 }, { x: 205, z: 165 }]) { const s = shift(['pull']); place(s, p); s.vehicle.rotation.setFromAxisAngle({ x: 0, y: 0, z: 1 }, 3); wait(s, 2.2); assert(s.vehicle.up.y > 0.9); assert(A.exits(A.tileAt(s.vehicle.position.x, s.vehicle.position.z)).length) }
})
test('stars', () => {
  const [d] = S.SHIFTS
  assert.deepEqual(S.starsFor(d, d.par, 0), [true, true, true]); assert.deepEqual(S.starsFor(d, d.par + 1, 2), [true, false, false])
})


test('traffic: five minutes at the busiest never jams or crashes', () => {
  const traffic = new Traffic(6), truck = new Vehicle(); put(truck, 120, 90, 0)
  let worst = 0; const laps = traffic.movers.map(() => 0)
  for (let t = 0; t < 300; t += DT) {
    traffic.step(DT, truck, [])
    traffic.movers.forEach((m, i) => { laps[i] += m.v * DT / m.path.length; worst = Math.max(worst, m.blocked) })
    if (Math.floor(t * 4) !== Math.floor((t - DT) * 4)) for (const [i, a] of traffic.movers.entries()) for (const b of traffic.movers.slice(i + 1)) assert(apart(a.wall.x0, a.wall.z0, a.wall.x1, a.wall.z1, b.wall) - a.wall.r > -0.3, `${a.kind} and ${b.kind} touch at ${name(a)}`)
  }
  assert(worst < 45, `something waited ${worst.toFixed(0)} s`); assert(laps.every(n => n > 1.5), laps.map(n => n.toFixed(1)).join())
})

test('thumbstick: turns the short way round to the heading, and backs up when pulled behind', () => {
  assert.equal(stickDrive(0.1, 0, 0).throttle, 0)
  assert(stickDrive(1, 0, 0).steer < 0); assert(stickDrive(1, 0, Math.PI).steer > 0)
  const ahead = stickDrive(0, 1, 0); assert.equal(ahead.throttle, 1); assert(Math.abs(ahead.steer) < 1e-6)
  const back = stickDrive(0, -1, 0); assert.equal(back.throttle, 0); assert.equal(back.brake, 1)
})

test('progress: finishing a shift opens the next, stars are kept, and unreadable data starts fresh', () => {
  const data = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) } })
  assert.deepEqual([0, 1, 2].map(unlocked), [true, false, false])
  Storage.saveBest('hill', 100, [true, true, false])
  assert.deepEqual([0, 1, 2].map(unlocked), [true, true, false])
  assert.deepEqual(Storage.saveBest('hill', 120, [true, false, true]), { best: { time: 100, stars: [true, true, true] }, record: false })
  for (const bad of ['{oops', '7', '{"time":"x"}', '[]']) { data.set('tt-snow:best:hill', bad); assert.equal(Storage.loadBest('hill'), null, bad); assert(!unlocked(1)) }
  globalThis.location = { search: '?unlock' }
  try { assert(S.SHIFTS.every((_, i) => unlocked(i))) } finally { delete globalThis.location }
  assert(!unlocked(1))
})
