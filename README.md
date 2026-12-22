# Delve Too Deep

### [▶ Play it now: c-daneel.github.io/delve-too-deep](https://c-daneel.github.io/delve-too-deep/)

A comical endless-descent arcade game. You're a dwarf with a big beard, a mining helmet and a very fast drill.
Dive head-first into the pit and drill down as fast as you can. Steer to grab ores, gems and fossils, and dodge
quartz, TNT, lava and cave monsters. It keeps going deeper until you die.

## Play

- **Online:** https://c-daneel.github.io/delve-too-deep/
- **Locally:** just open `index.html` in a browser. There's no build step and no dependencies.

## Controls

| Action | Keys |
| --- | --- |
| Steer | ← → or A / D (touch: hold left/right half of the screen) |
| Start / restart | Space, Enter, or tap |
| Pause | P / Esc |
| Mute | M |

## What's down there

- **Ores** (by depth & value): Coal → Copper → Tin → Iron → Lead → Nickel → Cobalt → Silver → Titanium → Gold → Platinum
- **Gems:** Amethyst, Topaz, Garnet, Aquamarine, Opal, Emerald, Sapphire, Ruby, Diamond, Painite
- **Fossils:** older the deeper you go, from a Pleistocene mammoth tusk down to a 3.5-billion-year-old stromatolite.
  Discoveries are saved to your Fossil Museum.
- **Layers:** Topsoil, Clay, Limestone, Granite, Deepslate, Basalt, Magma Caverns, Molten Core, Abyssal Mantle

## Dev notes

- Everything (textures, sprites, sound) is generated at runtime in `game.js`.
- Debug: `index.html#d=1500` starts a god-mode test dive at 1500 m.
- Deployment: `.github/workflows/pages.yml` publishes `index.html` + `game.js` to GitHub Pages on every push to `main`.
