/**
 * High-Detail Procedural Pixel-Art Sprite & Tile Baker (2.5D Shaded Edition)
 * - Auto-derives multi-tone specular highlights & deep shadows from base palettes
 * - Multi-frame animated sprites for Player (idle/walk/dodge) and all 25 Monster species
 * - Crisp weathered terrain tiles and beveled 2.5D wasteland props
 */

const spriteCache = new Map();

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function shadeHex(hex, amount) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return hex || '#888888';
  const clean = hex.slice(1);
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return hex;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const mix = amount >= 0 ? 255 : 0;
  const t = Math.min(1, Math.abs(amount));
  const nr = clampByte(r + (mix - r) * t);
  const ng = clampByte(g + (mix - g) * t);
  const nb = clampByte(b + (mix - b) * t);
  return `#${((1 << 24) + (nr << 16) + (ng << 8) + nb).toString(16).slice(1)}`;
}

export function bakePixelGrid(key, rows, palette, scale = 2) {
  const cacheKey = `${key}@${scale}`;
  if (spriteCache.has(cacheKey)) return spriteCache.get(cacheKey);

  const h = rows.length;
  let w = 0;
  for (let i = 0; i < h; i++) {
    if (rows[i].length > w) w = rows[i].length;
  }

  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }

  spriteCache.set(cacheKey, canvas);
  return canvas;
}

// =========================================================================
// CRISP TERRAIN PIXEL TILES (16x16 baked at 2x = 32x32 world tiles, 6 variants)
// =========================================================================

const TILE_PALETTES = {
  ashDirt: {
    a: '#26211c',
    b: '#2d2721',
    c: '#1c1814',
    d: '#393128',
    e: '#4d4236',
    f: '#5d5042',
    g: '#4d5b33',
    h: '#6b7d45',
  },
  asphalt: {
    a: '#1d1f23',
    b: '#25282e',
    c: '#141619',
    d: '#343840',
    e: '#454a54',
    y: '#d49e2f',
    Y: '#f2c75c',
    w: '#8d929c',
  },
  concreteFloor: {
    a: '#383430',
    b: '#433e39',
    c: '#292623',
    d: '#544e47',
    e: '#635c54',
  },
  clinicFloor: {
    a: '#334042',
    b: '#3f5052',
    c: '#253032',
    d: '#586d70',
    e: '#789498',
  },
  bunkerFloor: {
    a: '#2c2f2a',
    b: '#363a34',
    c: '#1f221e',
    d: '#474c44',
    y: '#b38326',
  },
};

function makeSeededTile(key, size, scale, drawFn) {
  const cacheKey = `tile2_${key}@${scale}`;
  if (spriteCache.has(cacheKey)) return spriteCache.get(cacheKey);
  const canvas = document.createElement('canvas');
  canvas.width = size * scale;
  canvas.height = size * scale;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const px = (x, y, color, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(x * scale, y * scale, w * scale, h * scale);
  };
  drawFn(px, size);
  spriteCache.set(cacheKey, canvas);
  return canvas;
}

export function getTerrainTile(kind, variant = 0) {
  const v = Math.abs(variant) % 6;

  if (kind === 'road_h' || kind === 'road_v' || kind === 'road_cross') {
    return makeSeededTile(`${kind}_${v}`, 16, 2, (px) => {
      const p = TILE_PALETTES.asphalt;
      px(0, 0, p.a, 16, 16);
      // Rich asphalt aggregate grain
      for (let i = 0; i < 24; i++) {
        const rx = (i * 7 + v * 5) % 16;
        const ry = (i * 11 + v * 3) % 16;
        px(rx, ry, i % 4 === 0 ? p.c : i % 5 === 0 ? p.d : p.b);
      }
      // Subtle tire wear ruts & weathered cracks
      if (kind === 'road_h') {
        px(0, 3, p.c, 16, 1);
        px(0, 12, p.c, 16, 1);
        px(0, 0, p.d, 16, 1);
        px(0, 1, p.e, 16, 1);
        px(0, 15, p.c, 16, 1);
        px(0, 14, p.d, 16, 1);
        if (v % 2 === 0) {
          px(3, 7, p.y, 10, 2);
          px(4, 7, p.Y, 6, 1);
        }
        if (v === 3 || v === 5) {
          px(4, 4, p.c, 3, 1);
          px(6, 5, p.c, 2, 1);
          px(7, 6, p.c, 1, 2);
        }
      } else if (kind === 'road_v') {
        px(3, 0, p.c, 1, 16);
        px(12, 0, p.c, 1, 16);
        px(0, 0, p.d, 1, 16);
        px(1, 0, p.e, 1, 16);
        px(15, 0, p.c, 1, 16);
        px(14, 0, p.d, 1, 16);
        if (v % 2 === 0) {
          px(7, 3, p.y, 2, 10);
          px(7, 4, p.Y, 1, 6);
        }
        if (v === 2 || v === 4) {
          px(10, 5, p.c, 1, 4);
          px(9, 8, p.c, 2, 1);
        }
      } else {
        // Crosswalk corner stripes & curb rivets
        px(2, 2, p.w, 3, 2);
        px(11, 2, p.w, 3, 2);
        px(2, 12, p.w, 3, 2);
        px(11, 12, p.w, 3, 2);
        px(6, 6, p.b, 4, 4);
        px(7, 7, p.c, 2, 2);
      }
    });
  }

  if (kind === 'floor_concrete' || kind === 'floor_clinic' || kind === 'floor_bunker') {
    const pal =
      kind === 'floor_clinic'
        ? TILE_PALETTES.clinicFloor
        : kind === 'floor_bunker'
        ? TILE_PALETTES.bunkerFloor
        : TILE_PALETTES.concreteFloor;
    return makeSeededTile(`${kind}_${v}`, 16, 2, (px) => {
      px(0, 0, pal.a, 16, 16);
      // Beveled 8x8 tile slabs
      px(0, 0, pal.c, 16, 1);
      px(0, 8, pal.c, 16, 1);
      px(0, 0, pal.c, 1, 16);
      px(8, 0, pal.c, 1, 16);
      px(1, 1, pal.b, 7, 7);
      px(9, 9, pal.b, 7, 7);
      // Top-left slab bevel highlights
      px(1, 1, pal.d, 6, 1);
      px(9, 9, pal.d, 6, 1);
      if (pal.e && v === 0) {
        px(2, 2, pal.e, 2, 1);
        px(10, 10, pal.e, 2, 1);
      }
      if (v === 1 || v === 4) {
        px(3, 4, pal.c, 3, 1);
        px(5, 5, pal.c, 2, 1);
        px(11, 12, pal.c, 2, 1);
      } else if (v === 3 && kind === 'floor_bunker') {
        // Steel floor grating & warning stripe
        px(2, 2, pal.c, 4, 4);
        px(3, 2, pal.d, 1, 4);
        px(5, 2, pal.d, 1, 4);
        px(2, 14, pal.y, 4, 1);
        px(10, 14, pal.y, 4, 1);
      } else if (v === 2 && kind === 'floor_clinic') {
        px(10, 3, '#7f1d1d', 2, 1);
        px(11, 4, '#7f1d1d', 1, 1);
      }
    });
  }

  // Default: Wasteland Ash Dirt (6 rich shaded & dithered variants)
  return makeSeededTile(`dirt_${v}`, 16, 2, (px) => {
    const p = TILE_PALETTES.ashDirt;
    px(0, 0, p.a, 16, 16);
    for (let i = 0; i < 28; i++) {
      const rx = (i * 5 + v * 7) % 16;
      const ry = (i * 9 + v * 11) % 16;
      px(rx, ry, i % 4 === 0 ? p.c : i % 5 === 0 ? p.d : p.b);
    }
    if (v === 1) {
      // Shaded pebble cluster with top-left highlight & drop shadow
      px(4, 9, p.f, 2, 1);
      px(4, 10, p.e, 2, 1);
      px(5, 11, p.c, 2, 1);
      px(11, 4, p.e, 2, 1);
      px(11, 5, p.d, 2, 1);
      px(12, 6, p.c, 2, 1);
    } else if (v === 2) {
      // Dry wasteland grass tuft with highlight tips
      px(6, 6, p.h, 1, 1);
      px(6, 7, p.g, 1, 2);
      px(8, 5, p.h, 1, 1);
      px(8, 6, p.g, 1, 3);
      px(7, 8, p.c, 2, 1);
    } else if (v === 3) {
      // Cracked ash fissure with rim highlight
      px(2, 2, p.d, 4, 1);
      px(2, 3, p.c, 4, 1);
      px(5, 4, p.c, 2, 1);
      px(6, 5, p.c, 1, 3);
    } else if (v === 4) {
      // Small rusted scrap bolt & ash drift
      px(9, 10, '#6b3e26', 2, 1);
      px(10, 11, p.c, 2, 1);
      px(3, 5, p.d, 3, 1);
      px(4, 6, p.b, 3, 1);
    } else if (v === 5) {
      // Subtle ash wind ripple
      px(2, 7, p.d, 5, 1);
      px(3, 8, p.c, 5, 1);
      px(9, 12, p.d, 4, 1);
    }
  });
}

