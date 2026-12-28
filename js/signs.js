// Draws every road sign into one picture (an atlas), in the Colombian or the US version.
export const REGIONS = {
  co: { unit: 'km/h', k: 3.6, max: 220, major: 20, lim: { spdLot: 10, spdRes: 30, spdCity: 50, spdAve: 60, spdHwy: 80, spdRamp: 40 } },
  us: { unit: 'mph', k: 2.23694, max: 140, major: 20, lim: { spdLot: 10, spdRes: 25, spdCity: 30, spdAve: 40, spdHwy: 55, spdRamp: 25 } },
};
const SMALL = ['stop', 'yield', 'spdLot', 'spdRes', 'spdCity', 'spdAve', 'spdHwy', 'spdRamp', 'bump', 'ped', 'signal', 'grade', 'merge', 'curve', 'noEntry', 'oneWay', 'noPark', 'parking', 'uturn', 'street0', 'street1', 'street2', 'street3', 'back'];
const BIG = ['gExit1', 'gExit2', 'gEnter', 'gUturn'];
const N = 2048;
export function uvOf(type) {
  let i = SMALL.indexOf(type);
  if (i >= 0) { const x = (i % 8) * 256, y = (i >> 3) * 256; return [(x + 2) / N, 1 - (y + 254) / N, (x + 254) / N, 1 - (y + 2) / N]; }
  i = BIG.indexOf(type); if (i < 0) return null;
  const x = (i % 4) * 512, y = 1024 + (i >> 2) * 256; return [(x + 2) / N, 1 - (y + 254) / N, (x + 510) / N, 1 - (y + 2) / N];
}
const F = '"Overpass", "Arial Narrow", Arial, sans-serif', RED = '#b8141c', YEL = '#f6b80c', GRN = '#0b6b43', BLK = '#111', WHT = '#f7f7f4', BLU = '#0d4f9e';
export function drawSigns(cv, region) {
  cv.width = cv.height = N; const c = cv.getContext('2d'), co = region === 'co', lim = REGIONS[region].lim;
  const T = (s, y, size, col = BLK, w = 900, x = 128, maxW = 216) => { c.fillStyle = col; c.font = `${w} ${size}px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, x, y, maxW); };
  const poly = (n, r, rot, col, cx = 128, cy = 128) => { c.beginPath(); for (let i = 0; i < n; i++) { const a = rot + i * 2 * Math.PI / n; c.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); } c.closePath(); c.fillStyle = col; c.fill(); };
  const disc = (r, col) => { c.beginPath(); c.arc(128, 128, r, 0, 7); c.fillStyle = col; c.fill(); };
  const rr = (x, y, w, h, r, col) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = col; c.fill(); };
  const line = (pts, w, col = BLK) => { c.beginPath(); pts.forEach((p) => c.lineTo(...p)); c.lineWidth = w; c.strokeStyle = col; c.lineJoin = 'round'; c.lineCap = 'butt'; c.stroke(); };
  const head = (x, y, a, s, col = BLK) => { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.9, s * 0.6); c.lineTo(-s * 0.9, s * 0.6); c.fillStyle = col; c.fill(); c.restore(); };
  const ring = () => { disc(124, RED); disc(98, WHT); };                       // Colombian regulatory sign
  const dia = (col = YEL) => { poly(4, 126, 0, BLK); poly(4, 121, 0, col); poly(4, 112, 0, BLK); poly(4, 106, 0, col); };
  const plate = () => { rr(38, 4, 180, 248, 14, BLK); rr(42, 8, 172, 240, 11, WHT); rr(48, 14, 160, 228, 8, BLK); rr(53, 19, 150, 218, 6, WHT); };
  const person = (x) => { c.fillStyle = BLK; c.beginPath(); c.arc(x, 74, 11, 0, 7); c.fill(); line([[x, 88], [x - 2, 128]], 17); line([[x - 1, 124], [x + 20, 164]], 11); line([[x - 1, 124], [x - 20, 166]], 11); line([[x, 94], [x + 23, 120]], 8); line([[x, 94], [x - 21, 122]], 8); };
  const bar = () => { c.save(); c.translate(128, 128); c.rotate(-Math.PI / 4); c.fillStyle = RED; c.fillRect(-108, -10, 216, 20); c.restore(); };
  const speed = (n) => { if (co) { ring(); T(n, 122, 104, BLK); T('km/h', 184, 26, BLK, 700); } else { plate(); T('SPEED', 48, 40, BLK, 800, 128, 136); T('LIMIT', 86, 40, BLK, 800, 128, 136); T(n, 170, 116, BLK, 900, 128, 140); } };
  const uarrow = (col) => { c.beginPath(); c.moveTo(160, 190); c.lineTo(160, 104); c.arc(128, 104, 32, 0, Math.PI, true); c.lineTo(96, 150); c.lineWidth = 20; c.strokeStyle = col; c.stroke(); head(96, 160, Math.PI, 28, col); };
  const D = {
    stop() { poly(8, 126, Math.PI / 8, WHT); poly(8, 119, Math.PI / 8, RED); T(co ? 'PARE' : 'STOP', 134, 84, WHT, 800, 128, 196); },
    yield() { poly(3, 136, Math.PI / 2, RED, 128, 86); poly(3, 84, Math.PI / 2, WHT, 128, 86); if (!co) T('YIELD', 74, 32, RED, 900, 128, 92); else { T('CEDA', 60, 25, BLK, 900, 128, 80); T('EL PASO', 86, 20, BLK, 900, 128, 66); } },
    bump() { dia(); if (co) { line([[52, 152], [84, 152], [104, 122], [128, 112], [152, 122], [172, 152], [204, 152]], 13); } else { T('SPEED', 112, 40, BLK, 800, 128, 130); T('HUMP', 152, 40, BLK, 800, 128, 116); } },
    ped() { dia(co ? YEL : '#d6ea1c'); person(128); if (co) for (const x of [80, 104, 142, 166]) line([[x, 172], [x + 10, 172]], 9); },
    signal() { dia(); rr(102, 58, 52, 140, 12, BLK); ['#d8202a', '#f2a60d', '#1c9a4b'].forEach((k, i) => { c.beginPath(); c.arc(128, 84 + i * 44, 16, 0, 7); c.fillStyle = k; c.fill(); }); },
    grade() { dia(); c.beginPath(); c.moveTo(66, 110); c.lineTo(188, 168); c.lineTo(66, 168); c.fillStyle = BLK; c.fill(); T('10%', 92, 34, BLK, 900, 144, 80); },
    merge() { dia(); line([[116, 200], [116, 84]], 17); head(116, 74, 0, 26); line([[168, 190], [160, 150], [122, 118]], 15); },
    curve() { dia(); c.beginPath(); c.moveTo(108, 196); c.bezierCurveTo(106, 140, 116, 108, 150, 92); c.lineWidth = 18; c.strokeStyle = BLK; c.stroke(); head(158, 87, 1.05, 27); },
    noEntry() { if (!co) { rr(6, 6, 244, 244, 8, WHT); disc(112, RED); c.fillStyle = WHT; c.fillRect(38, 112, 180, 32); T('DO NOT', 82, 34, WHT, 800); T('ENTER', 178, 34, WHT, 800); } else { disc(124, WHT); disc(119, RED); c.fillStyle = WHT; c.fillRect(38, 108, 180, 40); } },
    oneWay() { rr(2, 82, 252, 92, 8, BLK); c.fillStyle = WHT; c.beginPath(); c.moveTo(14, 104); c.lineTo(190, 104); c.lineTo(190, 90); c.lineTo(246, 128); c.lineTo(190, 166); c.lineTo(190, 152); c.lineTo(14, 152); c.fill(); T(co ? 'UNA VÍA' : 'ONE WAY', 130, 38, BLK, 900, 104, 160); },
    noPark() { if (co) { ring(); T('E', 134, 128); bar(); } else { plate(); T('P', 100, 116); c.save(); c.translate(128, 94); c.lineWidth = 12; c.strokeStyle = RED; c.beginPath(); c.arc(0, 0, 58, 0, 7); c.moveTo(-41, -41); c.lineTo(41, 41); c.stroke(); c.restore(); T('NO PARKING', 200, 26, RED, 800, 128, 136); } },
    parking() { rr(28, 4, 200, 248, 14, WHT); rr(34, 10, 188, 236, 10, co ? BLU : GRN); T('P', 104, 160, WHT); T(co ? 'CLIENTES' : 'CUSTOMERS', 208, 34, WHT, 700, 128, 164); },
    uturn() { rr(20, 20, 216, 216, 14, BLK); rr(26, 26, 204, 204, 10, WHT); uarrow(BLK); },
    back() { rr(10, 10, 236, 236, 20, '#8d9296'); },
  };
  for (const k in lim) D[k] = () => speed(lim[k]);
  const names = co ? ['Carrera 15', 'Carrera 11', 'Carrera 9', 'Carrera 7'] : ['Oak St', 'Main St', 'Market St', 'Park Ave'];
  names.forEach((n, i) => { D['street' + i] = () => { rr(2, 88, 252, 80, 8, WHT); rr(6, 92, 244, 72, 6, GRN); T(n, 131, 50, WHT, 700, 128, 226); }; });
  SMALL.forEach((k, i) => { c.save(); c.translate((i % 8) * 256, (i >> 3) * 256); c.beginPath(); c.rect(0, 0, 256, 256); c.clip(); D[k](); c.restore(); });
  const panel = (fn) => { rr(2, 2, 508, 252, 22, WHT); rr(9, 9, 494, 238, 17, GRN); fn(); };
  const B = (s, x, y, size, al = 'left', w = 460) => { c.fillStyle = WHT; c.font = `800 ${size}px ${F}`; c.textAlign = al; c.textBaseline = 'middle'; c.fillText(s, x, y, w); };
  const G = {
    gExit1() { panel(() => { B(co ? 'SALIDA 7' : 'EXIT 7', 480, 44, 42, 'right'); B(co ? 'Centro' : 'Downtown', 34, 122, 76); B(co ? '300 m' : '1000 FEET', 34, 200, 56); }); },
    gExit2() { panel(() => { B(co ? 'SALIDA 7' : 'EXIT 7', 34, 44, 42); B(co ? 'Centro' : 'Downtown', 34, 128, 76, 'left', 340); line([[400, 214], [446, 130]], 24, WHT); head(456, 112, 0.5, 40, WHT); }); },
    gEnter() { panel(() => { B(co ? 'Autopista' : 'Highway 7', 34, 78, 74, 'left', 350); B(co ? 'Sur' : 'South', 34, 172, 74); line([[444, 210], [444, 112]], 24, WHT); head(444, 88, 0, 42, WHT); }); },
    gUturn() { panel(() => { B(co ? 'RETORNO' : 'U-TURN', 34, 82, 70, 'left', 330); B(co ? '200 m' : '600 FEET', 34, 176, 60); c.save(); c.translate(296, 0); uarrow(WHT); c.restore(); }); },
  };
  BIG.forEach((k, i) => { c.save(); c.translate((i % 4) * 512, 1024 + (i >> 2) * 256); G[k](); c.restore(); });
}
