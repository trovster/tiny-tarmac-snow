// Lets the bot play whole shifts and prints how it got on: node tests/play.mjs [shift number]. V=1 lists what happened.
import { modules } from './harness.mjs'
const { server, result: [{ Shift, SHIFTS }, { Bot }] } = await modules(['game/Shift', 'game/Bot'])
const DT = 1 / 120, only = process.argv[2]
for (const def of only ? [SHIFTS[only - 1]] : SHIFTS) {
  const shift = new Shift(def), bot = new Bot(shift), jobs = [], n = {}
  let top = 0, quiet = 0
  while (!shift.done && shift.time < 700) {
    shift.step(DT, bot.input(DT)); top = Math.max(top, shift.vehicle.speed)
    quiet += DT; if (quiet > 700) break
    for (const e of shift.events.splice(0)) {
      n[e.type] = (n[e.type] ?? 0) + 1
      if (process.env.V && !['honk'].includes(e.type)) console.log(shift.time.toFixed(1), e.type, e.bill ?? e.cottage?.name ?? '', e.power?.toFixed(1) ?? '', `${e.at.x.toFixed(0)},${e.at.z.toFixed(0)}`)
      if (e.type === 'job' || e.type === 'done') jobs.push(`${def.jobs[jobs.length]} @${shift.time.toFixed(0)}`)
    }
  }
  const { x, z } = shift.vehicle.position
  console.log(def.name.padEnd(13), shift.done ? 'done ' : `STUCK at ${x.toFixed(0)},${z.toFixed(0)} for ${JSON.stringify(shift.target)}`, `${shift.time.toFixed(1)}s of ${def.par}`, `(${jobs.join(', ')})`, `lost ${shift.lost}`, `owed £${shift.owed}`, `top ${top.toFixed(1)} m/s`, `hill ${(shift.gritted * 100).toFixed(0)}%`, JSON.stringify(n))
}
await server.close()
