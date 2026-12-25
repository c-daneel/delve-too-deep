// =====================================================================
//  DELVE TOO DEEP  —  a dwarf, a drill, and no brakes.
// =====================================================================
(() => {
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const L = document.createElement('canvas');           // light map
const lctx = L.getContext('2d');

const TS = 16;          // texture pixels per tile
const WT = 128;         // world width in tiles
const CH = 64;          // rows per generated chunk
const FONT = '"Press Start 2P", "Courier New", monospace';

// ---------------------------------------------------------------- utils
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[(Math.random() * arr.length) | 0];
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hash2(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, s, p) {
  let xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  let x1 = xi + 1, y1 = yi + 1;
  if (p) { xi = ((xi % p) + p) % p; yi = ((yi % p) + p) % p; x1 = ((x1 % p) + p) % p; y1 = ((y1 % p) + p) % p; }
  const a = hash2(xi, yi, s), b = hash2(x1, yi, s), c = hash2(xi, y1, s), d = hash2(x1, y1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, s) {
  return vnoise(x, y, s) * 0.57 + vnoise(x * 2.03, y * 2.03, s + 17) * 0.29 + vnoise(x * 4.1, y * 4.1, s + 31) * 0.14;
}
function css(c, m = 1, a = 1) {
  return `rgba(${clamp(c[0] * m | 0, 0, 255)},${clamp(c[1] * m | 0, 0, 255)},${clamp(c[2] * m | 0, 0, 255)},${a})`;
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function inPoly(px, py, pts) {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) ins = !ins;
  }
  return ins;
}

// ---------------------------------------------------------------- data
const T = { AIR: 0, ROCK: 1, BEDROCK: 2, QUARTZ: 3, OBSIDIAN: 4, LAVA: 5, TNT: 6, BEER: 7, ORE: 10, GEM: 30, FOSSIL: 50 };
const isSolid = t => t !== T.AIR && t !== T.LAVA;

const BIOMES = [
  { d: 0,    name: 'Topsoil',            rock: [128, 84, 50],  grain: 0.10, style: 'dirt' },
  { d: 45,   name: 'Clay Beds',          rock: [158, 92, 62],  grain: 0.08, style: 'clay' },
  { d: 130,  name: 'Limestone',          rock: [172, 160, 128], grain: 0.07, style: 'lime' },
  { d: 280,  name: 'Granite',            rock: [138, 118, 116], grain: 0.10, style: 'granite' },
  { d: 500,  name: 'Deepslate',          rock: [74, 80, 96],   grain: 0.08, style: 'slate' },
  { d: 800,  name: 'Basalt',             rock: [56, 54, 60],   grain: 0.08, style: 'basalt' },
  { d: 1200, name: 'Magma Caverns',      rock: [72, 38, 30],   grain: 0.10, style: 'magma', crack: [255, 120, 30], cracks: 5 },
  { d: 1800, name: 'The Molten Core',    rock: [54, 24, 16],   grain: 0.10, style: 'magma', crack: [255, 190, 60], cracks: 9 },
  { d: 2600, name: 'The Abyssal Mantle', rock: [40, 20, 50],   grain: 0.10, style: 'magma', crack: [200, 90, 255], cracks: 7 },
];
const BIOME_QUIPS = ['', 'Clay! Squishy!', 'Smells like old seashells...', "Granite! Now we're drilling!",
  'Getting dark down here...', 'Basalt. Volcanic. Uh oh.', 'Is it hot or is it just me?',
  'ME BEARD IS SMOKING!', 'What... IS this place?!'];

// Ores: ordered by value & depth
const ORES = [
  { n: 'Coal',     c: [34, 32, 36],   h: [100, 96, 104], v: 1,  min: -10,  max: 450,  f: 26, s: [4, 9] },
  { n: 'Copper',   c: [196, 108, 56], h: [250, 170, 110], v: 3,  min: 15,   max: 650,  f: 22, s: [3, 7] },
  { n: 'Tin',      c: [168, 170, 162], h: [236, 238, 232], v: 4,  min: 50,   max: 850,  f: 20, s: [3, 7] },
  { n: 'Iron',     c: [160, 98, 72],  h: [222, 158, 128], v: 6,  min: 110,  max: 1100, f: 20, s: [3, 7] },
  { n: 'Lead',     c: [78, 80, 98],   h: [142, 146, 170], v: 8,  min: 200,  max: 1300, f: 18, s: [3, 6] },
  { n: 'Nickel',   c: [96, 164, 104], h: [170, 226, 160], v: 12, min: 330,  max: 1600, f: 17, s: [3, 6] },
  { n: 'Cobalt',   c: [38, 84, 214],  h: [112, 162, 255], v: 18, min: 520,  max: 1900, f: 16, s: [3, 6] },
  { n: 'Silver',   c: [196, 204, 218], h: [255, 255, 255], v: 25, min: 720,  max: 2500, f: 15, s: [3, 6] },
  { n: 'Titanium', c: [138, 128, 190], h: [215, 208, 255], v: 35, min: 980,  max: 3300, f: 14, s: [3, 6] },
  { n: 'Gold',     c: [250, 190, 30], h: [255, 242, 150], v: 50, min: 1300, max: 1e9,  f: 13, s: [3, 6] },
  { n: 'Platinum', c: [176, 220, 232], h: [245, 255, 255], v: 80, min: 1850, max: 1e9,  f: 11, s: [2, 5] },
];

const GEMS = [
  { n: 'Amethyst',   c: [150, 80, 210],  v: 40,   min: 30 },
  { n: 'Topaz',      c: [245, 165, 40],  v: 60,   min: 120 },
  { n: 'Garnet',     c: [160, 24, 50],   v: 80,   min: 230 },
  { n: 'Aquamarine', c: [100, 215, 230], v: 110,  min: 380 },
  { n: 'Opal',       c: [225, 235, 240], v: 150,  min: 560, opal: true },
  { n: 'Emerald',    c: [30, 180, 80],   v: 220,  min: 780 },
  { n: 'Sapphire',   c: [40, 70, 220],   v: 300,  min: 1050 },
  { n: 'Ruby',       c: [230, 25, 60],   v: 400,  min: 1350 },
  { n: 'Diamond',    c: [215, 248, 255], v: 650,  min: 1850 },
  { n: 'Painite',    c: [196, 78, 40],   v: 1200, min: 2500 },
];

// Fossils: the deeper you go, the older the rock
const FOSSILS = [
  { n: 'Woolly Mammoth Tusk',     era: 'Pleistocene',     age: '~20,000 years ago',       min: 12,   max: 130,  v: 100,  art: 'tusk' },
  { n: 'Smilodon Skull',          era: 'Pleistocene',     age: '~1 million years ago',    min: 40,   max: 200,  v: 140,  art: 'skull' },
  { n: 'Megalodon Tooth',         era: 'Miocene',         age: '~15 million years ago',   min: 110,  max: 300,  v: 200,  art: 'tooth' },
  { n: 'Tyrannosaurus Tooth',     era: 'Late Cretaceous', age: '~67 million years ago',   min: 220,  max: 430,  v: 300,  art: 'rex' },
  { n: 'Triceratops Horn',        era: 'Late Cretaceous', age: '~68 million years ago',   min: 220,  max: 430,  v: 280,  art: 'horn' },
  { n: 'Archaeopteryx',           era: 'Late Jurassic',   age: '~150 million years ago',  min: 380,  max: 580,  v: 400,  art: 'bird' },
  { n: 'Ammonite',                era: 'Early Jurassic',  age: '~185 million years ago',  min: 450,  max: 680,  v: 260,  art: 'ammonite' },
  { n: 'Ichthyosaur',             era: 'Late Triassic',   age: '~215 million years ago',  min: 560,  max: 800,  v: 450,  art: 'ichthy' },
  { n: 'Dimetrodon Sail',         era: 'Early Permian',   age: '~290 million years ago',  min: 760,  max: 1020, v: 500,  art: 'sail' },
  { n: 'Lepidodendron Bark',      era: 'Carboniferous',   age: '~310 million years ago',  min: 900,  max: 1180, v: 420,  art: 'bark' },
  { n: 'Dunkleosteus Head Plate', era: 'Late Devonian',   age: '~375 million years ago',  min: 1100, max: 1420, v: 650,  art: 'dunkle' },
  { n: 'Eurypterid (Sea Scorpion)', era: 'Silurian',      age: '~430 million years ago',  min: 1320, max: 1680, v: 700,  art: 'euryp' },
  { n: 'Trilobite',               era: 'Ordovician',      age: '~465 million years ago',  min: 1550, max: 1980, v: 750,  art: 'trilo' },
  { n: 'Anomalocaris',            era: 'Cambrian',        age: '~508 million years ago',  min: 1850, max: 2320, v: 900,  art: 'anomalo' },
  { n: 'Dickinsonia',             era: 'Ediacaran',       age: '~558 million years ago',  min: 2200, max: 2750, v: 1100, art: 'dickin' },
  { n: 'Stromatolite',            era: 'Archean',         age: '~3.5 billion years ago',  min: 2600, max: 1e9,  v: 1500, art: 'stroma' },
];

const FOSSIL_ART = {
  tusk: ['..........o.', '.........oO.', '.........oO.', '........oOO.', '.......oOO..', '......oOO...',
         '....ooOO....', '..ooOOO.....', '.oOOO.......', 'oOOO........', 'oOO.........', '.o..........'],
  skull: ['....ooooo...', '..ooOOOOOoo.', '.oOO.OOOOOOo', 'oOO..OOOOOOo', 'oOOOOOOOOOo.', '.oOOOOOOOo..',
          '..oO.oOOo...', '..oO..oo....', '..oO........', '...o........'],
  tooth: ['.oooooooooo.', 'oOOOOOOOOOOo', '.oooooooooo.', '.oOOOOOOOOo.', '..oOOOOOOo..', '..oOOOOOOo..',
          '...oOOOOo...', '...oOOOOo...', '....oOOo....', '.....oo.....'],
  rex: ['...oooo.....', '...oOOo.....', '...oOOOo....', '....oOOo....', '....oOOOo...', '.....oOOo...',
        '.....oOOo...', '......oOo...', '......oOo...', '.......oo...', '.......o....'],
  horn: ['..........o.', '.........oO.', '........oOO.', '.......oOOo.', '......oOOo..', '.....oOOOo..',
         '....oOOOo...', '...oOOOOo...', '..oOOOOo....', '.oooooooo...', 'oOOOOOOOOo..', '.oooooooo...'],
  bird: ['o.....o..o..', '.o...o..o...', '..o.oooo....', 'oo.ooOOoo...', '..ooOOOOo.o.', '....oOOo.o..',
         '...o.oo.....', '..o..oo.o...', '.....o..o...', '.....o...o..', '......o.....', '.......o....'],
  ammonite: ['....oooo....', '..ooOOOOoo..', '.oOo....oOo.', '.oO.oooo.Oo.', 'oO.oOOOOo.Oo', 'oO.oO..Oo.Oo',
             'oO.oO.oOo.Oo', 'oO.oOo...oOo', '.oO.oOOOoOo.', '.oOo.ooo.Oo.', '..ooOOOOoo..', '....oooo....'],
  ichthy: ['............', '......o.....', '.....oOo....', 'oooooOOOooo.', '.OoOoOoOoOoo', 'oooooOOOooo.',
           '.....oOo..o.', '......o..oO.', '..........o.'],
  sail: ['......o.....', '....o.o.o...', '...o.o.o.o..', '..o.o.o.o.o.', '..o.o.o.o.o.', '..o.o.o.o.o.',
         '.ooooooooooo', 'oOOOOOOOOOOo', '.o.o.o.o.o.o', '..o......o..'],
  bark: ['o..o..o..o..', '.oo.oo.oo.oo', '.OO.OO.OO.OO', 'o..o..o..o..', 'oo.oo.oo.oo.', 'OO.OO.OO.OO.',
         'o..o..o..o..', '.oo.oo.oo.oo', '.OO.OO.OO.OO', 'o..o..o..o..', 'oo.oo.oo.oo.', 'OO.OO.OO.OO.'],
  dunkle: ['...oooooo...', '.ooOOOOOOoo.', 'oOOO.OOOOOOo', 'oOO..OOOOOOo', 'oOOOOOOOOOOo', 'oOOoooooooo.',
           'oOo.........', 'oOoo.o.o....', '.oOOOOOOo...', '..ooooooo...'],
  euryp: ['..o.oooo.o..', '...oOOOOo...', 'o.oOOOOOOo.o', '.ooOOOOOOoo.', '...oOOOOo...', '...oOOOOo...',
          '....oOOo....', '....oOOo....', '.....oo.....', '.....oo.....', '.....oo.....', '......o.....'],
  trilo: ['...oooooo...', '..oOOOOOOo..', '.oOoOOOOoOo.', '.oOoOOOOoOo.', '..oooooooo..', '.oOoOOOOoOo.',
          '..oooooooo..', '.oOoOOOOoOo.', '..oooooooo..', '..oOoOOoOo..', '...oooooo...', '....oOOo....'],
  anomalo: ['.oo....oo...', 'o..o..o..o..', '...oooo.....', '..oOOOOo....', 'oooOOOOooo..', '..oOOOOo....',
            'oooOOOOooo..', '..oOOOOo....', '.oooOOooo...', '...oOOo.....', '..o.oo.o....', '.o..oo..o...'],
  dickin: ['...oooooo...', '.ooOoOoOoOo.', 'oOoOoOoOoOoo', 'oOoOoOoOoOoO', 'oooooooooooo', 'oOoOoOoOoOoO',
           'oOoOoOoOoOoo', '.ooOoOoOoOo.', '...oooooo...'],
  stroma: ['....oooo....', '..ooOOOOoo..', '.oOOooooOOo.', 'oOooOOOOooOo', 'oOoOooooOoOo', 'oOoOoOOoOoOo',
           'oOoOoOOoOoOo', 'oOoOoOOoOoOo', 'oooooooooooo'],
};

const ENEMIES = {
  bat:    { min: 15,   max: 900,  v: 15,  goo: ['#5a3a7a', '#3a2a4a'], name: 'a bat' },
  spider: { min: 80,   max: 1300, v: 25,  goo: ['#6ac040', '#2a5a1a'], name: 'a cave spider' },
  goblin: { min: 260,  max: 2000, v: 40,  goo: ['#5aa040', '#8a5a2a'], name: 'a goblin' },
  imp:    { min: 1050, max: 1e9,  v: 80,  goo: ['#ff5020', '#ffb040'], name: 'a fire imp' },
  slime:  { min: 1400, max: 1e9,  v: 100, goo: ['#ffa030', '#ff6010'], name: 'a magma slime' },
};

const CAUSES = {
  quartz: 'Bonked head-first into quartz', obsidian: 'Shredded by obsidian shards', lava: 'Took a relaxing lava bath',
  tnt: 'Went out with a BANG', bat: 'Nibbled to death by a bat', spider: 'Ambushed by a cave spider',
  goblin: 'Poked by a grumpy goblin', spear: 'Skewered by a goblin spear', imp: 'Pestered by a fire imp',
  fireball: 'Toasted by an imp fireball', slime: 'Smothered by a magma slime', bubble: 'Spat on by a lava bubble',
};
const Q = {
  title: ["'Don't dig too deep'... pfft!", 'Right then. Down we go!', "Me drill's been itchin'!", 'Hold me ale, lads.'],
  start: ['WAHOOOOO!', 'GERONIMOOO!', 'HERE I GOOO!'],
  ore: ['Shiny!', 'Ooh, %!', 'Mine! All mine!', 'Ka-ching!', 'Diggy diggy!'],
  gem: ['PRECIOUS!', 'Oooh, sparkly!', 'Me mum would love this!', 'Treasure!', 'One for me beard!'],
  fossil: ['Old bones!', 'Museum piece!', 'Older than me granny!', 'Ooh, a fossil!', 'SCIENCE!'],
  kill: ['Outta me way!', 'Drilled ya!', 'Bonk!', 'Get drilled!', 'Next!'],
  beer: ["Ahh, that's the stuff!", 'Cheers!', '*hic*', 'Liquid courage!'],
  hurt: {
    quartz: ['OW! Quartz!', 'Too hard!', 'Bah! Crystals!', 'Me poor drill!'], obsidian: ['Sharp! SHARP!', 'Ow, glassy!'],
    lava: ['HOT HOT HOT!', 'ME BEARD!', 'Spicy!'], tnt: ['KABOOM!', 'Who left that there?!'],
    bat: ['Gerroff!', 'Shoo, bat!'], spider: ['EEK! Spider!', 'Not the face!'], goblin: ['Oi! Rude!'],
    spear: ['Ow! Pointy!', 'Watch it, goblin!'], imp: ['Hot little devil!'], fireball: ['Me eyebrows!', 'Toasty!'],
    slime: ['Ew, sticky!'], bubble: ['Lava spit!'], generic: ['Ouch!', 'Oof!', 'Me helmet!'],
  },
};

// ---------------------------------------------------------------- gear & achievements
const SLOTS = [
  { id: 'drill', name: 'Drill', n: 1 }, { id: 'armor', name: 'Armor', n: 1 },
  { id: 'helmet', name: 'Helmet', n: 1 }, { id: 'trinket', name: 'Trinkets', n: 2 },
];
const GEAR = {
  brake:     { slot: 'trinket', icon: '\u2699\uFE0F', name: 'Brake Lever',         desc: 'Hold \u2191 / W (or two fingers on touch) to slow down to ~55% speed.' },
  diamond:   { slot: 'drill',   icon: '\u{1F48E}', name: 'Diamond-Tipped Bit',  desc: 'Smash quartz crystals without taking damage.' },
  wide:      { slot: 'drill',   icon: '\u{1F300}', name: 'Wide-Bore Drill',     desc: 'Digs a tunnel 2 tiles wider. More loot... and more trouble.' },
  adamant:   { slot: 'drill',   icon: '\u{1F529}', name: 'Adamant Bit',         desc: 'Smash quartz AND obsidian without taking damage.' },
  master:    { slot: 'drill',   icon: '\u{1F451}', name: 'Master Drill',        desc: 'Adamant bit + brake lever + wide bore. The works.' },
  chainmail: { slot: 'armor',   icon: '\u26D3\uFE0F', name: 'Chainmail Vest',      desc: '50% chance to block damage from enemies and anything they throw.' },
  blast:     { slot: 'armor',   icon: '\u{1F4A5}', name: 'Blast Apron',         desc: 'TNT explosions no longer hurt you. (Soot still happens.)' },
  fireproof: { slot: 'armor',   icon: '\u{1F525}', name: 'Fireproof Beard Oil', desc: 'Lava deals 1 damage instead of 2 and no longer slows you down.' },
  dragon:    { slot: 'armor',   icon: '\u{1F409}', name: 'Dragonscale Armor',   desc: '50% chance to block ANY damage, and lava only deals 1.' },
  widelamp:  { slot: 'helmet',  icon: '\u{1F526}', name: 'Wide-Angle Lamp',     desc: 'Zooms the view out ~30% so you can see further, with a bigger light.' },
  goggles:   { slot: 'helmet',  icon: '\u{1F97D}', name: 'Treasure Goggles',    desc: 'Gems, fossils, precious ores and beer glow through the dark.' },
  danger:    { slot: 'helmet',  icon: '\u26A0\uFE0F', name: 'Danger-Sense Helmet', desc: 'Crystals, TNT, lava and enemies are outlined in red.' },
  seer:      { slot: 'helmet',  icon: '\u{1F441}\uFE0F', name: "Seer's Helm",     desc: 'Wide-angle lamp + treasure goggles + danger sense in one.' },
  map:       { slot: 'trinket', icon: '\u{1F5FA}\uFE0F', name: "Prospector's Map", desc: 'A minimap of the rock ahead, showing loot, hazards and enemies.' },
  locket:    { slot: 'trinket', icon: '\u2764\uFE0F', name: 'Heart Locket',        desc: 'Start every dive with an extra heart.' },
  magnet:    { slot: 'trinket', icon: '\u{1F9F2}', name: 'Ore Magnet',          desc: 'Pulls in ore, gems, fossils and beer from 1 tile either side.' },
  lucky:     { slot: 'trinket', icon: '\u{1F340}', name: 'Lucky Charm',         desc: '+25% gold from everything.' },
  phoenix:   { slot: 'trinket', icon: '\u{1FAB6}', name: 'Phoenix Feather',     desc: 'Once per dive, survive a killing blow with 1 heart.' },
  keg:       { slot: 'trinket', icon: '\u{1F37A}', name: 'Bottomless Keg',      desc: 'Beer heals 2 hearts, and max hearts can go up to 8.' },
  midas:     { slot: 'trinket', icon: '\u{1F9D4}', name: 'Midas Beard',         desc: 'All ore is worth double gold.' },
};
const TIERS = [
  { name: 'Easy', col: '#5cd65c' }, { name: 'Medium', col: '#4aa8ff' },
  { name: 'Hard', col: '#c070ff' }, { name: 'Legendary', col: '#ffa020' },
];
// m = metric (see metric()); every achievement unlocks one piece of gear
const ACHS = [
  { id: 'plunge',   tier: 0, name: 'Taking the Plunge',   desc: 'Reach 100 m in one dive',              m: 'depth',       goal: 100,   reward: 'brake' },
  { id: 'bones',    tier: 0, name: 'Bone Idle',           desc: 'Discover your first fossil',           m: 'fossilTypes', goal: 1,     reward: 'goggles' },
  { id: 'pest',     tier: 0, name: 'Pest Control',        desc: 'Drill 10 enemies (across all dives)',  m: 'kills',       goal: 10,    reward: 'chainmail' },
  { id: 'kaboom',   tier: 0, name: 'Kaboom!',             desc: 'Set off 5 TNT crates (across all dives)', m: 'tnt',      goal: 5,     reward: 'blast' },
  { id: 'bartab',   tier: 0, name: 'Bar Tab',             desc: 'Drink 10 beers (across all dives)',    m: 'beers',       goal: 10,    reward: 'locket' },
  { id: 'deep',     tier: 1, name: 'Deep Diver',          desc: 'Reach 500 m in one dive',              m: 'depth',       goal: 500,   reward: 'widelamp' },
  { id: 'crystals', tier: 1, name: 'Bah, Crystals!',      desc: 'Smash 30 quartz crystals (across all dives)', m: 'quartz', goal: 30,    reward: 'diamond' },
  { id: 'gems5',    tier: 1, name: 'Gem Collector',       desc: 'Discover 5 different gem types',       m: 'gemTypes',    goal: 5,     reward: 'magnet' },
  { id: 'rich',     tier: 1, name: 'Rich Beard',          desc: 'Earn 2,500 gold in one dive',          m: 'goldRun',     goal: 2500,  reward: 'lucky' },
  { id: 'carto',    tier: 1, name: 'Cartographer',        desc: 'Dig 10,000 m in total (across all dives)', m: 'totalDepth', goal: 10000, reward: 'map' },
  { id: 'hotfeet',  tier: 1, name: 'Hot Feet',            desc: 'Reach the Magma Caverns (1,200 m)',    m: 'depth',       goal: 1200,  reward: 'fireproof' },
  { id: 'untouch',  tier: 2, name: 'Untouchable',         desc: 'Reach 600 m without taking any damage', m: 'noHit',      goal: 600,   reward: 'danger' },
  { id: 'extermin', tier: 2, name: 'Exterminator',        desc: 'Drill 20 enemies in one dive',         m: 'killsRun',    goal: 20,    reward: 'wide' },
  { id: 'bottoms',  tier: 2, name: 'Bottoms Up',          desc: 'Drink 5 beers in one dive',            m: 'beersRun',    goal: 5,     reward: 'keg' },
  { id: 'curator',  tier: 2, name: 'Museum Curator',      desc: 'Discover 8 different fossils',         m: 'fossilTypes', goal: 8,     reward: 'phoenix' },
  { id: 'core',     tier: 2, name: 'The Molten Core',     desc: 'Reach 1,800 m in one dive',            m: 'depth',       goal: 1800,  reward: 'adamant' },
  { id: 'abyss',    tier: 3, name: 'Into the Abyss',      desc: 'Reach 2,600 m in one dive',            m: 'depth',       goal: 2600,  reward: 'dragon' },
  { id: 'hoard',    tier: 3, name: "Dragon's Hoard",      desc: 'Earn 15,000 gold in one dive',         m: 'goldRun',     goal: 15000, reward: 'midas' },
  { id: 'complete', tier: 3, name: 'Complete Collection', desc: 'Discover all 16 fossils',              m: 'fossilTypes', goal: 16,    reward: 'seer' },
  { id: 'toodeep',  tier: 3, name: 'Delved Too Deep',     desc: 'Reach 3,500 m in one dive',            m: 'depth',       goal: 3500,  reward: 'master' },
];
const ACH_FOR = {}; ACHS.forEach(a => { ACH_FOR[a.reward] = a; });
const ENEMY_SRC = new Set(['bat', 'spider', 'goblin', 'spear', 'imp', 'fireball', 'slime', 'bubble']);
const fmt = n => Math.floor(n).toLocaleString('en-US');
const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
// minimap palette
const MMC = { sky: [90, 150, 210], rock: BIOMES.map(b => b.rock.map(v => v * 0.55)), air: BIOMES.map(b => b.rock.map(v => v * 0.14)), tile: [] };
MMC.tile[2] = [12, 12, 14]; MMC.tile[3] = [245, 240, 255]; MMC.tile[4] = [150, 90, 230]; MMC.tile[5] = [255, 110, 20]; MMC.tile[6] = [255, 40, 40]; MMC.tile[7] = [255, 150, 190];
ORES.forEach((o, i) => { MMC.tile[10 + i] = o.c.map(v => Math.min(255, v * 1.25 + 20)); });
GEMS.forEach((g, i) => { MMC.tile[30 + i] = g.c.map(v => Math.min(255, v * 1.2 + 40)); });
FOSSILS.forEach((f, i) => { MMC.tile[50 + i] = [240, 225, 190]; });

function liveRun() { return stats && (state === 'play' || state === 'dying') ? stats : null; }
function metric(m) {
  const r = liveRun();
  switch (m) {
    case 'depth': return Math.max(save.bestDepth, r ? Math.floor(r.maxDepth) : 0);
    case 'goldRun': return Math.max(save.bestGold, r ? r.gold : 0);
    case 'killsRun': return Math.max(save.best.kills, r ? r.kills : 0);
    case 'beersRun': return Math.max(save.best.beers, r ? r.beers : 0);
    case 'noHit': return Math.max(save.best.noHit, r ? Math.floor(r.hit ? r.noHitDepth : r.maxDepth) : 0);
    case 'totalDepth': return Math.floor(save.life.depth + (r ? r.maxDepth : 0));
    case 'fossilTypes': return save.fossils.filter(Boolean).length;
    case 'gemTypes': return save.gems.filter(Boolean).length;
    default: return save.life[m] || 0;
  }
}
function gearUnlocked(id) { return !!save.ach[ACH_FOR[id].id]; }
function checkAchievements(announce) {
  const got = [];
  for (const a of ACHS) {
    if (save.ach[a.id] || metric(a.m) < a.goal) continue;
    save.ach[a.id] = true;
    const g = GEAR[a.reward], e = save.equip; let eq = false;           // auto-equip into an empty slot
    if (g.slot === 'trinket') { const i = e.trinket.indexOf(null); if (i >= 0) { e.trinket[i] = a.reward; eq = true; } }
    else if (!e[g.slot]) { e[g.slot] = a.reward; eq = true; }
    got.push({ a, eq });
    if (stats && stats.newAchs) stats.newAchs.push({ a, eq });
    if (announce) { toasts.push({ kind: 'ach', a, eq, life: 5, max: 5 }); if (toasts.length > 4) toasts.shift(); SFX.achieve(); }
  }
  if (got.length) writeSave();
  return got;
}
let gear = new Set(), gearList = [];
function computeGear() {
  const e = save.equip;
  gearList = [e.drill, e.armor, e.helmet, ...e.trinket].filter(id => id && GEAR[id] && gearUnlocked(id));
  const g = new Set(gearList);
  if (g.has('master')) ['brake', 'adamant', 'wide'].forEach(x => g.add(x));
  if (g.has('adamant')) g.add('diamond');
  if (g.has('seer')) ['widelamp', 'goggles', 'danger'].forEach(x => g.add(x));
  gear = g;
}
const has = id => gear.has(id);
function gold(v, isOre) { return Math.round(v * (has('lucky') ? 1.25 : 1) * (isOre && has('midas') ? 2 : 1)); }

// ---------------------------------------------------------------- textures
const TEX = {};
function texFromPixels(N, M, px) {
  const c = makeCanvas(N, M), g = c.getContext('2d'), img = g.createImageData(N, M);
  img.data.set(px); g.putImageData(img, 0, 0); return c;
}
function genRock(B, b) {
  const N = 64, px = new Float32Array(N * N * 3), R = mulberry32(9000 + b * 101), s = 500 + b * 37;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = vnoise(x / 8, y / 8, s, 8) * 0.6 + vnoise(x / 4, y / 4, s + 1, 16) * 0.4;
    let m = 0.78 + n * 0.38 + (R() - 0.5) * B.grain * 2;
    if (B.style === 'clay' || B.style === 'lime') m *= 0.93 + 0.07 * Math.sin((y + vnoise(x / 16, y / 16, s + 2, 4) * 8) * 0.9);
    if (B.style === 'slate') { const w = y + vnoise(x / 16, 0.5, s + 3, 4) * 6; if ((((w | 0) % 6) + 6) % 6 === 0) m *= 0.72; }
    if (B.style === 'basalt') {
      const cx = x + vnoise(0.5, y / 16, s + 4, 4) * 3;
      if ((((cx | 0) % 16) + 16) % 16 === 0) m *= 0.6;
      if ((((y + ((cx / 16) | 0) * 5) % 13) + 13) % 13 === 0) m *= 0.72;
    }
    const i = (y * N + x) * 3;
    px[i] = B.rock[0] * m; px[i + 1] = B.rock[1] * m; px[i + 2] = B.rock[2] * m;
  }
  const put = (x, y, col, a) => {
    x = ((x % N) + N) % N; y = ((y % N) + N) % N; const i = (y * N + x) * 3;
    px[i] = lerp(px[i], col[0], a); px[i + 1] = lerp(px[i + 1], col[1], a); px[i + 2] = lerp(px[i + 2], col[2], a);
  };
  const ri = n => (R() * n) | 0;
  if (B.style === 'dirt') for (let k = 0; k < 28; k++) {
    const x = ri(N), y = ri(N), col = R() < 0.5 ? [150, 140, 128] : [86, 56, 34], sz = 1 + ri(2);
    for (let a = 0; a < sz; a++) for (let c = 0; c < sz; c++) put(x + a, y + c, col, 0.8);
    put(x, y, [205, 195, 180], 0.4);
  }
  if (B.style === 'clay') for (let k = 0; k < 16; k++) { const x = ri(N), y = ri(N); put(x, y, [196, 124, 84], 0.7); put(x + 1, y, [196, 124, 84], 0.5); }
  if (B.style === 'lime') for (let k = 0; k < 50; k++) put(ri(N), ri(N), [232, 226, 206], 0.7);
  if (B.style === 'granite') for (let k = 0; k < 280; k++) put(ri(N), ri(N), pick([[30, 28, 30], [232, 226, 220], [210, 142, 142], [92, 82, 86]]), 0.85);
  if (B.style === 'slate') for (let k = 0; k < 30; k++) put(ri(N), ri(N), [120, 130, 152], 0.5);
  if (B.style === 'basalt') for (let k = 0; k < 40; k++) put(ri(N), ri(N), [92, 90, 98], 0.5);
  if (B.style === 'magma') for (let k = 0; k < (B.cracks || 5); k++) {
    let x = R() * N, y = R() * N, dir = R() * 6.283; const len = 20 + R() * 30;
    for (let j = 0; j < len; j++) {
      x += Math.cos(dir); y += Math.sin(dir); dir += (R() - 0.5) * 0.9;
      put(x | 0, y | 0, B.crack, 0.95); put((x | 0) + 1, y | 0, B.crack, 0.3); put(x | 0, (y | 0) + 1, B.crack, 0.3);
    }
  }
  const out = new Uint8ClampedArray(N * N * 4);
  for (let i = 0; i < N * N; i++) { out[i * 4] = px[i * 3]; out[i * 4 + 1] = px[i * 3 + 1]; out[i * 4 + 2] = px[i * 3 + 2]; out[i * 4 + 3] = 255; }
  return texFromPixels(N, N, out);
}
function darkened(src, m) {
  const c = makeCanvas(src.width, src.height), g = c.getContext('2d');
  g.drawImage(src, 0, 0); g.fillStyle = `rgba(8,6,18,${1 - m})`; g.fillRect(0, 0, c.width, c.height); return c;
}
function genBedrock() {
  const N = 64, out = new Uint8ClampedArray(N * N * 4), R = mulberry32(4242);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = vnoise(x / 8, y / 8, 99, 8), m = 0.7 + n * 0.5 + (R() - 0.5) * 0.15, i = (y * N + x) * 4;
    out[i] = 40 * m; out[i + 1] = 38 * m; out[i + 2] = 46 * m; out[i + 3] = 255;
  }
  for (let k = 0; k < 10; k++) {
    let x = R() * N, y = R() * N, dir = R() * 6.28;
    for (let j = 0; j < 18; j++) { x += Math.cos(dir); y += Math.sin(dir); dir += (R() - 0.5); const i = ((((y | 0) % N + N) % N) * N + (((x | 0) % N + N) % N)) * 4; out[i] = out[i + 1] = out[i + 2] = 10; }
  }
  return texFromPixels(N, N, out);
}
function genLava(f) {
  const N = 64, out = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n1 = vnoise((x + f * 8) / 16, y / 16, 77, 4), n2 = vnoise((x - f * 8) / 8, (y + f * 8) / 8, 78, 8);
    const v = n1 * 0.55 + n2 * 0.45, i = (y * N + x) * 4;
    let c;
    if (v > 0.64) c = [255, 236, 110]; else if (v > 0.52) c = [255, 160, 30]; else if (v > 0.4) c = [236, 84, 18]; else c = [128, 26, 10];
    out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
  }
  return texFromPixels(N, N, out);
}
function genGrass() {
  const c = makeCanvas(64, 16), g = c.getContext('2d');
  for (let x = 0; x < 64; x++) {
    const h = 3 + ((hash2(x, 1, 5) * 3) | 0);
    g.fillStyle = '#3f8f32'; g.fillRect(x, 0, 1, h);
    g.fillStyle = '#62b84a'; g.fillRect(x, 0, 1, 1 + ((hash2(x, 2, 5) * 2) | 0));
    g.fillStyle = 'rgba(30,60,20,0.6)'; g.fillRect(x, h, 1, 1);
  }
  return c;
}
function genOre(o, sd) {
  const R = mulberry32(sd), mask = new Uint8Array(256), out = new Uint8ClampedArray(1024);
  const blobs = 4 + ((R() * 3) | 0);
  for (let k = 0; k < blobs; k++) {
    const cx = 3 + R() * 10, cy = 3 + R() * 10, r = 1.3 + R() * 1.3;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r) mask[y * 16 + x] = 1;
  }
  const M = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && mask[y * 16 + x];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const i = (y * 16 + x) * 4;
    if (M(x, y)) {
      let c = o.c;
      if (!M(x - 1, y - 1) || !M(x, y - 1)) c = o.h; else if (!M(x + 1, y + 1) || !M(x + 1, y)) c = o.c.map(v => v * 0.62);
      out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
    } else if (M(x + 1, y) || M(x - 1, y) || M(x, y + 1) || M(x, y - 1)) {
      out[i] = 12; out[i + 1] = 8; out[i + 2] = 6; out[i + 3] = 120;
    }
  }
  if (o.v >= 25) for (let k = 0; k < 2; k++) {               // sparkles on precious ores
    const x = (R() * 16) | 0, y = (R() * 16) | 0;
    if (M(x, y)) { const i = (y * 16 + x) * 4; out[i] = out[i + 1] = out[i + 2] = 255; }
  }
  return texFromPixels(16, 16, out);
}
const GEM_ART = ['...LLLL...', '..LHHHHL..', '.LHWHHHHL.', 'LBBBBBBBBL', '.LBBBBBDL.', '..LBBBDL..', '...LBDL...', '....LL....'];
function genGem(gm, gi) {
  const out = new Uint8ClampedArray(1024), R = mulberry32(300 + gi), c = gm.c;
  const pal = { L: c.map(v => v * 0.32), H: c.map(v => v + (255 - v) * 0.5), W: [255, 255, 255], B: c, D: c.map(v => v * 0.62) };
  const ox = 3, oy = 4;
  GEM_ART.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    let col = pal[ch];
    if (gm.opal && (ch === 'B' || ch === 'H') && R() < 0.45) col = pick([[255, 120, 160], [120, 220, 255], [140, 255, 160], [255, 220, 120], [200, 140, 255]]);
    const i = ((y + oy) * 16 + x + ox) * 4; out[i] = col[0]; out[i + 1] = col[1]; out[i + 2] = col[2]; out[i + 3] = 255;
  }));
  const i = (2 * 16 + 13) * 4; out[i] = out[i + 1] = out[i + 2] = 255; out[i + 3] = 220;   // twinkle
  return texFromPixels(16, 16, out);
}
function genFossil(art) {
  const out = new Uint8ClampedArray(1024), h = art.length, w = Math.max(...art.map(r => r.length));
  const ox = (16 - w) >> 1, oy = (16 - h) >> 1, grid = new Uint8Array(256);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {      // pale matrix patch
    const d = Math.hypot((x + 0.5 - 8) / 7.5, (y + 0.5 - 8) / 7);
    if (d < 1) { const i = (y * 16 + x) * 4; out[i] = 255; out[i + 1] = 236; out[i + 2] = 200; out[i + 3] = 34; }
  }
  art.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    const X = x + ox, Y = y + oy; grid[Y * 16 + X] = ch === 'o' ? 1 : 2;
  }));
  const G = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 ? grid[y * 16 + x] : 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const i = (y * 16 + x) * 4, g = G(x, y);
    if (g) { const c = g === 1 ? [236, 224, 196] : [176, 154, 112]; out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255; }
    else if (G(x + 1, y) || G(x - 1, y) || G(x, y + 1) || G(x, y - 1)) { out[i] = 40; out[i + 1] = 28; out[i + 2] = 18; out[i + 3] = 160; }
  }
  return texFromPixels(16, 16, out);
}
function genCrystal(pal) {
  const polys = [
    { p: [[1.5, 16], [2, 9], [3.5, 6], [5.5, 8.5], [5.5, 16]], m: 3.5 },
    { p: [[6, 16], [6, 5], [8, 1.5], [10, 5], [10, 16]], m: 8 },
    { p: [[10.5, 16], [10.5, 8], [12.5, 5], [14.5, 8.5], [14.5, 16]], m: 12.5 },
  ];
  const id = new Uint8Array(256), out = new Uint8ClampedArray(1024);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
    polys.forEach((P, k) => { if (inPoly(x + 0.5, y + 0.5, P.p)) id[y * 16 + x] = k + 1; });
  const I = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 ? id[y * 16 + x] : 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const k = I(x, y), i = (y * 16 + x) * 4;
    if (!k) { if (I(x + 1, y) || I(x - 1, y) || I(x, y - 1)) { out[i] = pal.o[0]; out[i + 1] = pal.o[1]; out[i + 2] = pal.o[2]; out[i + 3] = 230; } continue; }
    let c = (x + 0.5 < polys[k - 1].m) ? pal.l : pal.m;
    if (I(x - 1, y) !== k || I(x + 1, y) !== k || I(x, y - 1) !== k) c = pal.o;
    else if (y > 12) c = pal.d;
    out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
  }
  return texFromPixels(16, 16, out);
}
function genSprite(draw) { const c = makeCanvas(16, 16), g = c.getContext('2d'); draw((x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); }); return c; }
function genBlob(rgb) {
  const c = makeCanvas(64, 64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.45, `rgba(${rgb},0.6)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return c;
}
function genTextures() {
  TEX.rock = BIOMES.map((B, b) => genRock(B, b));
  TEX.back = TEX.rock.map(c => darkened(c, 0.38));
  TEX.bedrock = genBedrock();
  TEX.lava = []; for (let f = 0; f < 8; f++) TEX.lava.push(genLava(f));
  TEX.grass = genGrass();
  TEX.ore = ORES.map((o, i) => [genOre(o, i * 13 + 1), genOre(o, i * 13 + 7)]);
  TEX.gem = GEMS.map(genGem);
  TEX.fossil = FOSSILS.map(f => genFossil(FOSSIL_ART[f.art]));
  TEX.quartz = genCrystal({ l: [252, 250, 255], m: [214, 204, 236], d: [184, 170, 214], o: [70, 56, 100] });
  TEX.obsidian = genCrystal({ l: [96, 70, 140], m: [34, 22, 48], d: [20, 12, 30], o: [190, 150, 255] });
  TEX.tnt = genSprite(R => {
    for (let k = 0; k < 3; k++) { R(2 + k * 4, 5, 4, 10, '#4a0a0a'); R(3 + k * 4, 5, 2, 10, '#d02a22'); R(3 + k * 4, 5, 1, 10, '#ff6a5a'); }
    R(2, 8, 12, 2, '#1a1a1a'); R(6, 8, 4, 2, '#f0d040');
    R(8, 3, 1, 2, '#3a2a1a'); R(9, 2, 1, 1, '#3a2a1a'); R(10, 1, 1, 1, '#ffe060'); R(11, 0, 1, 1, '#ff8020');
  });
  TEX.beer = genSprite(R => {
    R(4, 5, 8, 10, '#3a1e0a'); R(5, 5, 6, 9, '#a8662a'); R(5, 5, 2, 9, '#d08a40');
    R(4, 7, 8, 1, '#6a6a70'); R(4, 12, 8, 1, '#6a6a70');
    R(12, 7, 3, 1, '#3a1e0a'); R(14, 7, 1, 5, '#3a1e0a'); R(12, 11, 3, 1, '#3a1e0a');
    R(3, 3, 10, 3, '#fffaf0'); R(4, 2, 4, 1, '#fffaf0'); R(9, 2, 3, 1, '#fffaf0'); R(3, 5, 2, 2, '#fffaf0'); R(10, 5, 1, 2, '#fffaf0');
  });
  TEX.blob = genBlob('255,255,255');
  TEX.glow = genBlob('255,120,30');
  TEX.goldGlow = genBlob('255,210,80');
}
function iconURL(tex, size = 48) {
  const c = makeCanvas(size, size), g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  g.drawImage(tex, 0, 0, size, size); return c.toDataURL();
}

// ---------------------------------------------------------------- audio
const SFX = {
  ctx: null, master: null, muted: false, drill: null, nb: null, lastPick: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.5; this.master.connect(c.destination);
    const len = c.sampleRate * 2 | 0, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.nb = buf;
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.9;
    const g = c.createGain(); g.gain.value = 0; src.connect(bp); bp.connect(g); g.connect(this.master); src.start();
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 60;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const og = c.createGain(); og.gain.value = 0; o.connect(lp); lp.connect(og); og.connect(this.master); o.start();
    this.drill = { bp, g, o, og };
  },
  setMute(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.5; },
  drillUpdate(on, speed, rock) {
    if (!this.ctx) return; const t = this.ctx.currentTime, D = this.drill;
    D.g.gain.setTargetAtTime(on ? (rock ? 0.08 : 0.025) : 0, t, 0.04);
    D.og.gain.setTargetAtTime(on ? (rock ? 0.05 : 0.02) : 0, t, 0.04);
    D.bp.frequency.setTargetAtTime(350 + speed * 22 + (rock ? 250 : 0), t, 0.05);
    D.o.frequency.setTargetAtTime(50 + speed * 2.2 + (rock ? 15 : 0), t, 0.05);
  },
  tone(f, dur, type = 'square', vol = 0.12, f2 = 0, delay = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol = 0.2, freq = 1000, type = 'lowpass', delay = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.nb;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
  },
  pickup(tier) {
    const now = performance.now(); if (now - this.lastPick < 45) return; this.lastPick = now;
    const f = 520 * Math.pow(1.09, tier); this.tone(f, 0.07, 'square', 0.06, f * 1.5);
  },
  gem() { [0, 4, 7, 12, 16].forEach((s, i) => this.tone(880 * 2 ** (s / 12), 0.16, 'triangle', 0.12, 0, i * 0.055)); },
  fossil() { [0, 5, 9, 12].forEach((s, i) => this.tone(330 * 2 ** (s / 12), 0.22, 'square', 0.07, 0, i * 0.09)); this.tone(990, 0.5, 'triangle', 0.08, 0, 0.36); },
  hurt() { this.tone(320, 0.28, 'sawtooth', 0.18, 60); this.noise(0.15, 0.2, 1500); },
  shatter() { for (let i = 0; i < 4; i++) this.tone(rnd(1800, 3200), 0.08, 'triangle', 0.06, 0, i * 0.025); this.noise(0.12, 0.15, 3000, 'highpass'); },
  kill() { this.noise(0.12, 0.25, 900, 'bandpass'); this.tone(500, 0.12, 'square', 0.08, 120); },
  boom() { this.noise(0.9, 0.6, 600); this.tone(110, 0.6, 'sine', 0.4, 28); },
  beer() { [0, 0.12, 0.24].forEach(d => this.tone(220, 0.1, 'sine', 0.18, 140, d)); this.tone(660, 0.2, 'triangle', 0.08, 990, 0.38); },
  jump() { this.tone(300, 0.3, 'square', 0.08, 900); },
  sizzle() { this.noise(0.35, 0.08, 4000, 'highpass'); },
  throwS() { this.noise(0.1, 0.08, 2000, 'bandpass'); },
  die() { this.tone(400, 0.9, 'sawtooth', 0.15, 50); this.noise(0.4, 0.2, 700); },
  achieve() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.tone(523 * 2 ** (s / 12), 0.14, 'square', 0.07, 0, i * 0.07)); this.tone(1046, 0.6, 'triangle', 0.1, 0, 0.5); },
  clang() { this.tone(1400, 0.15, 'square', 0.08, 900); this.tone(2100, 0.2, 'triangle', 0.08, 1500); },
  click() { this.tone(700, 0.05, 'square', 0.06); },
};

// ---------------------------------------------------------------- state
let seed = 1;
let chunks = new Map();
let ents = [], projs = [], parts = [], texts = [], toasts = [], booms = [];
let P, stats, state = 'title', paused = false, time = 0, introT = 0, dieT = 0, overT = 0;
let camX = 0, camY = 0, viewH = 24, viewW = 40, S = 32;
let shake = 0, shX = 0, shY = 0, hurtFlash = 0, whiteFlash = 0;
let banner = null, quip = null, lastBiome = 0, titleQuipT = 2;
const lavaVis = [], lavaSurf = [], gemVis = [], treasVis = [], hazVis = [];
let menuOpen = false, menuTab = 'gear', achT = 0, mmT = 0, mmTop = 0, mmImg = null, noSave = false, touchBrake = false;
const MM = makeCanvas(WT, 150), mmctx = MM.getContext('2d');
let touchDir = 0; const keys = {}; const pointers = new Map();

const SAVE_KEY = 'delveTooDeep.v1';
function defaultSave() {
  return { bestDepth: 0, bestGold: 0, runs: 0, fossils: FOSSILS.map(() => false), gems: GEMS.map(() => false),
    life: { depth: 0, kills: 0, tnt: 0, beers: 0, quartz: 0 }, best: { kills: 0, beers: 0, noHit: 0 }, ach: {},
    equip: { drill: null, armor: null, helmet: null, trinket: [null, null] } };
}
function loadSave() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s) { const d = defaultSave(); Object.assign(d, s);
    d.fossils = FOSSILS.map((_, i) => !!(s.fossils && s.fossils[i])); d.gems = GEMS.map((_, i) => !!(s.gems && s.gems[i]));
    const D = defaultSave(); d.life = Object.assign(D.life, s.life); d.best = Object.assign(D.best, s.best); d.ach = Object.assign({}, s.ach);
    d.equip = Object.assign(D.equip, s.equip); const tr = Array.isArray(d.equip.trinket) ? d.equip.trinket : [];
    d.equip.trinket = [tr[0] || null, tr[1] || null];
    if (d.equip.drill === 'brake') {
      d.equip.drill = null;
      const i = d.equip.trinket.indexOf(null);
      if (i >= 0 && !d.equip.trinket.includes('brake')) d.equip.trinket[i] = 'brake';
    }
    return d; } } catch (e) { /* ignore */ }
  return defaultSave();
}
let save = loadSave();
function writeSave() { if (noSave) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }

// ---------------------------------------------------------------- world gen
function biomeAt(x, y) {
  const d = y + (vnoise(x * 0.12, y * 0.12, seed + 3) - 0.5) * 14;
  let b = 0; for (let i = 1; i < BIOMES.length; i++) if (d >= BIOMES[i].d) b = i; return b;
}
function biomeForDepth(d) { let b = 0; for (let i = 1; i < BIOMES.length; i++) if (d >= BIOMES[i].d) b = i; return b; }
// large-scale mask that switches lava off in about half the world (tweak LAVA_AMOUNT: 1 = original amount)
const LAVA_AMOUNT = 0.5;
function lavaZone(x, y) { return vnoise(x * 0.03, y * 0.03, seed + 21) > 1 - LAVA_AMOUNT; }
function baseTile(x, y) {
  if (x <= 0 || x >= WT - 1) return T.BEDROCK;
  if (y < 0) return T.AIR;
  if (y > 12) {
    const th = 0.665 - Math.min(0.06, y * 0.00004);
    if (fbm(x * 0.055, y * 0.085, seed) > th) return T.AIR;
    if (y > 35 && Math.abs(vnoise(x * 0.035, y * 0.05, seed + 5) - 0.5) < 0.02) return T.AIR;
  }
  if (y > 900) {
    const thl = 0.78 - Math.min(0.09, (y - 900) * 0.00009);
    if (fbm(x * 0.09, y * 0.09, seed + 9) > thl && lavaZone(x, y)) return T.LAVA;
  }
  return T.ROCK;
}
function oreWeight(o, y) {
  if (y < o.min || y > o.max) return 0;
  return Math.min(1, (y - o.min) / 150 + 0.15, (o.max - y) / 200);
}
function spawnEnemy(type, x, y, extra) {
  ents.push(Object.assign({ type, x, y, vx: 0, vy: 0, t: 0, ph: Math.random() * 6.28, cool: rnd(0.6, 1.6), r: 0.42,
    dir: Math.random() < 0.5 ? -1 : 1, homeY: y }, extra));
}
function genChunk(ci) {
  const y0 = ci * CH, tile = new Uint8Array(WT * CH), bio = new Uint8Array(WT * CH);
  for (let r = 0; r < CH; r++) { const y = y0 + r; for (let x = 0; x < WT; x++) { tile[r * WT + x] = baseTile(x, y); bio[r * WT + x] = biomeAt(x, y); } }
  const R = mulberry32((seed * 7919 + ci * 104729) >>> 0);
  const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const get = (x, y) => { const r = y - y0; if (x < 0 || x >= WT) return T.BEDROCK; if (r < 0 || r >= CH) return baseTile(x, y); return tile[r * WT + x]; };
  const set = (x, y, t, only = T.ROCK) => { const r = y - y0; if (r < 0 || r >= CH || x < 1 || x >= WT - 1) return; const i = r * WT + x; if (tile[i] === only) tile[i] = t; };
  const walk = (x, y, n, t) => { for (let j = 0; j < n; j++) { set(x, y, t); const d = (R() * 4) | 0; if (d === 0) x++; else if (d === 1) x--; else if (d === 2) y++; else y--; } };

  // lava pooling on cave floors
  if (y0 + CH > 900) for (let r = CH - 1; r >= 0; r--) {
    const y = y0 + r; if (y <= 900) break;
    for (let x = 1; x < WT - 1; x++) {
      if (tile[r * WT + x] !== T.AIR) continue;
      const below = get(x, y + 1);
      if (below !== T.ROCK && below !== T.LAVA) continue;
      if (vnoise(x * 0.05, y * 0.05, seed + 11) > 0.62 - Math.min(0.25, (y - 900) * 0.00025) && lavaZone(x, y) && (below === T.ROCK || R() < 0.7)) tile[r * WT + x] = T.LAVA;
    }
  }
  // ore veins
  ORES.forEach((o, oi) => {
    for (let k = 0; k < o.f * 1.6; k++) {
      const y = y0 + Math.floor(R() * CH), x = ri(1, WT - 2);
      if (R() > oreWeight(o, y)) continue;
      walk(x, y, ri(o.s[0], o.s[1]), T.ORE + oi);
    }
  });
  // gems
  const ng = 6 + Math.min(8, Math.max(0, y0) * 0.003);
  for (let k = 0; k < ng; k++) {
    const y = y0 + Math.floor(R() * CH), x = ri(2, WT - 3);
    let tot = 0; const w = GEMS.map(g => { const v = y >= g.min ? 1 / (1 + (y - g.min) / 600) : 0; tot += v; return v; });
    if (!tot) continue;
    let r = R() * tot, gi = 0; while (r > w[gi]) { r -= w[gi]; gi++; }
    set(x, y, T.GEM + gi);
  }
  // fossils
  for (let k = 0; k < 4; k++) {
    if (R() > 0.75) continue;
    const y = y0 + Math.floor(R() * CH), x = ri(2, WT - 3);
    const cand = []; FOSSILS.forEach((f, i) => { if (y >= f.min && y <= f.max) cand.push(i); });
    if (cand.length) set(x, y, T.FOSSIL + cand[(R() * cand.length) | 0]);
  }
  // obstacles: quartz everywhere, obsidian deep
  const nq = 6 + Math.min(26, Math.max(0, y0) * 0.014);
  for (let k = 0; k < nq; k++) { const y = y0 + Math.floor(R() * CH); if (y < 16) continue; walk(ri(2, WT - 3), y, ri(2, 6), T.QUARTZ); }
  if (y0 + CH > 800) { const no = Math.min(22, (y0 + CH - 800) * 0.012); for (let k = 0; k < no; k++) { const y = y0 + Math.floor(R() * CH); if (y < 800) continue; walk(ri(2, WT - 3), y, ri(2, 5), T.OBSIDIAN); } }
  // TNT & beer
  for (let k = 0; k < 3; k++) { const y = y0 + Math.floor(R() * CH); if (y > 30) set(ri(2, WT - 3), y, T.TNT); }
  for (let k = 0; k < 2; k++) { const y = y0 + Math.floor(R() * CH); if (y > 25 && R() < (k ? 0.45 : 0.95)) set(ri(2, WT - 3), y, T.BEER); }
  // the starting pit
  if (ci === 0) for (let y = 0; y < 4; y++) for (let x = 63; x <= 65; x++) tile[y * WT + x] = T.AIR;
  // enemies in caves
  const attempts = 20 + Math.min(45, Math.max(0, y0) * 0.012);
  const types = Object.keys(ENEMIES);
  for (let k = 0; k < attempts; k++) {
    const x = ri(2, WT - 3), y = y0 + Math.floor(R() * CH);
    if (y < 22 || get(x, y) !== T.AIR) continue;
    const ok = types.filter(t => y >= ENEMIES[t].min && y <= ENEMIES[t].max); if (!ok.length) continue;
    const t = ok[(R() * ok.length) | 0];
    if (t === 'spider') {
      let cy = y; while (cy > y - 8 && get(x, cy - 1) === T.AIR) cy--;
      if (!isSolid(get(x, cy - 1))) continue;
      const len = Math.max(1.2, Math.min(5, y - cy + 0.5));
      spawnEnemy('spider', x + 0.5, cy + len, { ax: x + 0.5, ay: cy, baseLen: len, len });
    } else if (t === 'goblin' || t === 'slime') {
      let fy = y; while (fy < y + 8 && get(x, fy + 1) === T.AIR) fy++;
      if (get(x, fy + 1) !== T.ROCK) continue;
      spawnEnemy(t, x + 0.5, fy + 0.55);
    } else spawnEnemy(t, x + 0.5, y + 0.5);
  }
  return { tile, bio };
}
function chunkFor(y) { const ci = Math.floor(y / CH); let c = chunks.get(ci); if (!c) { c = genChunk(ci); chunks.set(ci, c); } return c; }
function getTile(x, y) {
  if (x < 0 || x >= WT) return T.BEDROCK; if (y < 0) return T.AIR;
  return chunkFor(y).tile[(y - Math.floor(y / CH) * CH) * WT + x];
}
function getBio(x, y) { if (y < 0) return 0; return chunkFor(y).bio[(y - Math.floor(y / CH) * CH) * WT + x]; }
function setTile(x, y, t) { if (x < 0 || x >= WT || y < 0) return; chunkFor(y).tile[(y - Math.floor(y / CH) * CH) * WT + x] = t; }
function ensureChunks() {
  const c0 = Math.floor(Math.max(0, camY - 8) / CH), c1 = Math.floor(Math.max(0, camY + viewH + 90) / CH);
  for (let c = c0; c <= c1; c++) if (!chunks.has(c)) chunks.set(c, genChunk(c));
  for (const k of [...chunks.keys()]) if (k < c0 - 2) chunks.delete(k);
}

// ---------------------------------------------------------------- run setup
function newRun() {
  seed = (Math.random() * 1e9) | 0;
  chunks = new Map(); ents = []; projs = []; parts = []; texts = []; toasts = []; booms = [];
  P = { x: 57.5, y: -1.5, vx: 0, vy: 0, hp: 3, maxHp: 3, inv: 0, stun: 0, soot: 0, rot: Math.PI, tilt: 0,
    run: false, jumped: false, inLava: false, drilling: false, spin: 0 };
  stats = { gold: 0, ores: ORES.map(() => 0), gems: GEMS.map(() => 0), fossils: [], kills: 0, maxDepth: 0, cause: 'quartz', newFossils: 0,
    beers: 0, hit: false, noHitDepth: 0, newAchs: [] };
  achT = 0; mmT = 0;
  lastBiome = 0; banner = null; quip = null; introT = 0; dieT = 0; overT = 0; shake = 0; hurtFlash = 0; whiteFlash = 0;
  viewH = 24;
  camX = 60.5 - viewW / 2; camY = -viewH * 0.68;
}
function toTitle() {
  newRun(); state = 'title'; titleQuipT = 1.5;
  document.getElementById('over').classList.add('hidden');
  document.getElementById('title').classList.remove('hidden');
  fillTitle();
}
function startIntro() {
  SFX.init(); state = 'intro'; introT = 0;
  computeGear(); P.maxHp = P.hp = has('locket') ? 4 : 3;
  document.getElementById('title').classList.add('hidden');
  document.getElementById('over').classList.add('hidden');
  quip = null;
}
function restart() { newRun(); startIntro(); }

// ---------------------------------------------------------------- feedback helpers
function say(text, force) { if (!force && quip && quip.life > 0.6) return; quip = { text, life: 2.2 }; }
function popText(x, y, text, col, big) { texts.push({ x, ry: y - camY, text, col, life: big ? 1.4 : 0.9, max: big ? 1.4 : 0.9, big }); if (texts.length > 40) texts.shift(); }
function burst(x, y, n, cols, spd = 6, life = 0.6, size = 2, grav = 20, vyAdd = 0, glow = false) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, s = Math.random() * spd;
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + vyAdd, life: life * (0.6 + Math.random() * 0.6), max: life,
      col: Array.isArray(cols) ? pick(cols) : cols, size, grav, glow });
  }
  if (parts.length > 700) parts.splice(0, parts.length - 700);
}
function addGold(v) { stats.gold += v; }

// ---------------------------------------------------------------- gameplay
function hurt(n, src) {
  if (P.inv > 0 || state !== 'play') return;
  if (src === 'tnt' && has('blast')) { P.inv = 0.6; popText(P.x, P.y - 1.5, 'BLAST APRON!', '#ffd84a', true); say('Blast apron, baby!'); return; }
  const block = has('dragon') ? 0.5 : (has('chainmail') && ENEMY_SRC.has(src)) ? 0.5 : 0;
  if (block && Math.random() < block) {
    P.inv = 0.8; popText(P.x, P.y - 1.5, 'BLOCKED!', '#a0d8ff', true); SFX.clang();
    burst(P.x, P.y, 8, ['#d0e8ff', '#ffffff'], 7, 0.4, 2, 0, P.vy * 0.8); return;
  }
  P.hp -= n; P.inv = 1.4; P.stun = 0.22; shake = Math.max(shake, 0.45); hurtFlash = 0.4; stats.cause = src;
  SFX.hurt(); popText(P.x, P.y - 1.5, '-' + n + ' \u2665', '#ff4040', true);
  if (!stats.hit) { stats.hit = true; stats.noHitDepth = stats.maxDepth; }
  if (P.hp <= 0 && has('phoenix') && !P.phoenixUsed) {
    P.phoenixUsed = true; P.hp = 1; P.inv = 2.5; say('Not today!', true); SFX.fossil();
    popText(P.x, P.y - 2.2, 'PHOENIX FEATHER!', '#ffb040', true);
    burst(P.x, P.y, 30, ['#ffb040', '#ff6020', '#fff0a0'], 12, 1, 3, 0, P.vy * 0.8, true); return;
  }
  if (P.hp <= 0) { P.hp = 0; die(); } else say(pick(Q.hurt[src] || Q.hurt.generic), true);
}
function die() {
  state = 'dying'; dieT = 0; P.vy = -14; P.vx = rnd(-4, 4); P.spin = (Math.random() < 0.5 ? -1 : 1) * rnd(9, 13);
  say('Delved... too... deep...', true); SFX.die(); SFX.drillUpdate(false, 0, false);
  burst(P.x, P.y + 0.6, 6, ['#e8c040', '#b88a1c'], 8, 1, 3, 25, P.vy * 0.2);
}
function collectOre(i, cx, cy) {
  const o = ORES[i], v = gold(o.v, true); addGold(v); stats.ores[i]++;
  popText(cx, cy, '+' + v, css(o.h));
  burst(cx, cy, 4, [css(o.c), css(o.h)], 6, 0.5, 2, 20, P.vy * 0.6);
  SFX.pickup(i);
  if (Math.random() < 0.035) say(pick(Q.ore).replace('%', o.n));
}
function collectGem(i, cx, cy) {
  const g = GEMS[i], v = gold(g.v); addGold(v); stats.gems[i]++;
  const isNew = !save.gems[i]; save.gems[i] = true;
  popText(cx, cy, '+' + v, css(g.c, 1.2), true);
  burst(cx, cy, 14, ['#ffffff', css(g.c), css(g.c, 1.3)], 9, 0.8, 2, 0, P.vy * 0.7, true);
  toasts.push({ kind: 'gem', i, life: 3.6, isNew }); if (toasts.length > 3) toasts.shift();
  SFX.gem(); if (Math.random() < 0.6) say(pick(Q.gem));
}
function collectFossil(i, cx, cy) {
  const f = FOSSILS[i], v = gold(f.v); addGold(v); stats.fossils.push(i);
  const isNew = !save.fossils[i]; save.fossils[i] = true; if (isNew) stats.newFossils++;
  popText(cx, cy, '+' + v, '#f0e0b8', true);
  burst(cx, cy, 12, ['#f0e0b8', '#b09a70', '#ffffff'], 7, 0.8, 2, 10, P.vy * 0.7);
  toasts.push({ kind: 'fossil', i, life: 4.2, isNew }); if (toasts.length > 3) toasts.shift();
  SFX.fossil(); say(pick(Q.fossil), true);
}
function drinkBeer(cx, cy) {
  let msg;
  stats.beers++; save.life.beers++;
  const heal = has('keg') ? 2 : 1, cap = has('keg') ? 8 : 6; let healed = 0, up = false, extra = 0;
  for (let i = 0; i < heal; i++) { if (P.hp < P.maxHp) { P.hp++; healed++; } else if (P.maxHp < cap) { P.maxHp++; P.hp++; up = true; } else extra += 25; }
  if (extra) addGold(gold(extra));
  msg = up ? 'MAX \u2665 UP!' : healed ? '+' + healed + ' \u2665' : '+' + gold(extra);
  popText(cx, cy, msg, '#ff8aa0', true); burst(cx, cy, 10, ['#fffaf0', '#f0c060'], 6, 0.7, 2, 15, P.vy * 0.7);
  SFX.beer(); say(pick(Q.beer), true);
}
function collectAny(t, x, y, cx, cy) {
  if (t >= T.FOSSIL) collectFossil(t - T.FOSSIL, cx, cy);
  else if (t >= T.GEM) collectGem(t - T.GEM, cx, cy);
  else if (t >= T.ORE) collectOre(t - T.ORE, cx, cy);
  else if (t === T.BEER) drinkBeer(cx, cy);
}
function rockCols(x, y) { const c = BIOMES[getBio(x, y)].rock; return [css(c), css(c, 0.7), css(c, 1.25)]; }
function hitTile(x, y, t) {
  if (t === T.BEDROCK) return;
  const cx = x + 0.5, cy = y + 0.5;
  if (t === T.LAVA) {
    P.inLava = true; hurt(has('fireproof') || has('dragon') ? 1 : 2, 'lava');
    if (Math.random() < 0.3) burst(cx, cy, 3, ['#ffb030', '#ff6010', '#ffe080'], 6, 0.5, 2, 20, P.vy * 0.6, true);
    return;
  }
  setTile(x, y, T.AIR);
  if (t === T.ROCK) { P.drilling = true; if (Math.random() < 0.45) parts.push({ x: cx + rnd(-0.4, 0.4), y: P.y + 1.1, vx: rnd(-7, 7), vy: P.vy - rnd(3, 9), life: 0.5, max: 0.5, col: pick(rockCols(x, y)), size: rnd(1.5, 3), grav: 25 }); return; }
  if (t === T.QUARTZ || t === T.OBSIDIAN) {
    burst(cx, cy, 14, t === T.QUARTZ ? ['#ffffff', '#e0d8f4', '#c8b8e8'] : ['#2a1a3a', '#8a6ac8', '#140a1e'], 9, 0.7, 2.5, 25, P.vy * 0.6);
    SFX.shatter(); if (t === T.QUARTZ) save.life.quartz++;
    if (t === T.QUARTZ ? has('diamond') : has('adamant')) { P.drilling = true; if (Math.random() < 0.35) popText(cx, cy, 'SMASH!', '#e0d8ff'); }
    else hurt(1, t === T.QUARTZ ? 'quartz' : 'obsidian');
    return;
  }
  if (t === T.TNT) { explode(x, y); return; }
  P.drilling = true;
  collectAny(t, x, y, cx, cy);
}
function explode(tx, ty) {
  SFX.boom(); shake = 0.8; whiteFlash = 0.35; if (save.life) save.life.tnt++;
  const cx = tx + 0.5, cy = ty + 0.5, RAD = 2.7;
  for (let y = Math.floor(cy - RAD); y <= Math.ceil(cy + RAD); y++) for (let x = Math.floor(cx - RAD); x <= Math.ceil(cx + RAD); x++) {
    if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > RAD) continue;
    const t = getTile(x, y);
    if (t === T.AIR || t === T.BEDROCK || t === T.LAVA) continue;
    if (t === T.TNT) { booms.push({ x, y, t: 0.12 }); continue; }
    setTile(x, y, T.AIR);
    collectAny(t, x, y, x + 0.5, y + 0.5);
  }
  burst(cx, cy, 40, ['#ffe080', '#ff9020', '#ff4010', '#555', '#333'], 14, 0.9, 4, 8, state === 'play' ? P.vy * 0.5 : 0, true);
  for (const e of ents) if (!e.dead && Math.hypot(e.x - cx, e.y - cy) < 3.6) killEnemy(e, true);
  if (state === 'play' && Math.hypot(P.x - cx, P.y - cy) < 3.4) { const wasInv = P.inv > 0; hurt(1, 'tnt'); if (!wasInv) P.soot = 4; }
}
function killEnemy(e, byBoom) {
  if (e.dead) return; e.dead = true;
  const E = ENEMIES[e.type], v = gold(E.v); addGold(v); stats.kills++; save.life.kills++;
  popText(e.x, e.y, '+' + v, '#ffd84a', true);
  burst(e.x, e.y, 16, E.goo, 9, 0.7, 2.5, 20, state === 'play' ? P.vy * 0.6 : 0);
  SFX.kill(); if (!byBoom && Math.random() < 0.3) say(pick(Q.kill));
}
function inputDir() {
  let d = 0;
  if (keys.ArrowLeft || keys.KeyA) d -= 1;
  if (keys.ArrowRight || keys.KeyD) d += 1;
  return clamp(d + touchDir, -1, 1);
}
function mineOverlap() {
  const half = has('wide') ? 0.92 : 0.42;
  const x0 = Math.floor(P.x - half), x1 = Math.floor(P.x + half), y0 = Math.floor(P.y - 0.95), y1 = Math.floor(P.y + 1.4);
  if (has('magnet')) for (let y = y0; y <= y1; y++) for (const x of [x0 - 1, x1 + 1]) {
    const t = getTile(x, y);
    if (t >= T.ORE || t === T.BEER) {
      setTile(x, y, T.AIR); collectAny(t, x, y, x + 0.5, y + 0.5);
      for (let k = 0; k < 4; k++) parts.push({ x: x + 0.5, y: y + 0.5, vx: (P.x - x - 0.5) * 8, vy: P.vy + (P.y - y - 0.5) * 8, life: 0.15, max: 0.15, col: '#9ad0ff', size: 2, grav: 0, glow: true });
    }
  }
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = getTile(x, y);
    if (t !== T.AIR) hitTile(x, y, t);
    if (state !== 'play') return;
  }
}
function updatePlay(dt) {
  const depth = Math.max(0, P.y);
  P.braking = has('brake') && !!(keys.ArrowUp || keys.KeyW || touchBrake);
  const base0 = Math.min(34, 10 + depth * 0.01), base = base0 * (P.braking ? 0.55 : 1);
  const hs = 11 + base0 * 0.5;
  P.vx += (inputDir() * hs - P.vx) * Math.min(1, dt * 12);
  P.tilt = lerp(P.tilt, -P.vx / hs * 0.35, Math.min(1, dt * 10));
  const airBelow = !isSolid(getTile(Math.floor(P.x), Math.floor(P.y + 1.45)));
  if (airBelow) P.vy = Math.min(base * 1.7, P.vy + 40 * dt);
  else P.vy = P.vy > base ? Math.max(base, P.vy - 50 * dt) : Math.min(base, P.vy + 25 * dt);
  let vy = P.vy;
  if (P.inLava && !has('fireproof')) vy *= 0.6;
  if (P.stun > 0) { vy *= 0.3; P.stun -= dt; }
  P.inLava = false; P.drilling = false;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(vy), Math.abs(P.vx)) * dt / 0.35)), sdt = dt / steps;
  for (let i = 0; i < steps && state === 'play'; i++) {
    P.x = clamp(P.x + P.vx * sdt, 1.45, WT - 1.45);
    P.y += vy * sdt;
    mineOverlap();
  }
  P.inv = Math.max(0, P.inv - dt); P.soot = Math.max(0, P.soot - dt);
  stats.maxDepth = Math.max(stats.maxDepth, P.y);
  achT -= dt; if (achT <= 0 && state === 'play') { achT = 0.5; checkAchievements(true); }
  if (has('map')) { mmT -= dt; if (mmT <= 0) { mmT = 0.2; updateMinimap(); } }
  if (P.braking && P.vy > 5 && Math.random() < dt * 30) parts.push({ x: P.x + rnd(-0.5, 0.5), y: P.y + 1.2, vx: rnd(-8, 8), vy: P.vy - rnd(4, 10), life: 0.3, max: 0.3, col: pick(['#ffb040', '#ffe080']), size: 1.5, grav: 10, glow: true });
  const bi = biomeForDepth(P.y);
  if (bi > lastBiome) {
    lastBiome = bi; banner = { text: BIOMES[bi].name.toUpperCase(), sub: BIOMES[bi].d + ' m', life: 3 };
    say(BIOME_QUIPS[bi], true);
  }
  if (P.drilling && Math.random() < dt * 20) parts.push({ x: P.x + rnd(-0.3, 0.3), y: P.y + 1.3, vx: rnd(-5, 5), vy: P.vy - rnd(2, 6), life: 0.25, max: 0.25, col: pick(['#fff4a0', '#ffd040']), size: 1.2, grav: 0, glow: true });
  if (P.vy > 15 && Math.random() < dt * 25) parts.push({ x: P.x + rnd(-8, 8), y: P.y + rnd(-6, 10), vx: 0, vy: 0, life: 0.22, max: 0.22, col: 'rgba(255,255,255,0.18)', streak: P.vy * 0.05, grav: 0 });
  // lava bubbles
  if (lavaSurf.length && Math.random() < dt * Math.min(3, lavaSurf.length * 0.035)) {
    const k = ((Math.random() * lavaSurf.length / 2) | 0) * 2;
    projs.push({ kind: 'bubble', x: lavaSurf[k] + 0.5, y: lavaSurf[k + 1] + 0.1, vx: rnd(-1.5, 1.5), vy: -rnd(9, 15), life: 3, grav: 22 });
    if (Math.random() < 0.3) SFX.sizzle();
  }
  // pending TNT chain reactions
  for (const b of booms) { b.t -= dt; if (b.t <= 0 && getTile(b.x, b.y) === T.TNT) { setTile(b.x, b.y, T.AIR); explode(b.x, b.y); b.done = true; } else if (b.t <= 0) b.done = true; }
  booms = booms.filter(b => !b.done);
}
function updateIntro(dt) {
  introT += dt; const t = introT;
  if (t < 0.75) { P.x = lerp(57.5, 61.8, t / 0.75); P.y = -1.5; P.rot = Math.PI; P.run = true; }
  else if (t < 1.35) {
    if (!P.jumped) { P.jumped = true; say(pick(Q.start), true); SFX.jump(); }
    const k = (t - 0.75) / 0.6;
    P.x = lerp(61.8, 64.5, k); P.y = -1.5 - Math.sin(k * Math.PI) * 3.2; P.rot = Math.PI + k * Math.PI;
  } else {
    P.rot = 0; P.vy += 35 * dt; P.y += P.vy * dt;
    if (P.y > 1.2) { state = 'play'; P.vy = Math.max(P.vy, 10); }
  }
}
function updateDying(dt) {
  dieT += dt; P.vy += 30 * dt; P.x += P.vx * dt; P.y += P.vy * dt; P.rot += P.spin * dt;
  if (dieT > 2.4) { state = 'over'; overT = 0; showGameOver(); }
}

// ---------------------------------------------------------------- enemies
function flyMove(e, dt) {
  const nx = e.x + e.vx * dt; if (isSolid(getTile(Math.floor(nx), Math.floor(e.y)))) e.vx *= -0.6; else e.x = nx;
  const ny = e.y + e.vy * dt; if (isSolid(getTile(Math.floor(e.x), Math.floor(ny)))) e.vy *= -0.6; else e.y = ny;
}
function throwAt(e, kind, speed) {
  const d = Math.hypot(P.x - e.x, P.y - e.y), t0 = d / (speed + P.vy * 0.6);
  const tx = P.x + P.vx * t0 * 0.5, ty = Math.min(e.y - 0.8, P.y - 0.3 + P.vy * t0);
  const dx = tx - e.x, dy = ty - e.y, dd = Math.hypot(dx, dy) || 1;
  projs.push({ kind, x: e.x, y: e.y - 0.4, vx: dx / dd * speed, vy: dy / dd * speed, life: 3, grav: 0 });
  SFX.throwS(); e.throwAnim = 0.3;
}
function updEnemy(e, dt) {
  e.t += dt; if (e.throwAnim) e.throwAnim = Math.max(0, e.throwAnim - dt);
  const dx = P.x - e.x, dy = P.y - e.y, dist = Math.hypot(dx, dy), alive = state === 'play';
  switch (e.type) {
    case 'bat': {
      if (alive && dist < 11) {
        const tx = P.x + (e.x < P.x ? -0.3 : 0.3), ty = P.y - 0.6, ddx = tx - e.x, ddy = ty - e.y, dd = Math.hypot(ddx, ddy) || 1, k = Math.min(1, dt * 3);
        e.vx += (ddx / dd * 7.5 - e.vx) * k; e.vy += (ddy / dd * 7.5 - e.vy) * k;
      } else { e.vx = Math.sin(e.t * 1.3 + e.ph) * 2.5; e.vy = Math.cos(e.t * 1.9 + e.ph) * 1.5; }
      flyMove(e, dt); break;
    }
    case 'spider': {
      const sw = Math.sin(e.t * 2.2 + e.ph) * 0.9;
      e.len = e.baseLen + Math.sin(e.t * 1.3 + e.ph) * 0.5;
      e.x = e.ax + Math.sin(sw) * e.len; e.y = e.ay + Math.cos(sw) * e.len; break;
    }
    case 'goblin': case 'slime': {
      const below = getTile(Math.floor(e.x), Math.floor(e.y + 0.45));
      const grounded = (isSolid(below) || (e.type === 'slime' && below === T.LAVA)) && e.vy >= 0;
      if (grounded) { e.y = Math.floor(e.y + 0.45) - 0.45; e.vy = 0; } else { e.vy += 24 * dt; }
      e.ground = grounded;
      e.cool -= dt;
      if (e.type === 'goblin') {
        if (grounded) {
          const nx = e.x + e.dir * 1.6 * dt, ahead = Math.floor(nx + e.dir * 0.35), fy = Math.floor(e.y);
          if (isSolid(getTile(ahead, fy)) || !isSolid(getTile(ahead, fy + 1))) e.dir *= -1; else e.x = nx;
        }
        if (alive && e.cool <= 0 && dy < -1.5 && dy > -17 && Math.abs(dx) < 11) { throwAt(e, 'spear', 15); e.cool = 1.9; }
      } else {
        if (grounded) { e.vx *= 0.8; if (alive && e.cool <= 0 && Math.abs(dx) < 10 && dy < 0 && dy > -14) { e.vy = -rnd(9, 13); e.vx = clamp(dx * 0.8, -5, 5); e.cool = rnd(0.8, 1.5); } }
        const nx = e.x + e.vx * dt; if (!isSolid(getTile(Math.floor(nx), Math.floor(e.y)))) e.x = nx; else e.vx *= -0.5;
      }
      e.y += e.vy * dt;
      if (e.vy < 0 && isSolid(getTile(Math.floor(e.x), Math.floor(e.y - 0.4)))) e.vy = 0;
      break;
    }
    case 'imp': {
      const tx = P.x + Math.sin(e.t * 0.8 + e.ph) * 5, ty = e.homeY + Math.sin(e.t * 2 + e.ph) * 0.8;
      e.vx += ((tx - e.x) * 1.2 - e.vx) * Math.min(1, dt * 2); e.vx = clamp(e.vx, -5, 5); e.vy = (ty - e.y) * 2;
      if (!alive) e.vx *= 0.9;
      flyMove(e, dt); e.cool -= dt;
      if (alive && e.cool <= 0 && dy < -2 && dy > -15 && Math.abs(dx) < 12) { throwAt(e, 'fire', 12); e.cool = 1.6; }
      break;
    }
  }
  if (alive && !e.dead) {
    const r = e.r;
    if (Math.abs(e.x - P.x) < 0.42 + r && e.y + r > P.y - 0.95 && e.y - r < P.y + 1.4) {
      if (e.y > P.y - 0.1) killEnemy(e);
      else { hurt(1, e.type); e.vx = (e.x < P.x ? -1 : 1) * 8; }
    }
  }
}
function updateEntities(dt) {
  for (const e of ents) {
    if (e.dead) continue;
    if (e.y < camY - 25) { e.dead = true; continue; }
    if (e.y > camY + viewH + 15) continue;
    updEnemy(e, dt);
  }
  ents = ents.filter(e => !e.dead);
  for (const p of projs) {
    p.life -= dt; p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    const t = getTile(Math.floor(p.x), Math.floor(p.y));
    if (p.kind === 'bubble') { if (p.vy > 0 && (t === T.LAVA || isSolid(t))) p.life = 0; }
    else if (isSolid(t)) { p.life = 0; burst(p.x, p.y, 5, p.kind === 'fire' ? ['#ffb030', '#ff5010'] : ['#8a6a3a', '#aaa'], 4, 0.3, 1.5, 10); }
    if (p.kind === 'fire' && Math.random() < 0.5) parts.push({ x: p.x, y: p.y, vx: rnd(-1, 1), vy: rnd(-1, 1), life: 0.3, max: 0.3, col: pick(['#ffb030', '#ff6010']), size: 2, grav: 0, glow: true });
    if (state === 'play' && p.life > 0 && Math.abs(p.x - P.x) < 0.5 && p.y > P.y - 1.1 && p.y < P.y + 1.4) {
      p.life = 0; hurt(1, p.kind === 'spear' ? 'spear' : p.kind === 'fire' ? 'fireball' : 'bubble');
    }
  }
  projs = projs.filter(p => p.life > 0 && p.y > camY - 10);
}

// ---------------------------------------------------------------- main update
function update(dt) {
  time += dt;
  if (state === 'title') {
    titleQuipT -= dt; if (titleQuipT <= 0) { say(pick(Q.title), true); titleQuipT = 5; }
  } else if (state === 'intro') updateIntro(dt);
  else if (state === 'play') updatePlay(dt);
  else if (state === 'dying') updateDying(dt);
  else if (state === 'over') overT += dt;

  if (state === 'play' || state === 'dying') updateEntities(dt);

  for (const p of parts) { p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  parts = parts.filter(p => p.life > 0);
  for (const t of texts) { t.ry -= 1.6 * dt; t.life -= dt; } texts = texts.filter(t => t.life > 0);
  for (const t of toasts) t.life -= dt; toasts = toasts.filter(t => t.life > 0);
  if (banner) { banner.life -= dt; if (banner.life <= 0) banner = null; }
  if (quip) { quip.life -= dt; if (quip.life <= 0) quip = null; }
  shake = Math.max(0, shake - dt); hurtFlash = Math.max(0, hurtFlash - dt); whiteFlash = Math.max(0, whiteFlash - dt);

  // camera
  const speed = state === 'play' ? P.vy : 10;
  let vhT = lerp(23, 30, clamp((speed - 10) / 26, 0, 1));
  if (state === 'play' && has('widelamp')) vhT *= 1.3;
  vhT = Math.max(vhT, 18 * canvas.height / Math.max(1, canvas.width));
  viewH = lerp(viewH, vhT, Math.min(1, dt * 1.5));
  S = canvas.height / viewH; viewW = canvas.width / S;
  let tx, ty;
  if (state === 'title') { tx = 61 - viewW * (canvas.width > canvas.height ? 0.68 : 0.5); ty = -viewH * 0.68; camX = tx; camY = ty; }
  else if (state === 'intro') { tx = P.x - viewW / 2; ty = Math.max(-viewH * 0.68, P.y - viewH * 0.3); camX = lerp(camX, tx, Math.min(1, dt * 3)); camY = lerp(camY, ty, Math.min(1, dt * 3)); }
  else if (state === 'play') { tx = P.x - viewW / 2; ty = P.y - viewH * 0.3; camX = lerp(camX, tx, Math.min(1, dt * 10)); camY += (ty - camY) * Math.min(1, dt * 6) + P.vy * dt * (P.stun > 0 ? 0.3 : 1); }
  if (viewW >= WT + 4) camX = WT / 2 - viewW / 2; else camX = clamp(camX, -2, WT + 2 - viewW);
  ensureChunks();

  SFX.drillUpdate(state === 'play', P.vy, P.drilling);
}

// ---------------------------------------------------------------- drawing: world
function drawSky() {
  const gy = (0 - camY) * S + shY; if (gy <= 0) return;
  const W = canvas.width;
  const g = ctx.createLinearGradient(0, gy - viewH * S, 0, gy);
  g.addColorStop(0, '#2f7fd0'); g.addColorStop(1, '#c4ebff');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, gy + 1);
  ctx.fillStyle = 'rgba(255,245,180,0.3)'; ctx.beginPath(); ctx.arc(W * 0.82, gy - 13 * S, 2.6 * S, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff6b0'; ctx.beginPath(); ctx.arc(W * 0.82, gy - 13 * S, 1.6 * S, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 6; i++) {
    const span = W + 8 * S, cx = ((((i * 23 + time * 0.5 - camX * 0.3) * S) % span) + span) % span - 4 * S, cy = gy - (9 + (i % 3) * 2.4) * S;
    ctx.beginPath(); ctx.ellipse(cx, cy, 2.2 * S, 0.7 * S, 0, 0, 7); ctx.ellipse(cx + 1.2 * S, cy - 0.4 * S, 1.3 * S, 0.7 * S, 0, 0, 7); ctx.fill();
  }
  const layer = (par, col, fn) => {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, gy + 1);
    for (let sx = 0; sx <= W + 4; sx += 4) { const wx = camX * par + sx / S; ctx.lineTo(sx, gy - fn(wx) * S); }
    ctx.lineTo(W, gy + 1); ctx.fill();
  };
  layer(0.4, '#8fb0d0', wx => 5 + 2.5 * Math.sin(wx * 0.13) + 1.5 * Math.sin(wx * 0.31 + 1));
  layer(0.7, '#5c9a45', wx => 1.6 + 1.0 * Math.sin(wx * 0.21) + 0.6 * Math.sin(wx * 0.5));
}
function drawTiles() {
  const x0 = Math.floor(camX) - 1, x1 = Math.ceil(camX + viewW) + 1, y0 = Math.max(0, Math.floor(camY)), y1 = Math.ceil(camY + viewH);
  const lf = ((time * 8) | 0) % 8;
  lavaVis.length = 0; lavaSurf.length = 0; gemVis.length = 0; treasVis.length = 0; hazVis.length = 0;
  for (let y = y0; y <= y1; y++) {
    const sy = Math.floor((y - camY) * S + shY), h = Math.floor((y + 1 - camY) * S + shY) - sy, v = (y & 3) * 16;
    for (let x = x0; x <= x1; x++) {
      const sx = Math.floor((x - camX) * S + shX), w = Math.floor((x + 1 - camX) * S + shX) - sx, u = (x & 3) * 16;
      if (x < 0 || x >= WT) { ctx.drawImage(TEX.bedrock, u, v, 16, 16, sx, sy, w, h); continue; }
      const t = getTile(x, y), b = getBio(x, y);
      if (t === T.AIR || t === T.LAVA) {
        ctx.drawImage(TEX.back[b], u, v, 16, 16, sx, sy, w, h);
        if (t === T.LAVA) {
          ctx.drawImage(TEX.lava[lf], u, v, 16, 16, sx, sy, w, h); lavaVis.push(x, y);
          if (getTile(x, y - 1) === T.AIR) { lavaSurf.push(x, y); ctx.fillStyle = 'rgba(255,236,140,0.85)'; ctx.fillRect(sx, sy + Math.sin(time * 4 + x) * h * 0.05, w, Math.max(1, h * 0.12)); }
        } else {
          if (isSolid(getTile(x, y - 1))) { ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fillRect(sx, sy, w, (h * 0.3) | 0); }
          if (isSolid(getTile(x - 1, y))) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(sx, sy, (w * 0.22) | 0, h); }
          if (isSolid(getTile(x + 1, y))) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(sx + w - ((w * 0.22) | 0), sy, (w * 0.22) | 0, h); }
        }
        continue;
      }
      ctx.drawImage(t === T.BEDROCK ? TEX.bedrock : TEX.rock[b], u, v, 16, 16, sx, sy, w, h);
      let ov = null;
      if (t >= T.FOSSIL) { ov = TEX.fossil[t - T.FOSSIL]; treasVis.push(x, y); }
      else if (t >= T.GEM) { ov = TEX.gem[t - T.GEM]; gemVis.push(x, y); treasVis.push(x, y); }
      else if (t >= T.ORE) { ov = TEX.ore[t - T.ORE][(x * 7 + y * 13) & 1]; if (ORES[t - T.ORE].v >= 25) treasVis.push(x, y); }
      else if (t === T.QUARTZ) { ov = TEX.quartz; gemVis.push(x, y); hazVis.push(x, y); }
      else if (t === T.OBSIDIAN) { ov = TEX.obsidian; hazVis.push(x, y); }
      else if (t === T.TNT) { ov = TEX.tnt; hazVis.push(x, y); }
      else if (t === T.BEER) { ov = TEX.beer; treasVis.push(x, y); }
      if (ov) ctx.drawImage(ov, 0, 0, 16, 16, sx, sy, w, h);
      if (y === 0) ctx.drawImage(TEX.grass, u, 0, 16, 16, sx, sy, w, h);
    }
  }
}
function worldXf() { ctx.setTransform(S, 0, 0, S, -camX * S + shX, -camY * S + shY); }
function drawPine(x, h) {
  ctx.fillStyle = '#5a3a1e'; ctx.fillRect(x - 0.12, -h * 0.3, 0.24, h * 0.3);
  for (let i = 0; i < 3; i++) {
    const by = -h * 0.22 - i * h * 0.24, w = (1.1 - i * 0.3) * h * 0.42;
    ctx.fillStyle = i % 2 ? '#2f6b34' : '#286030';
    ctx.beginPath(); ctx.moveTo(x - w, by); ctx.lineTo(x, by - h * 0.42); ctx.lineTo(x + w, by); ctx.fill();
  }
}
function drawSurface() {
  if (camY > 2) return;
  worldXf();
  [36, 41.5, 47, 52, 72, 77.5, 83, 89, 95, 30, 101].forEach(tx => drawPine(tx, 2.4 + ((tx * 7) % 3) * 0.45));
  ctx.fillStyle = '#6b4423'; ctx.fillRect(59.9, -1.7, 0.2, 1.7);
  ctx.fillStyle = '#3a2410'; ctx.fillRect(58.45, -2.95, 3.1, 1.5);
  ctx.fillStyle = '#9a6634'; ctx.fillRect(58.55, -2.85, 2.9, 1.3);
  ctx.fillStyle = '#7a4f2a'; ctx.fillRect(62.65, -3.2, 0.28, 3.2); ctx.fillRect(66.07, -3.2, 0.28, 3.2); ctx.fillRect(62.35, -3.5, 4.3, 0.32);
  ctx.fillStyle = '#5a3a1a'; ctx.fillRect(62.35, -3.2, 4.3, 0.06);
  ctx.strokeStyle = '#c8a870'; ctx.lineWidth = 0.06; ctx.beginPath(); ctx.moveTo(65.7, -3.18); ctx.lineTo(65.7, -1.9 + Math.sin(time * 1.5) * 0.06); ctx.stroke();
  ctx.fillStyle = '#6a6a70'; ctx.fillRect(65.45, -1.95, 0.5, 0.45); ctx.fillStyle = '#4a4a50'; ctx.fillRect(65.45, -1.95, 0.5, 0.08);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const sx = (60 - camX) * S + shX, sy = (-2.28 - camY) * S + shY;
  ctx.font = `${Math.max(7, S * 0.22)}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff3d0';
  ctx.fillText("DON'T DIG", sx, sy); ctx.fillText('TOO DEEP!', sx, sy + S * 0.4);
}

// --- characters (drawn in 1/16-tile pixel units, origin at the dwarf's head) ---
function R(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }
function drawDwarf(o) {
  const t = time, kick = o.kick ? Math.sin(t * 24) * 1.8 : 0, soot = o.soot;
  const skin = soot ? '#6a5a50' : '#f2b48c', beard = soot ? '#3a3634' : '#d8662a', beard2 = soot ? '#2a2624' : '#a84a1a', stache = soot ? '#4a4440' : '#e8782e';
  // legs & boots (up top — he's diving head first!)
  R(-5.5, -18 + kick, 4.5, 6.5, '#3b4f8f'); R(-6, -22 + kick, 5.5, 4.2, '#4a2e17'); R(-6, -22 + kick, 5.5, 1, '#6b4423');
  R(1, -18 - kick, 4.5, 6.5, '#3b4f8f'); R(0.5, -22 - kick, 5.5, 4.2, '#4a2e17'); R(0.5, -22 - kick, 5.5, 1, '#6b4423');
  R(-6.5, -12.5, 13, 2.6, '#2b1a0e'); R(-1.6, -12.8, 3.2, 3.2, '#e8c040');
  R(-6.5, -10, 13, 6.5, '#3f7f3a');
  R(-9.5, -8, 3.2, 16, '#356d31'); R(6.3, -8, 3.2, 16, '#356d31');
  R(-9.5, 7.5, 3.2, 3.6, skin); R(6.3, 7.5, 3.2, 3.6, skin);
  // glorious beard, blown upward by sheer velocity
  ctx.fillStyle = beard; ctx.beginPath(); ctx.moveTo(-5.5, -3);
  for (let i = 0; i <= 7; i++) ctx.lineTo(-6 + i * (12 / 7), -11 - (i % 2 ? 3 : 0) - Math.sin(t * 30 + i * 1.7) * 1.5 * (o.flap || 1));
  ctx.lineTo(5.5, -3); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 3; i++) R(-3.5 + i * 3, -9.5 - Math.sin(t * 30 + i) * (o.flap || 1), 1, 5, beard2);
  // face (upside down)
  R(-5, -4, 10, 8.5, skin);
  R(-2, -3.6, 4, 2.6, '#4a0c0c'); R(-1.2, -3.6, 2.4, 1, '#c84848');
  R(-6, -1.5, 12, 2, stache); R(-7.5, -4, 2, 3, stache); R(5.5, -4, 2, 3, stache);
  R(-2, 0.3, 4, 3, soot ? '#7a5a50' : '#e8907a'); R(-1.2, 0.8, 1.2, 1, soot ? '#8a7a70' : '#ffd0c0');
  if (o.dead) {
    for (const ex of [-3.5, 3]) { R(ex - 1, 1.5, 1, 1, '#111'); R(ex + 1, 1.5, 1, 1, '#111'); R(ex, 2.5, 1, 1, '#111'); R(ex - 1, 3.5, 1, 1, '#111'); R(ex + 1, 3.5, 1, 1, '#111'); }
  } else if ((t % 3.2) < 0.12) { R(-4.5, 2.4, 2.5, 0.8, '#111'); R(2, 2.4, 2.5, 0.8, '#111'); }
  else { R(-4.5, 1.5, 2.5, 2.2, '#fff'); R(2, 1.5, 2.5, 2.2, '#fff'); R(-3.6 + (o.look || 0), 2.5, 1.1, 1.1, '#111'); R(2.9 + (o.look || 0), 2.5, 1.1, 1.1, '#111'); }
  R(-5.2, 3.7, 4, 1.3, beard2); R(1.2, 3.7, 4, 1.3, beard2);
  // mining helmet & lamp
  if (!o.noHelmet) {
    R(-7.5, 4.6, 15, 1.6, '#b88a1c'); R(-6.5, 6.2, 13, 3, '#e8c040'); R(-5, 9.2, 10, 1.5, '#e8c040'); R(-5, 6.4, 2, 2.5, '#fff0a0');
    R(-1.8, 6.6, 3.6, 2.6, '#fffbe0'); R(-1.8, 6.6, 3.6, 0.6, '#c0a040');
  }
  // the DRILL
  R(-6.5, 10.7, 13, 3.4, '#c0392b'); R(-6.5, 10.7, 13, 0.9, '#e86050'); R(-6.5, 13.3, 13, 0.8, '#7a2018');
  for (let i = 0; i < 11; i++) { const w = 10 * (1 - i / 11), s = ((i + Math.floor(t * 45)) % 3 === 0); R(-w / 2, 14.1 + i, w, 1, s ? '#5d6570' : '#b9c2cc'); }
}
function drawPlayer() {
  if (state === 'over') return;
  if (P.inv > 0 && state === 'play' && ((time * 18) | 0) % 2) return;
  const sc = S * 1.1 / 16;
  ctx.setTransform(sc, 0, 0, sc, Math.round((P.x - camX) * S + shX), Math.round((P.y - camY) * S + shY));
  let rot = P.rot + (state === 'play' ? P.tilt : 0);
  if (state === 'title') { ctx.translate(0, Math.sin(time * 3) * 0.4); }
  ctx.rotate(rot);
  drawDwarf({ kick: state !== 'title', soot: P.soot > 0, dead: state === 'dying', flap: state === 'play' ? 1 + P.vy / 20 : 0.4, look: state === 'play' ? clamp(P.vx / 10, -1, 1) : 0 });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
function entXf(x, y, sc = 1, rot = 0) {
  const k = S * sc / 16; ctx.setTransform(k, 0, 0, k, (x - camX) * S + shX, (y - camY) * S + shY); if (rot) ctx.rotate(rot);
}
function drawEnemy(e) {
  const t = time;
  if (e.type === 'spider') {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = 'rgba(230,230,230,0.55)'; ctx.lineWidth = Math.max(1, S * 0.04);
    ctx.beginPath(); ctx.moveTo((e.ax - camX) * S + shX, (e.ay - camY) * S + shY); ctx.lineTo((e.x - camX) * S + shX, (e.y - camY) * S + shY); ctx.stroke();
  }
  const flip = e.dir < 0 && (e.type === 'goblin');
  entXf(e.x, e.y); if (flip) ctx.scale(-1, 1);
  switch (e.type) {
    case 'bat': {
      const f = Math.sin(t * 28 + e.ph);
      ctx.fillStyle = '#2b1d3a';
      ctx.beginPath(); ctx.moveTo(-2, -1); ctx.lineTo(-10, -4 - f * 4); ctx.lineTo(-8, 1); ctx.lineTo(-5, 0); ctx.lineTo(-3, 3); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(2, -1); ctx.lineTo(10, -4 - f * 4); ctx.lineTo(8, 1); ctx.lineTo(5, 0); ctx.lineTo(3, 3); ctx.closePath(); ctx.fill();
      R(-3, -3, 6, 6, '#4a3560'); R(-3, -5, 1.5, 2, '#4a3560'); R(1.5, -5, 1.5, 2, '#4a3560');
      R(-2, -1.5, 1.3, 1.3, '#ff3b3b'); R(0.7, -1.5, 1.3, 1.3, '#ff3b3b'); R(-1, 1.5, 0.7, 1, '#fff'); R(0.3, 1.5, 0.7, 1, '#fff');
      break;
    }
    case 'spider': {
      ctx.strokeStyle = '#111'; ctx.lineWidth = 1;
      for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 4; i++) {
        const a = -0.9 + i * 0.6, wig = Math.sin(t * 12 + i + s) * 0.8;
        ctx.beginPath(); ctx.moveTo(0, 0.5); ctx.lineTo(s * (4 + Math.cos(a) * 2), -2 + i * 1.6 + wig); ctx.lineTo(s * (7 + Math.cos(a)), i * 2.2 - 1 + wig); ctx.stroke();
      }
      ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(0, 1.5, 3.5, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(0, -2.2, 2.2, 0, 7); ctx.fill();
      R(-0.6, 0.5, 1.2, 2.5, '#c01818'); R(-1.4, -2.8, 0.9, 0.9, '#ff5050'); R(0.5, -2.8, 0.9, 0.9, '#ff5050');
      break;
    }
    case 'goblin': {
      const st = Math.sin(e.t * 10) * 1;
      R(-3, 4, 2.5, 3 + st * 0.5, '#3a2a1a'); R(0.5, 4, 2.5, 3 - st * 0.5, '#3a2a1a');
      R(-3.5, -1.5, 7, 6, '#6b4a2b'); R(-3.5, 2, 7, 1, '#3a2410');
      R(-3.5, -8, 7, 6.5, '#5aa040'); R(-6.5, -7, 3, 1.5, '#5aa040'); R(3.5, -7, 3, 1.5, '#5aa040'); R(-7, -7.5, 1, 1, '#5aa040'); R(6, -7.5, 1, 1, '#5aa040');
      R(-2.5, -6, 1.5, 1.5, '#ffef40'); R(1, -6, 1.5, 1.5, '#ffef40'); R(-2, -5.5, 0.7, 0.7, '#000'); R(1.5, -5.5, 0.7, 0.7, '#000');
      R(-2, -3.5, 4, 1, '#2a3a1a'); R(1, -3.5, 0.8, 1, '#fff');
      if (!e.throwAnim) { R(4, -11, 0.9, 16, '#7a5a2a'); ctx.fillStyle = '#bbb'; ctx.beginPath(); ctx.moveTo(3.2, -11); ctx.lineTo(4.45, -14); ctx.lineTo(5.7, -11); ctx.fill(); }
      R(3.5, 0, 2, 2, '#5aa040');
      break;
    }
    case 'imp': {
      const f = Math.sin(t * 22 + e.ph);
      ctx.fillStyle = '#6a1010';
      ctx.beginPath(); ctx.moveTo(-2, -1); ctx.lineTo(-9, -5 - f * 3); ctx.lineTo(-6, 2); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(2, -1); ctx.lineTo(9, -5 - f * 3); ctx.lineTo(6, 2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#a01818'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 4); ctx.quadraticCurveTo(4, 8, 2 + Math.sin(t * 6) * 2, 10); ctx.stroke();
      R(-3, -3, 6, 7, '#d0302a'); R(-3, -3, 6, 1.5, '#ff5a40');
      R(-3, -5.5, 1.2, 2.5, '#f0e0c0'); R(1.8, -5.5, 1.2, 2.5, '#f0e0c0');
      R(-2, -1.5, 1.4, 1.2, '#ffe040'); R(0.6, -1.5, 1.4, 1.2, '#ffe040'); R(-1.5, 1, 3, 0.8, '#3a0000');
      break;
    }
    case 'slime': {
      const sq = e.ground ? 1 + Math.sin(t * 8 + e.ph) * 0.12 : 0.8;
      ctx.scale(1 / sq, sq); ctx.translate(0, 2 * (1 - sq));
      ctx.fillStyle = '#c83a10'; ctx.beginPath(); ctx.ellipse(0, 1.5, 6.5, 5, 0, Math.PI, 0); ctx.lineTo(6.5, 5); ctx.lineTo(-6.5, 5); ctx.fill();
      ctx.fillStyle = '#ff9a30'; ctx.beginPath(); ctx.ellipse(0, 1.5, 5, 3.8, 0, Math.PI, 0); ctx.fill();
      R(-2.5, 0, 1.6, 2, '#1a0800'); R(1, 0, 1.6, 2, '#1a0800'); R(-3.5, -2.5, 2, 1, '#ffe0a0');
      break;
    }
  }
}
function drawProj(p) {
  if (p.kind === 'spear') {
    entXf(p.x, p.y, 1, Math.atan2(p.vy, p.vx));
    R(-8, -0.5, 13, 1, '#8a6a3a'); ctx.fillStyle = '#ccc'; ctx.beginPath(); ctx.moveTo(5, -1.8); ctx.lineTo(9, 0); ctx.lineTo(5, 1.8); ctx.fill();
    R(-9, -1.2, 2, 2.4, '#c04040');
  } else {
    entXf(p.x, p.y);
    const r = p.kind === 'fire' ? 3.2 : 3.6;
    ctx.fillStyle = '#ff5010'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd060'; ctx.beginPath(); ctx.arc(-0.6, -0.6, r * 0.55, 0, 7); ctx.fill();
  }
}
function drawParticles() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const p of parts) {
    const sx = (p.x - camX) * S + shX, sy = (p.y - camY) * S + shY;
    ctx.globalAlpha = clamp(p.life / p.max * 1.5, 0, 1);
    ctx.fillStyle = p.col;
    if (p.streak) ctx.fillRect(sx, sy, Math.max(1, S * 0.05), p.streak * S);
    else { const sz = Math.max(1, p.size * S / 16); ctx.fillRect(sx - sz / 2, sy - sz / 2, sz, sz); }
  }
  ctx.globalAlpha = 1;
}
function drawLighting() {
  const dDepth = camY + viewH * 0.3;
  const dark = clamp((dDepth - 3) / 140, 0, 1) * 0.64;
  if (dark < 0.01) return;
  const lw = L.width, lh = L.height, k = (lw / canvas.width) * S;
  lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 1;
  lctx.clearRect(0, 0, lw, lh); lctx.fillStyle = `rgba(6,3,10,${dark})`; lctx.fillRect(0, 0, lw, lh);
  lctx.globalCompositeOperation = 'destination-out';
  const blob = (x, y, r, a) => { lctx.globalAlpha = a; const sx = (x - camX) * k, sy = (y - camY) * k, rr = r * k; lctx.drawImage(TEX.blob, sx - rr, sy - rr, rr * 2, rr * 2); };
  if (state !== 'over') {
    const lr = has('widelamp') && state === 'play' ? 1.3 : 1;
    blob(P.x, P.y, 7 * lr, 1);
    if (state === 'play') { blob(P.x, P.y + 6 * lr, 10 * lr, 0.9); blob(P.x, P.y + 13 * lr, 9 * lr, 0.6); }
  }
  for (let i = 0; i < lavaVis.length; i += 2) blob(lavaVis[i] + 0.5, lavaVis[i + 1] + 0.5, 2.4, 0.55);
  for (let i = 0; i < gemVis.length; i += 2) blob(gemVis[i] + 0.5, gemVis[i + 1] + 0.5, 1.4, 0.5);
  if (has('goggles') && state !== 'title') for (let i = 0; i < treasVis.length; i += 2) blob(treasVis[i] + 0.5, treasVis[i + 1] + 0.5, 1.5, 0.7);
  if (has('danger') && state !== 'title') for (let i = 0; i < hazVis.length; i += 2) blob(hazVis[i] + 0.5, hazVis[i + 1] + 0.5, 1.2, 0.5);
  for (const e of ents) if (e.type === 'imp' || e.type === 'slime') blob(e.x, e.y, 2.6, 0.7);
  for (const p of projs) if (p.kind !== 'spear') blob(p.x, p.y, 2.2, 0.8);
  for (const p of parts) if (p.glow) blob(p.x, p.y, 1, 0.3);
  lctx.globalAlpha = 1; lctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(L, 0, 0, canvas.width, canvas.height); ctx.imageSmoothingEnabled = false;
}
function drawGlows() {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'lighter';
  const g = (x, y, r, a) => { ctx.globalAlpha = a; const sx = (x - camX) * S + shX, sy = (y - camY) * S + shY; ctx.drawImage(TEX.glow, sx - r * S, sy - r * S, r * S * 2, r * S * 2); };
  for (let i = 0; i < lavaVis.length; i += 4) g(lavaVis[i] + 0.5, lavaVis[i + 1] + 0.5, 2.2, 0.16);
  for (const p of projs) if (p.kind !== 'spear') g(p.x, p.y, 1.4, 0.5);
  for (const e of ents) if (e.type === 'imp' || e.type === 'slime') g(e.x, e.y, 1.6, 0.35);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// helmet upgrades: treasure glow + danger outlines, drawn above the darkness
function drawHighlights() {
  if (state === 'title' || !(has('goggles') || has('danger'))) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const pulse = 0.5 + 0.5 * Math.sin(time * 6);
  const sp = (x, y) => [(x - camX) * S + shX, (y - camY) * S + shY];
  if (has('goggles')) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < treasVis.length; i += 2) {
      const [sx, sy] = sp(treasVis[i] + 0.5, treasVis[i + 1] + 0.5), r = S * (0.9 + 0.25 * pulse);
      ctx.globalAlpha = 0.35 + 0.25 * pulse; ctx.drawImage(TEX.goldGlow, sx - r, sy - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff8d0';
    for (let i = 0; i < treasVis.length; i += 2) {           // twinkles
      const s = Math.max(0, Math.sin(time * 3 + treasVis[i] * 1.7 + treasVis[i + 1] * 2.3)) * S * 0.22;
      if (s < 1) continue;
      const [sx, sy] = sp(treasVis[i] + 0.82, treasVis[i + 1] + 0.18);
      ctx.fillRect(sx - s / 2, sy - s * 0.12, s, s * 0.24); ctx.fillRect(sx - s * 0.12, sy - s / 2, s * 0.24, s);
    }
  }
  if (has('danger')) {
    ctx.strokeStyle = `rgba(255,40,40,${0.5 + 0.5 * pulse})`; ctx.lineWidth = Math.max(2, S * 0.08);
    const ins = S * 0.06;
    ctx.beginPath();
    for (let i = 0; i < hazVis.length; i += 2) { const [sx, sy] = sp(hazVis[i], hazVis[i + 1]); ctx.rect(sx + ins, sy + ins, S - ins * 2, S - ins * 2); }
    for (let i = 0; i < lavaVis.length; i += 2) {            // outline lava pools
      const x = lavaVis[i], y = lavaVis[i + 1], [sx, sy] = sp(x, y);
      if (getTile(x, y - 1) !== T.LAVA) { ctx.moveTo(sx, sy); ctx.lineTo(sx + S, sy); }
      if (getTile(x, y + 1) !== T.LAVA) { ctx.moveTo(sx, sy + S); ctx.lineTo(sx + S, sy + S); }
      if (getTile(x - 1, y) !== T.LAVA) { ctx.moveTo(sx, sy); ctx.lineTo(sx, sy + S); }
      if (getTile(x + 1, y) !== T.LAVA) { ctx.moveTo(sx + S, sy); ctx.lineTo(sx + S, sy + S); }
    }
    ctx.stroke();
    ctx.beginPath();
    for (const e of ents) { if (e.y < camY - 2 || e.y > camY + viewH + 2) continue; const [sx, sy] = sp(e.x, e.y); ctx.moveTo(sx + S * 0.75, sy); ctx.arc(sx, sy, S * 0.75, 0, 7); }
    for (const p of projs) { const [sx, sy] = sp(p.x, p.y); ctx.moveTo(sx + S * 0.45, sy); ctx.arc(sx, sy, S * 0.45, 0, 7); }
    ctx.stroke();
  }
}
function updateMinimap() {
  const H = MM.height; mmTop = Math.floor(P.y) - 20;
  if (!mmImg) mmImg = mmctx.createImageData(WT, H);
  const d = mmImg.data;
  for (let r = 0; r < H; r++) {
    const y = mmTop + r;
    for (let x = 0; x < WT; x++) {
      let c;
      if (y < 0) c = MMC.sky;
      else { const t = getTile(x, y); c = t === T.ROCK ? MMC.rock[getBio(x, y)] : t === T.AIR ? MMC.air[getBio(x, y)] : (MMC.tile[t] || MMC.rock[0]); }
      const i = (r * WT + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
    }
  }
  mmctx.putImageData(mmImg, 0, 0);
}

// ---------------------------------------------------------------- drawing: HUD
let U = 1;
function txt(s, x, y, size, col, align = 'center', a = 1) {
  ctx.globalAlpha = a; ctx.font = `${size | 0}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillText(s, x + Math.max(1, size * 0.12), y + Math.max(1, size * 0.12));
  ctx.fillStyle = col; ctx.fillText(s, x, y); ctx.globalAlpha = 1;
}
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath(); }
const HEART = ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'];
function drawHeart(x, y, p, full, pulse) {
  HEART.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch !== 'x') return;
    ctx.fillStyle = full ? ((i === 1 && j === 1) ? '#ffb0b0' : '#e8203a') : '#3a2020';
    ctx.fillRect(x + i * p, y + j * p + pulse, p + 0.5, p + 0.5);
  }));
}
function drawQuip() {
  if (!quip || state === 'over') return;
  const a = clamp(quip.life / 0.3, 0, 1), sz = 11 * U;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.font = `${sz | 0}px ${FONT}`;
  const tw = ctx.measureText(quip.text).width, pad = 8 * U, bw = tw + pad * 2, bh = sz + pad * 2;
  const sx = (P.x - camX) * S, sy = (P.y - camY) * S;
  let bx = sx + 1.0 * S, by = sy - 2.4 * S - bh, tailX = bx + 10 * U;
  if (bx + bw > canvas.width - 6) { bx = sx - 1.0 * S - bw; tailX = bx + bw - 10 * U; }
  by = Math.max(70 * U, by);
  ctx.globalAlpha = a;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = Math.max(2, 2 * U);
  rrect(bx, by, bw, bh, 6 * U); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(tailX - 5 * U, by + bh - 1); ctx.lineTo(tailX + (sx > tailX ? 12 : -12) * U, by + bh + 12 * U); ctx.lineTo(tailX + 5 * U, by + bh - 1); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillRect(tailX - 4 * U, by + bh - 3 * U, 8 * U, 4 * U);
  ctx.fillStyle = '#111'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(quip.text, bx + pad, by + pad + 1);
  ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
}
function drawTexts() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const t of texts) {
    const a = clamp(t.life / t.max * 2, 0, 1);
    txt(t.text, (t.x - camX) * S + shX, t.ry * S + shY, (t.big ? 14 : 10) * U, t.col, 'center', a);
  }
}
function drawMinimap() {
  const k = 1.25 * U, x0 = 16 * U, y0 = 80 * U, w = WT * k, h = MM.height * k, pad = 4 * U;
  ctx.fillStyle = 'rgba(10,6,4,0.75)'; ctx.fillRect(x0 - pad, y0 - pad, w + pad * 2, h + pad * 2);
  ctx.strokeStyle = '#c8902f'; ctx.lineWidth = 2 * U; ctx.strokeRect(x0 - pad, y0 - pad, w + pad * 2, h + pad * 2);
  ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 0.92; ctx.drawImage(MM, x0, y0, w, h); ctx.globalAlpha = 1;
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = Math.max(1, U);
  ctx.strokeRect(x0 + camX * k, y0 + (camY - mmTop) * k, viewW * k, viewH * k);
  ctx.fillStyle = '#ff4040';
  for (const e of ents) { const ry = e.y - mmTop; if (ry < 0 || ry > MM.height) continue; ctx.fillRect(x0 + e.x * k - k, y0 + ry * k - k, 2 * k, 2 * k); }
  if (((time * 4) | 0) % 2) { ctx.fillStyle = '#ffe040'; ctx.fillRect(x0 + P.x * k - 1.5 * k, y0 + (P.y - mmTop) * k - 1.5 * k, 3 * k, 3 * k); }
  ctx.restore();
  txt('MAP', x0, y0 - pad - 3 * U, 7 * U, '#e8c070', 'left');
}
function drawHUD() {
  const W = canvas.width, H = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // screen effects
  if (whiteFlash > 0) { ctx.fillStyle = `rgba(255,240,200,${whiteFlash * 1.5})`; ctx.fillRect(0, 0, W, H); }
  const lowHp = state === 'play' && P.hp === 1;
  if (hurtFlash > 0 || lowHp) {
    const a = Math.max(hurtFlash * 1.4, lowHp ? 0.25 + 0.15 * Math.sin(time * 7) : 0);
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, 'rgba(200,0,0,0)'); g.addColorStop(1, `rgba(200,0,0,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (state === 'title') return;
  // hearts
  const p = 4 * U;
  for (let i = 0; i < P.maxHp; i++) drawHeart(16 * U + i * 34 * U, 16 * U, p, i < P.hp, (lowHp && i === 0) ? Math.sin(time * 14) * 1.5 * U : 0);
  // equipped gear
  if (gearList.length) {
    ctx.font = `${15 * U | 0}px ${EMOJI_FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    gearList.forEach((id, i) => { ctx.globalAlpha = id === 'phoenix' && P.phoenixUsed ? 0.3 : 1; ctx.fillText(GEAR[id].icon, 16 * U + i * 24 * U, 46 * U); });
    ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
  }
  if (has('map') && (state === 'play' || state === 'dying') && mmImg) drawMinimap();
  // depth
  const d = Math.floor(Math.max(0, P.y));
  txt(d + ' m', W / 2, 46 * U, 26 * U, '#ffffff');
  txt(BIOMES[biomeForDepth(Math.max(0, P.y))].name, W / 2, 68 * U, 9 * U, '#e8c070');
  if (state === 'play') txt(Math.round(P.vy) + ' m/s', W / 2, 84 * U, 8 * U, '#a89a88');
  // gold
  const gs = String(stats.gold);
  txt(gs, W - 20 * U, 40 * U, 18 * U, '#ffd84a', 'right');
  ctx.font = `${18 * U | 0}px ${FONT}`; const gw = ctx.measureText(gs).width;
  const cx = W - 20 * U - gw - 18 * U, cy = 33 * U;
  ctx.fillStyle = '#7a5a10'; ctx.beginPath(); ctx.arc(cx, cy, 10 * U, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.arc(cx, cy, 8 * U, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff4b0'; ctx.fillRect(cx - 4 * U, cy - 5 * U, 2.5 * U, 5 * U);
  // toasts
  ctx.imageSmoothingEnabled = false;
  const bw = Math.min(420 * U, W - 24 * U), bh = 82 * U;
  toasts.forEach((t, idx) => {
    const tot = t.max || (t.kind === 'gem' ? 3.6 : 4.2), age = tot - t.life;
    const a = Math.min(1, age / 0.25, t.life / 0.35), slide = 1 - Math.pow(1 - clamp(age / 0.3, 0, 1), 3);
    const x = W - (bw + 14 * U) * slide, y = 62 * U + idx * (bh + 8 * U);
    ctx.globalAlpha = a;
    if (t.kind === 'ach') {
      const ac = t.a, col = TIERS[ac.tier].col, g = GEAR[ac.reward];
      ctx.fillStyle = 'rgba(20,12,6,0.94)'; rrect(x, y, bw, bh, 6 * U); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 3 * U; ctx.stroke();
      ctx.font = `${40 * U | 0}px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
      ctx.fillText('\u{1F3C6}', x + 41 * U, y + bh / 2); ctx.textBaseline = 'alphabetic';
      const tx = x + 84 * U;
      txt('ACHIEVEMENT! \u00b7 ' + TIERS[ac.tier].name.toUpperCase(), tx, y + 20 * U, 8 * U, col, 'left', a);
      txt(ac.name, tx, y + 40 * U, 11 * U, '#ffffff', 'left', a);
      txt('Unlocked: ' + g.name, tx, y + 58 * U, 8 * U, '#ffd84a', 'left', a);
      txt(t.eq ? 'Equipped for your next dive!' : 'Equip it in the Gear menu (G)', tx, y + 72 * U, 7 * U, '#a08a70', 'left', a);
      ctx.globalAlpha = 1; return;
    }
    const isG = t.kind === 'gem', item = isG ? GEMS[t.i] : FOSSILS[t.i];
    ctx.fillStyle = 'rgba(20,12,6,0.9)'; rrect(x, y, bw, bh, 6 * U); ctx.fill();
    ctx.strokeStyle = isG ? css(item.c, 1.1) : '#d8c090'; ctx.lineWidth = 3 * U; ctx.stroke();
    ctx.fillStyle = '#000'; ctx.fillRect(x + 10 * U, y + 10 * U, 62 * U, 62 * U);
    ctx.drawImage(isG ? TEX.gem[t.i] : TEX.fossil[t.i], x + 9 * U, y + 9 * U, 64 * U, 64 * U);
    const tx = x + 84 * U;
    txt((isG ? 'GEM!' : 'FOSSIL!') + (t.isNew ? '  NEW!' : ''), tx, y + 22 * U, 9 * U, t.isNew ? '#5cff7a' : '#ffd84a', 'left', a);
    txt(item.n, tx, y + 42 * U, 11 * U, '#ffffff', 'left', a);
    if (isG) txt('+' + item.v + ' gold', tx, y + 62 * U, 9 * U, '#c8b090', 'left', a);
    else { txt(item.era, tx, y + 58 * U, 8 * U, '#c8b090', 'left', a); txt(item.age, tx, y + 72 * U, 8 * U, '#a08a70', 'left', a); }
    ctx.globalAlpha = 1;
  });
  // biome banner
  if (banner) {
    const a = Math.min(1, (3 - banner.life) / 0.4, banner.life / 0.6);
    txt('ENTERING', W / 2, H * 0.74, 10 * U, '#e8c070', 'center', a);
    txt(banner.text, W / 2, H * 0.74 + 34 * U, 24 * U, '#ffcc33', 'center', a);
    txt(banner.sub, W / 2, H * 0.74 + 56 * U, 10 * U, '#ffffff', 'center', a);
  }
}

// ---------------------------------------------------------------- render
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
  S = canvas.height / viewH; viewW = canvas.width / S;
  U = Math.min(canvas.height / 720, canvas.width / 560);
  shX = shake > 0 ? rnd(-1, 1) * shake * S * 0.5 : 0; shY = shake > 0 ? rnd(-1, 1) * shake * S * 0.5 : 0;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawSky();
  drawTiles();
  drawSurface();
  for (const e of ents) if (e.y > camY - 3 && e.y < camY + viewH + 3) drawEnemy(e);
  for (const p of projs) drawProj(p);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawPlayer();
  drawParticles();
  drawLighting();
  drawGlows();
  drawHighlights();
  drawTexts();
  drawQuip();
  drawHUD();
}