// =========================================================================
// PLAYER MULTI-FRAME SPRITES (16x17 grid @ scale 2 = 32x34)
// Frames: 0 = idleA, 1 = idleB (breath), 2 = walkA, 3 = walkB, 4 = dodge tuck
// =========================================================================

const PLAYER_FRAMES = [
  // 0: Idle A
  [
    '....oooooooo....',
    '...oHLLHHHHHo...',
    '..oHLHHHHHHhHo..',
    '..oHooooooooHo..',
    '..oHoVVWvvVVHo..',
    '...ooSSssSSoo...',
    '.ooAAALBBBLAAoo.',
    'oAAcAABBBBAAcAAo',
    'oAAABBbBBbBBAAAo',
    '.oSSoBBmmBBoSSo.',
    '..oo.oPPPPo.oo..',
    '.....oPLpPo.....',
    '....oPPooPPo....',
    '....oPpo.oPpo...',
    '....oBBo.oBBo...',
    '....oooo.oooo...',
  ],
  // 1: Idle B (breathing / slight settle)
  [
    '................',
    '....oooooooo....',
    '...oHLLHHHHHo...',
    '..oHLHHHHHHhHo..',
    '..oHooooooooHo..',
    '..oHoVVWvvVVHo..',
    '.ooSSssSSssSSoo.',
    'oAAcAALBBBLAcAAo',
    'oAAABBBBBBBBAAAo',
    '.oSSoBBmmBBoSSo.',
    '..oo.oPPPPo.oo..',
    '.....oPLpPo.....',
    '....oPPooPPo....',
    '....oPpo.oPpo...',
    '....oBBo.oBBo...',
    '....oooo.oooo...',
  ],
  // 2: Walk A (left foot forward, right back, arms swinging)
  [
    '....oooooooo....',
    '...oHLLHHHHHo...',
    '..oHLHHHHHHhHo..',
    '..oHooooooooHo..',
    '..oHoVVWvvVVHo..',
    '...ooSSssSSoo...',
    '.ooAAALBBBLAAo..',
    'oAAcAABBBBAAcAo.',
    'oAAABBbBBbBBAAo.',
    '.oSSoBBmmBBoSo..',
    '..oo.oPPPPo.oo..',
    '....oPLppPo.....',
    '...oPPo..oPPo...',
    '..oBBo....oPpo..',
    '..oooo....oBBo..',
    '..........oooo..',
  ],
  // 3: Walk B (right foot forward, left back)
  [
    '....oooooooo....',
    '...oHLLHHHHHo...',
    '..oHLHHHHHHhHo..',
    '..oHooooooooHo..',
    '..oHoVVWvvVVHo..',
    '...ooSSssSSoo...',
    '..oAAALBBBLAAoo.',
    '.oAcAABBBBAAcAAo',
    '.oAABBbBBbBBAAAo',
    '..oSoBBmmBBoSSo.',
    '..oo.oPPPPo.oo..',
    '.....oPppPLo....',
    '...oPPo..oPPo...',
    '..oPpo....oBBo..',
    '..oBBo....oooo..',
    '..oooo..........',
  ],
  // 4: Dodge Roll Tuck (compact dynamic forward somersault silhouette)
  [
    '................',
    '................',
    '....oooooooo....',
    '..ooHLLHHHHHoo..',
    '.oHLHooooooVVHo.',
    '.oHoVVWvvSSssSo.',
    'oAAALBBBBBBBAAAo',
    'oAAcBBmmBBBBcAAo',
    '.oAAPPPPPPBBAAo.',
    '.oPPPLpPPPPPBAo.',
    '..ooBBoPPooBBo..',
    '....oooooooo....',
    '................',
    '................',
    '................',
    '................',
  ],
];

