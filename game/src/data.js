// WAKEBREAKER GP — content tables. Everything the title counts lives here as data:
// 4 cups x 3 tracks, 8 racers, 6 items, 3 laps. Tracks are closed Catmull-Rom
// splines through hand-placed control points; themes recolour ground, road and
// scenery so each cup reads differently in a screenshot.

export const LAPS = 3;
export const CUP_POINTS = [15, 12, 10, 8, 6, 4, 2, 1];

export const RACERS = [
  { name: 'YOU',   driver: 'Pip',    body: '#ffd23f', trim: '#1d3557', skill: 1.0 },
  { name: 'MARA',  driver: 'Mara',   body: '#ef476f', trim: '#ffffff', skill: 0.992 },
  { name: 'JUNIPER', driver: 'Juniper', body: '#06d6a0', trim: '#073b2e', skill: 0.972 },
  { name: 'COBALT', driver: 'Cobalt', body: '#118ab2', trim: '#e0fbfc', skill: 0.986 },
  { name: 'SABLE', driver: 'Sable',  body: '#5a189a', trim: '#e0aaff', skill: 0.958 },
  { name: 'POPPY', driver: 'Poppy',  body: '#ff7b54', trim: '#5c1a00', skill: 0.944 },
  { name: 'FROST', driver: 'Frost',  body: '#90e0ef', trim: '#ffffff', skill: 0.98 },
  { name: 'BRAMBLE', driver: 'Bramble', body: '#7fb069', trim: '#1b2a12', skill: 0.93 },
];

export const ITEMS = [
  { id: 'cell',   name: 'Surge Cell',    icon: '⚡', blurb: 'Instant boost' },
  { id: 'bubble', name: 'Bubble Shield', icon: '◍', blurb: 'Blocks one hit' },
  { id: 'ink',    name: 'Ink Slick',     icon: '●', blurb: 'Drop a slick' },
  { id: 'gull',   name: 'Gull Mine',     icon: '✦', blurb: 'Drop a mine' },
  { id: 'kite',   name: 'Tailwind Kite', icon: '◆', blurb: 'Long boost' },
  { id: 'anchor', name: 'Anchor Drop',   icon: '⚓', blurb: 'Slows the kart ahead' },
];

// Theme: ground base + speckle, road, kerb pair, scenery kind, water accent.
const THEMES = {
  marsh:  { ground: '#79a86b', speckle: '#67955a', road: '#8a7f72', roadEdge: '#f4f1de', kerbA: '#e07a5f', kerbB: '#f4f1de', deco: 'reed',  accent: '#3d8bfd' },
  harbor: { ground: '#c9b18c', speckle: '#b89d76', road: '#6c757d', roadEdge: '#ffe8d6', kerbA: '#118ab2', kerbB: '#ffffff', deco: 'crate', accent: '#118ab2' },
  dune:   { ground: '#e9c46a', speckle: '#dda94f', road: '#b08968', roadEdge: '#fff3d6', kerbA: '#bc4749', kerbB: '#fff3d6', deco: 'cactus', accent: '#f4a261' },
  ember:  { ground: '#5c4a42', speckle: '#4c3c35', road: '#3d405b', roadEdge: '#ffd6a5', kerbA: '#f28482', kerbB: '#ffd6a5', deco: 'rock',  accent: '#ff9770' },
  frost:  { ground: '#e8f4f8', speckle: '#d3e9f2', road: '#7d8597', roadEdge: '#ffffff', kerbA: '#4361ee', kerbB: '#ffffff', deco: 'pine',  accent: '#90e0ef' },
  pine:   { ground: '#588157', speckle: '#49704a', road: '#7f5539', roadEdge: '#fefae0', kerbA: '#dda15e', kerbB: '#fefae0', deco: 'pine',  accent: '#a7c957' },
  lantern:{ ground: '#2b2d5c', speckle: '#23244c', road: '#4a4e7a', roadEdge: '#ffe5ec', kerbA: '#ff8fab', kerbB: '#ffe5ec', deco: 'lantern', accent: '#ffd166' },
  plum:   { ground: '#6d597a', speckle: '#5d4c69', road: '#355070', roadEdge: '#eaac8b', kerbA: '#e56b6f', kerbB: '#eaac8b', deco: 'lantern', accent: '#b56576' },
};