// ---------------------------------------------------------------- DOM screens
function gearBtnLabel() { return `\u2692 GEAR & ACHIEVEMENTS ${ACHS.filter(a => save.ach[a.id]).length}/${ACHS.length} (G)`; }
function fillTitle() {
  computeGear();
  document.getElementById('gearBtnTitle').textContent = gearBtnLabel();
  document.getElementById('gearLine').innerHTML = gearList.length
    ? 'Equipped: ' + gearList.map(id => `<span title="${GEAR[id].name}">${GEAR[id].icon}</span>`).join(' ')
    : 'No gear yet. Earn achievements to unlock upgrades!';
  document.getElementById('bestLine').textContent = save.runs
    ? `Deepest dive: ${save.bestDepth} m  \u00b7  Best haul: ${save.bestGold} gold` : 'Your first delve awaits...';
  const mf = document.getElementById('museumFossils'); mf.innerHTML = '';
  FOSSILS.forEach((f, i) => {
    const d = document.createElement('div'); d.className = 'slot' + (save.fossils[i] ? ' found' : '');
    if (save.fossils[i]) { d.innerHTML = `<img src="${iconURL(TEX.fossil[i])}">`; d.title = `${f.n} \u2014 ${f.era}, ${f.age}`; }
    else { d.textContent = '?'; d.title = `Undiscovered (${f.era})`; }
    mf.appendChild(d);
  });
  const mg = document.getElementById('museumGems'); mg.innerHTML = '';
  GEMS.forEach((g, i) => {
    const d = document.createElement('div'); d.className = 'slot' + (save.gems[i] ? ' found' : '');
    if (save.gems[i]) { d.innerHTML = `<img src="${iconURL(TEX.gem[i])}">`; d.title = g.n; } else { d.textContent = '?'; d.title = 'Undiscovered gem'; }
    mg.appendChild(d);
  });
}
function showGameOver() {
  const depth = Math.floor(stats.maxDepth);
  const recD = depth > save.bestDepth, recG = stats.gold > save.bestGold;
  save.runs++; if (recD) save.bestDepth = depth; if (recG) save.bestGold = stats.gold;
  save.best.kills = Math.max(save.best.kills, stats.kills); save.best.beers = Math.max(save.best.beers, stats.beers);
  save.best.noHit = Math.max(save.best.noHit, Math.floor(stats.hit ? stats.noHitDepth : stats.maxDepth));
  save.life.depth += depth;
  checkAchievements(false); writeSave();
  document.getElementById('gearBtnOver').textContent = gearBtnLabel();
  document.getElementById('cause').textContent = `${CAUSES[stats.cause] || 'Delved too deep'} at ${depth} m.`;
  document.getElementById('record').innerHTML = (recD || recG) ? `<p class="record">\u2605 NEW RECORD${recD && recG ? 'S' : ''}! \u2605</p>` : '';
  const stat = (label, val) => `<div class="stat"><small>${label}</small><b>${val}</b></div>`;
  document.getElementById('finalStats').innerHTML =
    stat('DEPTH', depth + ' m') + stat('GOLD', stats.gold) + stat('ENEMIES DRILLED', stats.kills) + stat('LAYER', BIOMES[biomeForDepth(depth)].name);
  let h = '';
  const ores = ORES.map((o, i) => stats.ores[i] ? `<span class="chip"><i style="background:${css(o.c)}"></i>${o.n} \u00d7${stats.ores[i]}</span>` : '').join('');
  h += `<h3>ORE HAUL</h3><div class="chips">${ores || '<span class="muted">Not a single nugget. Impressive.</span>'}</div>`;
  const gems = GEMS.map((g, i) => stats.gems[i] ? `<span class="chip"><img src="${iconURL(TEX.gem[i], 32)}">${g.n} \u00d7${stats.gems[i]}</span>` : '').join('');
  if (gems) h += `<h3>GEMS</h3><div class="chips">${gems}</div>`;
  if (stats.fossils.length) {
    const uniq = [...new Set(stats.fossils)];
    h += `<h3>FOSSILS UNEARTHED${stats.newFossils ? ` (${stats.newFossils} new for the museum!)` : ''}</h3><div class="fcards">` +
      uniq.map(i => { const f = FOSSILS[i], n = stats.fossils.filter(x => x === i).length;
        return `<div class="fcard"><img src="${iconURL(TEX.fossil[i])}"><div>${f.n}${n > 1 ? ' \u00d7' + n : ''}<br><small>${f.era} \u00b7 ${f.age}</small></div></div>`; }).join('') + '</div>';
  }
  if (stats.newAchs.length) h = `<h3>\u{1F3C6} ACHIEVEMENTS UNLOCKED</h3><div class="chips">` + stats.newAchs.map(({ a, eq }) =>
    `<span class="chip" style="border-color:${TIERS[a.tier].col}">${a.name} \u2192 ${GEAR[a.reward].icon} ${GEAR[a.reward].name}${eq ? ' (equipped)' : ''}</span>`).join('') + '</div>' + h;
  document.getElementById('haul').innerHTML = h;
  document.getElementById('over').classList.remove('hidden');
}