export function getPlayerSprite(helmetColor, armorColor, frameIdx = 0, flash = false) {
  const f = Math.max(0, Math.min(PLAYER_FRAMES.length - 1, frameIdx));
  const hCol = helmetColor || '#78716c';
  const aCol = armorColor || '#57534e';
  const key = `pl2_${hCol}_${aCol}_${f}_${flash ? 1 : 0}`;
  const grid = PLAYER_FRAMES[f];

  const palette = flash
    ? {
        o: '#ffffff',
        H: '#ffffff',
        L: '#fef08a',
        h: '#ffffff',
        V: '#ffffff',
        v: '#ffffff',
        W: '#ffffff',
        S: '#ffffff',
        s: '#fef08a',
        A: '#ffffff',
        B: '#ffffff',
        b: '#fef08a',
        c: '#ffffff',
        m: '#fef08a',
        P: '#ffffff',
        p: '#ffffff',
      }
    : {
        o: '#0b0908',
        H: hCol,
        L: shadeHex(hCol, 0.36),
        h: shadeHex(hCol, -0.26),
        V: '#38bdf8',
        v: '#0284c7',
        W: '#e0f2fe',
        S: '#f59e0b',
        s: '#b45309',
        A: aCol,
        B: shadeHex(aCol, -0.14),
        b: shadeHex(aCol, -0.36),
        c: shadeHex(aCol, -0.28),
        m: '#94a3b8', // chest plate buckle/trim
        P: '#44403c',
        p: '#292524',
      };
  return bakePixelGrid(key, grid, palette, 2);
}

// =========================================================================
// MONSTER PIXEL SPRITES — 25 UNIQUE SPECIES x 2 ANIMATED FRAMES + SPECIAL FORMS
// Palette tokens:
//   o: dark outline   L: body highlight   C: body mid   c: body deep shadow
//   l: accent bright  A: accent mid       a: accent dark
//   E: eye/lens       G: glowing core     g: toxic lime  W: white fang/glint
//   M: gunmetal/steel m: dark steel
// =========================================================================

