/**
 * ASHVAULT Complex Wasteland Level Generator (4400 x 4400)
 * - Connected road grid: Central Cross Highway + Inner Ring Boulevard
 * - Varied building scales (from compact 215x175 guard shacks to massive 520x350 strongholds)
 * - Mathematically guaranteed Doorway Clearance Zones so interior walls & crates NEVER crowd or block doorways
 * - Rooftop skylights + tracked per-building doorways for proximity peek visibility
 */

const POI_LORE_ENTRIES = [
  'TERMINAL // GAS STATION #7: "Convoy Delta stalled on the north highway. Left emergency meds in the back storeroom."',
  'TERMINAL // CHECKPOINT BRAVO: "Armory lockdown bypassed. Twelve Sector Wardens still cycle between strongholds."',
  'TERMINAL // MED-BAY CLINIC: "Quarantine Ward B sealed. Clean water and stim-coffee stored in the rear pharmacy."',
  'TERMINAL // SHELTER BLOCK C: "Residents fled through the east courtyard gate when the second ash storm hit."',
  'TERMINAL // SCRAPYARD FOUNDRY: "Dimensional charms bend compass needles inside the substation. Do not dismantle."',
  'TERMINAL // SUBSTATION 09: "Reserve generators feed directly into the Sovereign Spire to the southeast."',
  'TERMINAL // FREIGHT DEPOT: "Loading bays 1 & 2 left unbolted. Watch the interior partitions—raiders nest in the dark."',
  'TERMINAL // EAST RELAY BUNKER: "Decoded 12 Fragment coordinates + 1 Core Heart signature. Signal faint but alive."',
  'TERMINAL // BAZAAR RUINS: "Barter rate: 1 clean ration = 15 Banknotes. Nobody trusts the silence after dusk."',
  'TERMINAL // SOVEREIGN SANCTUM: "Warning: Defeating all 12 Wardens unlocks the Sovereign Core lockdown."',
];

function addWall(obstacles, x, y, w, h, kind = 'building_wall', buildingId = null) {
  if (w <= 0 || h <= 0) return;
  obstacles.push({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), kind, buildingId });
}

function rectsOverlap(a, b, pad = 0) {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y
  );
}

/**
 * Adds an interior partition wall while automatically clipping away any section
 * that intersects a doorway clearance foyer so entrances are ALWAYS wide open!
 */
function addSafeInteriorWall(obstacles, x, y, w, h, buildingId, clearZones) {
  if (w <= 0 || h <= 0) return;
  const horizontal = w >= h;
  let segments = [{ x, y, w, h }];

  for (const cz of clearZones) {
    const next = [];
    for (const seg of segments) {
      if (!rectsOverlap(seg, cz, 0)) {
        next.push(seg);
        continue;
      }
      if (horizontal) {
        // Keep left portion outside clear zone
        if (cz.x > seg.x) {
          next.push({ x: seg.x, y: seg.y, w: cz.x - seg.x, h: seg.h });
        }
        // Keep right portion outside clear zone
        const rightStart = cz.x + cz.w;
        const segEnd = seg.x + seg.w;
        if (segEnd > rightStart) {
          next.push({ x: rightStart, y: seg.y, w: segEnd - rightStart, h: seg.h });
        }
      } else {
        // Vertical wall: keep top & bottom portions outside clear zone
        if (cz.y > seg.y) {
          next.push({ x: seg.x, y: seg.y, w: seg.w, h: cz.y - seg.y });
        }
        const botStart = cz.y + cz.h;
        const segEnd = seg.y + seg.h;
        if (segEnd > botStart) {
          next.push({ x: seg.x, y: botStart, w: seg.w, h: segEnd - botStart });
        }
      }
    }
    segments = next;
  }

  for (const seg of segments) {
    const length = horizontal ? seg.w : seg.h;
    if (length >= 30) {
      addWall(obstacles, seg.x, seg.y, seg.w, seg.h, 'interior_wall', buildingId);
    }
  }
}

/**
 * Builds an enterable compound of any size (small shack -> massive stronghold) with:
 * - Wide 94px exterior doorways
 * - Guaranteed 78px-deep clear entry foyers inside every doorway
 * - Doorway-safe interior room partitions & container placements
 * - Rooftop skylight panels for visual depth & peeking inside
 */