// Control points are [x, y] in world units; the spline closes back to the first.
function track(name, theme, width, points) {
  return { name, theme: THEMES[theme], themeId: theme, width, points };
}

export const CUPS = [
  {
    id: 'saltmarsh', name: 'Saltmarsh Cup', tag: 'Reeds, causeways and harbour mud',
    tracks: [
      track('Reedbed Loop', 'marsh', 150, [
        [0, -420], [330, -400], [520, -180], [430, 60], [560, 300], [300, 470],
        [-40, 420], [-330, 480], [-540, 260], [-430, -20], [-560, -260], [-300, -450],
      ]),
      track('Causeway S', 'harbor', 142, [
        [-560, -280], [-200, -440], [220, -360], [560, -420], [620, -60], [420, 70],
        [560, 340], [200, 470], [-220, 380], [-560, 450], [-630, 80], [-420, -50],
      ]),
      track('Low Tide Ring', 'harbor', 158, [
        [0, -480], [420, -360], [600, -40], [470, 320], [120, 480], [-260, 430],
        [-580, 220], [-620, -160], [-380, -430],
      ]),
    ],
  },
  {
    id: 'ember', name: 'Ember Dunes Cup', tag: 'Hot sand, hotter corners',
    tracks: [
      track('Dune Serpent', 'dune', 146, [
        [-560, -240], [-220, -450], [180, -340], [560, -410], [640, -30], [500, 130],
        [600, 380], [140, 480], [-260, 370], [-600, 420], [-660, 30], [-500, -60],
      ]),
      track('Cinder Bowl', 'ember', 152, [
        [0, -460], [380, -420], [600, -140], [520, 240], [240, 470], [-180, 460],
        [-540, 260], [-620, -120], [-360, -420],
      ]),
      track('Mirage Mile', 'dune', 138, [
        [-620, -160], [-320, -410], [40, -320], [380, -450], [660, -230], [580, 60],
        [660, 340], [280, 480], [-60, 380], [-420, 470], [-660, 190], [-560, -40],
      ]),
    ],
  },
  {
    id: 'frostpine', name: 'Frostpine Cup', tag: 'Ice-slick straights, pine shadows',
    tracks: [
      track('Pinewood GP', 'pine', 148, [
        [-480, -380], [-80, -300], [300, -460], [580, -220], [420, 40], [600, 320],
        [260, 470], [-120, 360], [-480, 460], [-620, 140], [-460, -120],
      ]),
      track('Frozen Hairpin', 'frost', 140, [
        [-560, -340], [-140, -460], [260, -350], [560, -460], [630, -120], [380, 30],
        [240, 240], [480, 430], [40, 500], [-380, 400], [-630, 120], [-450, -90],
      ]),
      track('Aurora Straight', 'frost', 156, [
        [0, -500], [460, -380], [640, 0], [460, 380], [0, 500], [-460, 380],
        [-640, 0], [-460, -380],
      ]),
    ],
  },
  {
    id: 'lantern', name: 'Lantern Night Cup', tag: 'Festival streets after dark',
    tracks: [
      track('Lantern Row', 'lantern', 144, [
        [-560, -290], [-190, -440], [220, -340], [560, -440], [630, -60], [440, 80],
        [580, 360], [180, 480], [-220, 370], [-580, 440], [-650, 60], [-440, -50],
      ]),
      track('Plum Blossom Circuit', 'plum', 150, [
        [0, -470], [360, -430], [610, -160], [540, 220], [260, 470], [-160, 470],
        [-550, 270], [-620, -110], [-370, -430],
      ]),
      track('Grand Wake Final', 'lantern', 160, [
        [-620, -210], [-280, -460], [140, -360], [520, -480], [660, -140], [520, 80],
        [660, 360], [300, 500], [-60, 390], [-440, 500], [-660, 230], [-540, -20],
      ]),
    ],
  },
];

export const ALL_TRACKS = CUPS.flatMap((cup, ci) =>
  cup.tracks.map((t, ti) => ({ ...t, cup: cup.name, cupIndex: ci, trackIndex: ti })));
