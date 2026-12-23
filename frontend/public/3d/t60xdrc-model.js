/* The Harmony T60XDRC baler, drawn once and used by two pages: its own model (t60xdrc-baler.html) and the sorting line
   (sorting-line.html). A change here shows in both. Needs power-unit-detail.js and baler-sections.js.
   Feet: x across the machine, y up, +z the front with the doors, -z the feed conveyor. Sizes are judged from photos, not measured.
   build(THREE, scene, opt): scene is where it goes. opt.bottles false leaves out the loose bottles on the belt and in the feed hopper. */
window.T60Model = { build: function (THREE, scene, opt) {
  'use strict';
  opt = opt || {};
  /* ---------- model (feet, estimated from site photos) ---------- */
  var parts = {};
  var order = [];
  var pickables = [];
  var panelMats = [];

  function M(color, o) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.6, metalness: 0.3 }, o || {}));
  }
  function addPart(id, name, desc, check, explode) {
    var g = new THREE.Group();
    scene.add(g);
    parts[id] = { id: id, name: name, desc: desc, check: check, group: g, explode: new THREE.Vector3(explode[0], explode[1], explode[2]), meshes: [] };
    order.push(id);
    return g;
  }
  function box(parent, w, h, d, mat, x, y, z) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function cyl(parent, r1, r2, h, mat, x, y, z, rx, rz) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 28), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (rz) m.rotation.z = rz;
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function outline(mesh) {
    mesh.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry),
      new THREE.LineBasicMaterial({ color: 0x8a6a00, transparent: true, opacity: 0.8 })
    ));
  }
  function panelMat(color, o) {
    var m = M(color, Object.assign({ transparent: true, opacity: 0.3, depthWrite: false }, o || {}));
    panelMats.push(m);
    return m;
  }

  /* labels seen in the photos, drawn on a small canvas. The small print is only lines */
  function label(parent, w, h, draw, x, y, z, face) {
    var c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w); draw(c.getContext('2d'), c.width, c.height);
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, metalness: 0 }));
    m.position.set(x, y, z); if (face === '+x') m.rotation.y = Math.PI / 2; if (face === '-x') m.rotation.y = -Math.PI / 2;
    parent.add(m); return m;
  }
  function print(c, x, y, w, n, st) { c.fillStyle = '#6d7479'; for (var i = 0; i < n; i++) c.fillRect(x, y + i * st, w * (i % 3 === 2 ? 0.7 : 1), Math.max(2, st * 0.25)); }
  function word(c, t, x, y, size, color) { c.fillStyle = color; c.font = '700 ' + size + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x, y); }
  function lbMaker(c, w, h) { c.fillStyle = '#15171a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#e3b21c'; c.lineWidth = 5; c.strokeRect(7, 7, w - 14, h - 14); word(c, 'Harmony', w / 2, h / 2, h * 0.45, '#e3b21c'); }
  function lbCaution(c, w, h) { c.fillStyle = '#f5f5f0'; c.fillRect(0, 0, w, h); c.fillStyle = '#f0c419'; c.fillRect(w * 0.4, 0, w * 0.6, h * 0.24); word(c, 'CAUTION', w * 0.7, h * 0.13, h * 0.17, '#15171a'); print(c, w * 0.44, h * 0.36, w * 0.5, 5, h * 0.12); c.strokeStyle = '#c62828'; c.lineWidth = 9; c.beginPath(); c.arc(w * 0.2, h / 2, h * 0.32, 0, 7); c.moveTo(w * 0.2 - h * 0.22, h * 0.28); c.lineTo(w * 0.2 + h * 0.22, h * 0.72); c.stroke(); }
  function lbLoad(c, w, h) { c.fillStyle = '#f2cf1d'; c.fillRect(0, 0, w, h); word(c, 'CAUTION', w * 0.23, h * 0.52, h * 0.44, '#15171a'); word(c, 'DO NOT OVER LOAD', w * 0.73, h * 0.3, h * 0.22, '#15171a'); word(c, 'THE CONVEYOR', w * 0.73, h * 0.7, h * 0.22, '#15171a'); }
  function lbMakerW(c, w, h) { c.fillStyle = '#f2f2ee'; c.fillRect(0, 0, w, h); word(c, 'Harmony', w / 2, h * 0.5, h * 0.5, '#15171a'); }
  function lbDanger(c, w, h) { c.fillStyle = '#f5f5f0'; c.fillRect(0, 0, w, h * 0.5); c.fillStyle = '#c62828'; c.fillRect(0, 0, w, h * 0.2); word(c, 'DANGER', w / 2, h * 0.11, h * 0.15, '#fff'); print(c, w * 0.1, h * 0.27, w * 0.8, 3, h * 0.07); c.fillStyle = '#d9822b'; c.fillRect(0, h * 0.54, w, h * 0.46); print(c, w * 0.1, h * 0.62, w * 0.8, 5, h * 0.07); }
  function lbHands(c, w, h) {                                    /* two languages with a hand between them (photo) */
    c.fillStyle = '#f5f5f0'; c.fillRect(0, 0, w, h); c.fillStyle = '#b3202c'; c.fillRect(w * 0.02, h * 0.4, w * 0.32, h * 0.56); c.fillRect(w * 0.66, h * 0.4, w * 0.32, h * 0.56);
    word(c, 'MUCHO', w * 0.18, h * 0.12, h * 0.17, '#b3202c'); word(c, 'CUIDADO', w * 0.18, h * 0.29, h * 0.17, '#b3202c'); word(c, 'WARNING', w * 0.82, h * 0.2, h * 0.17, '#b3202c'); word(c, 'STAND CLEAR', w * 0.82, h * 0.52, h * 0.11, '#fff'); word(c, 'APARTADO', w * 0.18, h * 0.52, h * 0.11, '#fff');
    print(c, w * 0.05, h * 0.64, w * 0.26, 3, h * 0.1); print(c, w * 0.69, h * 0.64, w * 0.26, 3, h * 0.1);
    c.save(); c.translate(w * 0.5, h * 0.5); c.rotate(0.5); c.fillStyle = '#15171a'; c.fillRect(-w * 0.13, -h * 0.17, w * 0.13, h * 0.3); for (var i = 0; i < 4; i++) { c.fillRect(0, -h * 0.17 + i * h * 0.08, w * 0.05, h * 0.055); c.fillRect(w * 0.065, -h * 0.17 + i * h * 0.08, w * 0.035, h * 0.055); } c.restore();
  }
  function lbPlate(c, w, h) { c.fillStyle = '#c9d3da'; c.fillRect(0, 0, w, h); word(c, 'T60XDRC', w / 2, h * 0.17, w * 0.17, '#22262a'); print(c, w * 0.1, h * 0.3, w * 0.8, 9, h * 0.07); }
  function lbWarn(c, w, h) { c.fillStyle = '#e9a23b'; c.fillRect(0, 0, w, h); word(c, 'WARNING', w / 2, h * 0.16, h * 0.2, '#b3261e'); print(c, w * 0.08, h * 0.34, w * 0.84, 6, h * 0.1); }
  function lbVolt(c, w, h) { c.fillStyle = '#f0c419'; c.fillRect(0, 0, w, h); c.strokeStyle = '#15171a'; c.lineWidth = 14; c.lineJoin = 'round'; c.beginPath(); c.moveTo(w / 2, h * 0.1); c.lineTo(w * 0.92, h * 0.88); c.lineTo(w * 0.08, h * 0.88); c.closePath(); c.stroke(); c.fillStyle = '#15171a'; c.beginPath(); c.moveTo(w * 0.55, h * 0.32); c.lineTo(w * 0.4, h * 0.6); c.lineTo(w * 0.5, h * 0.6); c.lineTo(w * 0.44, h * 0.82); c.lineTo(w * 0.62, h * 0.52); c.lineTo(w * 0.51, h * 0.52); c.closePath(); c.fill(); }

  var PAINT = 0xe0aa12, PAINT_DK = 0xc99508, BLACK = 0x23262a, SLOT = 0x1a1c1f, GREYTANK = 0x7e8c97, CHROME = 0xd3d7db;

  /* frame and base */
  var fr = addPart('frame', 'Frame and base',
    'The base, the front posts, the side ribs and the open top frame (box beams all round and two cross beams that carry the cylinder plate). Together they carry the press force and keep the ram lined up.',
    'Look for cracked welds, bent posts or ribs, and loose anchor bolts.', [0, -0.6, 0]);
  box(fr, 6.4, 0.35, 3.4, M(PAINT_DK), 0, 0.175, 0);
  /* the top is an open frame (photos: platen assembly): box beams all round and two cross beams that carry the cylinder plate, no lid */
  [-1, 1].forEach(function (sx) {
    box(fr, 0.5, 1.3, 3.2, M(PAINT), sx * 2.85, 7.95, 0);                      /* side beams */
    box(fr, 0.06, 0.2, 0.9, M(SLOT), sx * 3.11, 8.1, 0.3);                     /* slots cut in the side beams */
    box(fr, 0.06, 0.2, 0.9, M(SLOT), sx * 3.11, 7.75, -0.6);
    cyl(fr, 0.1, 0.1, 0.08, M(0xb9a77a), sx * 3.13, 8.35, -1.1, 0, Math.PI / 2);
    box(fr, 0.4, 0.15, 0.4, M(PAINT_DK), sx * 2.85, 8.67, 1.3);                   /* corner lug */
    box(fr, 0.4, 0.15, 0.4, M(PAINT_DK), sx * 2.85, 8.67, -1.3);
  });
  box(fr, 6.2, 0.95, 0.5, M(PAINT), 0, 8.125, 1.35);                            /* front beam: a gap below it shows the plate connection above the feed door */
  box(fr, 6.2, 1.3, 0.4, M(PAINT), 0, 7.95, -1.4);                              /* rear beam */
  [-1, 1].forEach(function (sz) { box(fr, 6.2, 0.6, 0.45, M(PAINT), 0, 8.3, sz * 0.85); });   /* cross beams under the cylinder plate */
  box(fr, 2.2, 0.3, 0.5, M(BLACK), 0, 7.47, 1.38);                              /* black cylinder plate seen in the gap above the feed door (photo) */
  [-0.52, 0, 0.52].forEach(function (x) {                                       /* three bolts in notches along the bottom of the front beam */
    box(fr, 0.34, 0.26, 0.05, M(SLOT), x, 7.8, 1.61);
    var bh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 6), M(0x9aa2a8, { metalness: 0.5, roughness: 0.5 }));
    bh.position.set(x, 7.78, 1.58); fr.add(bh);
  });
  box(fr, 0.3, 7.0, 0.3, M(PAINT), -3.1, 3.85, 1.55);
  box(fr, 0.3, 7.0, 0.3, M(PAINT), 3.1, 3.85, 1.55);
  /* both sides (photos): upright box ribs, a band tying them together, a lifting eye, and a skid rail with sloped ends under each side */
  function profile(pts, thick, x, hole) {
    var sh = new THREE.Shape(); pts.forEach(function (q, i) { if (i) sh.lineTo(q[0], q[1]); else sh.moveTo(q[0], q[1]); }); sh.closePath();
    if (hole) { var hp0 = new THREE.Path(); hp0.absarc(hole[0], hole[1], hole[2], 0, Math.PI * 2, true); sh.holes.push(hp0); }
    var m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false }), M(PAINT_DK));
    m.rotation.y = -Math.PI / 2; m.position.x = x + thick / 2; m.castShadow = m.receiveShadow = true; fr.add(m); return m;
  }
  [-1, 1].forEach(function (sd) {
    [[-1.05, 7.3], [-0.55, 8.6], [0.1, 8.6]].forEach(function (q) { box(fr, 0.36, q[1] - 0.35, 0.18, M(PAINT), sd * 3.25, (q[1] + 0.35) / 2, q[0]); });
    profile([[-2.5, 0], [2.45, 0], [2.05, 0.42], [-2.5, 0.42]], 0.12, sd * 3.42);
    var oct = []; for (var oi = 0; oi < 8; oi++) { var oa = (oi + 0.5) * Math.PI / 4; oct.push([-0.24 + Math.cos(oa) * 0.27, 6.05 + Math.sin(oa) * 0.27]); }
    profile(oct, 0.1, sd * 3.48, [-0.24, 6.05, 0.14]);
    box(fr, 0.34, 0.12, 0.12, M(PAINT_DK), sd * 3.26, 5.82, -0.24);
  });
  box(fr, 0.07, 0.62, 1.4, M(PAINT), 3.465, 3.62, -0.51);                       /* tie band, right side, with the model plate and a warning */
  box(fr, 0.07, 0.62, 0.8, M(PAINT), -3.465, 4.05, -0.82);                      /* the shorter one on the left side */
  label(fr, 0.32, 0.5, lbPlate, 3.504, 3.62, -0.05, '+x');
  label(fr, 0.42, 0.3, lbWarn, 3.504, 3.7, -0.55, '+x');
  [0.95, 1.75, 2.55, 3.35].forEach(function (y) { box(fr, 0.3, 0.06, 1.2, M(PAINT_DK), -3.24, y, 0.8); });   /* plates between the front post and the ribs, left side */

  /* baling chamber walls */
  var ch = addPart('chamber', 'Baling chamber',
    'The steel walls that hold the material while the platen compresses it into a bale.',
    'Look for bulging walls, worn liners and material packed into the corners.', [0, 0, 0]);
  var w1 = box(ch, 0.14, 6.95, 3.0, panelMat(0xb58808), -3.0, 3.825, 0);
  var w2 = box(ch, 0.14, 6.95, 3.0, panelMat(0xb58808), 3.0, 3.825, 0);
  /* rear wall: vertical slats with gaps for the tie wires (photo: power unit - back 2) */
  var w3s = [];
  [-2.7, -2.1, -1.5, -0.9, -0.47, 0, 0.47, 0.9, 1.5, 2.1, 2.7].forEach(function (sx) {   /* a slat behind the ejector cylinder, with a gap on each side for the link arms (photos) */
    var sl3 = box(ch, sx === 0 ? 0.34 : Math.abs(sx) < 0.5 ? 0.26 : 0.4, 4.35, 0.14, panelMat(PAINT), sx, 2.525, -1.43);
    box(ch, 0.14, 4.35, 0.2, panelMat(PAINT_DK), sx, 2.525, -1.55);
    w3s.push(sl3);
  });
  var w4 = box(ch, 6.0, 0.3, 0.14, panelMat(PAINT), 0, 7.15, -1.43);
  var w5 = box(ch, 0.6, 2.3, 0.14, panelMat(PAINT), -2.7, 5.85, -1.43);
  var w6 = box(ch, 0.6, 2.3, 0.14, panelMat(PAINT), 2.7, 5.85, -1.43);
  outline(w1); outline(w2); w3s.forEach(outline); outline(w4); outline(w5); outline(w6);

  /* doors (hinged on the left, as in the front photo) */
  function bar(parent, w, y, z) { box(parent, w, 0.12, 0.1, M(PAINT_DK), w / 2, y, z); }
  function makeDoor(id, name, desc, check, cy, h, w, explode) {
    var g = addPart(id, name, desc, check, explode);
    var pivot = new THREE.Group();
    pivot.position.set(-3.0, cy, 1.58);
    g.add(pivot);
    var d = box(pivot, w, h, 0.14, panelMat(PAINT), w / 2, 0, 0);
    outline(d);
    return { pivot: pivot, mesh: d, h: h, w: w };
  }
  var feed = makeDoor('feed', 'Feed door',
    'The large upper front door. The operator pushes it up to open it, and the counterweights on both sides make that easy.',
    'Check that it slides freely in its guides, stays up when lifted and closes fully.', 5.95, 2.7, 5.9, [0, 2.6, 5.2]);
  feed.pivot.position.z = 1.74;
  /* each end of the door runs in a slot between the post and an outer guide, in front of the lift chain (close-up photos) */
  [-1, 1].forEach(function (sd) {
    box(feed.pivot, 0.46, 2.6, 0.035, M(PAINT), 3 + sd * 3.18, 0, 0.055);
    box(feed.pivot, 0.1, 0.12, 0.05, M(0x9aa2a8, { metalness: 0.6 }), 3 + sd * 3.3, -0.02, 0.02);        /* where the chain is fixed. It is hidden in the photos */
    box(fr, 0.3, 3.7, 0.33, M(PAINT), sd * 3.28, 6.5, 1.535).userData.tag = 'dpost';
    box(fr, 0.16, 3.75, 0.05, M(PAINT), sd * 3.51, 6.525, 1.88).userData.tag = 'dguide'; box(fr, 0.04, 3.75, 0.32, M(PAINT), sd * 3.57, 6.525, 1.72).userData.tag = 'dguide';
    cyl(fr, 0.045, 0.045, 0.05, M(0x9aa2a8, { metalness: 0.6 }), sd * 3.51, 8.25, 1.92, Math.PI / 2, 0).userData.tag = 'dguide';
    box(fr, 0.06, 0.8, 0.48, M(PAINT), sd * 2.96, 7.26, 1.42).userData.tag = 'dpost';                      /* the plate under the beam that the switch bracket is fixed to */
  });
  bar(feed.pivot, 5.9, 1.29, 0.1); bar(feed.pivot, 5.9, -0.15, 0.1); bar(feed.pivot, 5.9, -0.72, 0.1); bar(feed.pivot, 5.9, -1.29, 0.12);
  for (var vs = 0; vs < 15; vs++) [-0.89, -1.1].forEach(function (y) { box(feed.pivot, 0.045, 0.17, 0.03, M(SLOT), 4.3 + vs * 0.092, y, 0.065); });   /* vent slots, two rows (photos) */
  label(feed.pivot, 1.0, 0.42, lbMaker, 2.95, 0.85, 0.076);
  label(feed.pivot, 0.85, 0.34, lbCaution, 1.3, -1.0, 0.076);
  (function () {                                                                /* the bent handle bar across the bottom (photo) */
    var pts = [[0.5, -1.2, 0.2], [2.2, -1.06, 0.3], [3.7, -1.06, 0.3], [5.4, -1.2, 0.2]].map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]); });
    var t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.035, 8, false), M(BLACK)); t.castShadow = true; feed.pivot.add(t);
    [2.2, 3.7].forEach(function (x) { box(feed.pivot, 0.05, 0.2, 0.05, M(BLACK), x, -1.16, 0.26); });
  })();

  var bale = makeDoor('bale', 'Bale door',
    'The lower door that opens so the finished bale can be tied off and taken out. The openings in the upper part are the tie slots for the wire.',
    'Check the hinges and latch, that the door closes fully, and that the tie slots are clear.', 2.45, 4.2, 6.0, [0, -0.3, 5.2]);
  bale.mesh.material = panelMat(PAINT);                                           /* solid yellow normally, see-through with See inside */
  /* deep open shelves (photos): two rows of five pockets with a tie-wire slot by each divider, and two long shelves below */
  [2.04, 1.05, 0.06, -0.96, -1.98].forEach(function (y) { box(bale.pivot, 6.0, 0.11, 0.36, panelMat(PAINT), 3.0, y, 0.24); });
  [0.05, 5.95].forEach(function (x) { box(bale.pivot, 0.1, 4.13, 0.36, panelMat(PAINT), x, 0.03, 0.24); });
  [1.545, 0.555].forEach(function (y) {
    for (var j = 1; j < 5; j++) {
      box(bale.pivot, 0.06, 0.88, 0.32, panelMat(PAINT_DK), j * 1.2, y, 0.22);
      box(bale.pivot, 0.07, 0.82, 0.02, M(SLOT), j * 1.2 + 0.1, y, 0.075);
      cyl(bale.pivot, 0.02, 0.02, 0.9, M(0x9aa2a8, { metalness: 0.6 }), j * 1.2 - 0.06, y, 0.36);
    }
  });
  for (var hk = 0; hk < 9; hk++) cyl(bale.pivot, 0.095, 0.095, 0.4, panelMat(hk % 2 ? PAINT : PAINT_DK), 0, -1.84 + hk * 0.46, 0.08);   /* hinge barrels down the whole edge */

  /* rear catchment area and chute door */
  var cat = addPart('catchment', 'Catchment area',
    'The small enclosed area at the back where the conveyor drops the bottles before they go into the chamber.',
    'Look for bottles and debris jammed in the corners, and for cracks or bends in the plates.', [0, 2.0, -4.0]);
  box(cat, 0.12, 3.1, 2.0, panelMat(PAINT), -2.5, 5.95, -2.5);
  box(cat, 0.12, 3.1, 2.0, panelMat(PAINT), 2.5, 5.95, -2.5);
  box(cat, 5.12, 0.12, 2.0, M(PAINT), 0, 7.5, -2.5);
  var cfloor = box(cat, 4.9, 0.12, 2.2, M(PAINT_DK), 0, 4.5, -2.5);
  cfloor.rotation.x = 0.25;

  box(cat, 5.0, 0.85, 0.08, panelMat(PAINT), 0, 4.8, -3.5);                     /* low back wall, with the bolted cover (photo of the chute sensors) */
  (function () {
    function t(m) { m.userData.tag = 'cover'; return m; }
    t(box(cat, 1.5, 0.62, 0.04, M(PAINT), 1.45, 4.8, -3.56));
    [-0.68, 0, 0.68].forEach(function (x) { [-0.25, 0.25].forEach(function (y) { t(cyl(cat, 0.03, 0.03, 0.03, M(0x9aa2a8, { metalness: 0.6 }), 1.45 + x, 4.8 + y, -3.59, Math.PI / 2, 0)); }); });
  })();
  [-1, 1].forEach(function (sd) { box(cat, 0.1, 0.12, 2.0, M(PAINT_DK), sd * 2.6, 7.42, -2.5); box(cat, 0.06, 2.95, 0.12, M(PAINT_DK), sd * 2.58, 5.9, -2.0); });   /* rim and seam on the sides */

  var chute = addPart('chute', 'Chute door',
    'The door between the chute (catchment) box and the chamber. It is hinged along its bottom edge and drops open toward the back, so the bottles slide over it into the chamber. The rear chute cylinder pulls it open and pushes it shut, and it must be fully closed before the press runs. A magnet on its side lets the two sensors on the chute box know where it is.',
    'Check the hinge, the cylinder lug and that the door closes fully and squarely. Look for bottles or strapping jammed in the opening or under the door, and check the magnet is still fixed to the door.', [0, 0.5, -2.0]);
  var CH_Y = 4.7, CH_Z = -1.53, CH_H = 2.3, CH_MAX = 1.25;
  var chutePivot = new THREE.Group();
  chutePivot.position.set(0, CH_Y, CH_Z);
  chute.add(chutePivot);
  box(chutePivot, 4.8, CH_H, 0.1, M(PAINT_DK), 0, CH_H / 2, 0);
  box(chutePivot, 4.8, 0.14, 0.14, M(PAINT), 0, CH_H - 0.07, -0.05);
  [-1, 1].forEach(function (sd) { box(chutePivot, 0.06, CH_H, 0.35, M(PAINT), sd * 2.37, CH_H / 2, -0.2); });
  cyl(chutePivot, 0.07, 0.07, 4.9, M(0x8f979e, { metalness: 0.7 }), 0, 0.03, 0, 0, Math.PI / 2);
  box(chutePivot, 0.1, 0.3, 0.34, M(BLACK), 2.2, 1.3, -0.2);
  box(chutePivot, 0.03, 0.1, 0.26, M(BLACK), 2.41, 1.54, -0.42);
  box(chutePivot, 0.05, 0.12, 0.12, M(0xc62828), 2.42, 1.54, -0.49);      /* magnet: placed so it stops behind the lower sensor when the door is open. No photo shows it */

  /* counterweights for the feed door, running in grooves on both sides */
  var counter = addPart('counter', 'Door counterweights',
    'A steel door weight on each side of the baler, set inside a weight pocket (channel) built into the side of the frame, balances the feed door so the operator can push it up. A chain runs from each weight up over two wheels, set one behind the other in a square tube at the top of the post, and down to the door, so the weights go down as the door goes up. A bolted cover closes the side of each pocket. Use the button to take the covers off.',
    'Check the chains and chain wheels for wear and that they are greased, that the weights move freely inside the channels, that the channels are clear of debris, and that both covers are bolted on. Never reach in with the door up.', [0, 0, 3.5]);
  var counterRefs = [], covers = [];
  [-1, 1].forEach(function (sd) {
    var cz = 1.0;                                  /* built into the side of the frame, behind the front face */
    /* side-open steel channel; the weight rides inside it and is seen from the side only */
    box(counter, 0.06, 5.36, 0.6, M(PAINT_DK), sd * 3.05, 5.68, cz);
    box(counter, 0.7, 5.36, 0.06, M(PAINT_DK), sd * 3.4, 5.68, cz - 0.3);
    box(counter, 0.7, 0.08, 0.6, M(PAINT_DK), sd * 3.4, 2.96, cz);
    box(fr, 0.34, 3.8, 0.05, M(PAINT), sd * 3.59, 6.2, 1.665).userData.tag = 'dpost';          /* the front of the pocket, outside the door guide */
    /* the cover: a flat plate over the side of the pocket, with its front edge folded round and bolted through slots (photos of 23 Dec 2026) */
    (function () {
      var CM = panelMat(PAINT), ST = M(0x9aa2a8, { metalness: 0.6 });
      function t(m) { m.userData.tag = 'cwcover'; covers.push(m); return m; }
      t(box(counter, 0.02, 3.0, 1.06, CM, sd * 3.775, 6.0, 1.18)); t(box(counter, 0.13, 3.0, 0.02, CM, sd * 3.72, 6.0, 1.705));
      [[7.36, 0], [5.9, 1], [4.64, 1]].forEach(function (q) {
        t(box(counter, 0.035, 0.13, 0.006, M(SLOT), sd * 3.72, q[0], 1.716));
        if (q[1]) { t(cyl(counter, 0.034, 0.034, 0.01, ST, sd * 3.72, q[0], 1.722, Math.PI / 2, 0)); var h = t(cyl(counter, 0.024, 0.024, 0.04, ST, sd * 3.72, q[0], 1.74, Math.PI / 2, 0)); h.geometry = new THREE.CylinderGeometry(0.026, 0.026, 0.04, 6); }
      });
    })();
    var wgt = box(counter, 0.28, 1.2, 0.4, M(0x2c2f33), sd * 3.3, 7.0, cz);
    counterRefs.push({ w: wgt, chain: BalerSections.liftChain(counter, M, sd * 3.3) });      /* drawn from the close-ups of the door, see baler-sections.js */
  });

  /* platen, guide posts and ram rod */
  var ramPart = addPart('ram', 'Platen, guide posts and rod',
    'The platen is the steel plate that presses down on the material. Its fingers fit between the slats of the chamber floor. The chrome rod joins it to the piston inside the cylinder. The piston has two black bearing bands and a tan seal that stop oil leaking past it. Turn on See inside to look through the cylinder at the piston and seals. The two flat-sided posts ride up with the platen.',
    'Look for scoring on the rod, wear on the platen and guides, and oil leaks at the rod seal.', [-13, 0, 0]);
  var platen = new THREE.Group();
  ramPart.add(platen);
  box(platen, 5.6, 0.4, 2.7, M(0x7d8790), 0, 0, 0);
  /* rod socket (photo): a square pad on the platen with a raised ring round a round recess; four threaded holes in the floor take the rod bolts */
  box(platen, 1.5, 0.12, 1.5, M(0x5a636b), 0, 0.26, 0);
  var collar = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.62, 0.13, 32), M(0x4f5861)); collar.position.set(0, 0.385, 0); collar.castShadow = true; platen.add(collar);
  cyl(platen, 0.47, 0.47, 0.012, M(0x20262b), 0, 0.325, 0);
  [0.7, 2.27, 3.84, 5.41].forEach(function (a) { cyl(platen, 0.06, 0.06, 0.014, M(0x07090a), 0.33 * Math.cos(a), 0.327, 0.33 * Math.sin(a)); });
  [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]].forEach(function (p) { cyl(platen, 0.07, 0.07, 0.08, M(0x9aa2a8), p[0], 0.8, p[1]); });
  /* guide posts: tall square tubes the width of the cylinder, with triangular gussets at the foot (photo of the platen assembly) */
  var DEEP = { roughness: 0.92, metalness: 0.04 };
  [-1, 1].forEach(function (sd) {
    box(platen, 1.1, 7.0, 0.8, M(0x0b0d0f, DEEP), sd * 1.7, 3.5, 0);
    box(platen, 1.3, 0.2, 1.0, M(0x0b0d0f, DEEP), sd * 1.7, 0.3, 0);
    var tri = new THREE.Shape(); tri.moveTo(0, 0); tri.lineTo(-sd * 0.8, 0); tri.lineTo(0, 1.6);
    [0.4, -0.46].forEach(function (zz) {
      var g = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.06, bevelEnabled: false }), M(0x0b0d0f, DEEP));
      g.position.set(sd * 1.15, 0.2, zz); platen.add(g);
    });
  });
  for (var fi = 0; fi < 11; fi++) { var fw = fi === 5 ? 0.8 : 0.34; box(platen, fw, 0.45, 2.5, M(0x6a747d), -2.55 + fi * 0.51, -0.42, 0); }
  /* rear guide plates (photos): a steel plate on each back corner of the platen with a puck on its end, riding in a channel behind the chamber */
  var WPUCK2 = M(0xd9d2bd, { roughness: 0.8 });
  [-1, 1].forEach(function (sd) {
    box(platen, 0.14, 0.7, 0.55, M(0xaeb6bd, { metalness: 0.6, roughness: 0.35 }), sd * 2.55, 0.15, -1.62);
    box(platen, 0.14, 0.18, 0.3, M(0x3a424a), sd * 2.55, 0.58, -1.55);
    box(platen, 0.3, 0.5, 0.22, WPUCK2, sd * 2.55, 0.15, -1.78);
    /* two side guides on each end of the platen: a puck on a bracket, running against the chamber side wall */
    [-1, 1].forEach(function (zz) {
      box(platen, 0.18, 0.4, 0.55, WPUCK2, sd * 2.89, 0.1, zz * 0.65);
      box(platen, 0.4, 0.1, 0.7, M(BLACK), sd * 2.72, 0.32, zz * 0.65);
    });
  });
  var rodGrp = addPart('ramrod', 'Ram rod and piston',
    'The chrome rod joins the platen to the piston inside the cylinder. The piston has two black bearing bands and a tan seal that stop oil leaking past it. The rod ends in a flange that seats in a round socket on the platen and is held by 4 bolts that come up from below. In the exploded view the rod and piston come away from the platen, with the cylinder cap beside them.',
    'Look for scoring, pitting or rust on the rod, oil on the rod below the cap (a sign of worn seals), and a bent rod. Check the piston seals when the cylinder is rebuilt.', [-5.5, 0, 0]);
  var rodEnd = new THREE.Group(); rodGrp.add(rodEnd);                              /* the bottom end of the rod, moves with the platen */
  cyl(rodEnd, 0.43, 0.43, 0.12, M(0x3a3f44, { metalness: 0.3, roughness: 0.6 }), 0, 0.38, 0);   /* rod end flange */
  [0.7, 2.27, 3.84, 5.41].forEach(function (a) {
    var bh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 6), M(0x9aa2a8, { metalness: 0.5, roughness: 0.4 }));
    bh.position.set(0.355 * Math.cos(a), 0.475, 0.355 * Math.sin(a)); rodEnd.add(bh);
    cyl(rodEnd, 0.035, 0.035, 0.1, M(0x9aa2a8), 0.33 * Math.cos(a), 0.32, 0.33 * Math.sin(a));
  });
  var rod = cyl(rodGrp, 0.28, 0.28, 1, M(0xe3e7ea, { metalness: 0.15, roughness: 0.3, emissive: 0x3a3f44 }), 0, 4, 0);
  var RAM_TOP = 6.85, RAM_TRAVEL = 4.85, ROD_LEN = 5.62;
  /* piston on the top end of the rod (from your photo): rod shoulder, rusty steel flanges, two black bearing bands, a tan seal and the stud end */
  var pistonG = new THREE.Group(); rodGrp.add(pistonG); pistonG.scale.set(1, 0.6, 1);
  [[0.34, 0.12, 0xe3e7ea], [0.43, 0.06, 0x9a6a4a], [0.43, 0.14, 0x15171a], [0.40, 0.04, 0x2a2420], [0.43, 0.10, 0xd9c39a], [0.40, 0.04, 0x2a2420], [0.43, 0.14, 0x15171a], [0.43, 0.06, 0x9a6a4a], [0.20, 0.15, 0xb8bec3]].reduce(function (y, p) {
    cyl(pistonG, p[0], p[0], p[1], M(p[2], { metalness: 0.1, roughness: 0.5 }), 0, y + p[1] / 2, 0); return y + p[1];
  }, 0);

  /* main hydraulic cylinder */
  var cylPart = addPart('cylinder', 'Hydraulic cylinder',
    'The big black cylinder rising above the head. Its square base plate is bolted to the underside of the top frame with 12 bolts and nuts, so the whole platen assembly is lifted up from inside the chamber and bolted in place. Bore 10 in, rod 6 in, stroke 52 in, and about 235,620 lb of press force (manual p.37). It turns oil pressure into the downward press force on the ram.',
    'Check for leaks at the seals and ports, and for the ram creeping down on its own.', [0, 3.4, 0]);
  /* the cylinder plate is bolted UNDER the top frame (the platen assembly is lifted up from the chamber and bolted in place); the tube rises through the gap between the cross beams */
  cyl(cylPart, 0.52, 0.52, 6.0, panelMat(0x0e1012, DEEP), 0, 10.9, 0);                /* cylinder tube */
  cyl(cylPart, 0.57, 0.57, 0.22, M(0x0b0d0f, DEEP), 0, 14.0, 0);                         /* top cap */
  box(cylPart, 1.9, 0.25, 1.9, panelMat(0x0b0d0f, DEEP), 0, 7.875, 0);                          /* square plate under the beams */
  BalerSections.PLATE.forEach(function (q) {                                    /* 12 bolts (manual p.42), heads and shanks show below the plate */
    var nut = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 6), M(0x9aa2a8, { metalness: 0.5, roughness: 0.5 }));
    nut.position.set(q[0], 7.7, q[1]); cylPart.add(nut);
  });
  /* hose ports (photos): a round welded boss on the tube side with a threaded fitting; bottom one just above the base weld, top one just under the top weld seam */
  [[8.3, false], [13.5, true]].forEach(function (pc) {
    cyl(cylPart, 0.2, 0.2, 0.34, M(BLACK), 0.62, pc[0], 0, 0, Math.PI / 2);
    cyl(cylPart, 0.15, 0.15, 0.14, M(0x9aa2a8, { metalness: 0.5, roughness: 0.4 }), 0.78, pc[0], 0, 0, Math.PI / 2);
    var hx = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 6), M(0xb8bec3, { metalness: 0.5, roughness: 0.4 }));
    hx.rotation.z = Math.PI / 2; hx.position.set(0.7, pc[0], 0); cylPart.add(hx);
    if (pc[1]) { var sm = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.025, 6, 40), M(0x1a1c1f)); sm.rotation.x = Math.PI / 2; sm.position.set(0, 13.72, 0); cylPart.add(sm); }  /* weld seam below the top cap */
  });

  /* weld between the cylinder tube and the base plate: heavy multi-pass bead (photos), a known leak point */
  var weldPart = addPart('cylweld', 'Cylinder base weld (weak point)',
    'The heavy multi-pass weld that joins the bottom of the cylinder tube to its thick base plate. It carries the full press load every cycle, and in your photos it shows rough rust-coloured beads all the way round.',
    'This weld has leaked before. Look for oil weeping or staining around the whole bead, hairline cracks, pitting or rust bleeding out of the seam. Clean it first so fresh oil shows. A cracked weld means the cylinder needs a proper repair or replacement, not just a re-tightened fitting.', [0, 3.4, 0]);
  [[8.03, 0.56, 0.06], [8.1, 0.54, 0.045], [8.15, 0.53, 0.035]].forEach(function (w) {
    var t = new THREE.Mesh(new THREE.TorusGeometry(w[1], w[2], 8, 40), M(0x7a5f4c, { roughness: 0.9 }));
    t.rotation.x = Math.PI / 2; t.position.set(0, w[0], 0); weldPart.add(t);
  });

  /* cylinder cap (gland): screws into the base of the cylinder, has seals and a rod scraper (photos) */
  var capPart = addPart('cylcap', 'Cylinder cap with seals and rod scraper',
    'The cap goes over the rod and screws into the threaded bore at the base of the cylinder to seal it. A big flange with three welded lugs lets it be turned with a spanner, and an O-ring seals the flange to the cylinder. Inside the bore are rod seals that stop oil escaping, and a scraper (wiper) at the outer end that cleans the rod every time it comes back in. Turn on See inside to see the threaded body and seals inside the base.',
    'Look for oil weeping around the flange or down the rod, a worn or torn scraper, scoring on the rod, and a loose cap. The seals and scraper are wear parts: replace them if the rod is leaking or comes back in dirty.', [-5.5, -1.2, 0]);
  var capSteel = M(0x7a5a45, { metalness: 0.3, roughness: 0.6 });
  cyl(capPart, 0.62, 0.62, 0.14, capSteel, 0, 7.68, 0);
  for (var li = 0; li < 3; li++) { var la = Math.PI / 2 + li * 2.094; var lug = box(capPart, 0.2, 0.12, 0.14, capSteel, 0.66 * Math.cos(la), 7.68, 0.66 * Math.sin(la)); lug.rotation.y = -la; }
  cyl(capPart, 0.42, 0.42, 0.2, M(0x8c8f92, { metalness: 0.5, roughness: 0.45 }), 0, 7.51, 0);
  cyl(capPart, 0.335, 0.335, 0.07, M(0x15171a), 0, 7.4, 0);                      /* rod scraper */
  cyl(capPart, 0.53, 0.53, 0.03, M(0x15171a), 0, 7.76, 0);                       /* O-ring */
  cyl(capPart, 0.49, 0.49, 0.2, panelMat(0x9aa2a8), 0, 7.85, 0);                 /* threaded body, inside the base */
  [7.8, 7.88].forEach(function (yy) { cyl(capPart, 0.31, 0.31, 0.035, M(0xd9c39a), 0, yy, 0); });   /* rod seals */
  cyl(capPart, 0.3, 0.3, 0.025, M(0x2a2420), 0, 7.84, 0);

  /* wear block holders: three black boxes round each guide post (side, front, back), each holding a solid puck (photos of the top frame underside) */
  var wearPart = addPart('wear', 'Wear blocks (guide post holders)',
    'Six black boxes are welded to the underside of the top frame, three round each guide post: one on the outside, one at the front and one at the back. Each box holds a solid wear block, a hard plastic puck, that the guide post slides against. They stop the platen shifting sideways or twisting while it presses.',
    'Look for worn or cracked blocks, blocks that have shifted in their boxes, and a loose gap between a block and the post. Replace worn blocks in pairs.', [0, 3.4, 0]);
  var WPUCK = M(0xd9d2bd, { roughness: 0.8 });
  var wearPucks = { px: [], nx: [], front: [], rear: [] };
  [-1, 1].forEach(function (sd) {
    box(wearPart, 0.3, 0.7, 0.9, M(BLACK), sd * 2.45, 7.6, 0);
    wearPucks[sd > 0 ? 'px' : 'nx'].push(box(wearPart, 0.22, 0.5, 0.6, WPUCK, sd * 2.37, 7.6, 0));
    [-1, 1].forEach(function (zz) {
      box(wearPart, 1.0, 0.7, 0.3, M(BLACK), sd * 1.7, 7.6, zz * 0.65);
      wearPucks[zz > 0 ? 'front' : 'rear'].push(box(wearPart, 0.7, 0.5, 0.22, WPUCK, sd * 1.7, 7.6, zz * 0.51));
      box(wearPart, 1.2, 0.5, 0.3, M(PAINT), sd * 1.7, 7.75, zz * 0.95);
    });
  });

  /* rear guide channels: part of the baler frame (yellow, welded in). The platen's rear guide plates slide in them, and the 3 limit switches sit in the +x one. A black guard covers them. */
  [-1, 1].forEach(function (sd) {
    box(fr, 0.08, 5.55, 0.6, panelMat(PAINT), sd * 2.26, 4.475, -1.75);
    box(fr, 0.7, 5.55, 0.08, panelMat(PAINT), sd * 2.55, 4.475, -2.04);
    box(fr, 0.16, 5.55, 0.06, panelMat(PAINT), sd * 2.78, 4.475, -1.5);
    box(fr, 0.16, 5.55, 0.06, panelMat(PAINT), sd * 2.32, 4.475, -1.5);
  });
  var guardPart = addPart('changuard', 'Rear channel guard',
    'A black guard that covers the rear guide channels on both sides, with the limit switches inside the right-hand one. It keeps hands and loose material away from the moving platen plates and protects the switches. Take the guard off (it comes away in the exploded view) to get at the channels and switches.',
    'Check the guard is fitted and secure before running. Look for bent panels, and for dirt or bottle plastic packed in behind it. Remove it only with the power locked off.', [0, 0, -4.5]);
  [-1, 1].forEach(function (sd) {
    box(guardPart, 1.05, 4.0, 0.06, panelMat(BLACK), sd * 2.68, 2.4, -2.2);
    box(guardPart, 0.6, 1.7, 0.06, panelMat(BLACK), sd * 2.905, 5.25, -2.2);     /* beside the chute box */
    box(guardPart, 0.06, 5.7, 1.0, panelMat(BLACK), sd * 3.2, 3.25, -1.69);
    [[0.6, -1.3], [5.95, -1.3], [0.6, -2.05], [5.95, -2.05]].forEach(function (q) { cyl(guardPart, 0.04, 0.04, 0.05, M(0x9aa2a8, { metalness: 0.6 }), sd * 3.24, q[0], q[1], 0, Math.PI / 2); });
  });


  /* feed conveyor (inclined, at the back) */
  var conv = addPart('conveyor', 'Feed conveyor',
    'The inclined conveyor at the back that carries the bottles up to the catchment area.',
    'Check the guards, belt or chain and rollers, test the emergency stops, and clear any build-up.', [0, 0.5, -7.0]);
  var BW = 4.6;                       /* belt width (ft): the manual shows about 77.5 in; trimmed to fit the catchment opening */
  var BB = 4.52;                      /* the belt itself */
  var HEAD_Y = 0.28, HEAD_R = 0.2, TAIL_Y = 0.2, TAIL_R = 0.28, BT = 0.03;   /* middle and radius of the head and tail rollers, and the belt thickness. Both give a belt top at 0.51 */
  /* the path of a belt or chain round two wheels, seen from the side as [z, y]. s runs along the top from A to B, round B, back underneath, and round A */
  function loopPath(A, ra, C, rb) {
    var dz = C[0] - A[0], dy = C[1] - A[1], D = Math.sqrt(dz * dz + dy * dy), th = Math.atan2(dy, dz), half = Math.acos((ra - rb) / D);
    var run = Math.sqrt(D * D - (rb - ra) * (rb - ra)), up = th + half, dn = th - half, s1 = run, s2 = s1 + 2 * half * rb, s3 = s2 + run, L = s3 + (2 * Math.PI - 2 * half) * ra;
    function on(c, rr, a) { return [c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr, a - Math.PI / 2]; }      /* the third number is the way it is heading */
    function mix(p, q, k) { return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2]]; }
    return { L: L, s1: s1, s2: s2, s3: s3, up: up, dn: dn, at: function (s) {
      s = ((s % L) + L) % L;
      if (s < s1) return mix(on(A, ra, up), on(C, rb, up), s / run);
      if (s < s2) return on(C, rb, up - (s - s1) / rb);
      if (s < s3) return mix(on(C, rb, dn), on(A, ra, dn), (s - s2) / run);
      return on(A, ra, dn - (s - s3) / ra);
    } };
  }
  var bed = box(conv, BB - 0.08, 0.9, 9.1, M(PAINT), 0, 3.787, -8.014);      /* stops short of the rollers, so the belt can turn round them */
  bed.rotation.x = -0.5;                                       /* about 29 degrees, from the angle between the two halves of the leg in the photos. The head roller stays where it was */
  [1, -1].forEach(function (sx) {
    box(bed, 0.12, 1.6, 9.9, panelMat(PAINT_DK), sx * (BW / 2 + 0.115), 0.35, 0.35);     /* side plate */
    box(bed, 0.12, 0.05, 10, M(PAINT_DK), sx * 2.25, 0.56, 0);                          /* strip beside the belt */
  });
  [[5, HEAD_Y, HEAD_R], [-5, TAIL_Y, TAIL_R]].forEach(function (q) {
    cyl(bed, q[2], q[2], BB - 0.4, M(CHROME), 0, q[1], q[0], 0, Math.PI / 2);
    var hd = q[0] > 0; cyl(bed, 0.09, 0.09, hd ? 5.88 : 5.76, M(CHROME), hd ? 0.06 : 0, q[1], q[0], 0, Math.PI / 2);   /* its shaft, out to a bearing on each side. The head one is longer on the motor side, for the sprocket */
  });
  /* tall side boards (photos), with a lip along the top, a seam, and pairs of fins round an oval hole */
  [1, -1].forEach(function (sx) {
    var X = sx * (BW / 2 + 0.12);
    box(bed, 0.07, 0.95, 6.2, M(PAINT), X, 1.6, 1.9);
    box(bed, 0.2, 0.06, 6.2, M(PAINT), X + sx * 0.06, 2.08, 1.9);
    box(bed, 0.16, 0.06, 6.2, M(PAINT_DK), X + sx * 0.1, 1.12, 1.9);
    [3.1, -0.35].forEach(function (z) {
      [-0.22, 0.22].forEach(function (d) { box(bed, 0.16, 0.92, 0.05, M(PAINT_DK), X + sx * 0.1, 1.6, z + d); });
      cyl(bed, 0.13, 0.13, 0.02, M(0x3a3f45), X + sx * 0.04, 1.85, z, 0, Math.PI / 2);
    });
    label(bed, 0.86, 0.3, lbHands, X + sx * 0.042, 1.52, 4.45, sx > 0 ? '+x' : '-x');
  });
  label(bed, 1.0, 0.44, lbMaker, BW / 2 + 0.162, 1.6, 1.3, '+x');
  label(bed, 0.5, 0.72, lbDanger, BW / 2 + 0.162, 1.6, 0.35, '+x');
  /* the rubber belt: one loop round both rollers */
  var beltPath = loopPath([-5, TAIL_Y], TAIL_R + BT, [5, HEAD_Y], HEAD_R + BT);
  (function () {
    function trace(shape, p) { for (var i = 0; i < 240; i++) { var s = i < 40 ? p.s1 + (p.s2 - p.s1) * i / 40 : i < 80 ? p.s2 + (p.s3 - p.s2) * (i - 40) / 40 : i < 200 ? p.s3 + (p.L - p.s3) * (i - 80) / 120 : p.s1 * (i - 200) / 40; var q = p.at(s); if (i) shape.lineTo(q[0], q[1]); else shape.moveTo(q[0], q[1]); } shape.closePath(); return shape; }
    var sh = trace(new THREE.Shape(), beltPath); sh.holes.push(trace(new THREE.Path(), loopPath([-5, TAIL_Y], TAIL_R + 0.004, [5, HEAD_Y], HEAD_R + 0.004)));
    var g = new THREE.ExtrudeGeometry(sh, { depth: BB, bevelEnabled: false }); g.translate(0, 0, -BB / 2); g.rotateY(-Math.PI / 2);
    var m = new THREE.Mesh(g, M(0x1b1d20)); m.castShadow = m.receiveShadow = true; bed.add(m);
  })();
  var beltRun = new THREE.Group(); bed.add(beltRun);
  var cleats = [], CN = 44, CP = beltPath.L / CN;            /* cross-slats all the way round. Each one stands on the belt */
  for (var ci = 0; ci < CN; ci++) {
    var cg = new THREE.Group(), load = new THREE.Group(); beltRun.add(cg); cg.add(load); cg.userData.load = load;
    box(cg, BB - 0.16, 0.2, 0.12, M(0x2e3236), 0, 0.09, 0);
    var nb = opt.bottles === false ? 0 : ci % 3;
    for (var bi = 0; bi < nb; bi++) {
      var bc = [0x9ec9e8, 0x6cb36a, 0xe8eef2][(ci + bi) % 3];
      var bt = new THREE.Group(); load.add(bt);
      cyl(bt, 0.11, 0.11, 0.5, M(bc), 0, 0, 0, 0, Math.PI / 2);
      cyl(bt, 0.05, 0.05, 0.16, M(bc), 0.33, 0, 0, 0, Math.PI / 2);
      bt.position.set(((ci * 7 + bi * 11) % 9 - 4) * 0.42, 0.11, -0.3 - bi * 0.18);
      bt.rotation.y = ((ci * 5 + bi * 3) % 7 - 3) * 0.25;
    }
    cleats.push(cg);
  }
  var beltOff = 0;
  function moveBelt() {
    for (var i = 0; i < CN; i++) {
      var d = (i * CP + beltOff) % beltPath.L, q = beltPath.at(d), c = cleats[i];
      c.position.set(0, q[1], q[0]); c.rotation.x = -q[2];
      c.userData.load.visible = d > 0.5 && d < beltPath.s1;    /* bottles ride on the top only, and drop off at the head */
    }
  }
  moveBelt();
  function stepBelt(d) { beltOff = (beltOff + d) % (CN * CP); moveBelt(); chainStep(d); }      /* d: how far the belt moves, in feet */
  /* the round end that closes in the tail roller (photos of 23 Dec 2026) */
  var BOOT = [[-4.55, 1.75], [-5.62, 0.65], [-5.68, -0.05], [-5.38, -0.5], [-4.8, -0.62], [-4.55, -0.45]];
  function slab(parent, pts, thick, mat, x, tag) {              /* a flat plate lying across x, drawn as [z, y] corners */
    var sh = new THREE.Shape(); pts.forEach(function (q, k) { sh[k ? 'lineTo' : 'moveTo'](-q[0], q[1]); }); sh.closePath();
    var g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false }); g.translate(0, 0, -thick / 2); g.rotateY(Math.PI / 2);
    var m = new THREE.Mesh(g, mat); m.position.x = x; m.castShadow = m.receiveShadow = true; if (tag) m.userData.tag = tag; parent.add(m); return m;
  }
  [1, -1].forEach(function (sx) { slab(bed, BOOT, 0.1, panelMat(PAINT), sx * (BW / 2 + 0.115), null); });
  for (var bk = 0; bk < 4; bk++) {
    var b0 = BOOT[bk], b1 = BOOT[bk + 1], bdz = b1[0] - b0[0], bdy = b1[1] - b0[1];
    box(bed, BW + 0.14, 0.04, Math.sqrt(bdz * bdz + bdy * bdy), panelMat(PAINT), 0, (b0[1] + b1[1]) / 2, (b0[0] + b1[0]) / 2).rotation.x = -Math.atan2(bdy, bdz);
  }
  /* the only two legs, one each side near the hopper (photos of 23 Dec 2026). The top half is welded square to the conveyor; the
     bottom half stands upright and slides to set the height. A beam joins the two sides, and a brace runs from it to each leg */
  function onBed(y, z) { var a = bed.rotation.x; return [bed.position.y + y * Math.cos(a) - z * Math.sin(a), bed.position.z + y * Math.sin(a) + z * Math.cos(a)]; }
  var LEGZ = -3.7, LEGB = onBed(-0.62, LEGZ), BRK = onBed(-0.86, -4.42);
  [1, -1].forEach(function (sx) {
    var leg = 'leg' + (sx > 0 ? 'R' : 'L'), HP = Math.PI / 2, STL = M(0x9aa2a8, { metalness: 0.6 }), HOLE = M(0x1f1b12), Y = M(PAINT);
    function t(m) { m.userData.tag = leg; return m; }
    function br(m) { m.userData.tag = 'brace'; return m; }
    function lbolt(p, x, y, z) { t(cyl(p, 0.06, 0.06, 0.012, STL, x, y, z, 0, HP)); var h = t(cyl(p, 0.036, 0.036, 0.05, STL, x + sx * 0.03, y, z, 0, HP)); h.geometry = new THREE.CylinderGeometry(0.036, 0.036, 0.05, 6); }
    var X = sx * (BW / 2 + 0.2);
    slab(bed, [[LEGZ - 0.23, 1.15], [LEGZ + 0.23, 1.15], [LEGZ + 0.23, -0.66], [LEGZ + 0.08, -0.86], [LEGZ - 0.12, -0.86], [LEGZ - 0.23, -0.74]], 0.04, Y, X, leg);
    [-1, 1].forEach(function (k) { t(box(bed, 0.16, k > 0 ? 1.81 : 1.89, 0.035, Y, X + sx * 0.08, k > 0 ? 0.245 : 0.205, LEGZ + k * 0.225)); });
    lbolt(bed, X + sx * 0.03, -0.52, LEGZ); lbolt(bed, X + sx * 0.03, -0.72, LEGZ - 0.02);
    [[-0.52, 0.09], [-0.7, -0.12]].forEach(function (q) { t(cyl(bed, 0.018, 0.018, 0.006, HOLE, X + sx * 0.022, q[0], LEGZ + q[1], 0, HP)); });
    /* bottom half: a short channel, and a longer one round it */
    var XI = X - sx * 0.045, lz = LEGB[1], lt = LEGB[0] + 0.02;
    t(box(conv, 0.035, lt - 0.7, 0.44, Y, XI - sx * 0.02, (lt + 0.7) / 2, lz)); [-1, 1].forEach(function (k) { t(box(conv, 0.24, lt - 0.7, 0.035, Y, XI - sx * 0.13, (lt + 0.7) / 2, lz + k * 0.21)); });
    t(box(conv, 0.035, 1.12, 0.5, Y, XI + sx * 0.02, 0.6, lz)); [-1, 1].forEach(function (k) { t(box(conv, 0.3, 1.12, 0.035, Y, XI - sx * 0.12, 0.6, lz + k * 0.25)); });
    for (var h = 0; h < 11; h++) [-0.09, 0.07].forEach(function (d, k) { t(cyl(conv, 0.02, 0.02, 0.006, HOLE, XI + sx * 0.039, 0.3 + h * 0.074 + k * 0.037, lz + d, 0, HP)); });
    lbolt(conv, XI + sx * 0.045, 0.82, lz + 0.07); lbolt(conv, XI + sx * 0.045, 0.45, lz + 0.07);
    /* foot, with an open slot for the floor bolt. No bolt shows in the photos */
    var fs = new THREE.Shape(); [[-0.3, -0.27], [0.06, -0.27], [0.06, 0.62], [-0.07, 0.62], [-0.07, 0.42], [-0.17, 0.42], [-0.17, 0.62], [-0.3, 0.62]].forEach(function (q, k) { fs[k ? 'lineTo' : 'moveTo'](q[0] * sx, q[1]); }); fs.closePath();
    var fg = new THREE.ExtrudeGeometry(fs, { depth: 0.045, bevelEnabled: false }); fg.rotateX(-HP); var ft = t(new THREE.Mesh(fg, Y)); ft.position.set(XI, 0, lz); ft.castShadow = true; conv.add(ft);
    /* bracket under the tail end, and the brace down to the leg */
    br(box(bed, 0.04, 0.66, 0.3, Y, X, -0.62, -4.42)); br(box(bed, 0.2, 0.4, 0.035, Y, X - sx * 0.08, -0.72, -4.27));
    var b2 = [0.32, lz - 0.05], ln = Math.sqrt(Math.pow(BRK[0] - b2[0], 2) + Math.pow(BRK[1] - b2[1], 2)) + 0.12, ba = Math.atan2(BRK[0] - b2[0], BRK[1] - b2[1]);
    var g = new THREE.Group(); g.position.set(X + sx * 0.03, (BRK[0] + b2[0]) / 2, (BRK[1] + b2[1]) / 2); g.rotation.x = -ba; conv.add(g);
    br(box(g, 0.025, 0.14, ln, Y, 0, 0, 0)); br(box(g, 0.1, 0.02, ln, Y, sx * 0.05, 0.065, 0));
    [-1, 1].forEach(function (k) { br(cyl(g, 0.036, 0.036, 0.05, STL, sx * 0.03, -0.01, k * (ln / 2 - 0.07), 0, HP)); });
  });
  [[0.035, 0.3, 0], [0.16, 0.03, 0.135], [0.16, 0.03, -0.135]].forEach(function (q) {      /* the beam across, a channel */
    box(bed, BW + 0.3, q[1], q[0], M(PAINT), 0, -0.72 + q[2], -4.24 + (q[2] ? 0.07 : 0)).userData.tag = 'brace';
  });

  /* conveyor hydraulic drive motor (photos: orbital motor bolted to the side of the conveyor frame at the head end) */
  var cMot = addPart('convmotor', 'Conveyor drive motor (hydraulic)',
    'The hydraulic motor that drives the belt. It sits on a shelf on the right side of the conveyor, just below the head roller, and sticks straight out from the side. A chain under the yellow guard joins it to the head roller. Two hoses run from it to its own conveyor valve on the power unit.',
    'Check the motor and its two hose fittings for weeping oil, the shelf bolts for tightness, and its shaft bearing for noise or heat. If the belt will not run, check the conveyor E-stop and valve before the motor.', [4.5, 1.0, 0]);
  var mg = new THREE.Group(); cMot.add(mg);
  mg.position.copy(bed.position); mg.rotation.x = bed.rotation.x;
  var XS = BW / 2 + 0.2;                                    /* outside face of the side rail */
  /* drawn from the photos of 23 Dec 2026. mz, my: the middle of the motor shaft */
  var MOTC = 0xd4a20a, mz = 3.9, my = 0.08;
  (function () {
    var HP = Math.PI / 2, MY = M(MOTC, { roughness: 0.5 }), ST = M(0x9aa2a8, { metalness: 0.6 }), DK = M(0x2b2e31, { metalness: 0.3 }), Y = M(PAINT);
    function t(tag, m) { m.userData.tag = tag; return m; }
    t('mount', box(mg, 0.1, 1.25, 2.1, Y, XS + 0.05, 0.35, 4.4));                                                   /* thicker plate on the side of the frame */
    /* the shelf: a wide channel sticking out from the side, with a second plate on top that slides to set the chain */
    t('mount', box(mg, 1.0, 0.04, 1.0, Y, XS + 0.6, -0.38, 3.8)); [-1, 1].forEach(function (k) { t('mount', box(mg, 1.0, 0.16, 0.04, Y, XS + 0.6, -0.32, 3.8 + k * 0.5)); });
    t('mount', box(mg, 0.86, 0.05, 0.66, Y, XS + 0.6, -0.335, 3.86));
    [0.36, 0.86].forEach(function (x) { [3.66, 4.06].forEach(function (z) {
      t('mount', box(mg, 0.05, 0.006, 0.16, M(SLOT), XS + x, -0.402, z)); t('mount', cyl(mg, 0.05, 0.05, 0.012, ST, XS + x, -0.406, z)); t('mount', cyl(mg, 0.032, 0.032, 0.07, ST, XS + x, -0.43, z)); t('mount', cyl(mg, 0.045, 0.045, 0.05, ST, XS + x, -0.29, z));
    }); });
    t('mount', cyl(mg, 0.028, 0.028, 0.3, ST, XS + 0.7, -0.32, 3.3, HP, 0)); t('mount', cyl(mg, 0.05, 0.05, 0.05, ST, XS + 0.7, -0.32, 3.16, HP, 0));   /* bolt that pulls the chain tight */
    t('mount', box(mg, 0.05, 0.66, 0.6, Y, XS + 0.5, 0.0, mz));                                                      /* upright plate the motor bolts to */
    /* motor: flange, square body with the two ports, long round body in rings, and the end cap */
    t('motor', cyl(mg, 0.23, 0.23, 0.07, MY, XS + 0.56, my, mz, 0, HP)); t('motor', cyl(mg, 0.17, 0.17, 0.1, MY, XS + 0.63, my, mz, 0, HP));
    [[0.2, 0.2], [0.2, -0.2], [-0.2, 0.2], [-0.2, -0.2]].forEach(function (q) { t('motor', cyl(mg, 0.03, 0.03, 0.14, ST, XS + 0.58, my + q[0] * 0.85, mz + q[1] * 0.85, 0, HP)); });
    t('motor', box(mg, 0.24, 0.4, 0.4, MY, XS + 0.78, my, mz));
    [[0.98, 0.17, 0.235], [1.17, 0.19, 0.24], [1.36, 0.17, 0.235], [1.48, 0.05, 0.215]].forEach(function (q) { t('motor', cyl(mg, q[2], q[2], q[1], MY, XS + q[0], my, mz, 0, HP)); });
    [1.07, 1.27, 1.45].forEach(function (x) { t('motor', cyl(mg, 0.226, 0.226, 0.025, M(0x9c7a10), XS + x, my, mz, 0, HP)); });
    for (var mb = 0; mb < 7; mb++) { var ma = mb / 7 * Math.PI * 2, mh = t('motor', cyl(mg, 0.036, 0.036, 0.04, M(0x8a6a00, { metalness: 0.6 }), XS + 1.52, my + Math.cos(ma) * 0.155, mz + Math.sin(ma) * 0.155, 0, HP)); mh.geometry = new THREE.CylinderGeometry(0.036, 0.036, 0.04, 6); }
    /* two ports on the low side. The lower one has a tee with a black cap */
    [0.11, -0.11].forEach(function (y) { t('motor', cyl(mg, 0.075, 0.075, 0.03, DK, XS + 0.78, my + y, mz - 0.21, HP, 0)); t('motor', cyl(mg, 0.05, 0.05, 0.16, ST, XS + 0.78, my + y, mz - 0.29, HP, 0)); t('motor', cyl(mg, 0.06, 0.06, 0.1, ST, XS + 0.78, my + y, mz - 0.41, HP, 0)); });
    t('motor', cyl(mg, 0.062, 0.062, 0.12, M(0x9b7436, { metalness: 0.5 }), XS + 0.78, my - 0.11, mz - 0.29, HP, 0)); t('motor', cyl(mg, 0.036, 0.036, 0.2, ST, XS + 0.9, my - 0.11, mz - 0.29, 0, HP)); t('motor', cyl(mg, 0.065, 0.065, 0.13, M(0x1d2023), XS + 1.03, my - 0.11, mz - 0.29, 0, HP));
  })();
  cMot.updateMatrixWorld(true); mg.updateMatrixWorld(true);
  function mw(x, y, z) { var v = mg.localToWorld(new THREE.Vector3(x, y, z)); return [v.x, v.y, v.z]; }
  var mp1 = mw(XS + 0.78, my - 0.11, mz - 0.45), mp2 = mw(XS + 0.78, my + 0.11, mz - 0.45);
  /* down through the hanging strap on the bottom edge of the conveyor, into a low loop, then up over the end of the tank to the valve (photos of 23 Dec 2026) */
  var hb4 = onBed(-0.5, 2.6);
  [[mp1, 0, 2.98, -5.14], [mp2, 1, 2.98, -5.3]].forEach(function (q) {
    var m = q[0], k = q[1], d = k * 0.12, e = k * 0.14;
    hose(cMot, [m, [m[0], m[1] - 0.12, m[2] - 0.17], [m[0] - 0.12, m[1] - 0.42 - d, m[2] - 0.32 - d * 0.5], [2.66 + d, hb4[0] - 0.13, hb4[1] + 0.03], [2.66 + d, hb4[0] - 0.4, hb4[1] - 0.12], [2.66 + d, 2.6, hb4[1] - 0.12], [2.58 + d, 1.45, -5.5], [2.28 + d, 0.92 - d, -5.42], [1.92 + d, 1.4, -5.3 - d], [1.6 + d, 2.7, -5.14 - e],
      [1.05, 3.55 - d * 0.5, -5.1 - e], [0.5, 3.66 - d, -5.1 - e], [0.12, 3.42 - d * 0.5, q[3] + 0.02], [0.08, 3.12, q[3]], [0.3, q[2], q[3]]], 0.05);
  });

  /* a toothed wheel lying across x, with a gap between two teeth pointing along +z */
  function gearGeo(n, rp, thick, tooth) {
    var sh = new THREE.Shape(), st = Math.PI * 2 / n;
    for (var i = 0; i < n; i++) [[-0.2, -tooth], [0.2, -tooth], [0.4, tooth], [0.6, tooth]].forEach(function (q, k) {
      var a = (i + q[0]) * st, rr = rp + q[1]; if (i || k) sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    });
    var g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false }); g.translate(0, 0, -thick / 2); g.rotateY(-Math.PI / 2); return g;
  }

  /* one bearing at each end of the head and tail rollers. The one by the motor is in the photos: square black plate, four bolts, adjusting bolt */
  var cBr = addPart('convbrg', 'Conveyor roller bearings (4)',
    'A bearing at each end of the head roller and the tail roller. Each has a square black plate held by four bolts. The bolt beside it moves the bearing to tighten the belt and keep it running straight.',
    'Grease them and listen for rumbling. Feel for heat after a run. Check the four bolts, the collar and the adjusting bolt are tight. Turn both sides by the same amount, or the belt will run to one side.', [0, 1.2, 0]);
  var bg = new THREE.Group(); cBr.add(bg); bg.position.copy(bed.position); bg.rotation.x = bed.rotation.x;
  function bearing(sx, face, y, z, tag) {
    function t(m) { m.userData.tag = tag; return m; }
    var X = function (d) { return sx * (face + d); }, HP = Math.PI / 2, in_ = z > 0 ? -1 : 1;
    t(box(bg, 0.07, 0.5, 0.5, M(0x1a1c1f), X(0.035), y, z));
    t(cyl(bg, 0.21, 0.21, 0.09, M(0x1a1c1f), X(0.11), y, z, 0, HP));
    if (tag !== 'headR') t(cyl(bg, 0.13, 0.13, 0.07, M(0x3a3d41, { metalness: 0.7 }), X(0.19), y, z, 0, HP));                                    /* collar. On the motor side the sprocket is here */
    [-0.19, 0.19].forEach(function (a) { [-0.19, 0.19].forEach(function (b) { t(cyl(bg, 0.035, 0.035, 0.05, M(0x9aa2a8, { metalness: 0.6 }), X(0.09), y + a, z + b, 0, HP)); }); });
    t(cyl(bg, 0.025, 0.025, 0.4, M(0x9aa2a8, { metalness: 0.7 }), X(0.07), y, z + in_ * 0.45, HP, 0));                                         /* adjusting bolt */
    t(cyl(bg, 0.045, 0.045, 0.05, M(0x9aa2a8, { metalness: 0.7 }), X(0.07), y, z + in_ * 0.64, HP, 0));
    if (tag !== 'headR') {                                                                                                                       /* yellow cover over the end of the shaft, open towards the adjusting bolt (photos) */
      t(box(bg, 0.03, 0.44, 0.42, M(PAINT), X(0.44), y, z - in_ * 0.1)); t(box(bg, 0.42, 0.44, 0.03, M(PAINT), X(0.22), y, z - in_ * 0.3));
      [-1, 1].forEach(function (k) { t(box(bg, 0.42, 0.03, 0.42, M(PAINT), X(0.22), y + k * 0.22, z - in_ * 0.1)); });
    }
    if (z < 0) [[0.62, 0.2], [0.8, 0.27], [0.62, -0.27], [0.8, -0.2]].forEach(function (q) { t(cyl(bg, 0.055, 0.055, 0.012, M(0x9aa2a8, { metalness: 0.6 }), X(0.008), y + q[1], z + in_ * q[0], 0, HP)); t(cyl(bg, 0.032, 0.032, 0.08, M(0x9aa2a8, { metalness: 0.6 }), X(0.045), y + q[1], z + in_ * q[0], 0, HP)); });
    t(box(bg, 0.14, 0.2, 0.05, M(PAINT), X(0.07), y, z + in_ * 0.42));                                                                           /* the lug it screws through */
  }
  bearing(1, XS + 0.1, HEAD_Y, 5, 'headR'); bearing(-1, XS - 0.005, HEAD_Y, 5, 'headL');
  /* the left side has a thicker plate at the top end too, with a folded edge above and below (photo of 23 Dec 2026) */
  slab(bed, [[3.25, -0.42], [5.3, -0.42], [5.5, -0.1], [5.42, 0.5], [5.2, 1.08], [3.25, 1.08]], 0.025, M(PAINT), -(XS - 0.02), null);
  box(bed, 0.14, 0.03, 1.95, M(PAINT), -(XS + 0.05), 1.08, 4.22); box(bed, 0.06, 0.03, 2.05, M(PAINT), -(XS + 0.02), -0.42, 4.27);
  box(bg, 0.02, 0.44, 0.26, M(PAINT), -(XS + 0.005), HEAD_Y, 5.42).userData.tag = 'headL';
  [-0.13, 0.13].forEach(function (d) { cyl(bg, 0.045, 0.045, 0.012, M(0x9aa2a8, { metalness: 0.6 }), -(XS + 0.02), HEAD_Y + d, 5.47, 0, Math.PI / 2).userData.tag = 'headL'; cyl(bg, 0.028, 0.028, 0.06, M(0x9aa2a8, { metalness: 0.6 }), -(XS + 0.045), HEAD_Y + d, 5.47, 0, Math.PI / 2).userData.tag = 'headL'; });
  bearing(1, XS - 0.025, TAIL_Y, -5, 'tailR'); bearing(-1, XS - 0.025, TAIL_Y, -5, 'tailL');

  /* drive chain (told by the user: on the outside of the side plate. The photos show the toothed wheel on the head shaft, without its chain): motor shaft to head roller shaft */
  var cCh = addPart('convchain', 'Conveyor drive chain and sprockets',
    'The chain that joins the hydraulic motor to the head roller. The motor turns one sprocket, and the chain turns the other one on the end of the head roller shaft. It runs on the outside of the side plate, under a yellow guard. Turn on See inside to see it.',
    'With the power locked out, check the chain is not slack or dry. Look for stiff links, hooked teeth, a loose sprocket or a missing key. Refit the guard before running. Keep plastic and wire out of it. Keep hands and loose clothing away when it runs.', [2.2, 1.0, 0]);
  var cg0 = new THREE.Group(); cCh.add(cg0); cg0.position.copy(bed.position); cg0.rotation.x = bed.rotation.x;
  var chainStep = (function () {
    var CX = XS + 0.32, P = 0.0785, NA = 11, NB2 = 13, ra = P * NA / (2 * Math.PI), rb = P * NB2 / (2 * Math.PI);
    var A = [3.9, 0.08], Bc = [5.0, HEAD_Y], path = loopPath(A, ra, Bc, rb), at = path.at, L = path.L, N = 2 * Math.round(L / P / 2), pitch = L / N;
    function join(list) {                                      /* one shape per link keeps it light */
      var pos = [], nor = [];
      list.forEach(function (g) { g = g.toNonIndexed(); pos.push.apply(pos, g.attributes.position.array); nor.push.apply(nor, g.attributes.normal.array); });
      var o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return o;
    }
    function linkGeo(w) {
      var a = new THREE.BoxGeometry(0.014, 0.05, pitch + 0.036), b = a.clone(); a.translate(w, 0, 0); b.translate(-w, 0, 0);
      var c = new THREE.CylinderGeometry(0.022, 0.022, 0.09, 10); c.rotateZ(Math.PI / 2); c.translate(0, 0, -pitch / 2); return join([a, b, c]);
    }
    var geo = [linkGeo(0.045), linkGeo(0.03)], mat = [M(0x5f666c, { metalness: 0.6 }), M(0xa3abb1, { metalness: 0.6 })], links = [];
    for (var i = 0; i < N; i++) { var m = new THREE.Mesh(geo[i % 2], mat[i % 2]); m.userData.tag = 'chain'; m.position.x = CX; cg0.add(m); links.push(m); }
    function wheel(n, rr, c, bore) {
      var g = new THREE.Group(); g.position.set(CX, c[1], c[0]); cg0.add(g);
      var t = new THREE.Mesh(gearGeo(n, rr, 0.035, 0.02), M(0x4a5056, { metalness: 0.6 })); g.add(t);
      cyl(g, bore * 1.45, bore * 1.45, 0.12, M(0x4a5056, { metalness: 0.6 }), 0, 0, 0, 0, Math.PI / 2);
      box(g, 0.125, 0.035, 0.035, M(0xc9a63a, { metalness: 0.5 }), 0, bore, 0);                       /* key */
      return g;
    }
    var wa = wheel(NA, ra, A, 0.055), wb = wheel(NB2, rb, Bc, 0.09);
    cyl(wb, 0.12, 0.12, 0.07, M(0x4a5056, { metalness: 0.6 }), 0.075, 0, 0, 0, Math.PI / 2);            /* hub on the outside (photo) */
    cyl(cg0, 0.055, 0.055, 0.2, M(0xb9bec3, { metalness: 0.7 }), CX + 0.03, A[1], A[0], 0, Math.PI / 2);   /* motor shaft */
    var S0 = 0;
    function pose(d) {
      S0 = (S0 + d) % (L * NA * NB2);
      links.forEach(function (m, k) {
        var p = at(k * pitch + S0), q = at((k + 1) * pitch + S0);
        m.position.z = (p[0] + q[0]) / 2; m.position.y = (p[1] + q[1]) / 2; m.rotation.x = -Math.atan2(q[1] - p[1], q[0] - p[0]);
      });
      wb.rotation.x = (S0 - path.s1) / rb - path.up; wa.rotation.x = (S0 - path.s3) / ra - path.dn;
    }
    pose(0);
    return function (belt) { pose(belt * rb / (HEAD_R + BT)); };         /* belt travel to chain travel: same shaft, different radius */
  })();

  /* the yellow guard over the chain, and the housing round the motor sprocket (photos of 23 Dec 2026). See inside shows the chain through it */
  (function () {
    var GM = panelMat(PAINT), ST = M(0x9aa2a8, { metalness: 0.6 }), HP = Math.PI / 2;
    function t(m) { m.userData.tag = 'guard'; return m; }
    t(box(cg0, 0.025, 0.78, 1.28, GM, XS + 0.63, 0.29, 4.72)); [-0.1, 0.68].forEach(function (y) { t(box(cg0, 0.52, 0.025, 1.28, GM, XS + 0.37, y, 4.72)); });
    t(box(cg0, 0.52, 0.78, 0.025, GM, XS + 0.37, 0.29, 5.36));                                /* closed at the top end, open at the motor */
    t(box(cg0, 0.02, 0.12, 1.3, GM, XS + 0.115, -0.16, 4.72)); t(box(cg0, 0.02, 0.7, 0.3, GM, XS + 0.115, 0.42, 5.5));      /* edges it is bolted by */
    [[-0.16, 4.2], [0.6, 5.52], [0.3, 5.52]].forEach(function (q) { t(cyl(cg0, 0.05, 0.05, 0.012, ST, XS + 0.13, q[0], q[1], 0, HP)); t(cyl(cg0, 0.03, 0.03, 0.07, ST, XS + 0.16, q[0], q[1], 0, HP)); });
    t(box(cg0, 0.36, 0.6, 0.025, GM, XS + 0.29, 0.02, 3.58)); t(box(cg0, 0.36, 0.025, 0.5, GM, XS + 0.29, 0.32, 3.82));      /* housing round the lower sprocket */
    t(cyl(cg0, 0.045, 0.045, 0.05, ST, XS + 0.26, -0.12, 3.55, HP, 0));
  })();

  /* conveyor pull-cord emergency stop (photos: cable along the side of the conveyor to a red e-stop switch at the hopper end) */
  var cEs = addPart('convestop', 'Conveyor pull-cord emergency stops (2)',
    'There is one on each side of the conveyor. A red cable runs along the side board through eyebolts to a yellow switch near the hopper. Pulling the cable anywhere, or pressing the red button on the switch, stops the machine. The blue knob beside the button resets it.',
    'Test both sides every shift, and pull each cable at several points. Check the eyebolts are secure, the cable is tight but not over-tight, and both switches have been reset after any trip. Keep cardboard and bottles away from the cable and switch, or it may not pull.', [0, 2.2, 0]);
  var eg = new THREE.Group(); cEs.add(eg);
  eg.position.copy(bed.position); eg.rotation.x = bed.rotation.x;
  [1, -1].forEach(function (sx) {
    var HP = Math.PI / 2, EX = XS + 0.2, SY = 1.68, SZ = -0.9, STL = M(0x888d93, { metalness: 0.7 }), YS = M(0xe0a800), BKS = M(0x1a1c1f), sd = sx > 0 ? 'R' : 'L';
    function t(tag, m) { m.userData.tag = tag + sd; return m; }
    function cy(z) { return SY + 0.02 + (1.93 - SY) * (z + 0.4) / 4.4; }        /* height of the cable: it drops a little towards the switch */
    function line(tag, pts, r, mat) { var m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (q) { return new THREE.Vector3(q[0] * (q[3] ? 1 : sx), q[1], q[2]); })), 80, r, 8, false), mat); m.castShadow = true; eg.add(m); return t(tag, m); }
    /* far end: an eyebolt through a small yellow tab */
    t('cord', box(eg, 0.3, 0.26, 0.03, M(PAINT), sx * (XS + 0.1), 1.9, 4.22));
    t('cord', cyl(eg, 0.02, 0.02, 0.32, STL, sx * EX, 1.94, 4.2, HP, 0)); t('cord', cyl(eg, 0.036, 0.036, 0.03, STL, sx * EX, 1.94, 4.26, HP, 0));
    var r0 = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 16), STL); r0.position.set(sx * EX, 1.94, 4.0); r0.rotation.y = HP; eg.add(t('cord', r0));
    [3.45, 1.9, 0.5].forEach(function (z) {
      t('cord', cyl(eg, 0.02, 0.02, 0.24, STL, sx * (EX - 0.14), cy(z), z, 0, HP));
      var er = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 16), STL); er.position.set(sx * EX, cy(z), z); eg.add(t('cord', er));
    });
    line('cord', [[EX, 1.94, 3.96], [EX, cy(2), 2], [EX, cy(-0.4), -0.4]], 0.014, M(0x8e2a24, { roughness: 0.6 }));
    t('cord', cyl(eg, 0.024, 0.024, 0.12, STL, sx * EX, 1.935, 3.88, HP, 0));                       /* cable clamp */
    /* the switch: a long yellow box, a red button with a blue reset knob, and the arm the cable pulls */
    t('sw', box(eg, 0.05, 0.34, 0.66, YS, sx * (XS + 0.03), SY, SZ + 0.05));
    t('sw', box(eg, 0.24, 0.24, 0.5, YS, sx * (EX - 0.02), SY, SZ));
    t('sw', cyl(eg, 0.065, 0.065, 0.2, YS, sx * EX, SY + 0.01, SZ + 0.34, HP, 0)); t('sw', cyl(eg, 0.05, 0.05, 0.1, BKS, sx * EX, SY + 0.015, SZ + 0.47, HP, 0));
    var r1 = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.014, 8, 16), BKS); r1.position.set(sx * EX, SY + 0.02, SZ + 0.53); r1.rotation.y = HP; eg.add(t('sw', r1));
    t('sw', cyl(eg, 0.05, 0.05, 0.1, M(0xc62828, { roughness: 0.4 }), sx * (EX + 0.13), SY + 0.02, SZ + 0.02, 0, HP)); t('sw', cyl(eg, 0.085, 0.085, 0.05, M(0xc62828, { roughness: 0.4 }), sx * (EX + 0.2), SY + 0.02, SZ + 0.02, 0, HP));
    var bl = t('sw', cyl(eg, 0.07, 0.07, 0.05, M(0x2369b8, { roughness: 0.5 }), sx * (EX + 0.12), SY - 0.01, SZ - 0.1, 0, HP)); bl.geometry = new THREE.CylinderGeometry(0.075, 0.075, 0.05, 3);
    [-0.2, 0.2].forEach(function (a) { [-0.08, 0.08].forEach(function (b) { t('sw', cyl(eg, 0.014, 0.014, 0.01, STL, sx * (EX + 0.103), SY + b, SZ + a, 0, HP)); }); });
    t('sw', cyl(eg, 0.045, 0.045, 0.1, STL, sx * EX, SY - 0.17, SZ - 0.1, 0, 0));                   /* cable gland */
    /* its orange cable, clipped along the joint, down the side plate. The left one crosses under the frame, and both run along the right side to the splice box (photos of 23 Dec 2026) */
    var P = XS + 0.03, path = [[EX, SY - 0.2, SZ - 0.1], [EX - 0.04, 1.3, -0.95], [P, 1.08, -0.72], [P, 0.97, -0.3], [P, 0.97, 0.1], [P + 0.09, 1.1, 0.7], [P + 0.09, 1.13, 1.6], [P + 0.06, 1.12, 2.55], [P, 0.7, 2.8], [P, 0.1, 3.08], [P, -0.38, 3.12]];
    if (sx < 0) path.splice(-2, 2, [P + 0.03, 0.3, 3.4], [P + 0.04, -0.1, 3.9], [P + 0.05, -0.38, 4.14], [P - 0.12, -0.51, 4.2], [-1.4, -0.53, 4.2, 1], [1.4, -0.53, 4.05, 1], [XS - 0.08, -0.51, 3.95, 1], [XS + 0.03, -0.49, 4.0, 1]); else path.push([P, -0.47, 3.3], [P + 0.02, -0.46, 3.6], [P + 0.03, -0.45, 4.0]);
    line('lead', path, 0.016, M(0xd9692a, { roughness: 0.6 }));
    [[1.08, -0.72], [1.12, 0.75], [1.12, 2.55]].forEach(function (q) { t('lead', cyl(eg, 0.024, 0.024, 0.03, BKS, sx * (P + (q[1] > 0 ? 0.08 : 0)), q[0], q[1], HP, 0)); });
    var q0 = onBed(sx < 0 ? -0.49 : -0.45, 4.0), dd = sx * 0.025, run = [[XS + 0.03, q0[0], q0[1]], [2.68, 5.33 + dd, -3.9], [2.7, 5.62 + dd, -3.45], [2.7, 5.68 + dd * 2, -2.95], [2.74, 5.9 + dd * 2, -2.45], [2.95, 6.22 + dd, -2.2], [3.24, 6.3 + dd, -1.95], [3.38, 6.5, -1.3 + dd], [3.37, 7.1, -1.12 + dd], [3.42, 7.62, -0.88]];
    var rt = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run.map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]); })), 90, 0.016, 8, false), M(0xd9692a, { roughness: 0.6 })); rt.castShadow = true; cEs.add(t('lead', rt));
  });
  label(bed, 0.95, 0.2, lbLoad, -(BW / 2 + 0.182), 0.8, 0.55, '-x');
  label(bed, 0.8, 0.3, lbMakerW, -(BW / 2 + 0.162), 1.38, 1.25, '-x');

  /* feed hopper: wide at the tail end of the belt, narrowing to belt width (manual p.37 plan view) */
  var hop = addPart('hopper', 'Feed hopper',
    'The wide hopper at the low end of the conveyor. Bottles are dumped in here and collect, then the belt cross-slats pick them up and carry them up the incline to the rear loading chute.',
    'Check the hopper walls for bends or sharp edges, clear jammed bottles and wire, and keep the area around the tail roller clean.', [0, 0.2, -9.0]);
  var hp = new THREE.Group(); hop.add(hp);
  hp.position.copy(bed.position); hp.rotation.x = bed.rotation.x;
  /* straight boards standing on the conveyor frame, with a wider flared rim bolted round the top (photos of 23 Dec 2026) */
  var HZ0 = -4.55, HZ1 = -1.2, HW0 = 6.4, HX = BW / 2 + 0.09, HY1 = 1.75, HY2 = 2.55, HZT = -5.15;
  function sheet(a, b, c, d) {                                   /* a flat four-cornered sheet, seen from both sides */
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([].concat(a, b, c, a, c, d), 3)); g.computeVertexNormals();
    var mt = M(PAINT); mt.side = THREE.DoubleSide; var m = new THREE.Mesh(g, mt); m.castShadow = m.receiveShadow = true; hp.add(m); return m;
  }
  function edge(a, b) { var m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, Math.sqrt(Math.pow(b[0] - a[0], 2) + Math.pow(b[1] - a[1], 2) + Math.pow(b[2] - a[2], 2))), M(PAINT_DK)); m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); hp.add(m); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()); return m; }
  var HO = HW0 / 2, NB = [HX, HY1, HZ1], TB = [HX, HY1, HZ0], NT = [HX + 0.06, 2.1, HZ1], TT = [HO, HY2, HZT];
  [1, -1].forEach(function (sx) {
    function f(p) { return [p[0] * sx, p[1], p[2]]; }
    box(hp, 0.07, 0.85, HZ1 - HZ0, M(PAINT), sx * HX, 1.33, (HZ0 + HZ1) / 2);
    box(hp, 0.16, 0.95, 0.06, M(PAINT), sx * (HX + 0.09), 1.3, HZ0 + 0.03);                 /* folded edge at the tail end */
    sheet(f(NB), f(TB), f(TT), f(NT)); edge(f(NT), f(TT));
    [-4.4, -3.5, -2.6, -1.7].forEach(function (z) { cyl(hp, 0.04, 0.04, 0.05, M(0x9aa2a8, { metalness: 0.6 }), sx * (HX + 0.05), HY1 - 0.07, z, 0, Math.PI / 2); });
  });
  sheet([-HX, HY1, HZ0], [HX, HY1, HZ0], TT, [-HO, HY2, HZT]); edge([-HO, HY2, HZT], TT);
  /* heap of bottles */
  var hrnd = 7;
  function rnd() { hrnd = (hrnd * 16807) % 2147483647; return hrnd / 2147483647; }
  if (opt.bottles !== false) [[0x9ec9e8, 55], [0x6cb36a, 40], [0xe8eef2, 45]].forEach(function (c) {
    var im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 8), M(c[0]), c[1]);
    var d = new THREE.Object3D();
    for (var i = 0; i < c[1]; i++) {
      var zz = HZ0 + 0.2 + rnd() * 2.6, t = (zz - HZ0) / 3;
      var wmax = HX - 0.3, hmax = 1.15 * (1 - t * 0.85);
      d.position.set((rnd() * 2 - 1) * wmax, 0.62 + rnd() * hmax, zz);
      d.rotation.set(rnd() * 3.1, rnd() * 3.1, rnd() * 3.1);
      d.updateMatrix(); im.setMatrixAt(i, d.matrix);
    }
    hp.add(im);
  });

  /* power unit: rebuilt from the manual (p.28 photos and numbered parts list) plus your photos */
  var SIL = 0xaeb5bb, GREY = 0x7e8c97, GREY_DK = 0x5d6872, VALVE = 0x1f2226;
  function pu(id, num, name, desc, check, explode, anchor) {
    var g = addPart(id, name, desc, check, explode);
    parts[id].group_ = 'power'; parts[id].num = num; parts[id].anchor = new THREE.Vector3(anchor[0], anchor[1], anchor[2]);
    return g;
  }
  function eu(id, item, name, pn, desc, check, explode, anchor) {
    var g = addPart(id, name, desc, check, explode);
    parts[id].group_ = 'elec'; parts[id].num = 'E' + item; parts[id].anchor = new THREE.Vector3(anchor[0], anchor[1], anchor[2]);
    parts[id].pn = pn;
    parts[id].ref = 'Item ' + item + ' in the electrical box on power unit drawing, manual page 43 (Illustration 4, serial T60XDRC-0342 and later).';
    return g;
  }
  /* the unit itself is drawn in power-unit-detail.js from the site photos; each piece goes under its part here */
  var PU = PowerUnitDetail.build(THREE), PUX = -1.0, PUZ = -4.8;      /* on the floor behind the chute box, under the conveyor (photos of 1 June 2026). Exact distances are not measured. BalerSections.UNIT must match */
  function placeUnit() {
    Object.keys(PU.parts).forEach(function (id) {
      var d = PU.parts[id], own = {}, w = new THREE.Group();
      /* own materials for each part, so lighting one up does not light the others */
      d.group.traverse(function (o) {
        if (!o.isMesh) return;
        var m = own[o.material.uuid];
        if (!m) { m = own[o.material.uuid] = o.material.clone(); }
        o.material = m;
      });
      if (id === 'pu_elec') d.group.traverse(function (o) { for (var q = o; q; q = q.parent) if (o.isMesh && (o.userData.tag === 'shell' || q === PU.doors[0])) { var c = o.material.clone(); o.material = c; panelMats.push(c); break; } });
      w.position.set(PUX, 0, PUZ); w.add(d.group); parts[id].group.add(w);
      parts[id].anchor = d.at.clone().add(w.position);
    });
    setBox('front');
  }
  /* the two versions of the electrical box. Hidden shapes also move to a layer that clicks do not reach */
  var boxVer = 'front', boxCopies = [];
  function showVer(o, on) { o.visible = on; o.traverse(function (m) { if (m.isMesh) m.layers.set(on ? 0 : 31); }); }
  function setBox(v) {
    boxVer = v;
    Object.keys(PU.parts).forEach(function (id) {
      PU.parts[id].group.traverse(function (o) { if (o.userData.ver) showVer(o, o.userData.ver === v); });
      parts[id].anchor = (v === 'front' && PU.alt[id] || PU.parts[id].at).clone().add(new THREE.Vector3(PUX, 0, PUZ));
    });
    boxCopies.forEach(function (c) { showVer(c.g, c.ver === v); });
  }
  function hose(parent, pts, r, color) {
    var curve = new THREE.CatmullRomCurve3(pts.map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]); }));
    var t = new THREE.Mesh(new THREE.TubeGeometry(curve, 130, r, 10, false), M(color || 0x111214, { roughness: 0.8, metalness: 0.1 }));
    t.castShadow = true;
    t.userData.curve = curve;
    parent.add(t);
    return t;
  }

  /* 1 oil tank (with skid and round access cover) */
  var pTank = pu('pu_tank', '1', 'Oil tank',
    'The grey steel reservoir the whole power unit sits on. It holds the hydraulic oil (Harmony lists a 100 gallon reservoir) and carries the motor, pump and valves on its top. A round access cover on each end comes off for cleaning.',
    'Check the oil level at the sight gauge, look for leaks or weeping at the seams and cover, and keep the top and sides clean so leaks show up.', [0, -0.4, 0], [6.4, 1.15, -2.35]);

  pu('pu_skid', 'K', 'Skid with end braces',
    'The steel floor the motor, pumps and tank stand on. The unit sits on the floor behind the baler, under the conveyor. A sloping brace at each end ties it to the top of the tank. The slots in the ends are for forklift forks, and the lugs are for lifting it.',
    'Look for cracked welds, bent braces and oil lying on the floor plate. Keep bottles and rubbish off it, because they block the air to the motor.', [0, -0.4, 0], [0, 0, 0]);
  parts.pu_skid.ref = 'In your photos of the power unit. The manual gives it no number. Its place under the conveyor is from your photos, but the exact distances are not measured.';
  pu('valve_mid', 'X', 'Middle valve (use not confirmed)',
    'A solenoid valve on its own small block, between the cooler and the valves by the return filter. It is clear in your photos, but nothing in them or in the manual shows what it runs.',
    'Find out what it runs before working on it: follow its hoses, or watch which one moves when its coil lights. Check the coil plugs are dry and look for oil at the base.', [0, 2.4, 1.2], [0, 0, 0]);
  parts.valve_mid.ref = 'In your photos of the power unit (back and right side). Not in the manual drawings.';

  /* 2 sight gauge */
  var pSight = pu('pu_sight', '2', 'Oil tank sight gauge',
    'A vertical gauge on the motor side of the tank, at the electrical box end, that shows how much oil is in it.',
    'Read the level with the press at the top. Top up if it is low and look into why. Milky or dark oil needs attention.', [-0.5, 0, 1.2], [4.95, 1.0, -2.3]);

  /* 12 suction filter */
  var pFilt = pu('pu_filter', '12', 'Suction line, shut-off valve and filter',
    'The large line that brings oil from the bottom of the tank, behind the motor, to the pump. It has a lever valve to close it for repairs. The suction filter is where the line leaves the tank.',
    'The valve must be fully open before the motor is started: running with it closed ruins the pump. Check for leaks and replace the filter on schedule. A noisy pump can mean a blocked suction filter.', [-1.4, 0, 0], [4.45, 1.1, -3.5]);

  /* motor (not numbered in the manual list) + 10 nameplate + 6 wiring */
  var pMotor = pu('pu_motor', 'M', 'Electric motor',
    'The large electric motor that drives the hydraulic pump. It sits on two rails on the skid beside the tank, with a slotted fan cover on the electrical box end.',
    'Keep the fan cowl clear of dust and bottles, listen for bearing noise, feel for excess heat, and check the mounting bolts.', [-0.8, 1.6, 0], [5.4, 1.3, -5.5]);

  var pName = pu('pu_nameplate', '10', 'Motor nameplate',
    'The metal plate on the motor with its rating: voltage, current, speed and phase.',
    'Check that the plate is there and readable. Use it to confirm the supply voltage and to size replacement parts.', [-0.8, 2.6, 1.5], [5.45, 1.0, -5.0]);

  var pWire = pu('pu_wiring', '6', 'Motor rotation wiring',
    'The motor power leads and conduit from the motor terminal box to the electrical enclosure. Swapping two leads reverses the motor direction.',
    'The motor must turn the same way as the arrow on the pump or motor. If the press is weak or the pump is noisy at first start-up, check rotation. Look for chafed conduit and loose connectors.', [-0.4, 2.0, -1.2], [5.95, 1.9, -5.2]);

  /* bell housing and coupling (manual ill. 7, items 6-9) */
  var pBell = pu('pu_coupling', 'B', 'Bell housing and coupling',
    'The cone-shaped adapter that bolts the pump to the motor. Inside it a flexible coupling (a rubber spider between two coupling halves) joins the motor shaft to the pump shaft.',
    'Listen for rattling or whining at start-up. A worn spider makes the pump noisy and can let the coupling fail, so replace it at the first sign of wear. Keep the cover bolts tight.', [-0.2, 1.8, 0], [6.5, 1.3, -5.5]);

  /* 11 main piston pump */
  var pPump = pu('pu_pump', '11', 'Hydraulic pump (main piston pump)',
    'The main piston pump bolted to the bell housing. It pushes oil from the tank to the main manifold and on to the cylinder. A small secondary pump is mounted on its back.',
    'Look for leaks at the shaft and fittings, listen for whining or knocking, and check the mounting bolts.', [0.8, 1.2, 0], [6.95, 1.3, -5.5]);

  var pPump2 = pu('pu_pump2', 'S', 'Secondary pump',
    'The small pump on the back of the main pump. It supplies the secondary manifold, which runs the rear chute cylinder.',
    'Look for leaks at the fittings and listen for noise. If the rear chute is slow or will not move, check this pump and its relief valve.', [1.6, 1.4, 0], [7.8, 1.2, -5.5]);

  /* valve block B (rear chute side): 3 rear chute relief + 8 directional valve */
  var pRelB = pu('pu_relief_chute', '3', 'Rear chute relief valve',
    'A pressure-limiting valve on the rear-chute circuit. The manual says to adjust it so the pressure gauge always reads 800 psi.',
    'Only adjust with the gauge fitted and with the right training. Set the gauge to 800 psi. Look for leaks around the lock nut and fittings.', [0, 1.6, 1.8], [6.0, 2.2, -2.75]);

  var pDirB = pu('pu_dir_b', '8', 'Directional valve (chute)',
    'The solenoid-operated valve that sends oil to open or close the rear chute door. It is the one with the red plate. The two end coils move the spool.',
    'Check the coil connectors for moisture and damage, look for leaks at the base, and check the valve works when the chute is asked to move.', [0, 2.4, 1.2], [6.3, 2.5, -2.9]);

  var pDirC = pu('pu_dir_conv', '8', 'Directional valve (conveyor)',
    'The solenoid valve that runs the conveyor. It is the top one of the stack by the return filter. It has its own two hoses to the conveyor drive motor. Which way it shifts decides whether the belt runs forward or stops.',
    'Check the coil connectors for moisture and damage, look for leaks at the base and at the two hose fittings, and check it shifts when the conveyor is started.', [-0.6, 2.4, 1.2], [5.4, 2.5, -2.9]);

  /* valve block A (main cylinder side): 4 relief, 5 regen, 8 directional, gauge */
  var pRelA = pu('pu_relief_main', '4', 'Main cylinder relief valve',
    'The valve that caps the pressure sent to the main cylinder. The manual says to adjust it so the pressure gauge always reads 3000 psi.',
    'Only adjust with the gauge fitted and with the right training. Set the gauge to 3000 psi while the press is stalled. Look for leaks at the lock nut and fittings.', [0.6, 1.6, 1.8], [7.55, 2.1, -2.65]);

  var pRegen = pu('pu_regen', '5', 'Regen valve cartridge',
    'A cartridge valve in the main-cylinder manifold. It lets oil from the rod side join the pump flow so the press moves faster on the way down.',
    'Look for leaks around the cap. Service it only with the correct tools and parts, because a faulty regen valve makes the press slow or weak.', [0.6, 1.0, 1.8], [7.7, 1.75, -3.1]);

  var pDirA = pu('pu_dir_a', '8', 'Directional valve (main)',
    'The main solenoid valve that decides whether the cylinder moves the press down or up.',
    'Check the coil connectors for moisture and damage, look for leaks at the base, and listen for it shifting when the press changes direction.', [0.6, 2.4, 1.2], [7.25, 2.5, -2.9]);

  /* 9 descent breather */
  var pBreath = pu('pu_breather', '9', 'Descent breather connection',
    'The air breather on top of the tank. It lets air in and out as the oil level rises and falls, and filters it.',
    'It must be fitted before the machine is run. Make sure it is not blocked, clean it, and replace it if it is over a year old or cannot be cleaned.', [1.2, 1.5, 0.8], [8.0, 2.05, -2.75]);

  /* oil cooler (from your photos, not in the manual list) */
  var pCool = pu('pu_cooler', 'C', 'Oil cooler and fan',
    'The radiator-style oil cooler, seen in your photos. It sits on a bracket on top of the tank beside the electrical enclosure, with its fins facing the motor and its fan and fan motor on the baler side. The fan blows air through the fins to take heat out of the oil.',
    'Keep the fins clear of dust and plastic, check the fan runs and the guard is fitted, and look for oil leaks at the hose connections.', [1.6, 1.4, 0], [7.0, 2.9, -4.1]);

  /* electrical enclosure on posts (manual ill. 4, p.43 and photo p.32) */
  var pElec = pu('pu_elec', '10', 'Electrical box (enclosure)',
    'The grey control cabinet on two posts, on top of the tank at the motor fan end. It holds the PLC, power supply, motor starter, safety relays and the rest of the power unit electrics. The inside is drawn from your video. The main disconnect handle is on the door, and you have two versions of the box: one has the lamp, key switch, selector and emergency stop on the left side, and the other has them on the door. Use the Box buttons on the front button to switch between them. The inside is the same. The door opens with the Open enclosure door button. The Enclosure view button moves in close and opens it.',
    'Keep the door closed and sealed, and keep the vents clear. Open it only with the power locked out. Look for water, dust, loose or burnt wiring.', [-0.4, 2.4, -1.5], [5.45, 4.2, -4.3]);
  parts.pu_elec.group_ = 'elec'; parts.pu_elec.num = 'E10';
  parts.pu_elec.pn = 'Electrical box T60XD-9136 · electrical panel (back plate) T60XD-9137';
  parts.pu_elec.ref = 'Items 10 and 15 on manual page 43 (Illustration 4, serial T60XDRC-0342 and later).';

  var encDoor = PU.doors[0];

  /* the inside of the box is drawn in power-unit-detail.js from the owner's video. Parts the manual does not list get a letter */
  function ev(id, letter, name, pn, desc, check, explode) { var g = eu(id, letter, name, pn, desc, check, explode, [5.4, 3.5, -4.3]); parts[id].ref = 'In your video of the electrical box. The manual does not list it.'; return g; }
  eu('pu_e_rail', '95', 'DIN rails (3)', 'N60STD-9465 (8 in; the manual lists 2)',
    'The slotted metal rails across the white back plate. Nearly everything in the box clips onto them. Your video shows three.',
    'Check they are firmly screwed to the plate and not rusty or bent.', [-0.3, 0, 0], [5.45, 3.85, -4.4]);
  eu('pu_e_plc', '5', 'PLC (programmable controller)', 'Allen-Bradley, read off the front in your video. The manual lists PLC H60-9119 and memory module H60-9120. Check the label on the side before ordering',
    'The small computer that runs the baler. It reads the switches and photo eye, and turns the valves and the motor on and off. The small lights on the front show which inputs and outputs are on.',
    'Look for steady status lights on the left. If the baler acts oddly, check which input lights are on first. With the power locked out, check the plugs underneath are seated. Do not change the program without a backup.', [-1.5, 0.3, 0.3], [5.15, 4.2, -4.3]);
  eu('pu_e_disc', '100', 'Main disconnect, shaft and handle', 'Disconnect/shaft/handle N60STD-9470 \u00b7 shaft only N60STD-9466 \u00b7 handle only N60STD-9479',
    'The main power switch. The block is at the top left of the back plate, a shaft reaches forward to the door, and the red handle on its yellow ring is on the front of the door. The heavy supply cables land on top of the block.',
    'Use it to lock out the baler. The top of the block stays live even when it is off. Check the handle turns easily, can take a padlock, and that the shaft is not loose.', [-1.2, 0.4, -0.3], [6.3, 4.2, -4.3]);
  eu('pu_e_term', '20', 'Terminal blocks', 'Double-stack blocks HBCB05-9188 (16) \u00b7 double 1-circuit H60XL-9189 (9) \u00b7 end cap HBCB05-9189 \u00b7 anchors N60STD-9202 (2) \u00b7 3-way jumper N60STD-9206 \u00b7 2-way jumper N60STD-9205',
    'The long numbered strip near the bottom where the wires from the switches, valves and motor land. The yellow piece at the left joins neighbouring blocks.',
    'With power locked out, check every screw is tight and no wire is loose, burnt or damp. Keep the wire numbers readable.', [-1.4, -0.3, 0], [5.3, 3.5, -4.3]);
  eu('pu_e_fuse', '45', 'Circuit breaker and fuse blocks', 'Read the label before ordering. The manual lists fuse holders M72-9402 (208/230 V) or M72-9417 (460 V), and 2 A fuse M72-9403',
    'The grey breaker with the blue switch, and two black blocks beside it marked 5A and 4A. They protect the control circuit. The two black blocks look like fuse holders.',
    'If there is no control power, check the breaker is up and the fuses are good. Find out why one tripped or blew before you reset or replace it. Fit only the same size.', [-1.4, 0.4, 0], [6.05, 3.6, -4.3]);
  eu('pu_e_trans', '55', 'Power supply, 24 volts (PWS)', 'Allen-Bradley 1606-XLS, DC 24 V 20 A, read off the front in your video. The manual lists a transformer here, M72-9407',
    'Turns the mains into the 24 volts that the PLC, sensors and relays run on. The manual shows a transformer in its place.',
    'The green DC OK light must be on. If it is out, check the breaker first. Keep the vents on top clear of dust and wires.', [-1.5, 0.5, 0.2], [6.0, 2.9, -4.3]);
  eu('pu_e_starter', '125', 'Motor starter (contactor)', 'Marked CNC CJX2-D80 11 in your video. The manual lists V72HS-9603 (208/230 V) or V72HS-9601 (460 V)',
    'The big switch that sends power to the motor when the PLC calls for it. It closes with a clunk when the motor starts.',
    'With power locked out, look for burnt contacts, discoloured terminals and loose cables. Replace it if it chatters.', [-1.5, 0, -0.3], [4.95, 3.2, -4.3]);
  eu('pu_e_overload', '130', 'Motor overload (reset)', 'Marked 80363 in your video. The manual lists V72HS-9604 (208/230 V) or V72HS-9602 (460 V)',
    'Protects the motor. It hangs under the starter and trips if the motor draws too much current for too long. The red-orange button at its right end is the one pointed to in your video.',
    'If it keeps tripping, find the cause (blocked baler, low voltage, bad bearing) rather than just resetting it. With power locked out, check the setting matches the motor nameplate.', [-1.5, -0.4, -0.3], [4.95, 2.65, -4.3]);
  eu('pu_e_lug', '135', 'Ground lug', 'M60HP-9644 (the manual lists 2)',
    'The copper lug on the left wall where the heavy ground cable is bolted to the box. It looks like one of the two lugs in the manual.',
    'With power locked out, check it is tight, clean and not green or rusty. A loose ground is a shock hazard.', [-0.9, -0.5, -0.5], [5.4, 2.7, -4.3]);
  ev('pu_e_relay', 'A', 'Small contactor (KM 194)', 'Marked Type CI 4-9 in your video',
    'A small switch the controls use to turn another circuit on and off. It has a yellow tag, KM 194. The video does not show what it feeds.',
    'With power locked out, look for burnt or loose terminals. Listen for a clean click when it pulls in.', [-1.3, 0.1, 0]);
  ev('pu_e_safety', 'B', 'Safety relays (SR1 and SR2)', 'Read the label on the side before ordering',
    'Two red relays that watch the safety circuit, such as the emergency stops and door switches. If one of those opens, they cut the power to the controls that move the machine. The video does not show which circuit each one watches.',
    'All the lights on both should be on when the baler is ready. If one is dark, look for a pressed emergency stop or an open door before you blame the relay. Never bypass them.', [-1.5, 0.1, 0.1]);
  ev('pu_e_outrel', 'C', 'Slim relays (row of 12)', 'Read the label on the side before ordering',
    'A row of slim plug-in relays at the right end of the terminal strip, each with a small green light. They most likely pass the PLC outputs on to the valves.',
    'The green light comes on when the relay is on. If a valve does not work but its PLC light is on, check this relay.', [-1.4, -0.3, 0.3]);
  ev('pu_e_phase', 'D', 'Three phase voltage monitor', 'ICM Controls ICM450A, read off the front in your video',
    'The blue unit on the right wall of the box. It watches the three supply phases and stops the motor if one is missing, too low, too high or in the wrong order.',
    'The green LOAD ENERGIZED light should be on. If the red light by the FAULT button is on or flashing, press FAULT to read why. Do not turn up its limits to stop it tripping.', [-0.9, 0.3, 0.9]);
  ev('pu_e_wires', 'E', 'Wiring', null,
    'The heavy cables on the left bring in the supply and feed the motor. The small dark blue wires are the controls. The model shows the main runs only, and simplified, so do not use it to trace a wire.',
    'With power locked out, look for melted, rubbed or loose wires, and keep the wire numbers on.', [-0.2, 0, 0]);

  var eLed = eu('pu_e_led', '120', 'Power-on lamp (white LED)', 'White LED assembly HBCB05-9506 · legend plate N60STD-9491 (POWER ON)',
    'The white lamp marked POWER ON. It is on the left side of one version of the box and on the door of the other. It lights when the control power is on.',
    'If it is out, check the lamp and the fuses before assuming power is off. Treat the cabinet as live until it is locked out.', [-2.0, 0.4, -1.2], [4.55, 3.95, -4.3]);

  var eKey = eu('pu_e_key', '60', '3-position key switch', 'TB04-9444 · legend plate N60STD-9497 (START-ON-OFF)',
    'The keyed switch, on the left side of one version of the box and on the door of the other. The key turns the power unit between START, ON and OFF (the door version says RUN instead of ON) so only authorised people can run it.',
    'Take the key out when the machine is locked out. Check the switch clicks into each position and the key is not worn or broken.', [-2.0, 0.2, -1.2], [4.55, 3.7, -4.3]);

  var eSel = eu('pu_e_sel', '110', '2-position selector', 'TB04-9496 · legend plate TB04-9462 (OFF-ON)',
    'A two-position selector switch. On the box with the buttons on the door it is marked CONV, OFF and ON, so it turns the conveyor on and off. On the box with side buttons it is only marked OFF and ON.',
    'Check it turns firmly and stays where you put it, and the legend plate is readable.', [-2.0, 0, -1.2], [4.55, 3.45, -4.3]);

  var eStop = eu('pu_e_stop', '65', 'Emergency stop button (red push button)', 'Red push button TB04-9452 · legend plate TB04-9459 (EMERG. STOP)',
    'The big red mushroom button, on the left side of one version of the box and on the door of the other. Pressing it stops the baler right away.',
    'Test it at the start of each shift: press it, the machine must stop. Check it latches and releases properly and the legend is readable.', [-2.0, -0.4, -1.2], [4.5, 3.2, -4.3]);

  var eContact = eu('pu_e_contact', '70', 'Contact blocks and bases (70, 75, 80)', 'Contact base with 1 NO TB04-9455 (qty 2) · 1 NC contact block TB04-9456-F · contact base with 1 NC TB04-9456',
    'The small switch blocks clipped on the back of the key switch, selector and emergency stop. They sit just behind the buttons, on the side wall or on the door. They make or break the circuit when the front switch is turned or pressed. NO means normally open, NC means normally closed.',
    'With power locked out, check they are clipped firmly to the switch and the wires are tight. A stop button that does not break its NC contact is a safety fault.', [-1.6, 0, -1.2], [4.85, 3.45, -4.3]);
  function eph(id, letter, name, pn, desc, check, explode) { ev(id, letter, name, pn, desc, check, explode); parts[id].ref = 'In your photos of the electrical box. The manual does not list it.'; }
  eph('pu_e_reset', 'F', 'Reset button (blue)', null,
    'The blue button marked RESET. Only the box with the buttons on the door has it. It most likely resets the safety relays after an emergency stop, but the photo does not show what it is wired to.',
    'Make sure everyone is clear before you press it. It should spring back. If the baler will not restart after an emergency stop, release the red button, press this once and check the lights on the safety relays.', [-1.6, -0.3, 0]);
  eph('pu_e_tog', 'G', 'Unmarked switches', null,
    'A small toggle switch with no label, seen on both versions of the box. The box with side buttons also has a black selector with no label, just under the emergency stop. The photos do not show what they do.',
    'Find out what each one does and put a label on it, so nobody has to guess.', [-1.6, -0.5, -1.0]);

  var eHour = eu('pu_e_hour', '117', 'Hour meter', 'SSHB-9503',
    'A small round meter. On the box with side buttons it is low on the side nearest the baler. On the other version it is in the middle of the door. It counts the hours the machine has run. Use it to schedule servicing.',
    'Read it and log it when you do your PMs, so servicing is by hours run rather than guesswork.', [0, 2.8, -1.2], [5.45, 4.25, -4.3]);

  /* return filter (tank assembly, manual ill. 10) */
  var pRet = pu('pu_return', 'R', 'Return filter',
    'The canister on top of the tank that cleans the oil as it flows back to the tank from the valves. It has a replaceable cartridge under the round cover.',
    'Change the cartridge on the schedule or when the filter gauge or indicator says it is clogged. Look for oil weeping around the cover and bolts.', [-1.0, 2.0, 1.0], [5.2, 2.75, -2.85]);

  /* pressure gauges (control valves, manual ill. 9) */
  var pGauge = pu('pu_gauges', 'G', 'Pressure gauges (2)',
    'One gauge on each valve block. They show the pressure the relief valves are set to: 800 psi on the rear chute side and 3000 psi on the main cylinder side.',
    'Read them while the press works. A gauge that is cracked, stuck or reads zero when it should not needs replacing, because the relief valves are set against it.', [0, 1.0, 2.2], [6.7, 2.45, -2.55]);

  /* 7 hoses on the power unit */
  var pHose = pu('pu_hoses', '7', 'Hydraulic hoses (on the unit)',
    'The braided hoses that link the pump, the valve blocks and the tank. The long hoses to the cylinder are listed separately as Hydraulic hoses.',
    'Inspect for leaks, chafing, bulges and damage (the manual says to inspect for leaks and damage). Replace any hose that is cracked or weeping.', [0, 3.0, 0.8], [6.55, 2.55, -3.1]);

  /* hoses */
  var hoses = addPart('hoses', 'Hydraulic hoses',
    'Two big hoses carry oil between the power unit\u2019s main manifold and the main cylinder: EXTEND (manifold port A) and RETRACT (port B), with 1-1/4 in and 1 in hoses on the cylinder fittings.',
    'Look for chafing, bulges, leaks and loose fittings. Check the EXTEND and RETRACT labels are still readable, so the hoses are never swapped.', [2.2, 2.2, 0]);
  /* each hose goes from the cylinder to the bracket at the top rear corner, down the side of the chute box to the bracket at its back edge, where the two
     cross, then into a low loop and up to the manifold (photos of 23 Dec 2026) */
  var PORT = PUZ + 1.02;
  [[PUX - 0.03, [[0.78, 8.3, 0.1], [0.92, 8.8, -0.3], [0.95, 9.05, -0.95], [0.1, 9.1, -1.6], [-1.4, 8.72, -2.1], [-2.4, 8.36, -2.2], [-2.85, 8.3, -2.19], [-2.98, 7.98, -2.45], [-2.94, 7.1, -2.98], [-2.96, 6.2, -3.38],
      [-3.06, 5.42, -3.62], [-3.05, 3.9, -3.44], [-2.75, 1.8, -3.38], [-2.3, 0.62, -3.35], [-1.6, 0.48, -3.3], [PUX - 0.18, 1.1, -3.3], [PUX - 0.03, 1.85, -3.36], [PUX - 0.03, 2.24, -3.52]]],
   [PUX + 0.27, [[0.78, 13.5, -0.1], [0.92, 14.0, -0.3], [0.75, 14.1, -0.95], [-0.3, 13.3, -1.5], [-1.3, 11.2, -1.8], [-2.05, 9.3, -1.95], [-2.45, 8.66, -1.92], [-2.85, 8.52, -1.89], [-3.13, 8.4, -2.05], [-3.2, 7.3, -2.6], [-3.02, 6.2, -3.12],
      [-2.86, 5.5, -3.6], [-2.9, 4.2, -3.2], [-2.62, 2.0, -2.85], [-2.25, 0.5, -2.8], [-1.5, 0.24, -2.92], [PUX + 0.14, 0.95, -3.12], [PUX + 0.27, 1.85, -3.32], [PUX + 0.27, 2.24, -3.52]]]
  ].forEach(function (cfg) {
    var ex = cfg[0], curve = new THREE.CatmullRomCurve3(cfg[1].concat([[ex, 2.24, PORT]]).map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]); }), false, 'centripetal');
    var tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.09, 8, false), M(0x111214, { roughness: 0.8, metalness: 0.1 }));
    tube.castShadow = true;
    tube.userData.curve = curve;
    hoses.add(tube);
    cyl(hoses, 0.115, 0.115, 0.2, M(0x8f979e, { metalness: 0.6 }), ex, 2.24, PUZ + 1.14, Math.PI / 2, 0);     /* steel hose end at the manifold */
  });

  /* the brackets that hold the hoses: a yellow plate, a black strap over each hose, and bolts right through (photos of 23 Dec 2026) */
  var hcl = addPart('hoseclamps', 'Hose brackets and clamps',
    'Four yellow plates with black straps that hold the hydraulic hoses in place. Two hold the big main cylinder hoses: one at the top rear corner of the baler and one on the back edge of the chute box. The other two are on the bottom edges of the conveyor. The one on the left holds the two rear chute hoses, and the one on the right is a hanging strap that the conveyor motor hoses pass through.',
    'Check every strap is on, its bolts are tight and the plate is not cracked or bent. A loose hose jumps each time the press shifts, and will rub through. Look at the hose under each strap for wear.', [-2.5, 1.0, -1.0]);
  /* at: middle of the plate face. X runs along the plate, Y points out of the face the straps are on, Z follows the hose. straps: [place along X, radius, height] */
  function hoseBracket(tag, at, X, Y, len, wid, straps, shift) {
    var g = new THREE.Group(), vx = new THREE.Vector3(X[0], X[1], X[2]).normalize(), vy = new THREE.Vector3(Y[0], Y[1], Y[2]).normalize(), vz = vx.clone().cross(vy), ST = M(0x9aa2a8, { metalness: 0.6 }), RB = M(0x15171a, { roughness: 0.6, metalness: 0.2 });
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(vx, vy, vz)); g.position.set(at[0], at[1], at[2]); hcl.add(g);
    function t(m) { m.userData.tag = tag; m.castShadow = true; return m; }
    var a = len / 2, b = wid / 2, c = Math.min(a, b) * 0.35, sh = new THREE.Shape();
    [[-a, -b + c], [-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c]].forEach(function (q, i) { if (i) sh.lineTo(q[0], q[1]); else sh.moveTo(q[0], q[1]); }); sh.closePath();
    var pl = t(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }), M(PAINT))); pl.rotation.x = Math.PI / 2; pl.position.x = shift || 0; g.add(pl);
    straps.forEach(function (q) {
      var r = q[1], h = q[2], o = r + 0.022, u = new THREE.Shape(), w = 0.12;
      u.moveTo(-o, 0); u.lineTo(-o, h); u.absarc(0, h, o, Math.PI, 0, true); u.lineTo(o, 0); u.lineTo(r, 0); u.lineTo(r, h); u.absarc(0, h, r, 0, Math.PI, false); u.lineTo(-r, 0); u.closePath();
      var m = t(new THREE.Mesh(new THREE.ExtrudeGeometry(u, { depth: w, bevelEnabled: false, curveSegments: 14 }), RB)); m.position.set(q[0], 0, -w / 2); g.add(m);
      [-1, 1].forEach(function (k) {
        var x = q[0] + k * (o + 0.045); t(box(g, 0.1, 0.022, w, RB, x, 0.011, 0));
        t(cyl(g, 0.018, 0.018, 0.2, ST, x, -0.02, 0)); [0.036, -0.055].forEach(function (y) { var n = t(cyl(g, 0.034, 0.034, 0.03, ST, x, y, 0)); n.geometry = new THREE.CylinderGeometry(0.034, 0.034, 0.03, 6); });
      });
    });
  }
  var HB3 = onBed(-0.53, 3.36), HB4 = onBed(-0.5, 2.6);
  hoseBracket('hb1', [-2.85, 8.32, -1.95], [0, -0.58, -0.81], [0, 0.81, -0.58], 0.98, 0.42, [[-0.16, 0.095, 0.1], [0.21, 0.095, 0.1]]);
  hoseBracket('hb2', [-2.76, 5.48, -3.61], [0, -0.6, 0.8], [-1, 0, 0], 0.62, 0.42, [[0, 0.1, 0.3]], 0.12);
  box(hcl, 0.17, 0.12, 0.12, M(PAINT), -2.65, 5.23, -3.29).userData.tag = 'hb2';      /* tab that joins it to the side of the chute box */
  hoseBracket('hb3', [-2.72, HB3[0], HB3[1]], [-1, 0, 0], [0, 1, 0], 0.72, 0.36, [[-0.12, 0.054, 0.05], [0.1, 0.054, 0.05]]);
  hoseBracket('hb4', [2.72, HB4[0], HB4[1]], [1, 0, 0], [0, -1, 0], 0.72, 0.36, [[0.02, 0.14, 0.1]]);

  /* control box on the side */
  var ctrl = addPart('controls', 'Control box (CP2)',
    'The operator panel on the side near the front (the manual calls it the baler control panel or remote box). On its narrow front face: a white power-on lamp, a red bale-full lamp, a green cycling lamp and the red emergency stop. On its door, which faces the side: the EJECT-AUTO-HAND selector and the FOR-OFF-REV selector. Inside are the numbered terminal blocks where the wiring joins. Use the Open control box button to see them.',
    'Test the emergency stop. Check the lamps light, the selectors click into each position, and the wiring and conduit are undamaged. A red bale-full lamp means tie off and eject the bale.', [3.2, 0, 3.0]);
  var cbox = BalerSections.controlBox(ctrl, M);                /* drawn from the photos of the box, see baler-sections.js */
  cbox.skins.forEach(function (m) { panelMats.push(m); });

  /* three limit switches on the side */
  var sw = addPart('switches', 'Limit switches',
    'Three switches at the right-hand rear guide channel tell the controller where the press is: the ram upper limit (LS1) at the top, the bale full limit (LS2) and the ram lower limit (LS3) near the bottom (manual pages 30, 31 and 59, and your photos). All three are round sensors with an orange plug, on a black plate. The upper one sits just above the rear guard. The other two are behind the guard, and their heights here are approximate. They sense the press without touching it. In the model, the ring on a sensor lights up when the press is there.',
    'Check that the two bolts and the big nut on each sensor are tight, the end is clean, the orange plug is pushed fully home, and the cable is not damaged. Look for plastic packed in around the two behind the guard.', [0, 0, 0]);
  var swDots = [];
  var SW_Y = [RAM_TOP, RAM_TOP - RAM_TRAVEL / 2, RAM_TOP - RAM_TRAVEL];
  /* all three are the orange-plug sensor (told by the user). LS1 is in the photos; LS2 and LS3 sit behind the guard, so their place is approximate */
  SW_Y.forEach(function (y, i) {
    if (!i) { swDots.push(BalerSections.upperSensor(sw, M, 3.235, 6.5, -1.55, 'ls1')); return; }
    var yy = y + 0.15;
    var g = new THREE.Group(); g.position.set(2.62, yy, -1.79); g.rotation.x = Math.PI / 2; sw.add(g);      /* stood upright, plug down, to fit the pocket behind the guard */
    swDots.push(BalerSections.upperSensor(g, M, 0, 0, 0, 'ls' + (i + 1)));
    var cx = 2.92 + i * 0.05;
    hose(sw, [[2.97, yy - 0.12, -1.79], [2.96, yy - 0.21, -1.76], [cx, yy - 0.2, -1.63], [cx, yy + 0.2, -1.59], [cx, 5.8, -1.59], [3.12, 6.1, -1.45], [3.35, 6.28, -1.14 + i * 0.05], [3.36, 7.1, -1.14 + i * 0.05], [3.42, 7.62, -0.9]], 0.017, 0x15171a).userData.tag = 'cable';
  });

  /* warning light and labels, top back of the side */
  var warn = addPart('warning', 'Stack light',
    'The red, amber and green light on a small box on the right side, towards the top back of the baler.',
    'Check that all three lights work and the lenses are clean.', [3.0, 2.0, -1.5]);
  box(warn, 0.2, 0.3, 0.2, M(0x8a949c), 3.53, 6.75, -1.05);
  cyl(warn, 0.09, 0.09, 0.05, M(0x15171a), 3.53, 6.93, -1.05);
  [0x2e9b4f, 0xe39a1c, 0xc62828].forEach(function (c, k) {      /* green, amber, red from the bottom (photo of 23 Dec 2026) */
    cyl(warn, 0.1, 0.1, 0.16, M(c), 3.53, 7.035 + k * 0.175, -1.05); cyl(warn, 0.102, 0.102, 0.015, M(0x15171a), 3.53, 7.1225 + k * 0.175, -1.05);
  });
  cyl(warn, 0.09, 0.1, 0.05, M(0x15171a), 3.53, 7.5, -1.05);

  /* ---- additions from the manual drawings (pp.29-32 and 38-53) ---- */

  /* chamber floor slats (manual p.29) */
  [-1, 1].forEach(function (sd) {   /* the ejector plate fills the middle (photo) */
    for (var sl = 0; sl < 4; sl++) box(ch, 0.32, 0.06, 2.9, M(PAINT_DK), sd * (0.88 + sl * 0.53), 0.38, 0);
  });
  box(ch, 1.4, 0.02, 2.7, M(SLOT), 0, 0.355, 0.05);

  /* ---- hydraulic bale ejector (manual illustrations 12, 13 and 14, pp.51-53) ---- */
  var EJ_Y = 0.42, EJ_Z = 1.3, EJ_PL = 2.5, EJ_W = 1.3, EJ_AX = 0.255, EJ_CZ = -1.78, EJ_AL = 1.9, EJ_BODY_TOP = 2.07, EJ_MAX = 0.45;
  var ILL12 = 'Illustration 12 (ejector plate), manual page 51.';
  var ILL13 = 'Illustration 13 (hydraulic eject), manual page 52.';
  var ILL14 = 'Illustration 14 (hydraulic eject valve and hoses), manual page 53.';
  function hx(id, label, name, pn, ill, desc, check, explode, anchor) {
    var g = addPart(id, name, desc, check, explode);
    parts[id].group_ = 'eject'; parts[id].num = label; parts[id].pn = pn; parts[id].ref = ill;
    parts[id].anchor = new THREE.Vector3(anchor[0], anchor[1], anchor[2]);
    return g;
  }

  /* ejector plate, link arms and cross pin (ill. 12) */
  var ejPlate = hx('ej_plate', 'P', 'Ejector plate, link arms and pin',
    'Ejector base T60XD-6002-AR (serial T60XDRC-0346 and later; earlier machines T60XD-6002) · rear base pin T60XD-6017 · link arm T60XD-6020 (qty 2) · bolt kit: 5/8 in nylock nut 9170 (qty 2), 5/8 x 3 in hex bolt 9208 (qty 2), spring pin 3/8 x 2 slot G-2020 (qty 2)',
    ILL12,
    'The narrow steel plate in the middle of the chamber floor, with the floor slats on each side of it. When the ejector cylinder at the back extends, two link arms lift the back of the plate, so the plate tilts toward the bale door and the bale slides out at an angle. The two link arms reach out through gaps in the slatted back wall, and the cross pin ties their tops to the end of the cylinder rod.',
    'Look for a bent or cracked plate, above all along the lines where the arms and hinges are welded underneath, worn pin holes and bolts, missing spring pins, and bottles or strapping jammed under or beside the plate. Check the arms are straight.',
    [0, 0.4, 3.0], [1.2, 0.75, 0.6]);
  var ejPivot = new THREE.Group();
  ejPivot.position.set(0, EJ_Y, EJ_Z);
  ejPlate.add(ejPivot);
  /* narrow plate with its long edges bent down: about half as wide as it is long (photo) */
  (function () {
    var w = EJ_W / 2, s = new THREE.Shape();
    s.moveTo(-w, 0); s.lineTo(-w, 0.06); s.quadraticCurveTo(-w, 0.12, -w + 0.06, 0.12); s.lineTo(w - 0.06, 0.12); s.quadraticCurveTo(w, 0.12, w, 0.06); s.lineTo(w, 0);
    s.lineTo(w - 0.05, 0); s.lineTo(w - 0.05, 0.07); s.lineTo(-w + 0.05, 0.07); s.lineTo(-w + 0.05, 0); s.closePath();
    var m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: EJ_PL, bevelEnabled: false, curveSegments: 6 }), M(0x3b3f44, { metalness: 0.4, roughness: 0.5 }));
    m.position.z = -EJ_PL; m.castShadow = m.receiveShadow = true; ejPivot.add(m);
  })();
  [-1, 1].forEach(function (sd) {
    [-0.075, 0.075].forEach(function (d) { box(ejPivot, 0.03, 0.2, 0.2, M(BLACK), sd * EJ_AX + d, 0.18, -2.41); });   /* ears the arms are bolted between */
    cyl(ejPivot, 0.035, 0.035, 0.24, M(0x8f979e, { metalness: 0.8 }), sd * EJ_AX, 0.18, -2.43, 0, Math.PI / 2);
    box(ejPivot, 0.11, 0.05, 0.3, M(BLACK), sd * 0.45, 0.045, -2.47);                                                /* tab beside each arm */
    box(ejPlate, 0.1, 0.1, 0.4, M(BLACK), sd * 0.36, 0.42, 1.24);                                                    /* front hinge: a bar on the floor between two ears */
    [-0.095, 0.095].forEach(function (d) { box(ejPlate, 0.03, 0.12, 0.34, M(BLACK), sd * 0.36 + d, 0.42, 1.24); });
  });
  var ejArms = [-1, 1].map(function (sd) {
    var a = box(ejPlate, 0.1, EJ_AL + 0.14, 0.24, M(BLACK), sd * EJ_AX, 1.5, -1.5); a.geometry.translate(0, 0.05, 0); return a;
  });
  var ejCrossPin = cyl(ejPlate, 0.06, 0.06, 0.68, M(0x8f979e, { metalness: 0.8 }), 0, 2.4, EJ_CZ, 0, Math.PI / 2);

  /* hydraulic ejector cylinder, clamp, pins and adaptors (ill. 13) */
  var ejCyl = hx('ej_cyl', 'H5', 'Ejector cylinder',
    'Ejector cylinder assembly P6FL-8104 (P6FL-8100 on the newer page you sent, which notes a change from serial 0403) · cylinder pin T60XD-8002 (qty 2) · cylinder clamp T60XD-8001 · 1/4MJ-1/4MP adaptor T60XD-8090 (qty 2)',
    ILL13,
    'The upright hydraulic cylinder on the outside of the back wall, seen in your ejector photo. It has two small hoses, one at each end, that go to the eject valve on the power unit. It is pinned at the bottom, and its rod end connects to the link arms that lift the ejector plate.',
    'Look for oil at the rod seal, ports and hose ends, scoring on the rod, and worn pins and clamp. If the plate is slow to rise, check the relief valve setting and the hoses first.',
    [0, 0, -3.5], [0.3, 1.6, EJ_CZ + 0.2]);
  cyl(ejCyl, 0.18, 0.18, EJ_BODY_TOP - 0.55, M(BLACK), 0, (EJ_BODY_TOP + 0.55) / 2, EJ_CZ);
  cyl(ejCyl, 0.19, 0.19, 0.1, M(0x2c3035), 0, EJ_BODY_TOP - 0.05, EJ_CZ);
  box(ejCyl, 0.6, 0.3, 0.6, M(PAINT_DK), 0, 0.5, EJ_CZ);
  box(ejCyl, 0.5, 0.14, 0.45, M(PAINT_DK), 0, 0.64, EJ_CZ);
  cyl(ejCyl, 0.06, 0.06, 0.6, M(0x8f979e, { metalness: 0.8 }), 0, 0.58, EJ_CZ, 0, Math.PI / 2);
  cyl(ejCyl, 0.2, 0.2, 0.14, M(0x3a3f45), 0, 1.25, EJ_CZ);
  [-1, 1].forEach(function (sd) { box(ejCyl, 0.1, 0.14, 0.05, M(0x3a3f45), sd * 0.24, 1.25, EJ_CZ + 0.09); });
  [0.75, 1.9].forEach(function (y) { cyl(ejCyl, 0.045, 0.045, 0.16, M(SIL), -0.26, y, EJ_CZ, 0, Math.PI / 2); });
  var ejRod = cyl(ejCyl, 0.09, 0.09, 1, M(CHROME, { metalness: 0.8, roughness: 0.25 }), 0, 2.2, EJ_CZ);
  var ejClevis = cyl(ejCyl, 0.1, 0.1, 0.36, M(0x3a3f45), 0, 2.4, EJ_CZ, 0, Math.PI / 2);   /* round cross barrel (photos) */

  /* guard and wear pads (ill. 13 items 1, 2) */
  var ejGuard = hx('ej_guard', 'H1', 'Ejector guard and wear pads',
    'Hydraulic eject guard T60XD-1240 · wear pad T60XD-1242 (qty 2; T60XD-60-122491 on the newer page you sent, which notes a change from serial 0403) · 5/16 x 3/4 flat head socket screw M-7083 (qty 3)',
    ILL13,
    'A tall steel channel that covers the ejector cylinder and keeps bottles and strapping off it. The two narrow wear pads are screwed to the slat behind the rod, and the end of the rod slides up and down against them.',
    'Check the guard is bolted on and not crushed, that nothing is wedged between it and the cylinder, and that the wear pads are not worn through.',
    [0, 1.4, -3.0], [0, 3.6, EJ_CZ - 0.3]);
  box(ejGuard, 0.7, 3.5, 0.05, panelMat(BLACK), 0, 2.17, EJ_CZ - 0.3);
  [-1, 1].forEach(function (sd) {
    box(ejGuard, 0.09, 1.5, 0.03, M(BLACK), sd * 0.055, 2.75, -1.664).userData.tag = 'pad';
  });

  /* ejector limit switch (ill. 13 items 8, 9) */
  var ejSw = hx('ej_switch', 'H8', 'Ejector limit sensor',
    'Read the number off the sensor. The manual lists only the lever type: limit switch M72-9664 · lever arm M72-9667',
    'Your close-up photo of the sensor. The schematic (page 58) shows a switch LS8, "Hyd Eject Home". This is probably it, but the manual does not say so directly.',
    'The orange-plug sensor beside the top of the ejector cylinder. It points at the link arm and senses it without touching. It most likely tells the controller the ejector is back down. A black hood shields it from above, and its cable runs up a black channel on the wall. In the model its yellow light is on when the plate is down, as in your photo.',
    'Check both big nuts and the two bracket bolts are tight, the hood is not bent onto it, the sensing end is clean, and the orange plug is pushed fully home. The press will not run if it does not see the ejector back down.',
    [-1.8, 0.4, -3.0], [0.42, 1.75, EJ_CZ - 0.1]);
  var ejLed = BalerSections.ejectSensor(ejSw, M, 0.48, 1.86, -1.66);
  hose(ejSw, [[0.802, 1.95, -1.745], [0.802, 2.1, -1.74], [0.77, 2.22, -1.715], [0.69, 2.36, -1.7], [0.62, 2.5, -1.7]], 0.017, 0x15171a).userData.tag = 'cable';

  /* eject valve block on the power unit (ill. 14) */
  var VX = PUX + 1.4, VY = 1.87, VZ = PUZ - 0.95;
  var ejValve = hx('ej_valve', 'V1', 'Eject directional valve and manifold',
    'Directional valve H60-8605 · 10-24 x 1/4 socket head screw 9298 (qty 4)',
    ILL14 + ' The schematic (page 58) shows its two coils as SV7 (eject forward) and SV8 (eject reverse).',
    'The solenoid valve on a small manifold block that sends oil to one end of the ejector cylinder or the other. It stands upright on the side of the tank above the pump, with its own gauge.',
    'Check the coil plugs for moisture and damage, look for leaks at the base and ports, and listen for the valve shifting when the eject is run.',
    [0, 1.6, 1.0], [VX, 2.5, VZ]);

  var ejRelief = hx('ej_relief', 'V5', 'Eject relief valve',
    'Eject relief valve T60XD-8328',
    ILL14,
    'A cartridge relief valve screwed into the side of the eject manifold. It limits the pressure the ejector circuit can reach.',
    'Look for leaks around the lock nut and fittings. Only adjust it with a gauge fitted and with the right training. The manual does not give a setting for this valve in the pages I read.',
    [1.2, 1.3, 1.0], [VX + 0.55, 2.05, VZ]);

  var ejGauge = hx('ej_gauge', 'V6', 'Eject pressure gauge',
    'Pressure gauge T60XD-8337',
    ILL14,
    'A round gauge on the eject manifold that shows the pressure in the ejector circuit.',
    'Check the glass is clear, the needle returns to zero, and the fitting is not leaking. Replace it if it is stuck or cracked.',
    [0, 1.5, 2.2], [VX - 0.2, 2.2, VZ + 0.45]);

  /* hoses and clamps (ill. 14 items 2, 3, 7) */
  var ejHoses = hx('ej_hoses', 'V2', 'Eject hoses, fittings and clamps',
    '1/4 in hydraulic hose T60XD-8106 (qty 2) · 1/4MJ-1/2MB straight fitting T60XD-8206 (qty 2) · hose clamp M72-8482 (qty 4)',
    ILL14 + ' The routing is my own guess: the manual only says the hoses go to the power unit manifold.',
    'Two small hoses join the eject valve on the power unit to the ports at each end of the ejector cylinder. They run along the floor and round the right end of the tank.',
    'Look for chafing, kinks and crushed spots where they cross the floor and go through the wall, leaks at the fittings, and loose clamps. Swapped hoses make the plate go the wrong way.',
    [0, -0.4, -1.5], [1.8, 0.5, -4.8]);
  hose(ejHoses, [[-0.3, 0.75, EJ_CZ], [-0.4, 0.58, EJ_CZ - 0.12], [-0.42, 0.4, -2.2], [-0.1, 0.2, -2.7], [0.9, 0.12, -3.2], [1.65, 0.2, -3.9], [1.8, 0.45, -5.1], [1.6, 0.7, -5.85], [1.0, 0.72, -5.97], [0.25, 0.78, -5.97], [0.0, 1.05, -5.97], [0.08, 1.32, -5.98], [0.3, 1.36, -5.98]], 0.045);
  hose(ejHoses, [[-0.3, 1.9, EJ_CZ], [-0.42, 1.3, EJ_CZ - 0.05], [-0.5, 0.75, EJ_CZ - 0.2], [-0.5, 0.42, -2.35], [0.05, 0.22, -2.6], [1.0, 0.14, -3.05], [1.78, 0.22, -3.8], [1.94, 0.5, -5.1], [1.72, 0.82, -5.9], [1.0, 0.84, -5.99], [0.2, 0.9, -5.99], [-0.12, 1.15, -5.98], [0.0, 1.46, -5.98], [0.3, 1.5, -5.98]], 0.045);
  [[1.86, 0.4, -4.8], [-0.44, 1.1, EJ_CZ - 0.1]].forEach(function (c) { box(ejHoses, 0.26, 0.2, 0.12, M(0x6f7a84), c[0], c[1], c[2]); });

  placeUnit();

  /* compressed bale of plastic bottles: chamber-wide, as tall as the bale door */
  var BALE_W = 5.0, BALE_H = 4.0, BALE_D = 2.5;   /* Harmony: 60 x 30 x up to 48 in */
  function baleTexture() {
    var cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
    var g = cv.getContext('2d'), seed = 99;
    function rn() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    g.fillStyle = '#2b2f33'; g.fillRect(0, 0, 1024, 512);
    var cols = ['#9ec9e8', '#6cb36a', '#e8eef2', '#b9d9ee', '#4f9a5c', '#d5dde2', '#7fb4d6'];
    for (var y = -6; y < 520; y += 9) {
      var x = -rn() * 60;
      while (x < 1030) {
        var w = 40 + rn() * 90, h = 7 + rn() * 7, c = cols[(rn() * cols.length) | 0];
        g.fillStyle = c; g.beginPath(); g.rect(x, y + rn() * 3, w, h); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 2, y + 1, w - 6, 2);
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y + h - 1, w, 2);
        if (rn() < 0.25) { g.fillStyle = '#e4572e'; g.fillRect(x + w * 0.4, y + 1, 9, h - 2); }   /* a few caps and labels */
        x += w + 1 + rn() * 3;
      }
    }
    var t = new THREE.CanvasTexture(cv); t.anisotropy = 4; return t;
  }
  var baleTex = baleTexture();
  function makeBale(parent, yOff) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(BALE_W, BALE_H - 0.28, BALE_D), new THREE.MeshStandardMaterial({ map: baleTex, roughness: 0.85, metalness: 0 }));
    m.position.y = yOff; m.castShadow = true; m.receiveShadow = true; parent.add(m);
    var cb = M(0xb48a52, { roughness: 0.95, metalness: 0 });   /* cardboard sheets top and bottom hold the bale together; the wires run over them */
    box(parent, BALE_W, 0.14, BALE_D, cb, 0, yOff + BALE_H / 2 - 0.07, 0);
    box(parent, BALE_W, 0.14, BALE_D, cb, 0, yOff - BALE_H / 2 + 0.07, 0);
    var wm = M(0x1d1f22, { metalness: 0.6, roughness: 0.4 });
    [-2.4, -1.2, 0, 1.2, 2.4].forEach(function (x) {   /* five wire loops, lined up with the tie slots in the bale door */
      box(parent, 0.05, BALE_H + 0.04, 0.04, wm, x, yOff, BALE_D / 2 + 0.02);
      box(parent, 0.05, BALE_H + 0.04, 0.04, wm, x, yOff, -BALE_D / 2 - 0.02);
      box(parent, 0.05, 0.04, BALE_D + 0.04, wm, x, yOff + BALE_H / 2 + 0.02, 0);
      box(parent, 0.05, 0.04, BALE_D + 0.04, wm, x, yOff - BALE_H / 2 - 0.02, 0);
    });
    return m;
  }

  /* a bale for the eject demonstration (not a part) */
  var ejBale = new THREE.Group();
  ejBale.visible = false;
  ejPivot.add(ejBale);
  makeBale(ejBale, BALE_H / 2 - 0.8);      /* same bottom edge as before, now full size */
  var ejBaleStart = new THREE.Vector3(), ejBaleQ = new THREE.Quaternion();

  /* bale door latch and turnbuckle (manual ill. 1, items 30-40, p.30) */
  var latch = addPart('latch', 'Bale door latch and turnbuckle',
    'Two thick steel hooks and a fixed middle hook on the right edge of the bale door hold it shut by three round pins on the door. An upright link bar joins the two hooks, and a ratchet turnbuckle with a long handle pulls them tight. A small rubber hood latch on the door stops it swinging while it is being latched.',
    'Check the hooks, pins and link bar for wear, bends and cracks. Grease the turnbuckle threads and hinge grease points on schedule (manual p.26), and check the door closes tight. Open the turnbuckle slowly, because the bale pushes on the door.', [3.4, 0, 2.5]);
  var latchG = BalerSections.latch(M);                       /* drawn from the photos of the door locks, see baler-sections.js */
  Object.keys(latchG).forEach(function (k) { latch.add(latchG[k]); });
  BalerSections.doorPins(bale.pivot, M, 3.0, -2.45, -1.58);   /* the round pins on the door that the hooks grab */

  /* door safety switches LS2 and LS10 */
  var safety = addPart('safety', 'Door safety switches (SFS1, SFS2)',
    'Two magnetic safety switches. SFS2 watches the load (feed) door and SFS1 watches the chamber (bale) door, as listed on manual page 59. The press will not run if the matching door is open. They are the same type, drawn from your close-up photos. SFS2 lies flat on the top edge of the load door, at the right-hand end. Each switch is on the frame, and its magnet is on the door and moves with it. In the model the light on each switch is green when its door is closed.',
    'Check each switch and its magnet are still lined up and not cracked, the wiring is undamaged, and the press stops when each door is opened. Never bypass or tape over them.', [3.8, 0, 2.5]);
  /* SFS2, load door: the same sensor lying on the top edge of the door, at the right. The magnet half slides up with the door */
  var ldMag = new THREE.Group(); ldMag.position.copy(feed.pivot.position); safety.add(ldMag);
  BalerSections.feedMagnet(ldMag, M, 5.7, 7.3 - 5.95, 1.77 - 1.74);
  var ldLed = BalerSections.feedSwitch(safety, M, 2.62, 7.394, 1.58);

  /* SFS1, bale door: drawn from the close-up photo. The magnet half turns with the door */
  var bdMag = new THREE.Group(); bdMag.position.copy(bale.pivot.position); safety.add(bdMag);
  BalerSections.doorMagnet(bdMag, M, 6.0, 3.27 - 2.45, 1.79 - 1.58);
  var bdLed = BalerSections.doorSwitch(safety, M, 3.36, 3.27, 1.79);
  hose(safety, [[3.36, 3.47, 1.845], [3.365, 3.6, 1.83], [3.4, 3.69, 1.7], [3.47, 3.68, 1.5], [3.57, 3.6, 1.25], [3.66, 3.68, 1.0], [3.7, 3.99, 0.85]], 0.021, 0x15171a).userData.tag = 'cable';

  /* rear chute cylinder + switches (manual p.31, ill. 9 and 6) */
  var chuteCyl = addPart('chutecyl', 'Rear chute cylinder and hoses',
    'The small hydraulic cylinder that opens and closes the chute door. It lies along the inside of the chute box wall, pinned at the back, and its rod end is pinned to a lug on the door. As the rod pulls in, the door drops open toward the back. Two hoses go down out of the bottom of the chute box, run underneath it, and go to the secondary manifold on the power unit: EXTEND to the A port and RETRACT to the B port. (Position taken from your photos and manual p.31.)',
    'Look for leaks at the cylinder, pins and cotter keys, check the hoses are not chafed or snagged under the chute box, and watch that the door opens and closes smoothly and fully.', [0, 2.4, -3.0]);
  var chA = new THREE.Vector3(2.2, 5.6, -3.4), chB = new THREE.Vector3(), chDir = new THREE.Vector3(), chUp = new THREE.Vector3(0, 1, 0);
  var chBody = cyl(chuteCyl, 0.14, 0.14, 0.7, M(BLACK), 0, 0, 0);
  var chRod = cyl(chuteCyl, 0.05, 0.05, 1, M(CHROME, { metalness: 0.8, roughness: 0.25 }), 0, 0, 0);
  box(chuteCyl, 0.2, 0.3, 0.3, M(PAINT_DK), chA.x, chA.y, chA.z - 0.08);
  cyl(chuteCyl, 0.04, 0.04, 0.4, M(0x8f979e, { metalness: 0.7 }), chA.x, chA.y, chA.z - 0.08, 0, 0);
  cyl(chuteCyl, 0.13, 0.13, 0.08, M(0x2a2e33), 2.27, 4.66, -3.2, 0.25, 0);      /* where they leave through the bottom */
  /* under the chute box to its lower left corner. One goes straight to the bracket under the conveyor and the other goes up by the chute box bracket first.
     Both then drop behind the electrical box to the valve (photos of 23 Dec 2026; the user confirmed these are the chute hoses) */
  hose(chuteCyl, [[2.3, 5.7, -3.45], [2.33, 5.2, -3.32], [2.32, 4.66, -3.22], [2.3, 4.2, -3.1], [2.0, 4.02, -2.9], [0.8, 3.98, -2.6], [-1.6, 3.98, -2.6], [-2.4, 4.05, -2.68], [-2.66, 4.3, -3.0], [-2.62, 4.72, -4.0], [-2.6, HB3[0] + 0.054, HB3[1] + 0.16], [-2.6, HB3[0] + 0.054, HB3[1] - 0.06],
    [-2.5, HB3[0] - 0.12, HB3[1] - 0.24], [-2.1, 4.52, -4.9], [-1.65, 4.32, -4.55], [-1.22, 3.82, -4.06], [-0.7, 3.4, -3.66], [-0.2, 2.72, -3.45], [-0.02, 2.16, -3.8], [0.1, 2.14, -4.4], [0.42, 2.22, -4.8]], 0.05);
  hose(chuteCyl, [[2.15, 5.45, -3.3], [2.2, 5.1, -3.26], [2.22, 4.66, -3.18], [2.15, 4.2, -3.0], [1.88, 3.93, -2.7], [0.8, 3.88, -2.46], [-1.6, 3.88, -2.4], [-2.45, 3.98, -2.42], [-2.66, 4.4, -2.5], [-2.645, 5.1, -2.6], [-2.645, 5.55, -2.78], [-2.645, 5.68, -3.0], [-2.645, 5.55, -3.24], [-2.645, 5.24, -3.62], [-2.74, 5.08, -4.2],
    [-2.82, HB3[0] + 0.054, HB3[1] + 0.16], [-2.82, HB3[0] + 0.054, HB3[1] - 0.06], [-2.66, HB3[0] - 0.16, HB3[1] - 0.3], [-2.15, 4.42, -5.1], [-1.6, 4.2, -4.7], [-1.1, 3.62, -4.02], [-0.6, 3.2, -3.5], [-0.1, 2.58, -3.24], [0.1, 2.04, -3.7], [0.22, 2.02, -4.3], [0.42, 2.09, -4.8]], 0.05);

  var chuteSw = addPart('chutesw', 'Rear chute sensors (LS4 closed, LS5 open)',
    'Two small magnetic sensors on the right side of the chute box, just behind the rear guard. Each one screws into a black plate held between two yellow bars. The upper plate is turned like a diamond. The upper sensor (LS4) tells the controller the chute door is closed and the lower one (LS5) that it is open. They feel a magnet on the door through the plate. In the model, the ring on a sensor turns green when the door is at that position.',
    'Check the clip bolts and the big nut on each sensor are tight, the orange plugs are pushed fully home, the cables are not rubbing on the guard, and that the baler will not cycle unless LS4 shows the door closed. The manual lists LS4 as "Chute Door Closed" and LS5 as "Chute Open" (page 59).', [3.2, 1.5, -2.5]);
  var chLeds = [];
  [['ls4', 5.5, -2.55, Math.PI / 4], ['ls5', 4.72, -3.15, 0]].forEach(function (c) {
    chLeds.push(BalerSections.chuteSensor(chuteSw, M, 2.56, c[1], c[2], c[3], c[0]));
  });
  /* their cables: down out of the orange plug, then up the corner behind the guard and over to the splice box */
  [[5.5, -2.55, 0], [4.72, -3.15, 0.05]].forEach(function (c, i) {
    var p = [[2.91, c[0] - 0.12, c[1] + 0.01], [2.88, c[0] - 0.2, c[1] + 0.06], [2.76, c[0] - 0.17, c[1] + 0.16]];
    if (i) p.push([2.71, c[0] - 0.08, -2.7], [2.7, c[0] + 0.15, -2.4]);
    hose(chuteSw, p.concat([[2.7, c[0] + 0.4, -2.27 - c[2]], [2.68, 6.3, -2.27 - c[2]], [2.72, 7.3, -2.29 - c[2]], [2.9, 7.7, -2.0], [3.3, 7.85, -1.0]]), 0.017, 0x15171a).userData.tag = 'cable';
  });

  /* upper limit switch cable: a short loop, then up to the splice box */
  hose(sw, [[3.585, 6.5, -1.43], [3.57, 6.42, -1.36], [3.48, 6.3, -1.3], [3.38, 6.42, -1.22], [3.36, 7.1, -1.22], [3.4, 7.45, -1.1], [3.42, 7.62, -0.9]], 0.017, 0x15171a).userData.tag = 'cable';

  /* photo eye ER2 */
  var EYE_Y = 4.65, EYE_Z = -0.8;                          /* just above the yellow band, in the groove by the rear guard (photos) */
  var eye = addPart('photoeye', 'Chamber photo eye (ER2)',
    'An electric eye low on the right side, just above the yellow band. It shines a beam through a hole in the wall to a reflector on the opposite wall. When bottles block the beam, the controller knows the chamber is full.',
    'Keep the lens and reflector clean. Check both are lined up and firmly mounted, and the yellow cable and its plug are undamaged.', [3.8, 0, 0]);
  var eyeLamps = BalerSections.photoEye(eye, M, 3.07, EYE_Y + 0.06, EYE_Z);
  hose(eye, [[3.26, 5.2, EYE_Z], [3.27, 5.5, EYE_Z + 0.02], [3.22, 6.3, EYE_Z], [3.26, 7.2, EYE_Z], [3.4, 7.62, EYE_Z]], 0.035, 0xe3bb2a);
  cyl(eye, 0.085, 0.085, 0.012, M(0x0b0c0d), 2.924, EYE_Y, EYE_Z, 0, Math.PI / 2);      /* the hole, seen from inside */
  (function () {                                                                      /* reflector: a disc of small six-sided cells in a dark rim */
    function t(m) { m.userData.tag = 'refl'; return m; }
    t(cyl(eye, 0.23, 0.23, 0.03, M(0x3a3f45), -2.912, EYE_Y, EYE_Z, 0, Math.PI / 2));
    var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d');
    g.fillStyle = '#dfe4e8'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#a3adb5'; g.lineWidth = 2;
    for (var row = 0; row < 14; row++) for (var col = 0; col < 13; col++) {
      var hx = col * 22 + (row % 2) * 11, hy = row * 19; g.beginPath();
      for (var k = 0; k < 6; k++) { var an = Math.PI / 6 + k * Math.PI / 3; g.lineTo(hx + Math.cos(an) * 12.7, hy + Math.sin(an) * 12.7); }
      g.closePath(); g.stroke();
    }
    var tx = new THREE.CanvasTexture(c); tx.encoding = THREE.sRGBEncoding;
    var face = t(new THREE.Mesh(new THREE.CircleGeometry(0.2, 40), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.25, metalness: 0.2 })));
    face.rotation.y = Math.PI / 2; face.position.set(-2.895, EYE_Y, EYE_Z); eye.add(face);
    t(cyl(eye, 0.025, 0.025, 0.012, M(0x8f979e, { metalness: 0.6 }), -2.89, EYE_Y, EYE_Z, 0, Math.PI / 2));
  })();
  /* the beam. The real one is hard to see; it is drawn so its path is clear */
  var eyeBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 10), new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.9, depthWrite: false }));
  eyeBeam.rotation.z = Math.PI / 2; eyeBeam.position.set(0, EYE_Y, EYE_Z); eyeBeam.renderOrder = 5; eyeBeam.raycast = function () {};   /* drawn last, so the see-through doors do not wash it out */
  scene.add(eyeBeam);
  /* splice box JB1 + conduit */
  var jb = addPart('jb1', 'Splice box JB1 and conduit',
    'The junction box on the side near the switches where the machine wiring is joined. Conduit runs carry the wires to the control panel (CP2) and to the power unit enclosure (CP1).',
    'Keep the lid closed and sealed. Check conduit and fittings for cracks or crushing, and the wires inside for loose or burnt connections (power locked out).', [3.8, 1.6, -1.0]);
  box(jb, 0.3, 0.75, 0.5, M(0xb4bcc2), 3.45, 7.95, -0.75);
  box(jb, 0.06, 0.55, 0.36, M(0x6f7a84), 3.62, 7.95, -0.75);
  hose(jb, [[3.5, 7.57, -0.6], [3.72, 6.8, -0.2], [3.92, 5.8, 0.04], [4.06, 4.7, 0.06], [4.09, 4.36, 0.09], [4.09, 4.2, 0.2], [4.09, 4.18, 0.34]], 0.06, 0x9aa3a8);
  hose(jb, [[3.5, 8.32, -0.9], [3.35, 8.62, -1.5], [2.3, 8.2, -1.95], [1.0, 7.72, -1.85], [-2.3, 7.7, -1.85], [-2.84, 7.6, -1.95], [-3.12, 7.1, -2.12], [-3.28, 6.0, -2.38], [-3.36, 4.2, -2.7], [-3.28, 2.7, -3.04], [-2.95, 1.86, -3.1], [-2.4, 1.7, -3.1], [-2.06, 1.95, -3.28], [-2.02, 2.32, -3.45], [-2.02, 2.48, -3.63]], 0.075, 0x6b747c);

  /* clean-out rod (manual ill. 8) */
  var rodPart = addPart('cleanout', 'Clean-out rod',
    'A long steel rod with a T handle used to clear material jammed in the chamber. It is an accessory; the manual does not show where it is stored.',
    'Keep it somewhere easy to reach, and straight. Only use it with the machine locked out.', [0, 0, 4]);
  cyl(rodPart, 0.035, 0.035, 6.5, M(0x8f979e, { metalness: 0.7 }), 0, 0.08, 4.4, 0, Math.PI / 2);
  box(rodPart, 0.06, 0.06, 0.6, M(BLACK), -3.2, 0.1, 4.4);

  var PN = {"pu_tank": "Tank assembly H60XD-8141 \u00b7 access cover assembly T60XD-8142A \u00b7 2 in pipe plug T60XD-8199 \u00b7 3/4 in pipe plug T60XD-8198", "pu_sight": "Sight gauge T60XD-8148", "pu_filter": "Strainer T60XD-8332 \u00b7 strainer T60XD-8333", "pu_motor": "Electric motor T60XD-8136", "pu_coupling": "Adaptor with cover T60XD-8320 \u00b7 coupling half (motor) T60XD-8321 \u00b7 insert for coupling T60XD-8322 \u00b7 coupling half (pump) T60XD-8323", "pu_pump": "Main piston pump T60XD-8324", "pu_pump2": "Secondary pump T60XD-8325", "pu_relief_chute": "Secondary relief valve T60XD-8328", "pu_dir_b": "Directional valve H60-8605 \u00b7 secondary manifold T60XD-8330 \u00b7 closing plates T60XD-8129 / S60RC-8129", "pu_relief_main": "Main relief cartridge T60XD-8327", "pu_regen": "Regen valve T60XD-8334", "pu_dir_a": "Directional valve T60XD-8326 \u00b7 main manifold T60XD-8331 \u00b7 check valves T60XD-8338 and T60XD-8335 \u00b7 choke assembly T60XD-8339", "pu_breather": "Filter breather assembly T60XD-8147 \u00b7 breather element T60XD-8132", "pu_return": "Return filter assembly T60XD-8340 \u00b7 replacement cartridge T60XD-8341", "pu_gauges": "Pressure gauge T60XD-8337 (qty 2)", "pu_hoses": "1/4 x 190 in hose T60XD-8106 (qty 2)", "cylinder": "Cylinder T60XD-8140 \u00b7 90\u00b0 adaptor T60XD-8111 \u00b7 adaptor T60XD-8070", "hoses": "1-1/4 in hose, 192 in T60XD-8102 (336 in T60XD-80-119724) \u00b7 1 in hose, 192 in T60XD-8104 (336 in T60XD-80-119725)", "chutecyl": "Rear chute cylinder T60RC-8200 \u00b7 hoses T60XD-8106 (qty 2) \u00b7 elbows T60XD-8127 \u00b7 grommet C200-8051", "chutesw": "Magnetic switch SC45-9103 (qty 2) \u00b7 magnet SC45-8610 (qty 2)", "safety": "Safety switch N60STD-9011 (qty 2) \u00b7 magnet SC45-8610", "photoeye": "Photo eye M72-9676 \u00b7 reflector M60HPRC-9104 \u00b7 reflector cover SC45-7015", "jb1": "Junction box C200-9115 \u00b7 terminal blocks N60STD-9200 (qty 29) \u00b7 DIN rail N60STD-9465", "switches": "Limit switch N60STD-9481 (qty 3, LS1 / LS2 / LS3 and spare types)", "latch": "Turnbuckle C2YC-1325 \u00b7 link assembly T60XD-1408 \u00b7 short latch T60XD-1453 \u00b7 rubber hood latch T60RC-5425", "counter": "Door weight T60XD-7310 (qty 2) \u00b7 chain U-379 (qty 2) \u00b7 chain pulley M72HD-7201 (qty 4) \u00b7 bronze bushing 1387 (qty 4) \u00b7 chain link M60-7207 \u00b7 door guide M60STD-7212 \u00b7 weight pocket T60XD-1458 (qty 2)", "ram": "Platen T60XD-30-115592 \u00b7 platen guide T60XD-30-116605 \u00b7 safety cable T60XD-3020 \u00b7 bale full trip T60XD-3021 \u00b7 wear blocks T60XD-3055", "bale": "Unloading door T60XD-5401 \u00b7 door pin T60XD-5414 \u00b7 retractable dog T60XD-1215", "feed": "Load door T60RC-7300 \u00b7 door guide M60STD-7212", "chamber": "Chamber T60RC-1050 \u00b7 splash guard T60RC-1966 \u00b7 ejector guard T60XD-1278", "controls": "Remote box C200-9115 \u00b7 3-position selector TB04-9447 (qty 2) \u00b7 red push button TB04-9452 \u00b7 white / green / red LED HBCB05-9506 / 9509 / 9510"};
  Object.keys(PN).forEach(function (k) { if (parts[k]) parts[k].pn = PN[k]; });

  order.forEach(function (id) {
    var p = parts[id];
    p.group.traverse(function (o) {
      if (o.isMesh) { o.userData.part = id; p.meshes.push(o); pickables.push(o); }
    });
  });

  return {
    parts: parts, order: order, pickables: pickables, panelMats: panelMats, M: M, box: box, feed: feed, bale: bale, CH_Y: CH_Y, CH_Z: CH_Z, CH_MAX:
    CH_MAX, chutePivot: chutePivot, counterRefs: counterRefs, covers: covers, platen: platen, rodEnd: rodEnd, rod: rod, RAM_TOP: RAM_TOP, RAM_TRAVEL:
    RAM_TRAVEL, ROD_LEN: ROD_LEN, pistonG: pistonG, wearPucks: wearPucks, stepBelt: stepBelt, PU: PU, boxCopies: boxCopies, setBox: setBox, encDoor:
    encDoor, cbox: cbox, swDots: swDots, SW_Y: SW_Y, EJ_Y: EJ_Y, EJ_Z: EJ_Z, EJ_CZ: EJ_CZ, EJ_AL: EJ_AL, EJ_BODY_TOP: EJ_BODY_TOP, EJ_MAX: EJ_MAX,
    ejPivot: ejPivot, ejArms: ejArms, ejCrossPin: ejCrossPin, ejRod: ejRod, ejClevis: ejClevis, ejLed: ejLed, makeBale: makeBale, ejBale: ejBale,
    ejBaleStart: ejBaleStart, ejBaleQ: ejBaleQ, latchG: latchG, ldMag: ldMag, ldLed: ldLed, bdMag: bdMag, bdLed: bdLed, chA: chA, chB: chB, chDir:
    chDir, chUp: chUp, chBody: chBody, chRod: chRod, chLeds: chLeds, EYE_Y: EYE_Y, eyeBeam: eyeBeam, eyeLamps: eyeLamps, baleTex: baleTex, onBed:
    onBed,
    boxVer: function () { return boxVer; }
  };
},

