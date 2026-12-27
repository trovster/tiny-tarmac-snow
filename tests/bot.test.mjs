// The bot has to work every shift, with and without traffic. It takes its time, so tests/bot-quiet.test.mjs runs the empty roads beside this one.
import { bots } from './bots.mjs'
await bots(false)