function buildComplexCompound({
  id,
  name,
  x,
  y,
  w,
  h,
  floorKind,
  roofColor,
  roofTrim,
  doorSides = ['south'],
  layout = 'open', // 'open' | 'split_v' | 'split_h' | 'three_room' | 'hallway'
  courtyard = false,
  obstacles,
  buildings,
  doors,
  interactables,
  props,
  containers = [],
  hasTerminal = false,
  loreIndex = 0,
}) {
  const wallT = 20;
  const doorW = Math.min(94, Math.floor(Math.min(w, h) * 0.48));
  const hasDoor = (side) => doorSides.includes(side);

  // Build rooftop skylights scaled to building size
  const skylights = [];
  if (w >= 260 && h >= 200) {
    const sw = Math.min(84, Math.floor(w * 0.22));
    const sh = Math.min(46, Math.floor(h * 0.2));
    skylights.push({ ox: Math.floor(w * 0.26 - sw / 2), oy: Math.floor(h * 0.5 - sh / 2), w: sw, h: sh });
    if (w >= 380) {
      skylights.push({ ox: Math.floor(w * 0.74 - sw / 2), oy: Math.floor(h * 0.5 - sh / 2), w: sw, h: sh });
    }
  } else {
    skylights.push({ ox: Math.floor(w * 0.5 - 28), oy: Math.floor(h * 0.5 - 18), w: 56, h: 36 });
  }

  const buildingDoors = [];
  const doorClearZones = [];
  const clearDepth = 80;
  const clearMargin = 22;

  const building = {
    id,
    name,
    x,
    y,
    w,
    h,
    floorKind,
    roofColor,
    roofTrim,
    roofAlpha: 1,
    skylights,
    doors: buildingDoors,
    interior: { x: x + wallT, y: y + wallT, w: w - wallT * 2, h: h - wallT * 2 },
  };
  buildings.push(building);

  // Exterior walls with wide 94px doorways & clear inward foyers
  // NORTH
  if (hasDoor('north')) {
    const seg = Math.floor((w - doorW) / 2);
    addWall(obstacles, x, y, seg, wallT, 'building_wall', id);
    addWall(obstacles, x + seg + doorW, y, w - seg - doorW, wallT, 'building_wall', id);
    const d = { x: x + seg, y, w: doorW, h: wallT, side: 'north', kind: 'building_door', buildingId: id };
    doors.push(d);
    buildingDoors.push(d);
    doorClearZones.push({ x: d.x - clearMargin, y: y, w: doorW + clearMargin * 2, h: wallT + clearDepth });
  } else {
    addWall(obstacles, x, y, w, wallT, 'building_wall', id);
  }

  // SOUTH
  if (hasDoor('south')) {
    const seg = Math.floor((w - doorW) / 2);
    addWall(obstacles, x, y + h - wallT, seg, wallT, 'building_wall', id);
    addWall(obstacles, x + seg + doorW, y + h - wallT, w - seg - doorW, wallT, 'building_wall', id);
    const d = { x: x + seg, y: y + h - wallT, w: doorW, h: wallT, side: 'south', kind: 'building_door', buildingId: id };
    doors.push(d);
    buildingDoors.push(d);
    doorClearZones.push({ x: d.x - clearMargin, y: y + h - wallT - clearDepth, w: doorW + clearMargin * 2, h: wallT + clearDepth });
  } else {
    addWall(obstacles, x, y + h - wallT, w, wallT, 'building_wall', id);
  }

  // WEST
  if (hasDoor('west')) {
    const seg = Math.floor((h - doorW) / 2);
    addWall(obstacles, x, y + wallT, wallT, seg - wallT, 'building_wall', id);
    addWall(obstacles, x, y + seg + doorW, wallT, h - seg - doorW - wallT, 'building_wall', id);
    const d = { x, y: y + seg, w: wallT, h: doorW, side: 'west', kind: 'building_door', buildingId: id };
    doors.push(d);
    buildingDoors.push(d);
    doorClearZones.push({ x: x, y: d.y - clearMargin, w: wallT + clearDepth, h: doorW + clearMargin * 2 });
  } else {
    addWall(obstacles, x, y + wallT, wallT, h - wallT * 2, 'building_wall', id);
  }

  // EAST
  if (hasDoor('east')) {
    const seg = Math.floor((h - doorW) / 2);
    addWall(obstacles, x + w - wallT, y + wallT, wallT, seg - wallT, 'building_wall', id);
    addWall(obstacles, x + w - wallT, y + seg + doorW, wallT, h - seg - doorW - wallT, 'building_wall', id);
    const d = { x: x + w - wallT, y: y + seg, w: wallT, h: doorW, side: 'east', kind: 'building_door', buildingId: id };
    doors.push(d);
    buildingDoors.push(d);
    doorClearZones.push({ x: x + w - wallT - clearDepth, y: d.y - clearMargin, w: wallT + clearDepth, h: doorW + clearMargin * 2 });
  } else {
    addWall(obstacles, x + w - wallT, y + wallT, wallT, h - wallT * 2, 'building_wall', id);
  }

  // Interior partition walls — smartly positioned & clipped clear of ALL doorways!
  const partT = 14;
  const innerDoor = 84;
  const innerStartIdx = obstacles.length;

  if (layout === 'split_v' && w >= 280) {
    // Offset partition away from center if north/south doors exist!
    const frac = hasDoor('north') || hasDoor('south') ? 0.66 : 0.5;
    const splitX = x + Math.floor(w * frac);
    const gapY = y + Math.floor((h - innerDoor) / 2);
    addSafeInteriorWall(obstacles, splitX, y + wallT, partT, gapY - (y + wallT), id, doorClearZones);
    addSafeInteriorWall(obstacles, splitX, gapY + innerDoor, partT, y + h - wallT - (gapY + innerDoor), id, doorClearZones);
  } else if (layout === 'split_h' && h >= 250) {
    const frac = hasDoor('west') || hasDoor('east') ? 0.36 : 0.5;
    const splitY = y + Math.floor(h * frac);
    const gapX = x + Math.floor((w - innerDoor) / 2);
    addSafeInteriorWall(obstacles, x + wallT, splitY, gapX - (x + wallT), partT, id, doorClearZones);
    addSafeInteriorWall(obstacles, gapX + innerDoor, splitY, x + w - wallT - (gapX + innerDoor), partT, id, doorClearZones);
  } else if (layout === 'three_room' && w >= 380 && h >= 270) {
    // Place vertical wing wall safely to the left or right away from centered N/S doors
    const splitX = x + Math.floor(w * (hasDoor('west') ? 0.66 : 0.34));
    const gapY = y + Math.floor((h - innerDoor) / 2);
    addSafeInteriorWall(obstacles, splitX, y + wallT, partT, gapY - (y + wallT), id, doorClearZones);
    addSafeInteriorWall(obstacles, splitX, gapY + innerDoor, partT, y + h - wallT - (gapY + innerDoor), id, doorClearZones);

    // Secondary horizontal room divider in the larger wing
    const wingLeft = splitX > x + w / 2 ? x + wallT : splitX + partT;
    const wingRight = splitX > x + w / 2 ? splitX : x + w - wallT;
    const wingSpan = wingRight - wingLeft;
    if (wingSpan >= 170) {
      const splitY = y + Math.floor(h * 0.52);
      const gapX = wingLeft + Math.floor((wingSpan - innerDoor) / 2);
      addSafeInteriorWall(obstacles, wingLeft, splitY, gapX - wingLeft, partT, id, doorClearZones);
      addSafeInteriorWall(obstacles, gapX + innerDoor, splitY, wingRight - (gapX + innerDoor), partT, id, doorClearZones);
    }
  } else if (layout === 'hallway' && w >= 400) {
    // Wide twin wings leaving a spacious central hall directly aligned with N/S doors!
    const leftX = x + Math.floor(w * 0.28);
    const rightX = x + Math.floor(w * 0.72) - partT;
    const gapY = y + Math.floor((h - innerDoor) / 2);
    addSafeInteriorWall(obstacles, leftX, y + wallT, partT, gapY - (y + wallT), id, doorClearZones);
    addSafeInteriorWall(obstacles, leftX, gapY + innerDoor, partT, y + h - wallT - (gapY + innerDoor), id, doorClearZones);
    addSafeInteriorWall(obstacles, rightX, y + wallT, partT, gapY - (y + wallT), id, doorClearZones);
    addSafeInteriorWall(obstacles, rightX, gapY + innerDoor, partT, y + h - wallT - (gapY + innerDoor), id, doorClearZones);
  }

  const interiorWalls = obstacles.slice(innerStartIdx);

  // Optional outer compound perimeter fence with wide gated entry
  if (courtyard) {
    const pad = 76;
    const fx = x - pad;
    const fy = y - pad;
    const fw = w + pad * 2;
    const fh = h + pad * 2;
    const gateW = 124;
    const fT = 14;
    const primarySide = doorSides[0] || 'south';

    if (primarySide === 'north' || doorSides.includes('north')) {
      const seg = Math.floor((fw - gateW) / 2);
      addWall(obstacles, fx, fy, seg, fT, 'ruin_wall', null);
      addWall(obstacles, fx + seg + gateW, fy, fw - seg - gateW, fT, 'ruin_wall', null);
      doors.push({ x: fx + seg, y: fy, w: gateW, h: fT, side: 'north', kind: 'compound_gate' });
    } else {
      addWall(obstacles, fx, fy, fw, fT, 'ruin_wall', null);
    }

    if (primarySide === 'south' || doorSides.includes('south')) {
      const seg = Math.floor((fw - gateW) / 2);
      addWall(obstacles, fx, fy + fh - fT, seg, fT, 'ruin_wall', null);
      addWall(obstacles, fx + seg + gateW, fy + fh - fT, fw - seg - gateW, fT, 'ruin_wall', null);
      doors.push({ x: fx + seg, y: fy + fh - fT, w: gateW, h: fT, side: 'south', kind: 'compound_gate' });
    } else {
      addWall(obstacles, fx, fy + fh - fT, fw, fT, 'ruin_wall', null);
    }

    if (doorSides.includes('west')) {
      const seg = Math.floor((fh - gateW) / 2);
      addWall(obstacles, fx, fy + fT, fT, seg - fT, 'ruin_wall', null);
      addWall(obstacles, fx, fy + seg + gateW, fT, fh - seg - gateW - fT, 'ruin_wall', null);
      doors.push({ x: fx, y: fy + seg, w: fT, h: gateW, side: 'west', kind: 'compound_gate' });
    } else {
      addWall(obstacles, fx, fy + fT, fT, fh - fT * 2, 'ruin_wall', null);
    }

    if (doorSides.includes('east')) {
      const seg = Math.floor((fh - gateW) / 2);
      addWall(obstacles, fx + fw - fT, fy + fT, fT, seg - fT, 'ruin_wall', null);
      addWall(obstacles, fx + fw - fT, fy + seg + gateW, fT, fh - seg - gateW - fT, 'ruin_wall', null);
      doors.push({ x: fx + fw - fT, y: fy + seg, w: fT, h: gateW, side: 'east', kind: 'compound_gate' });
    } else {
      addWall(obstacles, fx + fw - fT, fy + fT, fT, fh - fT * 2, 'ruin_wall', null);
    }

    // Courtyard sandbag cover tucked safely in corner away from gates
    props.push({ kind: 'sandbag', x: fx + 24, y: fy + 24, w: 45, h: 18, solid: true });
    obstacles.push({ x: fx + 24, y: fy + 24, w: 45, h: 18, kind: 'prop_solid' });
  }

  // Place interior containers & terminal ONLY in validated safe corners away from doors & interior walls
  const candidateSpots = [
    { cx: x + wallT + 28, cy: y + wallT + 26 },
    { cx: x + w - wallT - 28, cy: y + wallT + 26 },
    { cx: x + wallT + 28, cy: y + h - wallT - 26 },
    { cx: x + w - wallT - 28, cy: y + h - wallT - 26 },
    { cx: x + wallT + 74, cy: y + wallT + 26 },
    { cx: x + w - wallT - 74, cy: y + h - wallT - 26 },
  ].filter((sp) => {
    const box = { x: sp.cx - 18, y: sp.cy - 15, w: 36, h: 30 };
    for (const cz of doorClearZones) {
      if (rectsOverlap(box, cz, 4)) return false;
    }
    for (const iw of interiorWalls) {
      if (rectsOverlap(box, iw, 12)) return false;
    }
    return true;
  });

  const safeSpots = candidateSpots.length > 0 ? candidateSpots : [{ cx: x + wallT + 28, cy: y + wallT + 26 }];

  containers.forEach((cKind, idx) => {
    const sp = safeSpots[idx % safeSpots.length];
    interactables.push({
      uid: `cont_${id}_${idx}`,
      kind: cKind,
      x: sp.cx - 18,
      y: sp.cy - 15,
      w: 36,
      h: 30,
      opened: false,
      buildingId: id,
    });
  });

  if (hasTerminal) {
    const sp = safeSpots[Math.min(containers.length, safeSpots.length - 1)];
    interactables.push({
      uid: `term_${id}`,
      kind: 'lore_terminal',
      x: sp.cx - 18,
      y: sp.cy - 15,
      w: 36,
      h: 30,
      opened: false,
      loreText: POI_LORE_ENTRIES[loreIndex % POI_LORE_ENTRIES.length],
      buildingId: id,
    });
  }

  return building;
}

