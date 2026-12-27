import { ArrowDown02Icon, ArrowLeft01Icon, ArrowRight01Icon, ArrowUp02Icon, HandIcon, PauseIcon, PlayIcon, RefreshIcon, VolumeHighIcon, VolumeMute02Icon } from '@hugeicons/core-free-icons'

type Icon = readonly (readonly [string, { readonly [key: string]: string | number }])[]
/** Hugeicons are `[tag, attributes][]` trees: render one to an inline SVG string that inherits `currentColor` and the font size. */
const svg = (icon: Icon) =>
  `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" aria-hidden="true" focusable="false">${icon
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${v}"`).join(' ')}/>`)
    .join('')}</svg>`

export const icons = {
  pause: svg(PauseIcon), play: svg(PlayIcon), sound: svg(VolumeHighIcon), muted: svg(VolumeMute02Icon), reset: svg(RefreshIcon),
  left: svg(ArrowLeft01Icon), right: svg(ArrowRight01Icon), up: svg(ArrowUp02Icon), down: svg(ArrowDown02Icon), handbrake: svg(HandIcon),
  star: '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.5l-5.8 3.1 1.1-6.4-4.7-4.6 6.5-.9z"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" d="M7 11V8a5 5 0 0 1 10 0v3"/><rect x="4" y="10.5" width="16" height="11" rx="2" fill="currentColor"/></svg>',
  // A parcel with tape coloured by --c, a car in a drift, the plough and a heap of grit.
  parcel: '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path fill="#c79a62" d="M2 5.5h20V21H2z"/><path fill="var(--c)" d="M10 5.5h4V21h-4zM2 11h20v3.6H2z"/><path fill="#26272d" opacity=".25" d="M2 18.6h20V21H2z"/></svg>',
  car: '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><g transform="rotate(14 12 12)"><path fill="currentColor" d="M1 11.4h4l3-5h7.4l3.4 5H23v5.4H1z"/><circle cx="6.4" cy="17.4" r="2.5" fill="currentColor"/><circle cx="17.6" cy="17.4" r="2.5" fill="currentColor"/></g><path fill="#fff" d="M9 24q2-5 6-4.6 1-4 5-3.4 4 .6 4 4v4z"/></svg>',
  plough: '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path fill="currentColor" d="M1.5 5.5h13v6h-13zM14 7.5h4.4v2.6H14z"/><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M18 3.4q-3 6.6 3.4 14.2"/><path fill="currentColor" d="M1 20.4h22v2H1z"/><circle cx="5.6" cy="13.6" r="3" fill="currentColor"/><circle cx="12" cy="13.6" r="3" fill="currentColor"/></svg>',
  grit: '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path fill="#c98a4c" d="M1 20q4.500-4 7-9 4-7 8 0 2.500 5 7 9z"/><path fill="#7a4f28" d="M8 14h2v2H8zM13 11h2v2h-2zM12.500 16.500h2v2h-2zM17 15.500h2v2h-2zM5 17.500h2v2H5z"/></svg>',
}
