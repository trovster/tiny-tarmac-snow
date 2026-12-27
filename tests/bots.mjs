import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

export async function bots(quiet) {
  const { server, result: [S, { Bot }] } = await modules(['game/Shift', 'game/Bot']), DT = 1 / 120
  after(() => server.close())
  for (const base of S.SHIFTS) test(`the bot works ${base.name}${quiet ? ' on empty roads' : ''} in the par time, without losing anything`, () => {
    const def = quiet ? { ...base, traffic: 0 } : base, s = new S.Shift(def), bot = new Bot(s)
    while (!s.done && s.time < def.par * 2) s.step(DT, bot.input(DT))
    assert(s.done, 'not finished'); assert.equal(s.lost, 0); assert.equal(s.owed, 0); assert(s.time <= def.par, `par ${def.par} but the bot took ${s.time.toFixed(1)}`)
    if (!quiet) assert(s.time > def.par * 0.85, `par ${def.par} is too easy: the bot took ${s.time.toFixed(1)}`)
  })
}