const MONSTER_SPECIES_FRAMES = {
  // 1. Ash Stalker (quadrupedal mutant hound with glowing eyes, fangs & bounding legs)
  ash_stalker: [
    [
      '..oo........oo..',
      '.oAlo......olAo.',
      '.oCLooooooooLCo.',
      '.oLLCCCCCCCCCCo.',
      'oCCoEEoCCoEEoCCo',
      'oCCcCCCCCCCCcCCo',
      '.oCCcWWooWWcCCo.',
      '..oCcCCCCCCcCo..',
      '.oCCoCCooCCoCCo.',
      'oCCo.oo..oo.oCCo',
      'ooo..........ooo',
    ],
    [
      '.oo..........oo.',
      'oAlo........olAo',
      '.oCLooooooooLCo.',
      '.oLLCCCCCCCCCCo.',
      'oCCoEEoCCoEEoCCo',
      'oCCcCCCCCCCCcCCo',
      '.oCCcWWWWWWcCCo.',
      '..oCcCCCCCCcCo..',
      '..oCCoCooCoCCo..',
      '...oCCo..oCCo...',
      '...ooo....ooo...',
    ],
  ],

  // 2. Rust Raider (mohawk scavenger with welding visor & jagged cleaver arm)
  rust_raider: [
    [
      '......oooo......',
      '.....oAllAo.....',
      '....oAAooAAo....',
      '...oLLCCCCCo....',
      '...oCoEWEEoCo...',
      '...oCcMmmmMCo...',
      '.ooAALCCCCLAAoo.',
      'oAaoCCCMMCCCooMo',
      '.oo.oCCccCCo.oMo',
      '....oCCooCCo..o.',
      '...oCCo..oCCo...',
      '...ooo....ooo...',
    ],
    [
      '......oooo......',
      '.....oAllAo.....',
      '....oAAooAAo....',
      '...oLLCCCCCo....',
      '...oCoEEWEoCo...',
      '...oCcMmmmMCo...',
      '.ooAALCCCCLAAo..',
      'oAaoCCCMMCCCoMMo',
      '.oo.oCCccCCo.oo.',
      '...oCCo..oCCo...',
      '..oCCo....oCCo..',
      '..ooo......ooo..',
    ],
  ],

  // 3. Rad-Leech Crawler (bloated toxic crawler with pulsing acid sacs)
  plague_crawler: [
    [
      '....oooooooo....',
      '..ooLLgAAgLLoo..',
      '.oCCAAgLLgAACCoo',
      'oCCoEEoCCoEEoCCo',
      'oCCcAAgAAgAAcCCo',
      'oCCCcCCCCCCcCCCo',
      '.oCCoAAooAAoCCo.',
      '..ooCCCCCCCCoo..',
      '.oCCo.oCCo.oCCo.',
      '.ooo..oooo..ooo.',
    ],
    [
      '....oooooooo....',
      '..ooCCgllgCCoo..',
      '.oLLAAgWWgAALLo.',
      'oCCoEEoCCoEEoCCo',
      'oCCCAAgAAgAACCCo',
      'oCCcCCCCCCCCcCCo',
      '.oCCoAAooAAoCCo.',
      '..ooCcCCCCcCoo..',
      'oCCo..oCCo..oCCo',
      'ooo...oooo...ooo',
    ],
  ],

  // 4. NEW: Blight Hopper (spring-loaded mutant mantis/locust leaper)
  ash_hopper: [
    [
      '..o..........o..',
      '...oA......Ao...',
      '....oooooooo....',
      '...oLLCCCCLLo...',
      '..oCCoEEoEEoCo..',
      '.o.oCcWWWWcCo.o.',
      'oAo.oLCCCCLo.oAo',
      'oAo.oCAggACo.oAo',
      'oCo..oCooCo..oCo',
      '.oCooCo..oCooCo.',
      '..oooo....oooo..',
    ],
    [
      '.o............o.',
      '..oA........Ao..',
      '....oooooooo....',
      '...oLLCCCCLLo...',
      '..oCCoEEoEEoCo..',
      '..ooCcWWWWcCoo..',
      '.oAooLCCCCLooAo.',
      'oAo.oCAggACo.oAo',
      '.o...oCooCo...o.',
      '....oCo..oCo....',
      '...ooo....ooo...',
    ],
  ],

  // 5. NEW: Slag Burrower (armored segmented wasteland drill-wyrm)
  burrow_worm: [
    [
      '....oooooooo....',
      '..ooWMWWWMWWoo..',
      '.oMLLCCCCCCLLMoo',
      '.oMLoEEooEEoLMoo',
      '.oMCCCCCCCCCCMo.',
      '..ooAALLLLAaoo..',
      '.oCCcCCCCCCcCCo.',
      '.oCCCcAAAAcCCCo.',
      '..oCCcCCCCcCCo..',
      '...ooCCCCCCoo...',
      '....oooooooo....',
    ],
    [
      '....oooooooo....',
      '..ooMWWWWWMWoo..',
      '.oMLLCCCCCCLLMoo',
      '.oMLoEEooEEoLMoo',
      '.oMCCcWWWWcCCMo.',
      '..ooAALLLLAaoo..',
      '..oCCcCCCCcCCo..',
      '.oCCCcAAAAcCCCo.',
      '.oCCcCCCCCCcCCo.',
      '..oooCCCCCCooo..',
      '....oooooooo....',
    ],
  ],

  // 6. NEW: Junk Mimic Crab (salvage-crate armored hermit crab with snappy claws)
  mimic_scrapper: [
    [
      '...oooooooooo...',
      '..oLLCCCCCCLLo..',
      '.oLCcAAAAAAcCLo.',
      '.oLCcAAlLAAcCLo.',
      '.oLCCCCCCCCCCLo.',
      '..oooooooooooo..',
      'ooAAoEEooEEoAAoo',
      'oAAoCcCCCCcCoAAo',
      '.oo.oCoCCoCo.oo.',
      '...oCo.oo.oCo...',
      '..ooo......ooo..',
    ],
    [
      '...oooooooooo...',
      '..oLLCCCCCCLLo..',
      '.oLCcAAAAAAcCLo.',
      '.oLCcAAlLAAcCLo.',
      '.oLCCCCCCCCCCLo.',
      '..oooooooooooo..',
      'oAAooEEooEEooAAo',
      '.oo.oCcCCcCo.oo.',
      '..oCo.oCCo.oCo..',
      '.oCo..oooo..oCo.',
      '.oo..........oo.',
    ],
  ],

  // 6b. Special form: Junk Mimic tucked inside its crate shell!
  mimic_shell: [
    [
      '................',
      '..oooooooooooo..',
      '.oLLCCCCCCCCLLo.',
      '.oLCcCCCCCCcCLo.',
      '.oLCcAAAlAAcCLo.',
      '.oLCcAAAAAAcCLo.',
      '.oLCcCCCCCCcCLo.',
      '.oLCCCCCCCCCCLo.',
      '.oCcCCCCCCCCcCo.',
      '.oCCCCCCCCCCCCo.',
      '..oooooooooooo..',
    ],
    [
      '................',
      '..oooooooooooo..',
      '.oLLCCCCCCCCLLo.',
      '.oLCcCCCCCCcCLo.',
      '.oLCcAAAlAAcCLo.',
      '.oLCcAAAAAAcCLo.',
      '.oLCcCCCCCCcCLo.',
      '.oLCCCCCCCCCCLo.',
      '.oCcCEoCCoECcCo.',
      '.oCCCCCCCCCCCCo.',
      '..oooooooooooo..',
    ],
  ],

  // 7. NEW: Spore Bloater (wobbling bulbous toxic pustule mutant)
  spore_bloater: [
    [
      '....oooooooo....',
      '..ooLLggggLLoo..',
      '.oLLgGGWWGGgLLo.',
      'oCCggGGGGGGggCCo',
      'oCCoEEoCCoEEoCCo',
      'oCCCcggGGggcCCCo',
      'oCCcCCCCCCCCcCCo',
      '.oCcCCCCCCCCcCo.',
      '..ooCCooooCCoo..',
      '...oCCo..oCCo...',
      '...ooo....ooo...',
    ],
    [
      '....oooooooo....',
      '..ooLLggggLLoo..',
      '.oLLgGGWWGGgLLo.',
      'oCCggGGGGGGggCCo',
      'oCCoEEoCCoEEoCCo',
      'oCCCcggWWggcCCCo',
      'oCCcCCCCCCCCcCCo',
      '.oCcCCCCCCCCcCo.',
      '..ooCCooooCCoo..',
      '..oCCo....oCCo..',
      '..ooo......ooo..',
    ],
  ],

  // 7b. Special form: Spore Bloater puffed up & about to belch/pop!
  bloater_puff: [
    [
      '..oooooooooooo..',
      '.oLLggggggggLLo.',
      'oLLgGGWWWWGGgLLo',
      'oCCgGWWWWWWGgCCo',
      'oCCoEEggggEEoCCo',
      'oCCgGGGGGGGGgCCo',
      'oCCgGGWWWWGGgCCo',
      'oCCcggggggggcCCo',
      '.oCcCCCCCCCCcCo.',
      '..ooCCooooCCoo..',
      '...ooo....ooo...',
    ],
    [
      '..oooooooooooo..',
      '.oLLggggggggLLo.',
      'oLLgGWWWWWWGgLLo',
      'oCCgWWWWWWWWgCCo',
      'oCCoEEggggEEoCCo',
      'oCCgGGWWWWGGgCCo',
      'oCCgGGGGGGGGgCCo',
      'oCCcggggggggcCCo',
      '.oCcCCCCCCCCcCo.',
      '..ooCCooooCCoo..',
      '...ooo....ooo...',
    ],
  ],

  // 8. NEW: Buzzsaw Scav (welded-mask maniac with glowing spinning circular saw)
  saw_maniac: [
    [
      '....oooooooo....',
      '...oMMLLLLMMo...',
      '...oMoEEoEMo....',
      '...oMMmmmmMMo...',
      '..ooLLCCCCLLoo..',
      '.oCCcCCAAcCCcCo.',
      'oMMoCCCCCCCCoAAl',
      'oMo.oCCccCCoAWWA',
      '.o..oCCooCCo.AAl',
      '...oCCo..oCCo.o.',
      '...ooo....ooo...',
    ],
    [
      '....oooooooo....',
      '...oMMLLLLMMo...',
      '...oMoEEoEMo....',
      '...oMMmmmmMMo...',
      '..ooLLCCCCLLoo..',
      '.oCCcCCAAcCCcCo.',
      'oMMoCCCCCCCColAA',
      'oMo.oCCccCCoWAAW',
      '.o..oCCooCCo.lAA',
      '..oCCo....oCCo..',
      '..ooo......ooo..',
    ],
  ],

  // 9. Rogue Vault Drone (hovering quad-rotor security bot with spinning blades)
  scrap_drone: [
    [
      'MMMM........MMMM',
      '.oo..oooooo..oo.',
      '..ooLLCCCCLLoo..',
      '..oCCccccccCCo..',
      '.oCCcoEEEEocCCo.',
      '.oCCcoEWWEocCCo.',
      '.oCCcoEEEEocCCo.',
      '..oCCccccccCCo..',
      '...ooCCAAcCoo...',
      '....oAo..oAo....',
      '....oo....oo....',
    ],
    [
      '.MM..........MM.',
      '.oo..oooooo..oo.',
      '..ooLLCCCCLLoo..',
      '..oCCccccccCCo..',
      '.oCCcoEEEEocCCo.',
      '.oCCcoEWWEocCCo.',
      '.oCCcoEEEEocCCo.',
      '..oCCccccccCCo..',
      '...ooCCllCCoo...',
      '....olo..olo....',
      '....oo....oo....',
    ],
  ],

  // 10. Ashen Ghoul (skeletal ember-skull stalker with fiery claws)
  cinder_ghoul: [
    [
      '....oooooooo....',
      '...oAlWWWWlAo...',
      '..oAWoEEEEoWAo..',
      '..oAWWWooWWWAo..',
      '...ooWWooWWoo...',
      '.oo.oCCWWCCo.oo.',
      'olAooCWWWWCooAlo',
      'oAo.oCCWWCCo.oAo',
      '.o...oCooCo...o.',
      '....oCo..oCo....',
      '...oAo....oAo...',
    ],
    [
      '....oooooooo....',
      '...oAAWWWWAAo...',
      '..oAWoEEEEoWAo..',
      '..oAWWWooWWWAo..',
      '...ooWWooWWoo...',
      'oo..oCCWWCCo..oo',
      'oAAooCWWWWCooAAo',
      '.oo.oCCWWCCo.oo.',
      '.....oCooCo.....',
      '...oCo....oCo...',
      '..oAo......oAo..',
    ],
  ],

  // 11. Cinder Spitter (acidic insectoid with throbbing bile sac)
  cinder_spitter: [
    [
      '...oo......oo...',
      '....oAlooAlo....',
      '...oLLCCCCLLo...',
      '..oCCoEEEEoCCo..',
      '..oCCcWWWWcCCo..',
      '.oCCCAAAlAAcCCo.',
      'oCCAAgAAAAgAACC.',
      '.oCCCAAAAAAcCCo.',
      '..oCCo.oo.oCCo..',
      '..ooo......ooo..',
    ],
    [
      '..oo........oo..',
      '...oAlo..olAo...',
      '...oLLCCCCLLo...',
      '..oCCoEEEEoCCo..',
      '..oCCcWggWcCCo..',
      '.oCCCAAWWAAcCCo.',
      'oCCAAgllllgAACC.',
      '.oCCCAAAAAAcCCo.',
      '.oCCo..oo..oCCo.',
      '.ooo........ooo.',
    ],
  ],

  // 12. Wasteland Marksman (hooded sniper with gleaming blue scope & long rifle)
  scrap_marksman: [
    [
      '....oooooooo....',
      '...oLLCCCCLLo...',
      '..oCCccccccCCo..',
      '..oCcoEWlAocCo..',
      '..oCCccccccCCo..',
      '.oLCCCccccCCCLo.',
      '.oCCoCCCCCCoMMoo',
      '..oo.oCCCCo.MMMM',
      '.....oCooCo.....',
      '....oCo..oCo....',
      '....oo....oo....',
    ],
    [
      '....oooooooo....',
      '...oLLCCCCLLo...',
      '..oCCccccccCCo..',
      '..oCcoEWlAocCo..',
      '..oCCccccccCCo..',
      '.oLCCCccccCCCLo.',
      '.oCCoCCCCCCoMMoo',
      '..oo.oCCCCo.MMMM',
      '....oCo..oCo....',
      '...oCo....oCo...',
      '...oo......oo...',
    ],
  ],

  // 13. Arc Relay Sentinel (tesla coil wisp with crackling electric prongs)
  volt_wisp: [
    [
      '..oo........oo..',
      '..olo..oo..olo..',
      '...oAooWWooAo...',
      '..oCCAlWWlAcCo..',
      '.oCCAWoEEoWACCo.',
      '.oCCAWWWWWWaCCo.',
      '..oCCAlWWlAcCo..',
      '...ooCCCCCCoo...',
      '.....oCAACO.....',
      '......oAlo......',
      '.......oo.......',
    ],
    [
      '.o.o........o.o.',
      '..oAo..WW..oAo..',
      '...oAooAAooAo...',
      '..oCCAAWWAAcCo..',
      '.oCCAWoEEoWACCo.',
      '.oCCAWWllWWaCCo.',
      '..oCCAAWWAAcCo..',
      '...ooCCCCCCoo...',
      '.....oCllCO.....',
      '......oAAo......',
      '......o..o......',
    ],
  ],

  // 14. Scrap Brute (hulking exo-frame juggernaut with iron pauldrons)
  scrap_brute: [
    [
      '...oooooooooo...',
      '..oAAAllllAAAo..',
      '.oAALLCCCCLLAAo.',
      '.oACCoEWEEoCCAo.',
      '.oACCCCCCCCCCAo.',
      'oAAMCCWWWWCCMAAo',
      'oAMCCCCCCCCCCMAo',
      'oACCoCCCCCCoCCAo',
      '.ooo.oCCCCo.ooo.',
      '....oCCooCCo....',
      '...oCCo..oCCo...',
      '...ooo....ooo...',
    ],
    [
      '...oooooooooo...',
      '..oAAAllllAAAo..',
      '.oAALLCCCCLLAAo.',
      '.oACCoEEWEoCCAo.',
      '.oACCCCCCCCCCAo.',
      'oAAMCCWWWWCCMAAo',
      'oAMCCCCCCCCCCMAo',
      '.oooCCCCCCCCooo.',
      '....oCCooCCo....',
      '...oCCo..oCCo...',
      '..oCCo....oCCo..',
      '..ooo......ooo..',
    ],
  ],

  // 15. Rebar Bunker Golem (cracked concrete titan with glowing furnace core)
  bunker_golem: [
    [
      '..oooooooooooo..',
      '.oLLcLLLLLLcLLo.',
      'oCCCcoEEEEocCCCo',
      'oCCCCCCCCCCCCCCo',
      'oCCcCCAllAcCCcCo',
      'oCCcCAWWWWAcCcCo',
      'oCCcCCAllAcCCcCo',
      'oCCoCCCCCCCCoCCo',
      '.oo.oCCooCCo.oo.',
      '...oCCCooCCCo...',
      '...oooo..oooo...',
    ],
    [
      '..oooooooooooo..',
      '.oLLcLLLLLLcLLo.',
      'oCCCcoEEEEocCCCo',
      'oCCCCCCCCCCCCCCo',
      'oCCcCCAAAAcCCcCo',
      'oCCcClWWWWlCcCo.',
      'oCCcCCAAAAcCCcCo',
      'oCCoCCCCCCCCoCCo',
      '.oo.oCCooCCo.oo.',
      '..oCCCo..oCCCo..',
      '..oooo....oooo..',
    ],
  ],

  // 16. NEW ELITE: Riot Bulwark (heavy armored trooper with glowing energy riot shield)
  shield_bastion: [
    [
      '....oooooooo....',
      '...oMMLLLLMMo...',
      '..oMMoEWWEMMo...',
      '..oMMmmmmmmMMo..',
      '.oLLCCCCCCCCMMoo',
      'oLLcCCCCCCCCMlAo',
      'oCCcCCAAAAcCMlAo',
      'oCCcCCCCCCCCMlAo',
      '.oo.oCCooCCoMMoo',
      '...oMMo..oMMo...',
      '...ooo....ooo...',
    ],
    [
      '....oooooooo....',
      '...oMMLLLLMMo...',
      '..oMMoEWWEMMo...',
      '..oMMmmmmmmMMo..',
      '.oLLCCCCCCCCMMoo',
      'oLLcCCCCCCCCMAWo',
      'oCCcCCAAAAcCMAWo',
      'oCCcCCCCCCCCMAWo',
      '.oo.oCCooCCoMMoo',
      '..oMMo....oMMo..',
      '..ooo......ooo..',
    ],
  ],

  // 17. NEW ELITE: Mirage Weaver (glitching hovering wraith with floating prism orbs)
  mirror_phantom: [
    [
      '.....oooooo.....',
      '....oLLCCLLo....',
      '.oo.oCcoEEoC.oo.',
      'oAlo.oCWWCo.olAo',
      '.oo.oCCllCCo.oo.',
      '...oCCAWWACC....',
      '...oCCcAAcCCo...',
      '....oCCCCCCo....',
      '....oCoCCoCo....',
      '...oCo.oo.oCo...',
      '....o......o....',
    ],
    [
      '.....oooooo.....',
      '....oLLCCLLo....',
      'oo..oCcoEEoC..oo',
      'olAo.oCWWCo.oAlo',
      '.oo.oCCAAcCo.oo.',
      '...oCCllWWlCo...',
      '...oCCcAAcCCo...',
      '....oCCCCCCo....',
      '...oCo.oo.oCo...',
      '....o..oo..o....',
      '.......oo.......',
    ],
  ],

  // 18. Dread Enforcer (horned tactical crimson elite)
  dread_enforcer: [
    [
      '..oo........oo..',
      '.oAlo.oooo.olAo.',
      '..oAALCCCCLAAo..',
      '..oACoEWEEoCAo..',
      '..oACCCCCCCCAo..',
      '.oAAoCCAlCCoAAo.',
      '.oACoCCWWCCoCAo.',
      '.oAAoCCCCCCoAAo.',
      '..oo.oCooCo.oo..',
      '....oCCooCCo....',
      '...oAAo..oAAo...',
      '...ooo....ooo...',
    ],
    [
      '..oo........oo..',
      '.oAAo.oooo.oAAo.',
      '..oAALCCCCLAAo..',
      '..oACoEEWEoCAo..',
      '..oACCCCCCCCAo..',
      '.oAloCCAAcColAo.',
      '.oACoCCWWCCoCAo.',
      '.oAAoCCCCCCoAAo.',
      '..oo.oCooCo.oo..',
      '...oCCo..oCCo...',
      '..oAAo....oAAo..',
      '..ooo......ooo..',
    ],
  ],

  // 19. Rift Stalker Elite (hooded void-blade assassin)
  rift_reaper: [
    [
      '.....oooooo.....',
      '....oLLCCLLo....',
      '...oCCccccCCo...',
      '...oCcoEEocCo...',
      'oo..oCCCCCCo..oo',
      'olAooCCllCCooAlo',
      '.oAAoCCCCCCoAAo.',
      '..oo.oCCCCo.oo..',
      '....oCCooCCo....',
      '...oCCo..oCCo...',
      '..oCo......oCo..',
    ],
    [
      '.....oooooo.....',
      '....oLLCCLLo....',
      '...oCCccccCCo...',
      '...oCcoEEocCo...',
      '.oo.oCCCCCCo.oo.',
      'oAAooCCAAcCooAAo',
      'olAo.oCCCCo.oAlo',
      '..o..oCCCCo..o..',
      '...oCCo..oCCo...',
      '..oCo......oCo..',
      '....o......o....',
    ],
  ],

  // 20. MINIBOSS: Iron Hound Alpha (armored cyber-cerberus)
  miniboss_iron_hound: [
    [
      '.oo...oooo...oo.',
      'oAlo.oAllAo.olAo',
      'oAAMoLLCCLLoMAAo',
      'oAAMCCCCCCCCMAAo',
      'oCCoEEoCCoEEoCCo',
      'oCCcWWWWWWWWcCCo',
      'oAACCCCGGCCCCAAo',
      '.oAACCCCCCCCAao.',
      '.oCCoCCooCCoCCo.',
      'oAAo.oo..oo.oAAo',
      'ooo..........ooo',
    ],
    [
      'oo....oooo....oo',
      'oAlo.oAllAo.olAo',
      'oAAMoLLCCLLoMAAo',
      'oAAMCCCCCCCCMAAo',
      'oCCoEEoCCoEEoCCo',
      'oCCcWMWWWWMWcCCo',
      'oAACCCGGGGCCCAAo',
      '.oAACCCCCCCCAao.',
      '..oCCoCooCoCCo..',
      '...oAAo..oAAo...',
      '...ooo....ooo...',
    ],
  ],

  // 21. MINIBOSS: Cinder Sector Warden (twin-smokestack furnace mech)
  miniboss_cinder_warden: [
    [
      '.ooo........ooo.',
      '.olo.oooooo.olo.',
      '.oAooAAllAAooAo.',
      'oAALLCCCCCCLLAAo',
      'oACCoEEooEEoCCAo',
      'oACCcGGGGGGcCCAo',
      'oACCcGWWWWGcCCAo',
      'oAAoCCCCCCCCoAAo',
      '.oooCCCCCCCCooo.',
      '..oCCCooooCCCo..',
      '.oAAo......oAAo.',
      '.ooo........ooo.',
    ],
    [
      '.oWo........oWo.',
      '.oAo.oooooo.oAo.',
      '.oAooAAllAAooAo.',
      'oAALLCCCCCCLLAAo',
      'oACCoEEooEEoCCAo',
      'oACCcGWWWWGcCCAo',
      'oACCcGGGGGGcCCAo',
      'oAAoCCCCCCCCoAAo',
      '.oooCCCCCCCCooo.',
      '.oCCCo....oCCCo.',
      'oAAo........oAAo',
      'ooo..........ooo',
    ],
  ],

  // 22. MINIBOSS: Vault-9 Crusher (skull-faced pneumatic juggernaut)
  miniboss_vault_crusher: [
    [
      '..oooooooooooo..',
      '.oAAAllllllAAAo.',
      'oAAMCCWWWWCCMAAo',
      'oACCWoEEEEoWCCAo',
      'oACCCWWWWWWCCCAo',
      'oAACCCooooCCCAAo',
      'oAAoCCCCCCCCoAAo',
      'oAAoCCGGGGCCoAAo',
      'oAAoCCCCCCCCoAAo',
      '.ooo.oCCCCo.ooo.',
      '...oAAooooAAo...',
      '...oooo..oooo...',
    ],
    [
      '..oooooooooooo..',
      '.oAAAllllllAAAo.',
      'oAAMCCWWWWCCMAAo',
      'oACCWoEEEEoWCCAo',
      'oACCCWWWWWWCCCAo',
      'oAACCCooooCCCAAo',
      'oAAoCCCCCCCCoAAo',
      'oAAoCGWWWWGCoAAo',
      'oAAoCCCCCCCCoAAo',
      '.ooo.oCCCCo.ooo.',
      '..oAAo....oAAo..',
      '..oooo....oooo..',
    ],
  ],

  // 23. MINIBOSS: Phantom Marshal (winged trenchcoat commander)
  miniboss_phantom_marshal: [
    [
      '....oooooooo....',
      '...oAAllllAAo...',
      '..oLLCCCCCCLLo..',
      '..oCcoEWWEocCo..',
      'oo.oCCCCCCCCo.oo',
      'olAooCCGGCCooAlo',
      'oAooCCCCCCCCooAo',
      '.o.oCCGGGGCCo.o.',
      '...oCCCCCCCCo...',
      '..oCCCo..oCCCo..',
      '.oAAo......oAAo.',
      '.ooo........ooo.',
    ],
    [
      '....oooooooo....',
      '...oAAllllAAo...',
      '..oLLCCCCCCLLo..',
      '..oCcoEWWEocCo..',
      '.oooCCCCCCCCooo.',
      'oAAooCWWWWCooAAo',
      'olAoCCCCCCCCoAlo',
      '.oo.oCGGGGCo.oo.',
      '...oCCCCCCCCo...',
      '...oCCo..oCCo...',
      '..oAAo....oAAo..',
      '..ooo......ooo..',
    ],
  ],

  // 24. NEW MINIBOSS: The Scrap Matriarch (6-legged bio-mech spider broodmother)
  miniboss_brood_matriarch: [
    [
      'oo..oooooooo..oo',
      '.oAoLLggggLLoAo.',
      '..oLLgGWWGgLLo..',
      'oAooCgGGGGgCooAo',
      'oAoCCoEEoEEoCoAo',
      '.ooCCcWWWWcCCoo.',
      'oAooCCCCCCCCooAo',
      'oAo.oCCGGCCo.oAo',
      '.o..oCggggCo..o.',
      '..oAo.oooo.oAo..',
      '.ooo........ooo.',
    ],
    [
      '.o..oooooooo..o.',
      'oAooLLggggLLooAo',
      '..oLLgWWWWgLLo..',
      '.oAoCgGGGGgCoAo.',
      'oAooCoEEoEEooCAo',
      '.ooCCcWWWWcCCoo.',
      '.oAoCCCCCCCCoAo.',
      'oAo.oCCGGCCo.oAo',
      'oo..oCggggCo..oo',
      '...oAo.oo.oAo...',
      '...oo......oo...',
    ],
  ],

  // 25. MAP BOSS: The Ash Sovereign (crowned dimensional wasteland overlord)
  boss_ash_sovereign: [
    [
      '.oo..oo..oo..oo.',
      'olAoolAoolAoolAo',
      'oAAAllllllllAAAo',
      'oAALLCCCCCCLLAAo',
      'oACCoEEooEEoCCAo',
      'oACCCCCCCCCCCCAo',
      'oAAoCCGGGGCCoAAo',
      'oAAoCGWWWWGCoAAo',
      'oAAoCCGGGGCCoAAo',
      'oACoCCCCCCCCoCAo',
      '.oooCCooooCCooo.',
      '..oCCCooooCCCo..',
      '.oAAoo....ooAAo.',
      '.oooo......oooo.',
    ],
    [
      '.oW..oW..oW..oW.',
      'oAAooAAooAAooAAo',
      'oAAAllllllllAAAo',
      'oAALLCCCCCCLLAAo',
      'oACCoEWooWEoCCAo',
      'oACCCCCCCCCCCCAo',
      'oAAoCGWWWWGCoAAo',
      'oAAoCWWWWWWCoAAo',
      'oAAoCGWWWWGCoAAo',
      'oACoCCCCCCCCoCAo',
      '.oooCCooooCCooo.',
      '.oCCCo....oCCCo.',
      'oAAoo......ooAAo',
      'oooo........oooo',
    ],
  ],
};