// ---------------------------------------------------------------- gear & achievements menu
function setupMenu() {
  document.getElementById('playBtn').addEventListener('click', () => { SFX.init(); if (!menuOpen && state === 'title') startIntro(); });
  document.getElementById('restartBtn').addEventListener('click', () => { SFX.init(); if (!menuOpen && state === 'over' && overT > 0.4) restart(); });
  document.getElementById('gearBtnTitle').addEventListener('click', () => openMenu('gear'));
  document.getElementById('gearBtnOver').addEventListener('click', () => openMenu('gear'));
  document.getElementById('menuClose').addEventListener('click', closeMenu);
  document.getElementById('menu').addEventListener('click', e => { if (e.target.id === 'menu') closeMenu(); });   // click backdrop to close
  document.querySelectorAll('#menu .tab').forEach(b => b.addEventListener('click', () => { menuTab = b.dataset.tab; renderMenu(); SFX.click(); }));
  document.getElementById('menuBody').addEventListener('click', e => { const c = e.target.closest('[data-gear]'); if (c) toggleGear(c.dataset.gear); });
}
function openMenu(tab) {
  SFX.init(); menuOpen = true; if (tab) menuTab = tab; renderMenu();
  document.getElementById('menu').classList.remove('hidden');
}
function closeMenu() {
  menuOpen = false; document.getElementById('menu').classList.add('hidden'); computeGear();
  if (state === 'title') fillTitle(); else document.getElementById('gearBtnOver').textContent = gearBtnLabel();
}
function toggleGear(id) {
  const g = GEAR[id], e = save.equip;
  if (!gearUnlocked(id)) return;
  if (g.slot === 'trinket') {
    const i = e.trinket.indexOf(id);
    if (i >= 0) e.trinket[i] = null;
    else { const j = e.trinket.indexOf(null); if (j >= 0) e.trinket[j] = id; else { e.trinket.shift(); e.trinket.push(id); } }
  } else e[g.slot] = e[g.slot] === id ? null : id;
  writeSave(); computeGear(); renderMenu(); SFX.click();
}
function renderMenu() {
  document.getElementById('achCount').textContent = `${ACHS.filter(a => save.ach[a.id]).length}/${ACHS.length}`;
  document.querySelectorAll('#menu .tab').forEach(b => b.classList.toggle('active', b.dataset.tab === menuTab));
  const pn = document.querySelector('#menu .panel'), st = pn.scrollTop;
  document.getElementById('menuBody').innerHTML = menuTab === 'gear' ? gearHTML() : achHTML();
  pn.scrollTop = st;
}
function gearHTML() {
  const e = save.equip;
  return '<p class="hint">Every achievement unlocks a piece of gear. Click unlocked gear to equip or unequip it. Changes apply to your next dive.</p>' +
    SLOTS.map(sl => {
      const ids = Object.keys(GEAR).filter(id => GEAR[id].slot === sl.id);
      const cur = (sl.id === 'trinket' ? e.trinket : [e[sl.id]]).map(id => id ? GEAR[id].icon + ' ' + GEAR[id].name : 'empty');
      return `<div class="slothead"><b>${sl.name.toUpperCase()}</b><span>${sl.n} slot${sl.n > 1 ? 's' : ''}: ${cur.join(' + ')}</span></div><div class="gear-grid">` +
        ids.map(id => {
          const g = GEAR[id], a = ACH_FOR[id], un = !!save.ach[a.id];
          const on = sl.id === 'trinket' ? e.trinket.includes(id) : e[sl.id] === id;
          const st = !un ? `\u{1F512} ${a.name} (${TIERS[a.tier].name}): ${a.desc} \u2014 ${fmt(Math.min(metric(a.m), a.goal))}/${fmt(a.goal)}`
            : on ? '\u2714 EQUIPPED (click to remove)' : 'Click to equip';
          const col = !un ? TIERS[a.tier].col : on ? '#5cff7a' : '#e8c070';
          return `<div class="card${un ? '' : ' locked'}${on ? ' on' : ''}"${un ? ` data-gear="${id}"` : ''}><div class="ic">${g.icon}</div>` +
            `<div><b>${g.name}</b><p>${g.desc}</p><small style="color:${col}">${st}</small></div></div>`;
        }).join('') + '</div>';
    }).join('');
}
function achHTML() {
  return '<p class="hint">Progress counts your best single dive, or your totals across all dives where noted.</p>' +
    TIERS.map((tr, ti) => `<div class="slothead"><b style="color:${tr.col}">${tr.name.toUpperCase()}</b></div>` +
      ACHS.filter(a => a.tier === ti).map(a => {
        const cur = metric(a.m), un = !!save.ach[a.id], pct = un ? 100 : Math.min(100, cur / a.goal * 100), g = GEAR[a.reward];
        return `<div class="ach${un ? ' done' : ''}"><div class="ic">${un ? '\u{1F3C6}' : '\u{1F512}'}</div>` +
          `<div class="mid"><b>${a.name}</b><p>${a.desc}</p><div class="bar"><i style="width:${pct}%;background:${tr.col}"></i></div>` +
          `<small>${un ? 'COMPLETE' : fmt(Math.min(cur, a.goal)) + ' / ' + fmt(a.goal)}</small></div>` +
          `<div class="rw"><span class="ic">${g.icon}</span><div><small>REWARD \u00b7 ${SLOTS.find(s => s.id === g.slot).name.toUpperCase()}</small><br>${g.name}</div></div></div>`;
      }).join('')).join('');
}