export function generateAdventureWorld(worldW, worldH, zoneDef = null) {
  const zoneId = zoneDef?.id || 'classic';
  const biome = zoneDef?.biome || 'classic';
  const tileSize = 32;
  const cols = Math.ceil(worldW / tileSize);
  const rows = Math.ceil(worldH / tileSize);

  const cx = Math.floor(worldW / 2);
  const cy = Math.floor(worldH / 2);
  const centerTileX = Math.floor(cx / tileSize);
  const centerTileY = Math.floor(cy / tileSize);

  const ringOff = Math.floor(Math.min(cols, rows) * 0.24);
  const ringTop = centerTileY - ringOff;
  const ringBot = centerTileY + ringOff;
  const ringLeft = centerTileX - ringOff;
  const ringRight = centerTileX + ringOff;

  const obstacles = [];
  const buildings = [];
  const doors = [];
  const interactables = [];
  const props = [];
  const pois = [];
  const decals = [];

  const roads = {
    hRows: [centerTileY - 1, centerTileY, centerTileY + 1],
    vCols: [centerTileX - 1, centerTileX, centerTileX + 1],
    ring: { top: ringTop, bot: ringBot, left: ringLeft, right: ringRight, width: 2 },
  };

  const overlapsBuildings = (x, y, w, h, pad = 42) => {
    for (const b of buildings) {
      if (x < b.x + b.w + pad && x + w + pad > b.x && y < b.y + b.h + pad && y + h + pad > b.y) {
        return true;
      }
    }
    return false;
  };

  const isOnRoadTile = (tx, ty) => {
    if (Math.abs(tx - centerTileX) <= 2 || Math.abs(ty - centerTileY) <= 2) return true;
    const inRingH = (ty >= ringTop && ty < ringTop + 2 || ty >= ringBot && ty < ringBot + 2) && tx >= ringLeft && tx <= ringRight + 1;
    const inRingV = (tx >= ringLeft && tx < ringLeft + 2 || tx >= ringRight && tx < ringRight + 2) && ty >= ringTop && ty <= ringBot + 1;
    return inRingH || inRingV;
  };

  // =========================================================================
  // 1. CENTRAL SPAWN COMPOUND: VAULT 04 INSERTION BUNKER (4 GATED EXITS)
  // =========================================================================
  const spawnNames = {
    classic: { name: 'Vault 04 Insertion Bunker', shortName: 'VAULT 04 BUNKER' },
    challenge: { name: 'Citadel Drop-Pod Ring', shortName: 'CITADEL DROP PAD' },
    endless: { name: 'Frontier Outpost Zero', shortName: 'OUTPOST ZERO' },
    foundry: { name: 'Foundry Rail-Lift Pad', shortName: 'FOUNDRY LIFT PAD' },
  }[zoneId] || { name: 'Vault 04 Insertion Bunker', shortName: 'VAULT 04 BUNKER' };

  pois.push({
    id: 'poi_spawn',
    name: spawnNames.name,
    shortName: spawnNames.shortName,
    kind: 'bunker',
    x: cx,
    y: cy,
    radius: 260,
    discovered: true,
    rewardBanknotes: 0,
  });

  const spHalf = 170;
  const spGate = 114;
  const spSeg = spHalf - Math.floor(spGate / 2);
  const wT = 16;
  addWall(obstacles, cx - spHalf, cy - spHalf, spSeg, wT, 'ruin_wall');
  addWall(obstacles, cx + Math.floor(spGate / 2), cy - spHalf, spSeg, wT, 'ruin_wall');
  doors.push({ x: cx - Math.floor(spGate / 2), y: cy - spHalf, w: spGate, h: wT, side: 'north', kind: 'compound_gate' });

  addWall(obstacles, cx - spHalf, cy + spHalf - wT, spSeg, wT, 'ruin_wall');
  addWall(obstacles, cx + Math.floor(spGate / 2), cy + spHalf - wT, spSeg, wT, 'ruin_wall');
  doors.push({ x: cx - Math.floor(spGate / 2), y: cy + spHalf - wT, w: spGate, h: wT, side: 'south', kind: 'compound_gate' });

  addWall(obstacles, cx - spHalf, cy - spHalf + wT, wT, spSeg - wT, 'ruin_wall');
  addWall(obstacles, cx - spHalf, cy + Math.floor(spGate / 2), wT, spSeg - wT, 'ruin_wall');
  doors.push({ x: cx - spHalf, y: cy - Math.floor(spGate / 2), w: wT, h: spGate, side: 'west', kind: 'compound_gate' });

  addWall(obstacles, cx + spHalf - wT, cy - spHalf + wT, wT, spSeg - wT, 'ruin_wall');
  addWall(obstacles, cx + spHalf - wT, cy + Math.floor(spGate / 2), wT, spSeg - wT, 'ruin_wall');
  doors.push({ x: cx + spHalf - wT, y: cy - Math.floor(spGate / 2), w: wT, h: spGate, side: 'east', kind: 'compound_gate' });

  props.push({ kind: 'campfire', x: cx + 106, y: cy - 88, w: 20, h: 20, solid: false });
  props.push({ kind: 'campfire', x: cx - 122, y: cy + 74, w: 20, h: 20, solid: false });
  interactables.push({
    uid: 'cont_spawn_starter',
    kind: 'crate',
    x: cx - 126,
    y: cy - 96,
    w: 36,
    h: 30,
    opened: false,
  });

  // =========================================================================
  // 2. ZONE-SPECIFIC LANDMARKS (Classic 11 | Challenge 6 | Endless 16 | Foundry 9)
  // =========================================================================
  let poiBlueprints;
  if (zoneId === 'challenge') {
    poiBlueprints = [
      {
        id: 'poi_ch_north',
        name: 'Reactor Bastion North',
        shortName: 'REACTOR NORTH',
        kind: 'military',
        x: cx - 180,
        y: cy - 920,
        w: 360,
        h: 220,
        floorKind: 'floor_bunker',
        roofColor: '#4c1d24',
        roofTrim: '#f43f5e',
        doorSides: ['south', 'east', 'west'],
        layout: 'split_v',
        courtyard: true,
        containers: ['military_locker', 'military_locker', 'med_cabinet'],
        hasTerminal: true,
        loreIndex: 1,
        rewardBanknotes: 75,
        cars: 1,
        barrels: 4,
      },
      {
        id: 'poi_ch_south',
        name: 'Turret Redoubt South',
        shortName: 'TURRET REDOUBT',
        kind: 'military',
        x: cx - 180,
        y: cy + 680,
        w: 360,
        h: 220,
        floorKind: 'floor_bunker',
        roofColor: '#451a2e',
        roofTrim: '#fb7185',
        doorSides: ['north', 'east', 'west'],
        layout: 'split_v',
        courtyard: true,
        containers: ['military_locker', 'military_locker', 'crate'],
        hasTerminal: true,
        loreIndex: 9,
        rewardBanknotes: 75,
        cars: 1,
        barrels: 4,
      },
      {
        id: 'poi_ch_west',
        name: 'Command Bunker West',
        shortName: 'COMMAND WEST',
        kind: 'military',
        x: cx - 1020,
        y: cy - 160,
        w: 280,
        h: 320,
        floorKind: 'floor_bunker',
        roofColor: '#3f2229',
        roofTrim: '#f97316',
        doorSides: ['east', 'north', 'south'],
        layout: 'split_h',
        courtyard: true,
        containers: ['military_locker', 'med_cabinet', 'med_cabinet'],
        hasTerminal: true,
        loreIndex: 5,
        rewardBanknotes: 70,
        cars: 1,
        barrels: 3,
      },
      {
        id: 'poi_ch_east',
        name: 'Armory Wing East',
        shortName: 'ARMORY WING',
        kind: 'military',
        x: cx + 740,
        y: cy - 160,
        w: 280,
        h: 320,
        floorKind: 'floor_bunker',
        roofColor: '#3d1f30',
        roofTrim: '#e879f9',
        doorSides: ['west', 'north', 'south'],
        layout: 'split_h',
        courtyard: true,
        containers: ['military_locker', 'military_locker', 'crate'],
        hasTerminal: true,
        loreIndex: 7,
        rewardBanknotes: 80,
        cars: 1,
        barrels: 3,
      },
      {
        id: 'poi_ch_ne',
        name: 'Elite Garrison NE',
        shortName: 'ELITE GARRISON',
        kind: 'military',
        x: cx + 560,
        y: cy - 920,
        w: 380,
        h: 250,
        floorKind: 'floor_bunker',
        roofColor: '#4a1b20',
        roofTrim: '#f59e0b',
        doorSides: ['south', 'west'],
        layout: 'hallway',
        courtyard: true,
        containers: ['military_locker', 'military_locker', 'med_cabinet'],
        hasTerminal: true,
        loreIndex: 4,
        rewardBanknotes: 85,
        cars: 1,
        barrels: 3,
      },
      {
        id: 'poi_ch_sw',
        name: 'Blood Forge Citadel SW',
        shortName: 'BLOOD FORGE',
        kind: 'military',
        x: cx - 960,
        y: cy + 620,
        w: 400,
        h: 260,
        floorKind: 'floor_bunker',
        roofColor: '#4c1623',
        roofTrim: '#f43f5e',
        doorSides: ['north', 'east'],
        layout: 'three_room',
        courtyard: true,
        containers: ['military_locker', 'military_locker', 'med_cabinet'],
        hasTerminal: true,
        loreIndex: 9,
        rewardBanknotes: 90,
        cars: 1,
        barrels: 4,
      },
    ];
  } else if (zoneId === 'foundry') {
    poiBlueprints = [
      {
        id: 'poi_fn_furnace1',
        name: 'Blast Furnace Hall #1',
        shortName: 'FURNACE #1',
        kind: 'industrial',
        x: cx - 720,
        y: cy - 640,
        w: 360,
        h: 240,
        floorKind: 'floor_bunker',
        roofColor: '#5c2d1a',
        roofTrim: '#f97316',
        doorSides: ['south', 'east'],
        layout: 'split_v',
        courtyard: true,
        containers: ['crate', 'crate', 'military_locker'],
        hasTerminal: true,
        loreIndex: 4,
        rewardBanknotes: 45,
        cars: 2,
        barrels: 5,
      },
      {
        id: 'poi_fn_smelter',
        name: 'Slag Smelter Bay',
        shortName: 'SLAG SMELTER',
        kind: 'industrial',
        x: cx + 440,
        y: cy - 660,
        w: 340,
        h: 250,
        floorKind: 'floor_concrete',
        roofColor: '#59331e',
        roofTrim: '#fbbf24',
        doorSides: ['south', 'west'],
        layout: 'hallway',
        courtyard: false,
        containers: ['crate', 'military_locker', 'crate'],
        hasTerminal: true,
        loreIndex: 6,
        rewardBanknotes: 50,
        cars: 2,
        barrels: 4,
      },
      {
        id: 'poi_fn_crusher',
        name: 'Scrap Crusher Yard',
        shortName: 'SCRAP CRUSHER',
        kind: 'industrial',
        x: cx - 760,
        y: cy + 430,
        w: 320,
        h: 280,
        floorKind: 'floor_concrete',
        roofColor: '#4c3424',
        roofTrim: '#d97706',
        doorSides: ['north', 'east'],
        layout: 'three_room',
        courtyard: true,
        containers: ['crate', 'crate', 'med_cabinet'],
        hasTerminal: true,
        loreIndex: 4,
        rewardBanknotes: 45,
        cars: 3,
        barrels: 4,
      },
      {
        id: 'poi_fn_alloy',
        name: 'Alloy Storage Depot',
        shortName: 'ALLOY DEPOT',
        kind: 'military',
        x: cx + 440,
        y: cy + 440,
        w: 390,
        h: 230,
        floorKind: 'floor_bunker',
        roofColor: '#4a2c22',
        roofTrim: '#ea580c',
        doorSides: ['north', 'west'],
        layout: 'split_v',
        courtyard: true,
        containers: ['military_locker', 'crate', 'med_cabinet'],
        hasTerminal: true,
        loreIndex: 5,
        rewardBanknotes: 55,
        cars: 1,
        barrels: 3,
      },
      {
        id: 'poi_fn_north',
        name: 'Forge Control Tower',
        shortName: 'FORGE CONTROL',
        kind: 'military',
        x: cx - 150,
        y: cy - 1340,
        w: 300,
        h: 220,
        floorKind: 'floor_bunker',
        roofColor: '#52281c',
        roofTrim: '#f59e0b',
        doorSides: ['south', 'east', 'west'],
        layout: 'open',
        courtyard: true,
        containers: ['military_locker', 'med_cabinet', 'crate'],
        hasTerminal: true,
        loreIndex: 1,
        rewardBanknotes: 60,
        cars: 1,
        barrels: 3,
      },
      {
        id: 'poi_fn_nw',
        name: 'Molten Conveyor Warehouse',
        shortName: 'CONVEYOR DEPOT',
        kind: 'industrial',
        x: cx - 1440,
        y: cy - 1220,
        w: 440,
        h: 280,
        floorKind: 'floor_concrete',
        roofColor: '#573020',
        roofTrim: '#f97316',
        doorSides: ['south', 'east'],
        layout: 'hallway',
        courtyard: false,
        containers: ['crate', 'crate', 'military_locker'],
        hasTerminal: true,
        loreIndex: 6,
        rewardBanknotes: 55,
        cars: 2,
        barrels: 5,
      },
      {
        id: 'poi_fn_ne',
        name: 'Turbine Generator #4',
        shortName: 'TURBINE #4',
        kind: 'industrial',
        x: cx + 980,
        y: cy - 1240,
        w: 340,
        h: 260,
        floorKind: 'floor_bunker',
        roofColor: '#432d3b',
        roofTrim: '#a855f7',
        doorSides: ['south', 'west'],
        layout: 'split_h',
        courtyard: true,
        containers: ['military_locker', 'crate', 'med_cabinet'],
        hasTerminal: true,
        loreIndex: 5,
        rewardBanknotes: 60,
        cars: 1,
        barrels: 4,
      },
      {
        id: 'poi_fn_sw',
        name: 'Ore Loading Dock',
        shortName: 'ORE DOCK',
        kind: 'industrial',
        x: cx - 1420,
        y: cy + 960,
        w: 410,
        h: 260,
        floorKind: 'floor_concrete',
        roofColor: '#4f3524',
        roofTrim: '#fbbf24',
        doorSides: ['north', 'east'],
        layout: 'three_room',
        courtyard: false,
        containers: ['crate', 'crate', 'med_cabinet'],
        hasTerminal: true,
        loreIndex: 8,
        rewardBanknotes: 55,
        cars: 2,
        barrels: 4,
      },
      {
        id: 'poi_fn_core',
        name: 'Foundry Core Crucible',
        shortName: 'FOUNDRY CRUCIBLE',
        kind: 'military',
        x: cx + 940,
        y: cy + 940,
        w: 460,
        h: 310,
        floorKind: 'floor_bunker',
        roofColor: '#4d1b1b',
        roofTrim: '#ef4444',
        doorSides: ['north', 'west'],
        layout: 'hallway',
        courtyard: true,
        containers: ['military_locker', 'military_locker', 'crate'],
        hasTerminal: true,
        loreIndex: 9,
        rewardBanknotes: 75,
        cars: 1,
        barrels: 5,
      },
    ];
  } else {
    poiBlueprints = [
    // --- INNER QUADRANT DISTRICTS (varied small, medium, vertical & wide!) ---
    {
      id: 'poi_gas_station',
      name: 'Ash-Oil Gas Kiosk #7',
      shortName: 'GAS KIOSK #7',
      kind: 'civilian',
      x: cx - 720,
      y: cy - 640,
      w: 225, // Compact small station!
      h: 175,
      floorKind: 'floor_concrete',
      roofColor: '#5c2d22',
      roofTrim: '#f59e0b',
      doorSides: ['south', 'east'],
      layout: 'open',
      courtyard: false,
      containers: ['crate', 'med_cabinet'],
      hasTerminal: true,
      loreIndex: 0,
      rewardBanknotes: 30,
      cars: 2,
      barrels: 3,
    },
    {
      id: 'poi_checkpoint',
      name: 'Military Checkpoint Bravo',
      shortName: 'CHECKPOINT BRAVO',
      kind: 'military',
      x: cx + 470,
      y: cy - 720,
      w: 320, // Medium tactical post
      h: 220,
      floorKind: 'floor_bunker',
      roofColor: '#36452e',
      roofTrim: '#84cc16',
      doorSides: ['south', 'west'],
      layout: 'split_v',
      courtyard: true,
      containers: ['military_locker', 'military_locker', 'crate'],
      hasTerminal: true,
      loreIndex: 1,
      rewardBanknotes: 45,
      cars: 1,
      barrels: 2,
    },
    {
      id: 'poi_clinic',
      name: 'Med-Bay Quarantine Clinic',
      shortName: 'MED-BAY CLINIC',
      kind: 'medical',
      x: cx - 760,
      y: cy + 430,
      w: 270, // Tall vertical wing!
      h: 335,
      floorKind: 'floor_clinic',
      roofColor: '#2d4b52',
      roofTrim: '#2dd4bf',
      doorSides: ['north', 'east'],
      layout: 'split_h',
      courtyard: false,
      containers: ['med_cabinet', 'med_cabinet', 'crate'],
      hasTerminal: true,
      loreIndex: 2,
      rewardBanknotes: 35,
      cars: 1,
      barrels: 1,
    },
    {
      id: 'poi_apartments',
      name: 'Shelter Block C Complex',
      shortName: 'SHELTER BLOCK C',
      kind: 'civilian',
      x: cx + 460,
      y: cy + 460,
      w: 455, // Wide long residential block!
      h: 240,
      floorKind: 'floor_concrete',
      roofColor: '#453e38',
      roofTrim: '#a8a29e',
      doorSides: ['west', 'north', 'south'],
      layout: 'hallway',
      courtyard: false,
      containers: ['crate', 'crate', 'military_locker'],
      hasTerminal: true,
      loreIndex: 3,
      rewardBanknotes: 40,
      cars: 2,
      barrels: 2,
    },

    // --- OUTER RING & PERIMETER STRONGHOLDS (mix of compact bunkers & huge halls!) ---
    {
      id: 'poi_north_barricade',
      name: 'North Watch Outpost',
      shortName: 'NORTH OUTPOST',
      kind: 'military',
      x: cx - 125,
      y: cy - 1540,
      w: 245, // Compact fortified guardhouse!
      h: 190,
      floorKind: 'floor_bunker',
      roofColor: '#3d4430',
      roofTrim: '#eab308',
      doorSides: ['south', 'east', 'west'],
      layout: 'open',
      courtyard: true,
      containers: ['military_locker', 'med_cabinet'],
      hasTerminal: true,
      loreIndex: 1,
      rewardBanknotes: 50,
      cars: 2,
      barrels: 3,
    },
    {
      id: 'poi_scrapyard',
      name: 'Rustbelt Scrapyard Foundry',
      shortName: 'SCRAPYARD FOUNDRY',
      kind: 'industrial',
      x: cx - 1620,
      y: cy - 1510,
      w: 465, // Huge multi-room foundry!
      h: 325,
      floorKind: 'floor_bunker',
      roofColor: '#543927',
      roofTrim: '#f97316',
      doorSides: ['south', 'east'],
      layout: 'three_room',
      courtyard: true,
      containers: ['crate', 'military_locker', 'crate'],
      hasTerminal: true,
      loreIndex: 4,
      rewardBanknotes: 45,
      cars: 2,
      barrels: 4,
    },
    {
      id: 'poi_substation',
      name: 'Sector 09 Power Substation',
      shortName: 'POWER SUBSTATION',
      kind: 'industrial',
      x: cx + 1240,
      y: cy - 1490,
      w: 235, // Compact tall transformer room!
      h: 285,
      floorKind: 'floor_bunker',
      roofColor: '#3a304a',
      roofTrim: '#a855f7',
      doorSides: ['south', 'west'],
      layout: 'split_h',
      courtyard: true,
      containers: ['military_locker', 'med_cabinet', 'crate'],
      hasTerminal: true,
      loreIndex: 5,
      rewardBanknotes: 50,
      cars: 1,
      barrels: 3,
    },
    {
      id: 'poi_freight_depot',
      name: 'West Freight Warehouse',
      shortName: 'FREIGHT DEPOT',
      kind: 'industrial',
      x: cx - 1720,
      y: cy - 150,
      w: 500, // Massive industrial warehouse!
      h: 270,
      floorKind: 'floor_concrete',
      roofColor: '#4a352c',
      roofTrim: '#d97706',
      doorSides: ['east', 'north', 'south'],
      layout: 'hallway',
      courtyard: false,
      containers: ['military_locker', 'crate', 'crate'],
      hasTerminal: true,
      loreIndex: 6,
      rewardBanknotes: 45,
      cars: 2,
      barrels: 4,
    },
    {
      id: 'poi_east_bunker',
      name: 'East Relay Comms Shack',
      shortName: 'EAST RELAY SHACK',
      kind: 'military',
      x: cx + 1310,
      y: cy - 110,
      w: 215, // Small tight comms bunker!
      h: 195,
      floorKind: 'floor_bunker',
      roofColor: '#354038',
      roofTrim: '#22d3ee',
      doorSides: ['west', 'south'],
      layout: 'open',
      courtyard: true,
      containers: ['military_locker', 'med_cabinet'],
      hasTerminal: true,
      loreIndex: 7,
      rewardBanknotes: 55,
      cars: 1,
      barrels: 2,
    },
    {
      id: 'poi_bazaar',
      name: 'Sunken Overpass Bazaar',
      shortName: 'OVERPASS BAZAAR',
      kind: 'civilian',
      x: cx - 1580,
      y: cy + 1200,
      w: 425, // Sprawling bazaar hall!
      h: 295,
      floorKind: 'floor_concrete',
      roofColor: '#57412b',
      roofTrim: '#fbbf24',
      doorSides: ['north', 'east'],
      layout: 'three_room',
      courtyard: false,
      containers: ['crate', 'med_cabinet', 'military_locker'],
      hasTerminal: true,
      loreIndex: 8,
      rewardBanknotes: 40,
      cars: 2,
      barrels: 3,
    },
    {
      id: 'poi_sovereign_sanctum',
      name: 'Sovereign Spire Citadel',
      shortName: 'SOVEREIGN CITADEL',
      kind: 'military',
      x: cx + 1090,
      y: cy + 1160,
      w: 520, // Grand endgame boss stronghold!
      h: 345,
      floorKind: 'floor_bunker',
      roofColor: '#451a2e',
      roofTrim: '#f43f5e',
      doorSides: ['north', 'west'],
      layout: 'hallway',
      courtyard: true,
      containers: ['military_locker', 'military_locker', 'med_cabinet'],
      hasTerminal: true,
      loreIndex: 9,
      rewardBanknotes: 65,
      cars: 1,
      barrels: 4,
    },
  ];
    if (zoneId === 'endless') {
      poiBlueprints.push(
        {
          id: 'poi_end_silo',
          name: 'Outer Missile Silo 14',
          shortName: 'OUTER SILO 14',
          kind: 'military',
          x: cx - 2350,
          y: cy - 2250,
          w: 420,
          h: 290,
          floorKind: 'floor_bunker',
          roofColor: '#2c3e4f',
          roofTrim: '#38bdf8',
          doorSides: ['south', 'east'],
          layout: 'three_room',
          courtyard: true,
          containers: ['military_locker', 'military_locker', 'med_cabinet'],
          hasTerminal: true,
          loreIndex: 1,
          rewardBanknotes: 80,
          cars: 2,
          barrels: 3,
        },
        {
          id: 'poi_end_radar',
          name: 'Abandoned Polar Radar Array',
          shortName: 'RADAR ARRAY',
          kind: 'industrial',
          x: cx + 1900,
          y: cy - 2280,
          w: 380,
          h: 270,
          floorKind: 'floor_bunker',
          roofColor: '#313d4a',
          roofTrim: '#22d3ee',
          doorSides: ['south', 'west'],
          layout: 'split_v',
          courtyard: true,
          containers: ['military_locker', 'crate', 'med_cabinet'],
          hasTerminal: true,
          loreIndex: 7,
          rewardBanknotes: 80,
          cars: 1,
          barrels: 3,
        },
        {
          id: 'poi_end_convoy',
          name: 'Frosted Convoy Yard',
          shortName: 'CONVOY YARD',
          kind: 'civilian',
          x: cx - 2360,
          y: cy + 1950,
          w: 460,
          h: 280,
          floorKind: 'floor_concrete',
          roofColor: '#3d454d',
          roofTrim: '#94a3b8',
          doorSides: ['north', 'east'],
          layout: 'hallway',
          courtyard: false,
          containers: ['crate', 'crate', 'military_locker'],
          hasTerminal: true,
          loreIndex: 0,
          rewardBanknotes: 75,
          cars: 3,
          barrels: 3,
        },
        {
          id: 'poi_end_vault09',
          name: 'Sunken Vault Gate 09',
          shortName: 'VAULT GATE 09',
          kind: 'military',
          x: cx + 1880,
          y: cy + 1920,
          w: 480,
          h: 310,
          floorKind: 'floor_bunker',
          roofColor: '#342c4a',
          roofTrim: '#a855f7',
          doorSides: ['north', 'west'],
          layout: 'hallway',
          courtyard: true,
          containers: ['military_locker', 'military_locker', 'med_cabinet'],
          hasTerminal: true,
          loreIndex: 9,
          rewardBanknotes: 95,
          cars: 2,
          barrels: 4,
        },
        {
          id: 'poi_end_south_refinery',
          name: 'Ash-Dune South Refinery',
          shortName: 'SOUTH REFINERY',
          kind: 'industrial',
          x: cx - 200,
          y: cy + 2100,
          w: 400,
          h: 260,
          floorKind: 'floor_concrete',
          roofColor: '#3a4242',
          roofTrim: '#4ade80',
          doorSides: ['north', 'east', 'west'],
          layout: 'split_v',
          courtyard: true,
          containers: ['crate', 'military_locker', 'med_cabinet'],
          hasTerminal: true,
          loreIndex: 8,
          rewardBanknotes: 85,
          cars: 2,
          barrels: 4,
        }
      );
    }
  }

  const carColors = ['#7c3f2c', '#475569', '#3f6212', '#78350f', '#52525b'];

  for (const bp of poiBlueprints) {
    const bx = Math.max(160, Math.min(worldW - bp.w - 160, bp.x));
    const by = Math.max(160, Math.min(worldH - bp.h - 160, bp.y));

    buildComplexCompound({
      ...bp,
      x: bx,
      y: by,
      obstacles,
      buildings,
      doors,
      interactables,
      props,
    });

    pois.push({
      id: bp.id,
      name: bp.name,
      shortName: bp.shortName,
      kind: bp.kind,
      x: bx + bp.w / 2,
      y: by + bp.h / 2,
      radius: Math.max(bp.w, bp.h) * 0.78,
      discovered: false,
      rewardBanknotes: bp.rewardBanknotes,
    });

    const primarySide = bp.doorSides[0] || 'south';
    const fireX =
      primarySide === 'east' ? bx + bp.w + 34 : primarySide === 'west' ? bx - 54 : bx + bp.w / 2 + 64;
    const fireY =
      primarySide === 'south' ? by + bp.h + 34 : primarySide === 'north' ? by - 54 : by + bp.h / 2 + 54;
    props.push({ kind: 'campfire', x: fireX, y: fireY, w: 20, h: 20, solid: false });

    const extOffset = bp.courtyard ? 98 : 38;
    for (let c = 0; c < bp.cars; c++) {
      const carX = bx + bp.w + extOffset + c * 88;
      const carY = by + 20 + c * 74;
      if (carX + 74 < worldW - 100 && !overlapsBuildings(carX, carY, 72, 30, 20)) {
        const col = carColors[(c + bp.loreIndex) % carColors.length];
        props.push({ kind: 'car_h', x: carX, y: carY, w: 72, h: 30, color: col, solid: true });
        obstacles.push({ x: carX, y: carY, w: 72, h: 30, kind: 'prop_solid' });
      }
    }

    for (let b = 0; b < bp.barrels; b++) {
      const barX = bx - extOffset - 16 + b * 36;
      const barY = by - extOffset - 10;
      if (barX > 90 && barY > 90 && !overlapsBuildings(barX, barY, 30, 30, 10)) {
        props.push({
          kind: 'barrel',
          x: barX,
          y: barY,
          w: 30,
          h: 30,
          color: b % 2 === 0 ? '#991b1b' : '#3f6212',
          solid: true,
        });
        obstacles.push({ x: barX, y: barY, w: 30, h: 30, kind: 'prop_solid' });
      }
    }
  }

  // =========================================================================
  // 2b. PHASE 2: IN-MAP WASTELAND MERCHANT STALL(S)
  // =========================================================================
  const merchantSpots =
    zoneId === 'endless'
      ? [
          { x: cx + 310, y: cy - 310, name: 'Wasteland Peddler (Inner Ring)' },
          { x: cx - 1480, y: cy + 620, name: 'Frontier Nomadic Trader' },
        ]
      : [{ x: cx + 290, y: cy - 290, name: 'Wasteland Skill Peddler' }];

  merchantSpots.forEach((ms, idx) => {
    let mx = Math.max(200, Math.min(worldW - 200, ms.x));
    let my = Math.max(200, Math.min(worldH - 200, ms.y));
    if (overlapsBuildings(mx - 24, my - 24, 88, 88, 16)) {
      mx = cx - 290;
      my = cy - 290;
    }
    interactables.push({
      uid: `merchant_${idx + 1}`,
      kind: 'merchant',
      name: ms.name,
      x: mx,
      y: my,
      w: 42,
      h: 36,
      opened: false,
      reusable: true,
    });
    props.push({ kind: 'campfire', x: mx + 48, y: my + 8, w: 20, h: 20, solid: false });
  });

  // =========================================================================
  // 3. HIGHWAY CONVOY WRECKS, RUINED COVER ALCOVES, DEAD TREES & FIELD STASHES
  // =========================================================================
  const convoyPoints = [
    [cx, cy - 520],
    [cx, cy + 540],
    [cx - 560, cy],
    [cx + 580, cy],
    [cx - 1220, cy],
    [cx + 1020, cy + 900],
    [cx - 980, cy - 980],
  ];
  for (let i = 0; i < convoyPoints.length; i++) {
    const [vx, vy] = convoyPoints[i];
    if (overlapsBuildings(vx - 60, vy - 40, 140, 90, 24)) continue;
    props.push({ kind: 'car_h', x: vx - 42, y: vy - 15, w: 72, h: 30, color: carColors[i % carColors.length], solid: true });
    obstacles.push({ x: vx - 42, y: vy - 15, w: 72, h: 30, kind: 'prop_solid' });
    props.push({ kind: 'sandbag', x: vx + 44, y: vy - 10, w: 45, h: 18, solid: true });
    obstacles.push({ x: vx + 44, y: vy - 10, w: 45, h: 18, kind: 'prop_solid' });
    interactables.push({
      uid: `cont_convoy_${i}`,
      kind: i % 2 === 0 ? 'crate' : 'military_locker',
      x: vx + 44,
      y: vy + 18,
      w: 36,
      h: 30,
      opened: false,
    });
  }

  for (let i = 0; i < 120; i++) {
    const tx = 110 + Math.floor(Math.random() * (worldW - 220));
    const ty = 110 + Math.floor(Math.random() * (worldH - 220));
    if (Math.hypot(tx - cx, ty - cy) < 250) continue;
    if (isOnRoadTile(Math.floor(tx / tileSize), Math.floor(ty / tileSize))) continue;
    if (overlapsBuildings(tx, ty, 48, 36, 95)) continue;
    props.push({ kind: 'dead_tree', x: tx, y: ty, w: 48, h: 36, solid: true });
    obstacles.push({ x: tx + 14, y: ty + 16, w: 20, h: 18, kind: 'prop_solid' });
  }

  const wildCount = zoneId === 'endless' ? 42 : zoneId === 'foundry' ? 30 : zoneId === 'challenge' ? 16 : 24;
  for (let i = 0; i < wildCount; i++) {
    const sx = 180 + Math.floor(Math.random() * (worldW - 360));
    const sy = 180 + Math.floor(Math.random() * (worldH - 360));
    if (Math.hypot(sx - cx, sy - cy) < 320) continue;
    if (overlapsBuildings(sx, sy, 80, 60, 105)) continue;
    addWall(obstacles, sx - 24, sy - 22, 74, 16, 'ruin_wall');
    interactables.push({
      uid: `cont_wild_${i}`,
      kind: i % 5 === 0 ? 'military_locker' : i % 4 === 0 ? 'med_cabinet' : 'crate',
      x: sx,
      y: sy + 4,
      w: 36,
      h: 30,
      opened: false,
    });
  }

  for (let i = 0; i < 34; i++) {
    const dx = 180 + Math.floor(Math.random() * (worldW - 360));
    const dy = 180 + Math.floor(Math.random() * (worldH - 360));
    if (Math.hypot(dx - cx, dy - cy) < 250 || overlapsBuildings(dx, dy, 60, 60, 60)) continue;
    decals.push({
      kind: i % 3 === 0 ? 'toxic_puddle' : 'crater',
      x: dx,
      y: dy,
      r: 22 + Math.floor(Math.random() * 20),
    });
  }

  return {
    zoneId,
    biome,
    tileSize,
    cols,
    rows,
    roads,
    obstacles,
    buildings,
    doors,
    interactables,
    props,
    pois,
    decals,
    fogVisited: new Set(),
  };
}
