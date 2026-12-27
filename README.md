![Tiny Tarmac: Snow Drift, a red truck with a yellow snow plough clearing a village lane](public/assets/img/og-image.jpg)

# Tiny Tarmac: Snow Drift

> **Black ice, cold deliveries.**

[![Play Tiny Tarmac: Snow Drift](play-the-game.svg)](https://tiny-tarmac-snow.games.trovster.com/)
<br>
[Find out more](https://games.trovster.com/tiny-tarmac-snow/)

The truck from [Tiny Tarmac](https://github.com/trovster/tiny-tarmac) has gained a snow plough, and just in time. The village is buried, the hill is a sheet of black ice, and everybody has something in the post.

Follow the arrow: white means something to pick up, yellow means somewhere to take it. Stop in the yellow ring. There are three kinds of job.

- **Grit the hill.** Fill up under the chute at the barn, lower the plough and drive up one side of the hill and down the other. The plough clears the snow, and the grit melts the ice under it. When there are no gaps left, the bus that has been spinning its wheels at the bottom climbs to the square.
- **Parcels.** Load up at the post office and drop one at each cottage.
- **Stuck cars.** Stop with your back to a car in a drift to tie on a rope, then pull gently. Snatch at it and the rope snaps.

The snow remembers everything you do to it.

- **Fresh snow** is slow and soft. **Your own tracks pack it down**, so every route is faster the second time, and faster again the third.
- **The plough** clears a lane to the tarmac and leaves a bank on the left. Deep snow is hard work, so it slows you down.
- **Black ice** is under the snow on the hill, and here and there on the lanes. Ploughing alone uncovers it. Grit cures it.
- **When it snows**, it covers what you have cleared. Grit holds it off.

A hard knock throws your top parcel into the snow, and you have to go back for it. Whatever you flatten goes on the bill: a cone is £5, a snowman £20, a fence £30 and a lamppost £250.

There are three stars a shift: finish it, beat the bot's time, and lose nothing. A snapped rope counts as something lost. There are five shifts, and finishing one opens the next.

| Shift | Jobs |
| --- | --- |
| Gritty Start | Grit the hill, and get the bus up it |
| Cold Call | Parcels for five cottages |
| Stuck Fast | A stuck car, three parcels and another stuck car |
| White Night | The hill, a stuck car and four parcels, in the dark, while it snows |
| Christmas | Presents, the hill, a stuck car and more presents |

## Controls

| | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← → or A D | Pads, bottom left (or a thumbstick, in the pause menu) |
| Drive / brake and reverse | ↑ ↓ or W S | Pedals, bottom right |
| Plough and grit up or down | E or Enter, or click the button | Button |
| Handbrake | Space | Pedal |
| Horn | H | Tap the screen |
| Lights on or off | L | – |
| Reset to the nearest clear spot | R | Button |
| Pause / mute | P or Escape / M | Buttons |

It plays on iPhones, iPads and desktops, and works offline once it has loaded.

## Development

```bash
npm install
npm run dev          # http://localhost:5173/
npm test             # the village, the snow, the truck, all three jobs, the bus, the traffic and the bot
npm run build
node tests/play.mjs  # the bot works every shift and reports its time
```

`?unlock` opens every shift, `?shift=3` starts one, and `?touch=1` shows the touch controls on a desktop.

Three.js, TypeScript and Vite; every model is built in code. The simulation draws nothing, so the tests replay whole shifts:

- `src/world/Map.ts` is the map, one character for each 10 m tile, and the shape of the hill. `Village.ts` adds the walls, bays, cottages and things to run over.
- `src/world/Snow.ts` is the snow: how deep, how packed, how gritted and how icy it is, for every 40 cm of the village. The truck, the plough and the snowfall change it, and the picture is drawn from the same numbers.
- `src/game/Shift.ts` has the shifts and the rules, `Bus.ts` the bus, `Rope.ts` the stuck cars, `Traffic.ts` everyone else, and `Bot.ts` the driver who sets the times to beat and plays behind the title.
- `src/world/Scenery.ts` and `Buildings.ts` draw the village, and `src/models.ts` the truck, the traffic and the parcels.

Which cottages and which cars come up comes from each shift's `seed`. After changing a seed or the map, run `node tests/play.mjs` and set the shift's `par` a little above the bot's time.

See `docs/artwork.md` to regenerate the icons, logo and launch images (`npm run artwork`).