// ---------------------------------------------------------------- input
function setPaused(p) { paused = p; document.getElementById('pause').classList.toggle('hidden', !p); }
addEventListener('keydown', e => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true; SFX.init();
  if (e.code === 'KeyM') SFX.setMute(!SFX.muted);
  if (menuOpen) { if (e.code === 'Escape' || e.code === 'KeyG') closeMenu(); return; }
  if (e.code === 'KeyG' && (state === 'title' || (state === 'over' && overT > 0.5))) { openMenu('gear'); return; }
  const go = e.code === 'Space' || e.code === 'Enter';
  if (state === 'title' && go) startIntro();
  else if (state === 'over' && go && overT > 0.8) restart();
  else if ((e.code === 'KeyP' || e.code === 'Escape') && state === 'play') setPaused(!paused);
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; pointers.clear(); touchDir = 0; touchBrake = false; if (state === 'play') setPaused(true); });
function updateTouchDir() {
  let l = 0, r = 0; for (const x of pointers.values()) { if (x < innerWidth / 2) l++; else r++; }
  touchDir = clamp(r - l, -1, 1); touchBrake = l > 0 && r > 0;
}
addEventListener('pointerdown', e => {
  SFX.init();
  if (menuOpen || (e.target && e.target.closest && e.target.closest('button, #menu, .panel'))) return;
  if (state === 'title' || state === 'over') return;
  if (paused) { setPaused(false); return; }
  pointers.set(e.pointerId, e.clientX); updateTouchDir();
});
addEventListener('pointermove', e => { if (pointers.has(e.pointerId)) { pointers.set(e.pointerId, e.clientX); updateTouchDir(); } });
const endPtr = e => { pointers.delete(e.pointerId); updateTouchDir(); };
addEventListener('pointerup', endPtr); addEventListener('pointercancel', endPtr);

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(innerWidth * dpr); canvas.height = Math.floor(innerHeight * dpr);
  L.width = Math.ceil(canvas.width / 4); L.height = Math.ceil(canvas.height / 4);
}
addEventListener('resize', resize);