export function getMonsterSprite(m, flash = false, frameIdx = 0, formOverride = null) {
  const formKey = formOverride || m.id;
  const pair =
    MONSTER_SPECIES_FRAMES[formKey] ||
    (m.tier === 'mapBoss'
      ? MONSTER_SPECIES_FRAMES.boss_ash_sovereign
      : m.tier === 'miniboss'
      ? MONSTER_SPECIES_FRAMES.miniboss_cinder_warden
      : MONSTER_SPECIES_FRAMES.ash_stalker);
  const f = frameIdx % pair.length;
  const grid = pair[f];

  const scale =
    m.tier === 'mapBoss'
      ? 4
      : m.tier === 'miniboss'
      ? 3
      : m.archetype === 'tank' || m.tier === 'elite'
      ? 3
      : 2;
  const key = `mon2_${formKey}_${m.color}_${m.accent}_${f}_${flash ? 1 : 0}_${m.enraged ? 1 : 0}`;
  const accentBase = m.enraged ? '#f43f5e' : m.accent;

  const palette = flash
    ? {
        o: '#ffffff',
        O: '#ffffff',
        L: '#fef08a',
        C: '#ffffff',
        c: '#fef08a',
        l: '#ffffff',
        A: '#ffffff',
        a: '#ffffff',
        E: '#ffffff',
        G: '#ffffff',
        g: '#ffffff',
        W: '#ffffff',
        M: '#ffffff',
        m: '#fef08a',
      }
    : {
        o: '#0a0807',
        O: '#0a0807',
        L: shadeHex(m.color, 0.34),
        C: m.color,
        c: shadeHex(m.color, -0.36),
        l: shadeHex(accentBase, 0.38),
        A: accentBase,
        a: shadeHex(accentBase, -0.32),
        E: m.tier === 'mapBoss' ? '#fb7185' : m.enraged ? '#ffffff' : '#fef08a',
        G: m.tier === 'mapBoss' ? '#e879f9' : accentBase,
        g: '#bef264',
        W: '#f8fafc',
        M: '#94a3b8',
        m: '#475569',
      };
  return bakePixelGrid(key, grid, palette, scale);
}