/* For a page that only shows the baler among other things: joins everything that never moves on its own into a few shapes, so it
   draws quickly. pose(k) must put every moving piece in place for k = 0 (at rest) and k = 1 (all moved), so they can be told apart.
   keep: pieces that change colour. Changes model.panelMats to the materials that turn clear. */
merge: function (THREE, model, pose, keep) {
  var all = [], moves = new Set(keep), panels = new Set(model.panelMats), fresh = [], out = [];
  model.order.forEach(function (id) { model.parts[id].group.traverse(function (o) { all.push(o); }); });
  function snap(o) { o.updateMatrix(); return o.matrix.elements.join() + o.visible + (o.geometry ? o.geometry.uuid : ''); }
  pose(0); var a = all.map(snap); pose(1); all.forEach(function (o, i) { if (snap(o) !== a[i]) moves.add(o); }); pose(0);
  function sign(m, line) { return [line, m.type, m.color && m.color.getHex(), m.emissive && m.emissive.getHex(), m.roughness, m.metalness, m.map && m.map.uuid, m.side, m.transparent, m.opacity, m.depthWrite, panels.has(m)].join('|'); }
  model.order.forEach(function (id) {
    var root = model.parts[id].group, sets = new Map(), drop = [];
    root.updateMatrixWorld(true);
    (function walk(o, base) {
      if (!o.visible && !moves.has(o)) { drop.push(o); return; }
      if (moves.has(o)) base = o;
      if ((o.isMesh || o.isLineSegments) && !o.isInstancedMesh && !Array.isArray(o.material) && !(moves.has(o) && o.isMesh)) {
        if (!sets.has(base)) sets.set(base, new Map());
        var k = sign(o.material, !!o.isLineSegments), q = sets.get(base); if (!q.has(k)) q.set(k, []); q.get(k).push(o);
      } else if (o.isMesh && panels.has(o.material)) out.push(o.material);
      o.children.forEach(function (c) { walk(c, base); });
    })(root, root);
    sets.forEach(function (kinds, base) {
      var inv = base.matrixWorld.clone().invert();
      kinds.forEach(function (list) {
        var pos = [], nor = [], uv = [], first = list[0], line = first.isLineSegments, map = first.material.map;
        list.forEach(function (o) {
          var g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), mx = inv.clone().multiply(o.matrixWorld), P, N, i, n;
          g.applyMatrix4(mx); P = g.attributes.position.array; for (i = 0; i < P.length; i++) pos.push(P[i]);
          if (!line) { N = g.attributes.normal.array; for (i = 0; i < N.length; i++) nor.push(N[i]); }
          if (map) { N = g.attributes.uv.array; for (i = 0; i < N.length; i++) uv.push(N[i]); }
          g.dispose();
        });
        var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        if (!line) geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); if (map) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        var m = line ? new THREE.LineSegments(geo, first.material) : new THREE.Mesh(geo, first.material);
        m.castShadow = m.receiveShadow = !line; if (panels.has(first.material)) out.push(first.material);
        fresh.push([base, m]); drop.push.apply(drop, list);
      });
    });
    drop.forEach(function (o) {
      if (!o.parent) return;
      if (o.visible && o.children.length) {                      /* something still hangs on it: leave an empty holder in its place */
        var h = new THREE.Group(); h.position.copy(o.position); h.quaternion.copy(o.quaternion); h.scale.copy(o.scale); o.parent.add(h);
        o.children.slice().forEach(function (c) { h.add(c); });
      }
      o.parent.remove(o);
    });
  });
  fresh.forEach(function (q) { q[0].add(q[1]); });
  model.panelMats = out.filter(function (m, i) { return out.indexOf(m) === i; });
} };