// ---------------------------------------------------------------- boot
resize();
genTextures();
if (/gearall/.test(location.hash || '')) { noSave = true; ACHS.forEach(a => { save.ach[a.id] = true; }); }   // dev: try all gear without saving
const eqHash = /eq=([\w,]+)/.exec(location.hash || '');                                                    // dev: #gearall&eq=seer,master,map
if (eqHash) { noSave = true; save.equip = { drill: null, armor: null, helmet: null, trinket: [null, null] }; eqHash[1].split(',').forEach(id => { if (GEAR[id] && gearUnlocked(id)) toggleGear(id); }); }
checkAchievements(false);   // retroactively award anything earned before achievements existed
computeGear();
setupMenu();
const menuHash = /menu=(gear|ach)/.exec(location.hash || '');
if (menuHash) setTimeout(() => openMenu(menuHash[1]), 0);
toTitle();
if (document.fonts && document.fonts.load) document.fonts.load(`12px "Press Start 2P"`).catch(() => {});
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!paused) update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// debug/test hook: index.html#d=1500 starts a god-mode test dive at that depth
const testDepth = /d=(\d+)/.exec(location.hash || '');
if (testDepth) {
  restart();
  const td = +testDepth[1];
  for (let i = 0; i < 300 && state !== 'play'; i++) update(1 / 60);
  P.y = td; P.vy = 12; camY = P.y - viewH * 0.3; P.hp = P.maxHp = 6;
  const sim = +((/s=(\d+)/.exec(location.hash) || [])[1] || 90);
  for (let i = 0; i < sim; i++) { P.inv = 2; keys.ArrowLeft = (i % 120) < 50; update(1 / 60); }
  keys.ArrowLeft = false;
}
window.__delve = { get state() { return state; }, get P() { return P; }, get stats() { return stats; }, get save() { return save; }, startIntro, restart, keys, computeGear, openMenu, closeMenu, toggleGear, getTile, newRun };
})();