// =========================================================================
// WORLD PROPS & INTERACTIVE CONTAINERS (Crisp Shaded 2.5D Pixel Art)
// =========================================================================

const PROP_GRIDS = {
  car_h: [
    '....oooooooooooooooo....',
    '..ooLLLLLLLLLLLLLLLLoo..',
    '.oLLRrrrrGGGGGGGRRrrRLo.',
    'oYRRrRRGGgWGgGGgGRRrRRYo',
    'oRRRRRRGGGGGGGGGGRRRRRRo',
    'oRRrRRRRRLLLLLLRRRRRrRRo',
    'oDRrRRRRRRRRRRRRRRRRrRDo',
    '.oRrrrrRRRRRRRRRRrrrrRo.',
    '..ooBBoRrrrrrrrrRooBBo..',
    '....ooo..........ooo....',
  ],
  dead_tree: [
    '.....oo..oo.....',
    '....oLT..TLo....',
    '..oo.oLo.oT.oo..',
    '.oLTTToLToTToTTo',
    '..ooo.oLTTo.oo..',
    '......oLTTo.....',
    '.....oLTtTTo....',
    '.....oLTtTTo....',
    '.....oLTttTo....',
    '....oLTttTTTo...',
    '...oTTt..tTTTo..',
    '...ooo....ooo...',
  ],
  barrel: [
    '..oooooo..',
    '.oLLRRRRo.',
    'oLRrrrrrRo',
    'oLLRRRRRRo',
    'oLYYYYYYRo',
    'oLLRRRRRRo',
    'oLRrrrrrRo',
    'oLRRRRRrRo',
    '.oRRrrrrRo',
    '..oooooo..',
  ],
  sandbag: [
    '.oooooo.oooooo.',
    'oLLSSSSoLLSSSSo',
    'oSSssssSoSssssSo',
    'ooooooooooooooo',
    'oLLSSSSoLLSSSSo',
    '.oooooo.oooooo.',
  ],
  crate: [
    'oooooooooooo',
    'oLLWWWWWWLLo',
    'oLWwwWWwwWLo',
    'oLWwWYYYWwWo',
    'oLWwWYYYWwWo',
    'oLWwwWWwwWLo',
    'oLWWWWWWWWLo',
    'oWwwwwwwwwWo',
    'oWwwwwwwwwWo',
    'oooooooooooo',
  ],
  military_locker: [
    'oooooooooooo',
    'oLLGGGGGGLLo',
    'oLGggggggGLo',
    'oLGgYYYYgGLo',
    'oLGgGggGgGLo',
    'oLGgGGGGgGLo',
    'oLGgGyyGgGLo',
    'oLGggggggGLo',
    'oGggggggggGo',
    'oooooooooooo',
  ],
  med_cabinet: [
    'oooooooooooo',
    'oLLWWWWWWLLo',
    'oLWwwRRwwWLo',
    'oLWwwRRwwWLo',
    'oLWRRRRRRWLo',
    'oLWRRRRRRWLo',
    'oLWwwRRwwWLo',
    'oLWwwRRwwWLo',
    'oWwwwwwwwwWo',
    'oooooooooooo',
  ],
  lore_terminal: [
    'oooooooooooo',
    'oLLMMMMMMLLo',
    'oLMooooooMLo',
    'oLMoCCCCoMLo',
    'oLMoCcWCoMLo',
    'oLMoCCCCoMLo',
    'oLMooooooMLo',
    'oLMmmmmmmMLo',
    'oMmYYmmGGmMo',
    'oooooooooooo',
  ],
};

