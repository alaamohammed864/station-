/* VARNHOLT — ISA-5.1 symbol library
 * Equipment symbols, valve symbols, instrument bubbles, line types and the legend sheet.
 * All symbols are drawn in a local box (0..w, 0..h). Sizes are multiples of 10 so that pipe
 * ports land on the 10 px routing grid (see router.js).
 * CSS hooks: .sh = body (state-coloured), .dim = detail lines, .lv = level fill, .fm = flame.
 */
const ISA = (() => {
  const f = n => +n.toFixed(1);
  const R = (x, y, W, H, r = 0, c = 'sh') => `<rect class="${c}" x="${x}" y="${y}" width="${W}" height="${H}" rx="${r}"/>`;
  const P = (d, c = 'dim') => `<path class="${c}" d="${d}"/>`;
  const C = (cx, cy, r, c = 'sh') => `<circle class="${c}" cx="${cx}" cy="${cy}" r="${r}"/>`;

  /* Default sizes [w,h] per type (multiples of 10). Individual tags may override in layout.js (SZO). */
  const SZ = {
    tank: [80, 80], sph: [60, 60], drum: [120, 40], col: [50, 200], rx: [60, 100], furn: [80, 100],
    hx: [90, 40], ac: [90, 40], pump: [40, 40], comp: [50, 40], valve: [30, 20], cv: [30, 60], psv: [40, 40],
    tower: [80, 80], boiler: [90, 60], pkg: [90, 60], flare: [40, 120], hdr: [20, 200]
  };

  /* ---- equipment ---- each: draw(w,h) -> svg, body(w,h) -> path d used to clip the level fill, lv(w,h) -> level box */
  const T = {};
  T.tank = {
    body: (w, h) => `M0 16H${w}V${h - 3}Q${w} ${h} ${w - 3} ${h}H3Q0 ${h} 0 ${h - 3}Z`,
    draw: (w, h) => R(0, 16, w, h - 16, 3) + P(`M0 16L${w / 2} 2L${w} 16Z`, 'sh') + P(`M${w / 2} 2V-4M${w / 2 - 4} -4H${w / 2 + 4}`) + P(`M${w - 14} 24V${h - 8}`),
    lv: (w, h) => ({ x: 3, w: w - 6, top: 20, bot: h - 3 })
  };
  T.sph = {
    body: (w, h) => `M${w / 2} 0A${w / 2 - 2} ${w / 2 - 2} 0 1 1 ${w / 2 - .01} 0Z`,
    draw: (w, h) => C(w / 2, 28, 27) + P(`M3 28H${w - 3}`) + P(`M14 50L8 ${h}M${w - 14} 50L${w - 8} ${h}M8 ${h}H${w - 8}`),
    lv: (w, h) => ({ x: 3, w: w - 6, top: 2, bot: 54 })
  };
  T.drum = {
    body: (w, h) => `M${h / 2} 0H${w - h / 2}A${h / 2} ${h / 2} 0 0 1 ${w - h / 2} ${h}H${h / 2}A${h / 2} ${h / 2} 0 0 1 ${h / 2} 0Z`,
    draw: (w, h) => P(`M${h / 2} 0H${w - h / 2}A${h / 2} ${h / 2} 0 0 1 ${w - h / 2} ${h}H${h / 2}A${h / 2} ${h / 2} 0 0 1 ${h / 2} 0Z`, 'sh') + P(`M${w * .72} 3V${h - 3}`),
    lv: (w, h) => ({ x: 3, w: w - 6, top: 3, bot: h - 3 })
  };
  T.col = {
    body: (w, h) => `M0 14Q0 0 14 0H${w - 14}Q${w} 0 ${w} 14V${h - 14}Q${w} ${h} ${w - 14} ${h}H14Q0 ${h} 0 ${h - 14}Z`,
    draw: (w, h) => {
      let s = P(`M0 14Q0 0 14 0H${w - 14}Q${w} 0 ${w} 14V${h - 14}Q${w} ${h} ${w - 14} ${h}H14Q0 ${h} 0 ${h - 14}Z`, 'sh');
      for (let y = 30, k = 0; y < h - 26; y += 16, k++) s += P(k % 2 ? `M${w * .3} ${y}H${w - 4}` : `M4 ${y}H${w * .7}`);
      return s;
    },
    lv: (w, h) => ({ x: 3, w: w - 6, top: h - 22, bot: h - 4 })
  };
  T.rx = {
    body: (w, h) => `M0 16Q0 0 16 0H${w - 16}Q${w} 0 ${w} 16V${h - 16}Q${w} ${h} ${w - 16} ${h}H16Q0 ${h} 0 ${h - 16}Z`,
    draw: (w, h) => P(`M0 16Q0 0 16 0H${w - 16}Q${w} 0 ${w} 16V${h - 16}Q${w} ${h} ${w - 16} ${h}H16Q0 ${h} 0 ${h - 16}Z`, 'sh') +
      R(5, 24, w - 10, 18, 0, 'dim') + R(5, 52, w - 10, 18, 0, 'dim') + P(`M5 24L${w - 5} 42M5 42L${w - 5} 24M5 52L${w - 5} 70M5 70L${w - 5} 52`),
    lv: null
  };
  T.furn = {
    body: null,
    draw: (w, h) => R(0, 0, w, h, 3) + P(`M12 18H${w - 12}V32H12V46H${w - 12}V60H12`) + P(`M${w / 2 - 6} 0V-8H${w / 2 + 6}V0`) +
      P(`M${w * .3} ${h - 4}c-6-10 4-12 0-22 8 6 8 12 5 22zM${w * .7} ${h - 4}c-6-10 4-12 0-22 8 6 8 12 5 22z`, 'fm'),
    lv: null
  };
  T.hx = {
    body: null,
    draw: (w, h) => R(0, 0, w, h, 6) + P(`M12 20L24 8L36 32L48 8L60 32L72 8L78 20`) + P(`M12 0V${h}M${w - 12} 0V${h}`),
    lv: null
  };
  T.ac = {
    body: null,
    draw: (w, h) => R(0, 0, w, h, 2) + C(w / 2, h / 2, 14, 'dim') + P(`M${w / 2 - 10} ${h / 2 - 10}L${w / 2 + 10} ${h / 2 + 10}M${w / 2 + 10} ${h / 2 - 10}L${w / 2 - 10} ${h / 2 + 10}`) + P(`M8 6V${h - 6}M${w - 8} 6V${h - 6}`),
    lv: null
  };
  T.pump = {
    body: null,
    draw: (w, h) => C(w / 2, h / 2, w / 2 - 1) + P(`M${w * .3} ${h * .22}L${w * .78} ${h / 2}L${w * .3} ${h * .78}Z`),
    lv: null
  };
  T.comp = {
    body: null,
    draw: (w, h) => C(w / 2, h / 2, h / 2 - 1) + P(`M${w / 2 - 12} ${h / 2 - 12}L${w / 2 + 12} ${h / 2 - 5}M${w / 2 - 12} ${h / 2 + 12}L${w / 2 + 12} ${h / 2 + 5}`),
    lv: null
  };
  T.tower = {
    body: null,
    draw: (w, h) => P(`M${w * .16} ${h}L0 ${h * .3}H${w}L${w * .84} ${h}Z`, 'sh') + C(w / 2, 14, 12, 'dim') + P(`M${w / 2 - 8} 14H${w / 2 + 8}M${w / 2} 6V22`) + P(`M${w * .22} ${h * .55}H${w * .78}M${w * .26} ${h * .7}H${w * .74}`),
    lv: null
  };
  T.boiler = {
    body: null,
    draw: (w, h) => R(0, 0, w, h, 8) + C(w * .3, 22, 12, 'dim') + P(`M${w * .3 + 12} 22H${w - 12}`) + P(`M${w * .25} ${h - 4}c-6-10 4-12 0-22 8 6 8 12 5 22zM${w * .62} ${h - 4}c-6-10 4-12 0-22 8 6 8 12 5 22z`, 'fm'),
    lv: null
  };
  T.pkg = {
    body: null,
    draw: (w, h) => R(0, 0, w, h, 6) + R(6, 6, w - 12, h - 12, 3, 'dim') + P(`M6 6L16 16M${w - 6} 6L${w - 16} 16M6 ${h - 6}L16 ${h - 16}M${w - 6} ${h - 6}L${w - 16} ${h - 16}`),
    lv: null
  };
  T.hdr = { body: null, draw: (w, h) => R(0, 0, w, h, 3), lv: null };
  T.flare = {
    body: null,
    draw: (w, h) => R(w / 2 - 3, 46, 6, h - 46, 2) + R(0, 57, w / 2 - 3, 6, 1) + R(w / 2 - 12, h - 6, 24, 6, 1) + R(w / 2 - 8, 40, 16, 6, 1) +
      P(`M${w / 2} 40C${w / 2 - 14} 28 ${w / 2 - 2} 16 ${w / 2 - 4} 2c14 8 22 22 4 38z`, 'fm'),
    lv: null
  };

  /* ---- valves (ISA-5.1 body symbols). Bow-tie body in a 30x20 box; actuators drawn above. ---- */
  const bow = (y0 = 0, h = 20) => `M0 ${y0}L15 ${y0 + h / 2}L0 ${y0 + h}ZM30 ${y0}L15 ${y0 + h / 2}L30 ${y0 + h}Z`;
  const V = {
    gate: () => P(bow(), 'sh'),
    globe: () => P(bow(), 'sh') + C(15, 10, 3.5, 'dim'),
    ball: () => P(bow(), 'sh') + C(15, 10, 4.5, 'sh'),
    butterfly: () => P(bow(), 'sh') + P('M15 0V20'),
    check: () => P('M0 0V20M30 0V20M0 10H30', 'sh') + P('M10 4L22 10L10 16Z', 'sh'),
    needle: () => P(bow(), 'sh') + P('M15 10V-2M10 -2H20'),
    threeway: () => P('M0 0L15 10L0 20ZM30 0L15 10L30 20ZM15 10L5 30H25Z', 'sh'),
    cv: () => P(bow(20, 20), 'sh') + P('M15 30V16') + P('M3 16A12 12 0 0 1 27 16Z', 'sh') + P('M15 4V16', 'dim'),
    cvPiston: () => P(bow(20, 20), 'sh') + P('M15 30V14') + R(6, 2, 18, 12, 0, 'sh'),
    psv: () => P('M5 2H25L15 18Z', 'sh') + P('M15 18L29 10V26Z', 'sh'),
  };
  T.valve = { body: null, draw: () => V.gate(), lv: null };
  T.cv = { body: null, draw: () => V.cv(), lv: null };
  T.psv = { body: null, draw: () => P('M10 6H30L20 22Z', 'sh') + P('M20 22L36 12V32Z', 'sh') + P('M20 6V0M14 10L26 10', 'dim'), lv: null };

  /* ---- instrument bubbles (ISA-5.1 §5): mount = field | dcs (main panel/DCS) | aux (aux panel) | hidden ---- */
  function bubble(cx, cy, fn, num, mount = 'field', cls = '') {
    const r = 11;
    let s = `<g class="ib ${cls}" transform="translate(${cx},${cy})"><circle r="${r}"/>`;
    if (mount === 'dcs') s += `<path d="M${-r} 0H${r}"/>`;
    else if (mount === 'aux') s += `<path d="M${-r} 0H${r}" stroke-dasharray="3 2"/>`;
    else if (mount === 'hidden') s = s.replace('<circle', '<circle stroke-dasharray="3 2"') + `<path d="M${-r} 0H${r}" stroke-dasharray="3 2"/>`;
    s += `<text class="ib1" y="${mount === 'field' ? -1 : -2.5}">${fn}</text><text class="ib2" y="${mount === 'field' ? 8 : 8.5}">${num}</text></g>`;
    return s;
  }

  /* ---- signal / line types ---- */
  const LINES = [
    ['Process line', 'خط عملية', 'M0 0H70', 'stroke-width:3.5'],
    ['Pneumatic signal', 'إشارة هوائية', 'M0 0H70', 'stroke-width:1.2;stroke-dasharray:8 4', '//'],
    ['Electric signal', 'إشارة كهربائية', 'M0 0H70', 'stroke-width:1.2;stroke-dasharray:6 3'],
    ['Capillary tube', 'أنبوب شعري', 'M0 0H70', 'stroke-width:1.2;stroke-dasharray:2 3'],
    ['Software / data link', 'ربط برمجي', 'M0 0H70', 'stroke-width:1.2;stroke-dasharray:10 3 2 3']
  ];

  /* Legend sheet (drawn as one SVG fragment, width ~ 1100) */
  function legend(lang) {
    const ar = lang === 'ar', L = (en, a) => ar ? a : en;
    let s = '', y = 30;
    const sec = (t) => { s += `<text class="lg-h" x="20" y="${y}">${t}</text><path class="lg-r" d="M20 ${y + 8}H1080"/>`; y += 40; };
    sec(L('EQUIPMENT', 'المعدات'));
    const eq = [['tank', 'Storage tank (cone roof)', 'خزان (سقف مخروطي)'], ['sph', 'Pressure sphere', 'كرة ضغط'], ['drum', 'Horizontal vessel / drum', 'وعاء أفقي'], ['col', 'Column (trays)', 'برج (صواني)'], ['rx', 'Fixed-bed reactor', 'مفاعل (طبقات)'],
      ['furn', 'Fired heater', 'فرن'], ['hx', 'Shell & tube exchanger', 'مبادل (غلاف وأنابيب)'], ['ac', 'Air cooler', 'مبرد هوائي'], ['pump', 'Centrifugal pump', 'مضخة طاردة'], ['comp', 'Compressor', 'ضاغط'],
      ['boiler', 'Steam boiler', 'غلاية بخار'], ['tower', 'Cooling tower', 'برج تبريد'], ['pkg', 'Package unit', 'وحدة مجمّعة'], ['flare', 'Flare stack', 'مدخنة شعلة']];
    const sx = { tank: .8, sph: .9, drum: .8, col: .5, rx: .8, furn: .8, hx: .9, ac: .9, pump: 1, comp: 1, boiler: .9, tower: .8, pkg: .9, flare: .55 };
    let x = 20, row = 0, rowH = 0;
    eq.forEach(([t, en, a], i) => {
      const [w, h] = SZ[t], k = sx[t] || 1, cw = 190;
      if (x + cw > 1090) { x = 20; y += rowH + 54; rowH = 0; }
      const hh = h * k; rowH = Math.max(rowH, hh);
      s += `<g class="e lg" transform="translate(${x + 10},${y}) scale(${k})">${T[t].draw(w, h)}</g><text class="lg-t" x="${x + 10}" y="${y + hh + 16}">${L(en, a)}</text>`;
      x += cw;
    });
    y += rowH + 70;
    sec(L('VALVES & RELIEF DEVICES', 'الصمامات وأجهزة التنفيس'));
    const vs = [['gate', 'Gate', 'بوابة'], ['globe', 'Globe', 'كروي'], ['ball', 'Ball', 'كرة'], ['butterfly', 'Butterfly', 'فراشة'], ['check', 'Check (NRV)', 'عدم رجوع'], ['needle', 'Needle', 'إبرة'], ['threeway', '3-way', 'ثلاثي'], ['cv', 'Control valve (diaphragm)', 'صمام تحكم'], ['cvPiston', 'Control valve (piston)', 'صمام تحكم مكبسي'], ['psv', 'Pressure safety valve', 'صمام أمان']];
    x = 20;
    vs.forEach(([t, en, a]) => {
      const cw = 150; if (x + cw > 1090) { x = 20; y += 90; }
      s += `<g class="e lg" transform="translate(${x + 20},${y})" style="--s:1">${V[t]()}</g><text class="lg-t" x="${x + 5}" y="${y + 58}">${L(en, a)}</text>`;
      x += cw + 12;
    });
    y += 120;
    sec(L('INSTRUMENT BUBBLES (ISA-5.1)', 'فقاعات الأجهزة'));
    const bs = [['TI', '1001', 'field', 'Field-mounted', 'محلي بالحقل'], ['PI', '1001', 'dcs', 'DCS / main panel', 'لوحة التحكم (DCS)'], ['LI', '1001', 'aux', 'Auxiliary panel', 'لوحة مساعدة'], ['FIC', '1001', 'dcs', 'Controller in DCS', 'مُتحكّم في DCS'], ['PSHH', '1001', 'hidden', 'Hidden / behind panel', 'خلف اللوحة']];
    x = 40;
    bs.forEach(([fn, n, m, en, a]) => {
      s += `<g class="lgb">${bubble(x + 20, y + 14, fn, n, m)}</g><text class="lg-t" x="${x - 18}" y="${y + 50}">${L(en, a)}</text>`;
      x += 190;
    });
    y += 80;
    s += `<text class="lg-t" x="20" y="${y}">${L('Letters: 1st = measured variable (T temperature, P pressure, L level, F flow) · succeeding = function (I indicate, C control, T transmit, A alarm, H high, L low, S switch).', 'الحرف الأول = المتغير المقاس (T حرارة، P ضغط، L مستوى، F تدفق) · التالي = الوظيفة (I مؤشر، C تحكم، T مرسِل، A إنذار، H عالٍ، L منخفض، S مفتاح).')}</text>`;
    y += 44;
    sec(L('LINE TYPES', 'أنواع الخطوط'));
    LINES.forEach(([en, a, d, st], i) => {
      const lx = 20 + (i % 3) * 360, ly = y + Math.floor(i / 3) * 34;
      s += `<g transform="translate(${lx},${ly})"><path d="${d}" class="lg-ln" style="${st}"/><text class="lg-t" x="86" y="4">${L(en, a)}</text></g>`;
    });
    y += 90;
    sec(L('PROCESS MEDIA COLOURS', 'ألوان الموائع'));
    const media = [['crude', 'Crude oil', 'نفط خام'], ['hc', 'Hydrocarbon liquid', 'سائل هيدروكربوني'], ['gas', 'Gas / vapour', 'غاز / بخار'], ['resid', 'Residue', 'متخلفات'], ['h2', 'Hydrogen', 'هيدروجين'], ['amine', 'Amine', 'أمين'], ['acid', 'Acid gas', 'غاز حامضي'], ['steam', 'Steam', 'بخار'], ['cw', 'Cooling water', 'ماء تبريد'], ['fuel', 'Fuel gas', 'غاز وقود'], ['flare', 'Flare', 'شعلة'], ['water', 'Water', 'ماء'], ['sulfur', 'Sulphur', 'كبريت'], ['air', 'Instrument air', 'هواء أجهزة'], ['n2', 'Nitrogen', 'نيتروجين']];
    media.forEach(([k, en, a], i) => {
      const lx = 20 + (i % 5) * 215, ly = y + Math.floor(i / 5) * 30;
      s += `<g transform="translate(${lx},${ly})"><path d="M0 0H44" class="lg-ln" style="stroke:var(--m-${k});stroke-width:4"/><text class="lg-t" x="54" y="4">${L(en, a)}</text></g>`;
    });
    y += 110;
    return { svg: s, h: y };
  }

  return { SZ, T, V, bubble, LINES, legend, R, P, C };
})();
