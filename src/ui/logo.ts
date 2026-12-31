/** A parcel tied with ribbon, with its top left corner at (x, y). */
const parcel = (x: number, y: number, w: number, h: number, paper: string, ribbon: string) => `<g transform="translate(${x} ${y})"><rect width="${w}" height="${h}" rx="4" fill="${paper}"/><path fill="${ribbon}" stroke-width="3.5" d="M${w * 0.4} 0h11v${h}h-11zM0 ${h * 0.4}h${w}v10H0z"/></g>`
/** The truck's load: parcels of all sizes, piled up. */
const PARCELS = ([[26, -8, 44, 38, 1, 1], [8, 26, 52, 44, 0, 2], [64, 18, 42, 46, 0, 0], [110, 38, 38, 36, 1, 2], [4, 70, 50, 48, 0, 0], [58, 64, 50, 54, 1, 1], [112, 74, 40, 44, 0, 1]] as const)
  .map(([x, y, w, h, p, r]) => parcel(x, y, w, h, ['#c4925a', '#d9ac74'][p], ['#df3b30', '#f3ead6', '#7fb2dd'][r])).join('')
const FONT = 'font-family="Barlow, sans-serif" font-weight="900" font-style="italic"'
/** The truck seen from the side, about 250 × 175, wheels on y = 175. */
const truck = (load: string) => `
  <g stroke="#1d1e23" stroke-width="7" stroke-linejoin="round">
    ${load}
    <path fill="#df3b30" d="M4 118h148V52q0-12 12-12h38q12 0 18 10l22 40q4 7 4 16v38H4z"/>
    <path fill="#9fd0d8" d="M174 58h24q7 0 10 6l14 26h-48z"/>
    <path fill="#fff" stroke-width="5" d="M234 108h12v16h-12z"/><path fill="none" stroke-width="5" d="M8 131h142"/>
    <path fill="#ffbe3d" d="M250 96q-13 40 14 78h14q-27-38-12-78z"/><path stroke-width="8" d="M232 146h18"/><circle cx="48" cy="148" r="24" fill="#2f3138"/><circle cx="196" cy="148" r="24" fill="#2f3138"/><circle cx="48" cy="148" r="8" fill="#f3ead6"/><circle cx="196" cy="148" r="8" fill="#f3ead6"/>
  </g>`
/** Snowflakes falling over the truck on the icon: x, y and size. */
const FLAKES = `<g fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round">${[[14, -44, 13], [92, -50, 11], [168, -18, 13], [204, -54, 15], [262, -38, 11], [242, 18, 13], [272, 58, 9]]
  .map(([x, y, r]) => `<g transform="translate(${x} ${y})">${[0, 60, 120, 180, 240, 300].map(a => `<path transform="rotate(${a})" d="M0 0V${-r}M${-r * 0.32} ${-r * 0.95}L0 ${-r * 0.62}L${r * 0.32} ${-r * 0.95}"/>`).join('')}</g>`).join('')}</g>`
/** The app icons: the loaded truck and its plough, about 282 × 196, from y = -20: the truck is where Tiny Tarmac's icon has it, and a tall load goes over the top. */
export const ICON = truck(PARCELS) + FLAKES
/** The tagline, and again with a narrower outline: the wide one alone leaves see-through specks inside letters like o. The words are a little closer together than usual, or there would be more between them. */
const outlined = (text: string) => text + text.replace('stroke-width="14"', 'stroke-width="7"')
/** The title lockup: road-sign slabs, the truck, and a plate for the game's name, in the yellow of TINY. All but the truck's load and the words is the same on every Odd Job. */
export const LOGO = `<svg class="logo-art" viewBox="0 -20 1000 620" role="img" aria-label="Tiny Tarmac: Snow Drift">
  <g transform="rotate(-3 500 300)">
    <g fill="#fff" stroke="#fff" stroke-width="34" stroke-linejoin="round"><path d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/><g transform="translate(560 27)"><path d="M2 40 30-12h70l54 50 50-2 46 66h34v60H4z"/></g><path d="M196 414h610l-14 102H182z"/></g>
    <path fill="#26272d" d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/>
    <path fill="#34353d" d="M66 372h880l-8 52H18l4-24z"/>
    <g fill="#f3ead6"><path d="M66 387h70l-2 12H64zM186 387h70l-2 12h-70zM306 387h70l-2 12h-70zM426 387h70l-2 12h-70zM546 387h70l-2 12h-70zM666 387h70l-2 12h-70zM786 387h70l-2 12h-70z"/></g>
    <g ${FONT}>
      <text x="92" y="190" font-size="156" fill="#ffbe3d" textLength="372" lengthAdjust="spacingAndGlyphs">TINY</text>
      <text x="58" y="364" font-size="216" fill="#fff" textLength="872" lengthAdjust="spacingAndGlyphs">TARMAC</text>
    </g>
    <g transform="translate(562 26)">${truck(PARCELS)}</g>
    <path fill="#ffbe3d" stroke="#26272d" stroke-width="10" stroke-linejoin="round" d="M196 416h610l-14 100H182z"/>
    <text x="494" y="497" text-anchor="middle" ${FONT} font-size="90" fill="#26272d" textLength="490" lengthAdjust="spacingAndGlyphs">SNOW DRIFT</text>
    ${outlined(`<text x="494" y="578" text-anchor="middle" ${FONT} font-size="44" fill="#fff6e4" stroke="#26272d" stroke-width="14" word-spacing="-3" stroke-linejoin="round" paint-order="stroke">Black ice, cold deliveries.</text>`)}
  </g></svg>`