export function getPropSprite(kind, opened = false, colorOverride = null) {
  const grid = PROP_GRIDS[kind];
  if (!grid) return null;
  const key = `prop2_${kind}_${opened ? 1 : 0}_${colorOverride || 'def'}`;

  let pal;
  if (kind === 'car_h') {
    const base = colorOverride || '#7c3f2c';
    pal = {
      o: '#0a0807',
      L: shadeHex(base, 0.28),
      R: base,
      r: shadeHex(base, -0.3),
      G: '#334155',
      g: '#64748b',
      W: '#cbd5e1',
      Y: '#eab308',
      D: '#dc2626',
      B: '#181615',
    };
  } else if (kind === 'dead_tree') {
    pal = { o: '#0a0807', L: '#69584a', T: '#4c3e34', t: '#2d241e' };
  } else if (kind === 'barrel') {
    const base = colorOverride || '#991b1b';
    pal = { o: '#0a0807', L: shadeHex(base, 0.3), R: base, r: shadeHex(base, -0.35), Y: '#facc15' };
  } else if (kind === 'sandbag') {
    pal = { o: '#181513', L: '#b8a584', S: '#9c8a6b', s: '#6e5f48' };
  } else if (kind === 'crate') {
    pal = opened
      ? { o: '#120f0d', L: '#4d433a', W: '#3b322b', w: '#26201c', Y: '#574c41' }
      : { o: '#120f0d', L: '#ad7442', W: '#8a5a32', w: '#58371c', Y: '#fbbf24' };
  } else if (kind === 'military_locker') {
    pal = opened
      ? { o: '#120f0d', L: '#3c473c', G: '#2e382e', g: '#1c241c', Y: '#4b554b', y: '#4b554b' }
      : { o: '#120f0d', L: '#57851c', G: '#3f6212', g: '#253b0a', Y: '#facc15', y: '#a3e635' };
  } else if (kind === 'med_cabinet') {
    pal = opened
      ? { o: '#120f0d', L: '#696973', W: '#52525b', w: '#3b3b42', R: '#7f1d1d' }
      : { o: '#120f0d', L: '#ffffff', W: '#e2e8f0', w: '#94a3b8', R: '#ef4444' };
  } else if (kind === 'lore_terminal') {
    pal = opened
      ? { o: '#0a0807', L: '#52525b', M: '#3f3f46', m: '#27272a', C: '#1e3a3a', c: '#2dd4bf', W: '#99f6e4', Y: '#71717a', G: '#166534' }
      : { o: '#0a0807', L: '#71717a', M: '#52525b', m: '#27272a', C: '#06b6d4', c: '#22d3ee', W: '#ecfeff', Y: '#fbbf24', G: '#4ade80' };
  }

  const scale = 3;
  return bakePixelGrid(key, grid, pal, scale);
}
