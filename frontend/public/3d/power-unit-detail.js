/* Detailed T60XDRC power unit, drawn from the site photos ("power unit - back / back 2 / left front / left side / right side").
   Feet. Origin on the floor under the middle of the tank. +z faces the baler, -z is the motor side,
   -x is the electrical box end, +x is the pump and return filter end. Sizes are judged from the photos, not measured. */
window.PowerUnitDetail = {
  build: function (THREE) {
    var root = new THREE.Group(), P = {}, PI = Math.PI, tag = '', doors = [];
    function V(a) { return new THREE.Vector3(a[0], a[1], a[2]); }
    /* deepen the colours toward the photos: this renderer shows plain hex values too pale */
    function tone(c) { var a = new THREE.Color(c), b = a.clone().convertSRGBToLinear(); return a.lerp(b, 0.7); }
    var cache = {};
    function M(c, rough, metal) {
      var k = c + '/' + rough + '/' + metal;
      return cache[k] || (cache[k] = new THREE.MeshStandardMaterial({ color: tone(c), roughness: rough === undefined ? 0.6 : rough, metalness: metal === undefined ? 0.25 : metal }));
    }
    var PAINT = M(0x8696a2), PAINT2 = M(0x76858f), CAST = M(0x7d868c, 0.7), ALU = M(0xc3c8cb, 0.42, 0.45), STEEL = M(0xb4babd, 0.38, 0.55), BRASS = M(0xb39a62, 0.45, 0.5),
      BLK = M(0x1d2023, 0.55), BLK2 = M(0x2b2f33, 0.6), DARK = M(0x0f1113, 0.9, 0), RUB = M(0x17191b, 0.85, 0.05), CON = M(0x9b9f9d, 0.75, 0.05), RED = M(0xb3322a, 0.5, 0.1), YEL = M(0xe2b21c, 0.6, 0.05), ORG = M(0xd2672b, 0.6, 0.05), BOXM = M(0xb9c2c8, 0.55, 0.1), WHT = M(0xf0f0ea, 0.6, 0);
    function part(id, name, from, at) { var g = new THREE.Group(); root.add(g); tag = ''; P[id] = { id: id, name: name, from: from, at: V(at), group: g }; return g; }
    function add(g, geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = m.receiveShadow = true; m.userData.tag = tag; g.add(m); return m; }
    function box(g, w, h, d, mat, x, y, z) { return add(g, new THREE.BoxGeometry(w, h, d), mat, x, y, z); }
    /* cylinder along an axis: 'x', 'y' or 'z' */
    function cyl(g, r, len, mat, x, y, z, ax, r2, seg) {
      var m = add(g, new THREE.CylinderGeometry(r2 === undefined ? r : r2, r, len, seg || 28), mat, x, y, z);
      if (ax === 'x') m.rotation.z = -PI / 2; if (ax === 'z') m.rotation.x = PI / 2; return m;
    }
    function hex(g, r, len, mat, x, y, z, ax) { return cyl(g, r, len, mat, x, y, z, ax, r, 6); }
    function ring(g, r, t, mat, x, y, z, ax) { var m = add(g, new THREE.TorusGeometry(r, t, 8, 36), mat, x, y, z); if (ax === 'x') m.rotation.y = PI / 2; if (ax === 'y') m.rotation.x = PI / 2; return m; }
    function tube(g, pts, r, mat, n) { return add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V), false, 'centripetal'), n || 40, r, 12, false), mat); }
    /* a steel end on a hose: ferrule and hex nut, pointing from a to b */
    function ferrule(g, a, b, r) {
      var va = V(a), d = V(b).sub(va), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      [[0.3, 0.6, r * 1.28, 20], [0.8, 0.4, r * 1.5, 6]].forEach(function (s) { var m = add(g, new THREE.CylinderGeometry(s[2], s[2], L * s[1], s[3]), STEEL); m.position.copy(va).addScaledVector(d, s[0]); m.quaternion.copy(q); });
    }
    function hose(g, pts, r, mat, open, flow) {
      var n = pts.length, t = tube(g, pts, r, mat || RUB); if (flow) t.userData.curve = t.geometry.parameters.path;
      function end(a, b) { var d = V(b).sub(V(a)).normalize().multiplyScalar(Math.max(0.16, r * 3)); var e = V(a).add(d); ferrule(g, [e.x, e.y, e.z], a, r); }
      end(pts[0], pts[1]); if (!open) end(pts[n - 1], pts[n - 2]);
    }
    function plate(g, pts, t, mat) { var s = new THREE.Shape(); pts.forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]); }); return add(g, new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }), mat); }
    function around(n, r, fn, off) { for (var i = 0; i < n; i++) { var a = (off || 0) + i / n * PI * 2; fn(Math.cos(a) * r, Math.sin(a) * r, a); } }
    function decal(g, w, h, px, draw, x, y, z, face) {
      var c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * h / w); draw(c.getContext('2d'), c.width, c.height);
      var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
      var m = add(g, new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, metalness: 0 }), x, y, z); m.castShadow = false;
      if (face === '-x') m.rotation.y = -PI / 2; if (face === '+x') m.rotation.y = PI / 2; if (face === '-z') m.rotation.y = PI; if (face === '+y') m.rotation.x = -PI / 2; return m;
    }
    function lines(c, x, y, w, n, step) { c.fillStyle = '#6d7479'; for (var i = 0; i < n; i++) c.fillRect(x, y + i * step, w * (i % 3 === 2 ? 0.7 : 1), Math.max(1, step * 0.25)); }
    function dial(c, w) {
      var r = w / 2; c.fillStyle = '#f5f5f0'; c.fillRect(0, 0, w, w); c.strokeStyle = '#22262a';
      for (var i = 0; i <= 20; i++) { var a = PI * 0.75 + i / 20 * PI * 1.5, b = i % 5 ? 0.78 : 0.68; c.lineWidth = i % 5 ? 2 : 4; c.beginPath(); c.moveTo(r + Math.cos(a) * r * 0.88, r + Math.sin(a) * r * 0.88); c.lineTo(r + Math.cos(a) * r * b, r + Math.sin(a) * r * b); c.stroke(); }
      c.lineWidth = 6; c.beginPath(); c.moveTo(r, r); c.lineTo(r + Math.cos(PI * 0.75) * r * 0.62, r + Math.sin(PI * 0.75) * r * 0.62); c.stroke(); c.fillStyle = '#22262a'; c.beginPath(); c.arc(r, r, 8, 0, 7); c.fill();
    }
    /* pressure gauge with its stem below, facing f */
    function gauge(g, x, y, z, r, f, face) {
      var ax = f.charAt(1), s = f.charAt(0) === '-' ? -1 : 1, d = [ax === 'x' ? s : 0, ax === 'y' ? s : 0, ax === 'z' ? s : 0];
      cyl(g, r, r * 0.6, STEEL, x, y, z, ax); ring(g, r * 0.95, r * 0.09, STEEL, x + d[0] * r * 0.32, y + d[1] * r * 0.32, z + d[2] * r * 0.32, ax);
      var m = decal(g, 1, 1, 256, face || dial, x + d[0] * r * 0.33, y + d[1] * r * 0.33, z + d[2] * r * 0.33, f); m.geometry = new THREE.CircleGeometry(r * 0.9, 32);
      if (ax !== 'y') { cyl(g, r * 0.2, r * 0.9, STEEL, x, y - r * 1.3, z); hex(g, r * 0.32, r * 0.35, STEEL, x, y - r * 1.5, z); }
    }
    function bracketed(g, x, y, z, w, h, d) {          /* aluminium manifold on two bent feet */
      box(g, w, h, d, ALU, x, y, z);
      [-1, 1].forEach(function (s) { box(g, w * 0.8, 0.03, 0.14, STEEL, x, 1.9, z + s * (d / 2 + 0.05)); box(g, w * 0.8, y - h / 2 - 1.88, 0.03, STEEL, x, (y - h / 2 + 1.9) / 2, z + s * (d / 2 - 0.01)); hex(g, 0.035, 0.05, STEEL, x - w * 0.25, 1.94, z + s * (d / 2 + 0.06)); hex(g, 0.035, 0.05, STEEL, x + w * 0.25, 1.94, z + s * (d / 2 + 0.06)); });
      [-0.25, 0.25].forEach(function (k) { [-1, 1].forEach(function (s) { cyl(g, 0.055, 0.02, BLK2, x + s * (w / 2 + 0.005), y - 0.04, z + k * d, 'x'); }); });
    }
    /* black solenoid valve lying along z: body, wiring cover with its coloured plate, a coil each end */
    function valve(g, x, y, z, plateMat, coil, L) {
      var h = 0.2, w = 0.24; L = L || 0.34;
      box(g, w, h, L, BLK, x, y, z); box(g, w * 0.92, 0.07, L * 0.8, BLK2, x, y + h / 2 + 0.03, z);
      box(g, w * 0.7, 0.012, L * 0.62, plateMat, x, y + h / 2 + 0.071, z);
      [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (c) { cyl(g, 0.016, 0.02, STEEL, x + c[0] * w * 0.38, y + h / 2 + 0.072, z + c[1] * L * 0.36); });
      [-1, 1].forEach(function (s) {
        var zc = z + s * (L / 2 + 0.12);
        if (coil === 'silver') { cyl(g, 0.095, 0.24, STEEL, x, y, zc, 'z'); cyl(g, 0.075, 0.1, BLK, x, y, zc + s * 0.16, 'z', 0.075, 12); }
        else { box(g, 0.19, 0.19, 0.2, BLK2, x, y, zc - s * 0.02); hex(g, 0.06, 0.07, BLK, x, y, zc + s * 0.11, 'z'); }
      });
    }
    var g, i;

    /* ---- skid ---- */
    g = part('pu_skid', 'Skid with end braces', 'left side, back 2', [1.2, 0.3, -3.2]);
    box(g, 4.7, 0.04, 2.4, PAINT2, 0, 0.3, -2.2);
    [-1, 1].forEach(function (s) {
      var x = s * 2.32;
      box(g, 0.08, 0.32, 2.4, PAINT, x, 0.18, -2.2); box(g, 0.02, 0.13, 0.62, DARK, x + s * 0.035, 0.17, -2.45);            /* fork slot */
      box(g, 0.08, 0.62, 0.14, PAINT, x, 0.4, -3.38); box(g, 0.2, 0.62, 0.03, PAINT, x - s * 0.08, 0.4, -3.44);
      box(g, 0.1, 0.66, 0.05, PAINT, x + s * 0.03, 0.42, -1.3); box(g, 0.12, 0.3, 0.16, PAINT2, x - s * 0.04, 0.46, -1.18);   /* tube end beside the tank */
      var b = plate(g, [[1.05, 1.86], [1.05, 1.5], [3.05, 0.22], [3.3, 0.22], [3.3, 0.36], [1.42, 1.86]], 0.05, PAINT); b.rotation.y = PI / 2; b.position.x = x - 0.025;
      var lip = box(g, 0.2, 0.03, 2.38, PAINT, x - s * 0.1, 1.1, -2.36); lip.rotation.x = -Math.atan2(1.5, 1.88);
      var l1 = plate(g, [[-0.12, 0], [0.12, 0], [0.06, 0.42], [-0.06, 0.42]], 0.05, PAINT); l1.position.set(s * 1.85, 0.32, -3.2); cyl(g, 0.035, 0.06, DARK, s * 1.85, 0.62, -3.175, 'z');  /* lifting lug */
    });
    box(g, 4.7, 0.1, 0.04, PAINT, 0, 0.38, -3.4); box(g, 4.7, 0.3, 0.05, PAINT2, 0, 0.16, -3.38);
    box(g, 4.4, 0.16, 0.16, PAINT2, 0, 0.4, -1.18);                                                                        /* square tube along the tank */

    /* ---- tank ---- */
    g = part('pu_tank', 'Oil tank', 'left side, back', [0.2, 1.1, -1.06]);
    /* hollow, with a round opening in each end the same size as its access cover (seen when the covers are off in the exploded view) */
    box(g, 4.4, 0.05, 2.1, PAINT, 0, 0.145, 0); box(g, 4.4, 0.05, 2.1, PAINT, 0, 1.815, 0);
    [-1, 1].forEach(function (s) {
      box(g, 4.4, 1.62, 0.05, PAINT, 0, 0.98, s * 1.025);
      var sh = new THREE.Shape(), o = new THREE.Path();
      sh.moveTo(-1, -0.81); sh.lineTo(1, -0.81); sh.lineTo(1, 0.81); sh.lineTo(-1, 0.81); sh.closePath();
      o.absarc(0, -0.1, 0.6, 0, PI * 2, true); sh.holes.push(o);
      add(g, new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false, curveSegments: 48 }), PAINT, s > 0 ? 2.15 : -2.2, 0.98, 0).rotation.y = PI / 2;
    });
    box(g, 4.48, 0.05, 2.18, PAINT2, 0, 1.865, 0);
    [-1, 1].forEach(function (s) {
      var x = s * 2.2; tag = 'cover'; cyl(g, 0.6, 0.05, PAINT, x + s * 0.03, 0.88, 0, 'x', 0.6, 48); ring(g, 0.6, 0.026, DARK, x + s * 0.03, 0.88, 0, 'x'); hex(g, 0.05, 0.08, STEEL, x + s * 0.08, 0.82, 0, 'x');
      tag = ''; box(g, 0.02, 0.09, 0.55, DARK, x + s * 0.005, 0.2, 0);
    });
    tag = 'plug'; hex(g, 0.13, 0.08, STEEL, -2.24, 0.62, 0.82, 'x'); hex(g, 0.075, 0.12, STEEL, -2.32, 0.62, 0.82, 'x'); hex(g, 0.06, 0.12, STEEL, -2.25, 0.4, -0.8, 'x');   /* drain plugs */
    tag = ''; decal(g, 0.42, 0.26, 256, function (c, w, h) { c.fillStyle = '#e8e4d4'; c.fillRect(0, 0, w, h); lines(c, 20, 26, w - 40, 6, 20); }, -1.75, 1.895, -0.3, '+y');

    g = part('pu_sight', 'Sight gauge', 'left side, manual p.28', [-1.75, 1.45, -1.14]);
    box(g, 0.1, 0.62, 0.05, ALU, -1.75, 1.42, -1.08); cyl(g, 0.035, 0.42, M(0xc98f2a, 0.3, 0.1), -1.75, 1.42, -1.13); cyl(g, 0.05, 0.07, BLK, -1.75, 1.68, -1.12); cyl(g, 0.05, 0.07, BLK, -1.75, 1.16, -1.12);
    decal(g, 0.26, 0.16, 256, function (c, w, h) { c.fillStyle = '#f0c419'; c.fillRect(0, 0, w, h); c.fillStyle = '#15171a'; c.fillRect(14, 14, w - 28, 26); lines(c, 24, 62, w - 48, 4, 20); }, -1.45, 1.5, -1.056, '-z');

    g = part('pu_breather', 'Filler and breather cap', 'left side, back', [-1.75, 2.12, -0.75]);
    cyl(g, 0.12, 0.1, STEEL, -1.75, 1.93, -0.75); cyl(g, 0.18, 0.13, STEEL, -1.75, 2.04, -0.75, 'y', 0.17); around(8, 0.175, function (a, b) { cyl(g, 0.036, 0.13, STEEL, -1.75 + a, 2.04, -0.75 + b); }); cyl(g, 0.13, 0.03, STEEL, -1.75, 2.12, -0.75);

    /* ---- motor ---- */
    var MY = 1.02, MZ = -2.38;
    g = part('pu_motor', 'Electric motor', 'back, left side', [-0.8, 1.55, -2.5]);
    cyl(g, 0.46, 1.5, CAST, -0.75, MY, MZ, 'x');
    for (i = 0; i < 44; i++) { var a = i / 44 * PI * 2; if (Math.sin(a) < -0.8) continue; var f = box(g, 1.36, 0.13, 0.022, CAST, -0.78, MY + Math.sin(a) * 0.5, MZ + Math.cos(a) * 0.5); f.rotation.x = -a + PI / 2; }
    cyl(g, 0.575, 0.34, PAINT, -1.56, MY, MZ, 'x', 0.575, 44); cyl(g, 0.52, 0.12, PAINT, -1.79, MY, MZ, 'x', 0.575, 44);                                    /* fan cowl */
    cyl(g, 0.5, 0.02, PAINT, -1.855, MY, MZ, 'x', 0.5, 44);
    [0.4, 0.33, 0.26, 0.19, 0.12].forEach(function (r) { ring(g, r, 0.013, DARK, -1.867, MY, MZ, 'x'); });                                                /* ring slots */
    for (i = 0; i < 4; i++) { var sp = box(g, 0.02, 0.86, 0.045, PAINT, -1.876, MY, MZ); sp.rotation.x = i * PI / 4 + PI / 8; }
    cyl(g, 0.56, 0.1, CAST, 0.02, MY, MZ, 'x'); cyl(g, 0.5, 0.12, CAST, 0.13, MY, MZ, 'x', 0.42);
    around(8, 0.5, function (a, b) { hex(g, 0.035, 0.05, STEEL, 0.08, MY + a, MZ + b, 'x'); });
    ring(g, 0.085, 0.026, STEEL, -0.35, MY + 0.64, MZ, 'z'); cyl(g, 0.045, 0.1, STEEL, -0.35, MY + 0.52, MZ);                                              /* eye bolt */
    [-1, 1].forEach(function (s) {                                                                                                                       /* feet on a base plate and two channel rails */
      box(g, 1.5, 0.06, 0.24, CAST, -0.75, 0.6, MZ + s * 0.42); [-1.2, -0.75, -0.3].forEach(function (x) { var r = box(g, 0.05, 0.2, 0.26, CAST, x, 0.68, MZ + s * 0.38); r.rotation.x = s * 0.5; });
      [-1.35, -0.15].forEach(function (x) { hex(g, 0.045, 0.07, STEEL, x, 0.66, MZ + s * 0.48); });
      tag = 'rail'; box(g, 2.0, 0.17, 0.05, PAINT2, -0.72, 0.4, MZ + s * 0.6); box(g, 2.0, 0.17, 0.05, PAINT2, -0.72, 0.4, MZ + s * 0.36); box(g, 2.0, 0.03, 0.32, PAINT2, -0.72, 0.5, MZ + s * 0.48);
      [-1.6, 0.16].forEach(function (x) { hex(g, 0.04, 0.06, STEEL, x, 0.54, MZ + s * 0.48); }); tag = '';
    });
    tag = 'rail'; box(g, 1.7, 0.04, 1.2, PAINT2, -0.72, 0.54, MZ);

    g = part('pu_nameplate', 'Motor nameplate', 'right side', [-0.6, 1.5, -2.02]);
    var np = decal(g, 0.46, 0.26, 256, function (c, w, h) { c.fillStyle = '#d5d8d6'; c.fillRect(0, 0, w, h); c.fillStyle = '#2b3338'; c.fillRect(12, 12, w - 24, 22); lines(c, 14, 48, w - 28, 5, 18); }, -0.62, MY + 0.44, MZ + 0.4, '+y'); np.rotation.set(-PI / 2 + 0.74, 0, 0); np.position.set(-0.62, MY + 0.425, MZ + 0.392); var nb = box(g, 0.46, 0.26, 0.012, STEEL, 0, 0, -0.008); np.add(nb);

    g = part('pu_wiring', 'Terminal box and motor cable', 'left side, manual p.28', [-1.0, 1.12, -1.66]);
    var tb = new THREE.Group(); tb.position.set(-0.95, 1.1, -1.74); tb.rotation.x = 0.35; g.add(tb);
    box(tb, 0.52, 0.42, 0.2, PAINT, 0, 0, 0); box(tb, 0.56, 0.46, 0.04, PAINT, 0, 0, 0.11); [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (c) { hex(tb, 0.02, 0.03, STEEL, c[0] * 0.24, c[1] * 0.19, 0.14, 'z'); });
    cyl(g, 0.085, 0.14, STEEL, -1.3, 1.02, -1.72, 'x');
    tube(g, [[-1.36, 1.02, -1.72], [-1.62, 0.95, -1.68], [-1.78, 1.15, -1.56], [-1.72, 1.75, -1.42], [-1.52, 2.25, -1.3], [-1.18, 2.42, -1.12], [-1.12, 2.42, -0.94]], 0.085, CON, 60); cyl(g, 0.12, 0.1, STEEL, -1.12, 2.42, -0.96, 'z');

    /* ---- bell housing, pumps ---- */
    g = part('pu_coupling', 'Bell housing with orange cover', 'back', [0.5, 1.42, -2.4]);
    cyl(g, 0.38, 0.62, CAST, 0.5, MY, MZ, 'x'); cyl(g, 0.45, 0.06, CAST, 0.84, MY, MZ, 'x'); cyl(g, 0.45, 0.06, CAST, 0.22, MY, MZ, 'x');
    var oc = add(g, new THREE.CylinderGeometry(0.39, 0.39, 0.4, 24, 1, true, -0.55, 1.1), new THREE.MeshStandardMaterial({ color: tone(0xd2672b), roughness: 0.6, side: THREE.DoubleSide }), 0.53, MY, MZ); oc.rotation.set(0, 0, PI / 2); oc.rotation.order = 'XYZ';
    oc.geometry = new THREE.CylinderGeometry(0.392, 0.392, 0.4, 24, 1, true, PI / 2 - 0.55, 1.1);
    around(6, 0.41, function (a, b) { hex(g, 0.034, 0.05, STEEL, 0.79, MY + a, MZ + b, 'x'); }, 0.5);

    g = part('pu_pump', 'Main piston pump', 'back (close up)', [1.35, 1.45, -2.45]);
    cyl(g, 0.4, 0.07, CAST, 0.91, MY, MZ, 'x'); cyl(g, 0.3, 0.22, CAST, 1.04, MY, MZ, 'x', 0.37); cyl(g, 0.37, 0.42, CAST, 1.34, MY, MZ, 'x', 0.38, 32); box(g, 0.44, 0.2, 0.52, CAST, 1.34, MY + 0.28, MZ);
    var oct = []; around(8, 0.5, function (a, b) { oct.push([a, b]); }, PI / 8);
    var ep = plate(g, oct, 0.2, CAST); ep.rotation.y = PI / 2; ep.position.set(1.55, MY, MZ); var ep2 = plate(g, oct.map(function (p) { return [p[0] * 0.92, p[1] * 0.92]; }), 0.06, CAST); ep2.rotation.y = PI / 2; ep2.position.set(1.75, MY, MZ);
    around(4, 0.4, function (a, b) { cyl(g, 0.06, 0.13, CAST, 1.5, MY + a, MZ + b, 'x'); cyl(g, 0.045, 0.04, STEEL, 1.43, MY + a, MZ + b, 'x'); }, PI / 4);
    box(g, 0.3, 0.32, 0.16, CAST, 1.62, MY - 0.1, MZ - 0.5); box(g, 0.34, 0.4, 0.2, CAST, 1.6, MY - 0.02, MZ + 0.5);                                          /* outlet and inlet pads */
    [[0.09, 0.15], [-0.09, 0.15], [0.09, -0.15], [-0.09, -0.15]].forEach(function (c) { hex(g, 0.036, 0.07, STEEL, 1.62 + c[0] * 1.1, MY - 0.1 + c[1] * 0.8, MZ - 0.67, 'z'); });
    box(g, 0.3, 0.1, 0.09, STEEL, 1.62, MY + 0.0, MZ - 0.61); box(g, 0.3, 0.1, 0.09, STEEL, 1.62, MY - 0.2, MZ - 0.61);                                      /* split flange */
    tag = 'ctl'; box(g, 0.22, 0.4, 0.14, CAST, 1.22, MY - 0.02, MZ - 0.42); [1.15, 1.29].forEach(function (x, k) { hex(g, 0.062, 0.2, BLK2, x, MY + 0.27 - k * 0.03, MZ - 0.43); cyl(g, 0.018, 0.09, STEEL, x, MY + 0.4 - k * 0.03, MZ - 0.43); hex(g, 0.03, 0.03, STEEL, x, MY + 0.4 - k * 0.03, MZ - 0.43); });   /* pump controls */
    tag = ''; hex(g, 0.085, 0.07, STEEL, 1.34, MY + 0.41, MZ); hex(g, 0.06, 0.12, STEEL, 1.34, MY + 0.49, MZ);
    box(g, 0.5, 0.2, 0.1, PAINT2, 1.2, 0.42, MZ);

    g = part('pu_pump2', 'Secondary (gear) pump', 'back (close up)', [2.0, 1.2, -2.4]);
    cyl(g, 0.24, 0.05, CAST, 1.835, MY, MZ, 'x'); box(g, 0.24, 0.32, 0.3, CAST, 1.97, MY, MZ); box(g, 0.09, 0.35, 0.33, CAST, 2.12, MY, MZ);
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (c) { hex(g, 0.032, 0.05, STEEL, 2.18, MY + c[0] * 0.13, MZ + c[1] * 0.12, 'x'); hex(g, 0.03, 0.04, STEEL, 1.87, MY + c[0] * 0.15, MZ + c[1] * 0.17, 'x'); });
    hex(g, 0.07, 0.06, BRASS, 1.98, MY + 0.19, MZ); tube(g, [[1.98, MY - 0.14, MZ], [1.98, MY - 0.33, MZ], [1.92, MY - 0.4, MZ + 0.02], [1.78, MY - 0.4, MZ + 0.05]], 0.065, BLK2);

    /* ---- suction ---- */
    g = part('pu_filter', 'Suction line and shut-off valve', 'left side, manual p.28', [-1.75, 0.68, -1.4]);
    cyl(g, 0.16, 0.2, PAINT, -1.8, 0.72, -1.13, 'z'); cyl(g, 0.13, 0.1, STEEL, -1.8, 0.72, -1.26, 'z'); tube(g, [[-1.8, 0.72, -1.3], [-1.8, 0.72, -1.45], [-1.7, 0.72, -1.55], [-1.5, 0.72, -1.56]], 0.115, CAST);
    cyl(g, 0.13, 0.22, BRASS, -1.38, 0.72, -1.56, 'x'); hex(g, 0.15, 0.06, BRASS, -1.27, 0.72, -1.56, 'x'); cyl(g, 0.03, 0.12, STEEL, -1.38, 0.9, -1.56); box(g, 0.42, 0.03, 0.07, YEL, -1.22, 0.95, -1.56);
    hose(g, [[-1.22, 0.72, -1.56], [-0.6, 0.62, -1.54], [0.3, 0.66, -1.52], [1.0, 0.86, -1.5], [1.38, 0.98, -1.56]], 0.115); tube(g, [[1.38, 0.98, -1.56], [1.54, 1.0, -1.58], [1.6, 1.0, -1.68], [1.6, 1.0, -1.82]], 0.12, CAST); cyl(g, 0.16, 0.05, CAST, 1.6, 1.0, -1.8, 'z');

    /* ---- return filter ---- */
    g = part('pu_return', 'Return filter with dirt gauge', 'right side, back', [1.7, 2.5, 0.62]);
    var FX = 1.7, FZ = 0.6;
    cyl(g, 0.31, 0.56, PAINT2, FX, 2.16, FZ, 'y', 0.3); cyl(g, 0.44, 0.035, CAST, FX, 2.44, FZ, 'y', 0.44, 40); cyl(g, 0.42, 0.035, CAST, FX, 2.49, FZ, 'y', 0.42, 40); ring(g, 0.3, 0.018, STEEL, FX, 2.512, FZ, 'y'); cyl(g, 0.26, 0.01, BLK2, FX, 2.512, FZ);
    around(6, 0.37, function (a, b) { hex(g, 0.035, 0.05, STEEL, FX + a, 2.53, FZ + b); }, 0.3); cyl(g, 0.05, 0.1, BLK2, FX, 2.55, FZ); var th = box(g, 0.34, 0.05, 0.07, BLK2, FX, 2.61, FZ); th.rotation.y = 0.5;
    hex(g, 0.13, 0.08, STEEL, FX - 0.02, 2.16, FZ - 0.35, 'z');
    gauge(g, FX + 0.38, 2.14, FZ + 0.05, 0.12, '+x', function (c, w) { c.fillStyle = '#efeee8'; c.fillRect(0, 0, w, w); [['#2f8a57', PI, PI * 1.4], ['#dcb93a', PI * 1.4, PI * 1.6], ['#b3322a', PI * 1.6, PI * 2]].forEach(function (s) { c.fillStyle = s[0]; c.beginPath(); c.moveTo(w / 2, w / 2); c.arc(w / 2, w / 2, w * 0.4, s[1], s[2]); c.fill(); }); c.strokeStyle = '#15171a'; c.lineWidth = 6; c.beginPath(); c.moveTo(w / 2, w / 2); c.lineTo(w * 0.2, w * 0.42); c.stroke(); });
    tube(g, [[FX - 0.02, 2.16, FZ - 0.38], [FX - 0.02, 2.16, FZ - 0.52], [FX - 0.08, 2.24, FZ - 0.6], [FX - 0.14, 2.36, FZ - 0.6]], 0.11, STEEL);
    hose(g, [[FX - 0.14, 2.34, FZ - 0.6], [1.45, 2.75, 0.02], [1.05, 2.95, 0.2], [0.65, 2.7, 0.5], [0.44, 2.3, 0.66]], 0.105);

    /* ---- main manifold ---- */
    var AX = 0.12, AZ = 0.7;
    g = part('pu_relief_main', 'Main manifold and relief valve', 'left front, right side', [AX, 2.22, 1.02]);
    bracketed(g, AX, 2.25, AZ, 0.6, 0.46, 0.52); tag = 'relief'; hex(g, 0.06, 0.09, STEEL, AX + 0.18, 2.1, AZ - 0.3, 'z'); cyl(g, 0.03, 0.12, STEEL, AX + 0.18, 2.1, AZ - 0.38, 'z');
    tag = ''; [-0.15, 0.15].forEach(function (d) { hex(g, 0.12, 0.08, BRASS, AX + d, 2.24, AZ + 0.29, 'z'); });
    g = part('pu_regen', 'Regen cartridge', 'manual p.28', [AX - 0.42, 2.36, AZ]); hex(g, 0.085, 0.09, STEEL, AX - 0.34, 2.34, AZ, 'x'); cyl(g, 0.055, 0.12, BLK2, AX - 0.44, 2.34, AZ, 'x');
    g = part('pu_dir_a', 'Main directional valve', 'left front, right side', [AX, 3.1, AZ]);
    box(g, 0.62, 0.34, 0.36, BLK2, AX, 2.65, AZ); [-1, 1].forEach(function (s) { cyl(g, 0.17, 0.12, BLK2, AX + s * 0.37, 2.65, AZ, 'x'); hex(g, 0.15, 0.1, BLK, AX + s * 0.47, 2.65, AZ, 'x'); });
    around(4, 0.3, function (a, b) { cyl(g, 0.03, 0.04, STEEL, AX + a * 1.1, 2.835, AZ + b * 0.55); }, PI / 4); box(g, 0.3, 0.12, 0.3, BLK, AX, 2.88, AZ);
    var up = new THREE.Group(); up.position.set(AX, 3.04, AZ); up.rotation.y = PI / 2; g.add(up); valve(up, 0, 0, 0, WHT, 'black');

    /* ---- secondary manifold and stack ---- */
    var BX = 1.42, BZ = -0.42;
    g = part('pu_relief_chute', 'Secondary manifold and relief valve', 'back, right side', [BX, 2.12, BZ - 0.3]);
    bracketed(g, BX, 2.16, BZ, 0.36, 0.34, 0.6); tag = 'relief'; hex(g, 0.055, 0.08, BLK2, BX + 0.08, 2.12, BZ - 0.33, 'z'); cyl(g, 0.026, 0.12, BRASS, BX + 0.08, 2.12, BZ - 0.4, 'z');
    tag = ''; [2.22, 2.09].forEach(function (y) { hex(g, 0.05, 0.1, BRASS, BX, y, BZ + 0.36, 'z'); });
    decal(g, 0.3, 0.1, 128, function (c, w, h) { c.fillStyle = '#c6cacc'; c.fillRect(0, 0, w, h); lines(c, 10, 10, w - 20, 2, 16); }, BX - 0.0, 2.24, BZ - 0.302, '-z');
    g = part('pu_dir_b', 'Directional valve (red plate)', 'right side, back', [BX, 2.75, BZ]);
    valve(g, BX, 2.45, BZ, BLK2, 'silver', 0.3); valve(g, BX, 2.7, BZ, RED, 'black', 0.34);
    g = part('pu_dir_conv', 'Directional valve (top of the stack)', 'right side, back', [BX, 3.05, BZ]); valve(g, BX, 2.98, BZ, WHT, 'black', 0.34);
    g = part('valve_mid', 'Middle valve and its block', 'right side, back', [0.86, 2.75, -0.3]);
    bracketed(g, 0.82, 2.12, -0.3, 0.32, 0.26, 0.5); valve(g, 0.82, 2.38, -0.3, BLK2, 'black', 0.36); valve(g, 0.82, 2.64, -0.3, WHT, 'black', 0.34);

    /* ---- valve on the side of the tank ---- */
    g = part('ej_valve', 'Valve on the side of the tank', 'back (close up)', [1.32, 1.4, -1.62]);
    box(g, 0.62, 0.06, 0.05, PAINT, 1.6, 1.72, -1.08); box(g, 0.6, 0.3, 0.3, ALU, 1.6, 1.42, -1.22); tag = 'valve';
    var sv = new THREE.Group(); sv.position.set(1.36, 1.42, -1.5); sv.rotation.x = PI / 2; g.add(sv); valve(sv, 0, 0, 0, BLK2, 'silver', 0.32);
    var sl = decal(g, 0.15, 0.24, 128, function (c, w, h) { c.fillStyle = '#15171a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#d9b429'; c.lineWidth = 5; c.strokeRect(6, 6, w - 12, h - 12); c.fillStyle = '#e2b21c'; c.fillRect(w - 44, 40, 24, 60); c.fillStyle = '#c9b565'; for (var k = 0; k < 6; k++) c.fillRect(22, 30 + k * 24, 46, 5); }, 1.36, 1.42, -1.69, '-z');
    box(g, 0.12, 0.04, 0.12, BLK, 1.36, 1.66, -1.56);
    g = part('ej_relief', 'Eject relief valve', 'manual p.53', [1.75, 1.28, -1.5]); hex(g, 0.07, 0.1, STEEL, 1.72, 1.28, -1.42, 'z'); cyl(g, 0.035, 0.1, BRASS, 1.72, 1.28, -1.5, 'z');
    g = part('ej_gauge', 'Gauge on the side valve', 'back (close up)', [1.82, 1.72, -1.4]); gauge(g, 1.82, 1.72, -1.34, 0.16, '-z');

    g = part('pu_gauges', 'Gauge on the main manifold', 'right side', [0.52, 2.62, 0.5]); tag = 'g1'; gauge(g, 0.54, 2.6, 0.44, 0.14, '+x'); tube(g, [[0.54, 2.38, 0.44], [0.54, 2.3, 0.44], [0.42, 2.28, 0.48]], 0.03, STEEL);
    tag = 'g2'; gauge(g, 1.2, 2.5, -0.02, 0.12, '+x');

    /* ---- cooler ---- */
    var CX = -0.08, CY = 2.95;
    g = part('pu_cooler', 'Oil cooler, fan and motor', 'back 2, right side, left front', [CX, 3.7, -0.72]);
    var st = plate(g, [[-0.75, 1.9], [0.75, 1.9], [0.98, 2.2], [-0.98, 2.2]], 0.04, PAINT2); st.position.set(CX, 0, -0.98); var st2 = plate(g, [[-0.62, 1.9], [0.62, 1.9], [0.62, 2.2], [-0.62, 2.2]], 0.04, PAINT2); st2.position.set(CX, 0, -0.3);
    [-0.42, 0.42].forEach(function (d) { box(g, 0.12, 0.09, 1.3, BLK2, CX + d, 2.24, -0.62); });
    box(g, 1.16, 1.3, 0.34, BLK, CX, CY, -0.72); box(g, 1.2, 0.05, 0.4, BLK2, CX, CY + 0.66, -0.72); box(g, 1.2, 0.05, 0.4, BLK2, CX, CY - 0.66, -0.72);
    box(g, 0.98, 1.08, 0.02, DARK, CX, CY, -0.9);
    for (i = 0; i < 22; i++) box(g, 0.94, 0.018, 0.05, STEEL, CX, CY - 0.5 + i * 0.0476, -0.915);
    [-1, 1].forEach(function (s) { box(g, 0.05, 1.16, 0.08, ALU, CX + s * 0.5, CY, -0.92); }); [-1, 1].forEach(function (s) { box(g, 1.0, 0.06, 0.1, STEEL, CX, CY + s * 0.57, -0.93); });
    cyl(g, 0.11, 0.05, STEEL, CX + 0.6, CY + 0.34, -0.74, 'x'); cyl(g, 0.05, 0.02, DARK, CX + 0.63, CY + 0.34, -0.74, 'x'); cyl(g, 0.065, 0.05, STEEL, CX + 0.6, CY + 0.06, -0.74, 'x'); hex(g, 0.1, 0.08, STEEL, CX + 0.61, CY - 0.36, -0.74, 'x');
    tag = 'fan'; cyl(g, 0.5, 0.05, DARK, CX, CY, -0.53, 'z', 0.5, 40);
    [0.52, 0.45, 0.38, 0.31, 0.24].forEach(function (r) { ring(g, r, 0.009, BLK2, CX, CY, -0.4, 'z'); }); around(8, 0.36, function (a, b, t) { var w = box(g, 0.36, 0.014, 0.014, BLK2, CX + a, CY + b, -0.41); w.rotation.z = t; }); around(4, 0.52, function (a, b) { cyl(g, 0.012, 0.16, BLK2, CX + a, CY + b, -0.46, 'z'); }, PI / 4);
    for (i = 0; i < 6; i++) { var bl = box(g, 0.32, 0.12, 0.015, BLK2, CX + Math.cos(i * PI / 3) * 0.28, CY + Math.sin(i * PI / 3) * 0.28, -0.47); bl.rotation.z = i * PI / 3; bl.rotateX(0.5); }
    cyl(g, 0.24, 0.5, BLK, CX, CY, -0.08, 'z', 0.24, 32); cyl(g, 0.25, 0.14, BLK, CX, CY, 0.24, 'z', 0.25, 32); add(g, new THREE.SphereGeometry(0.25, 28, 12, 0, PI * 2, 0, PI / 2), BLK, CX, CY, 0.31).rotation.x = PI / 2; g.children[g.children.length - 1].scale.set(1, 0.35, 1);
    box(g, 0.14, 0.26, 0.3, BLK2, CX + 0.26, CY - 0.06, -0.06); box(g, 0.3, 0.05, 0.36, BLK2, CX, CY - 0.27, -0.08);
    var cl = decal(g, 0.24, 0.13, 128, function (c, w, h) { c.fillStyle = '#e6e0c6'; c.fillRect(0, 0, w, h); lines(c, 8, 10, w - 16, 4, 14); }, CX + 0.165, CY + 0.19, -0.08, '+y'); cl.rotation.set(0, 0, 0); cl.lookAt(CX + 2, CY + 2.2, -0.08); cl.position.set(CX + 0.165, CY + 0.182, -0.08);
    tag = ''; decal(g, 0.26, 0.42, 128, function (c, w, h) { c.fillStyle = '#eef0f2'; c.fillRect(0, 0, w, h); c.fillStyle = '#e2b21c'; c.fillRect(0, 0, w, 44); c.fillStyle = '#2d4a86'; c.font = '600 21px sans-serif'; c.textAlign = 'center'; c.fillText('COOLER', w / 2, 76); lines(c, 14, 96, w - 28, 6, 15); }, CX - 0.585, CY + 0.05, -0.72, '-x');

    /* ---- electrical box ---- */
    /* the owner has two versions of this box: 'side' has the buttons on the left wall, 'front' has them on the door. The inside is the same.
       Shapes that belong to one version sit in a group marked with it, and the page shows one version at a time */
    var alt = {};
    function ver(v, on) { var n = new THREE.Group(); n.userData.ver = v; on.add(n); return n; }
    var EX = -1.18, EY = 3.18, EZ = 0.12, EW = 0.62, EH = 1.78, ED = 2.0;
    g = part('pu_elec', 'Electrical box', 'left side, left front, right side', [EX - 0.3, EY + 0.95, EZ]);
    [-0.78, 0.78].forEach(function (d) { box(g, 0.1, 2.2, 0.12, BLK2, EX + EW / 2 + 0.06, 3.0, EZ + d); box(g, 0.24, 0.04, 0.2, PAINT2, EX + EW / 2 + 0.04, 1.91, EZ + d); }); box(g, 0.05, 0.1, 1.6, BLK2, EX + EW / 2 + 0.06, EY + 0.2, EZ);
    tag = 'shell';
    box(g, 0.03, EH, ED, BOXM, EX + EW / 2 - 0.015, EY, EZ); [-1, 1].forEach(function (d) { box(g, EW, EH, 0.03, BOXM, EX, EY, EZ + d * (ED / 2 - 0.015)); box(g, EW, 0.03, ED, BOXM, EX, EY + d * (EH / 2 - 0.015), EZ); });
    tag = 'plate'; box(g, 0.04, EH - 0.14, ED - 0.14, WHT, EX + EW / 2 - 0.05, EY, EZ); tag = '';
    [-0.65, 0, 0.65].forEach(function (y) { cyl(g, 0.03, 0.14, BLK2, EX - EW / 2 - 0.02, EY + y, EZ + ED / 2 + 0.02); });
    /* everything on the door hangs from its hinge, on the side nearest the baler */
    function hinged(on) { var h = new THREE.Group(), n = new THREE.Group(); h.position.set(EX - EW / 2 - 0.02, EY, EZ + ED / 2); n.position.copy(h.position).negate(); h.add(n); on.add(h); doors.push(h); return n; }
    var boxG = g; g = hinged(boxG); box(g, 0.08, EH + 0.02, ED + 0.02, BOXM, EX - EW / 2 - 0.06, EY, EZ);
    var DX = EX - EW / 2 - 0.1, doorG = g; g = ver('side', doorG);
    /* u from left to right, v from top to bottom, across the front of the door */
    function dz(u) { return EZ - ED / 2 - 0.01 + u * (ED + 0.02); } function dy(v) { return EY + EH / 2 + 0.01 - v * (EH + 0.02); }
    function legend(c, w, h, a, b) { c.fillStyle = '#15171a'; c.fillRect(0, 0, w, h); c.fillStyle = '#f2f2ee'; c.textAlign = 'center'; c.font = '600 ' + Math.round(w * 0.17) + 'px sans-serif'; c.fillText(a, w / 2, h * (b ? 0.15 : 0.22), w - 8); if (b) c.fillText(b, w / 2, h * 0.31, w - 8); }
    function ringText(c, w) { var q = w / 2; c.fillStyle = '#e9bd1d'; c.beginPath(); c.arc(q, q, q - 1, 0, 7); c.fill(); c.fillStyle = '#17181a'; c.font = '700 ' + Math.round(w * 0.15) + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      [['EMERGENCY', -1], ['STOP', 1]].forEach(function (t) { t[0].split('').forEach(function (ch, i) { var a = (i - (t[0].length - 1) / 2) * 0.29; c.save(); c.translate(q, q); c.rotate(t[1] < 0 ? a : -a); c.translate(0, t[1] * q * 0.8); c.fillText(ch, 0, 0); c.restore(); }); }); }
    cyl(g, 0.045, 0.03, BLK2, DX - 0.01, EY - 0.1, EZ - 0.86, 'x'); [[0.05, 0.62], [-0.45, 0.35]].forEach(function (c) { cyl(g, 0.025, 0.03, STEEL, DX - 0.005, EY + c[0], EZ + c[1], 'x'); });
    decal(g, 0.62, 0.22, 512, function (c, w, h) { c.fillStyle = '#e8892b'; c.fillRect(0, 0, w, h); c.strokeStyle = '#3a2410'; c.lineWidth = 5; c.strokeRect(6, 6, w - 12, h - 12); c.fillStyle = '#3a2410'; c.font = '700 34px sans-serif'; c.fillText('WARNING', 22, 48); for (var k = 0; k < 5; k++) c.fillRect(22, 66 + k * 21, w - 44 - (k === 4 ? 120 : 0), 6); }, DX - 0.003, EY + 0.28, EZ - 0.28, '-x');
    decal(g, 0.44, 0.34, 512, function (c, w, h) { c.fillStyle = '#f2f3f1'; c.fillRect(0, 0, w, h); c.fillStyle = '#e8892b'; c.fillRect(0, 0, w, 84); c.fillStyle = '#15171a'; c.font = '700 58px sans-serif'; c.textAlign = 'center'; c.fillText('WARNING', w / 2, 62); c.fillStyle = '#2d4a86'; c.font = '600 32px sans-serif'; c.fillText('Arc Flash and Shock Hazard', w / 2, 130, w - 30); c.textAlign = 'left'; for (var k = 0; k < 5; k++) c.fillRect(30, 170 + k * 38, w * 0.52, 8); c.strokeStyle = '#2d4a86'; c.lineWidth = 7; c.strokeRect(w * 0.7, 180, 90, 140); }, DX - 0.003, EY - 0.03, EZ - 0.36, '-x');
    decal(g, 0.44, 0.32, 512, function (c, w, h) { c.fillStyle = '#f0c419'; c.fillRect(0, 0, w, h); c.strokeStyle = '#15171a'; c.lineWidth = 8; c.strokeRect(8, 8, w - 16, h - 16); c.fillStyle = '#15171a'; c.fillRect(20, 20, w - 40, 100); c.textAlign = 'center'; c.fillStyle = '#f0c419'; c.font = '700 84px sans-serif'; c.fillText('CAUTION', w / 2, 100, w - 70); c.fillStyle = '#15171a'; c.font = '700 50px sans-serif'; c.fillText('HIGH VOLTAGE', w / 2, 178, w - 60); for (var k = 0; k < 4; k++) c.fillRect(50, 210 + k * 34, w - 100, 9); }, DX - 0.003, EY - 0.4, EZ - 0.4, '-x');
    decal(g, 0.48, 0.66, 512, function (c, w, h) { c.fillStyle = '#eceff2'; c.fillRect(0, 0, w, h); c.fillStyle = '#5a6a86'; c.fillRect(30, 28, 190, 34); lines(c, 30, 90, w - 60, 24, 24); }, DX - 0.003, EY + 0.5, EZ + 0.66, '-x');
    /* the door of the front version, from the owner's photo of 22 Dec 2026 */
    g = ver('front', doorG);
    [[0.03, 0.27], [0.06, 0.84]].forEach(function (c) { cyl(g, 0.036, 0.02, BLK2, DX - 0.005, dy(c[1]), dz(c[0]), 'x'); cyl(g, 0.024, 0.026, STEEL, DX - 0.008, dy(c[1]), dz(c[0]), 'x'); });
    function hazard(u, v, w, h, col, word, sign) {
      decal(g, w, h, 640, function (c, W, H) {
        c.fillStyle = '#f3f3f0'; c.fillRect(0, 0, W, H); var x = W * 0.36, k;
        c.lineJoin = 'round'; c.fillStyle = '#f2c81e'; c.strokeStyle = '#15171a'; c.lineWidth = 11; c.beginPath(); c.moveTo(W * 0.18, H * 0.13); c.lineTo(W * 0.32, H * 0.88); c.lineTo(W * 0.04, H * 0.88); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#15171a'; c.beginPath(); (sign === 'bolt' ? [[0.19, 0.36], [0.155, 0.6], [0.18, 0.58], [0.165, 0.76], [0.21, 0.52], [0.185, 0.54], [0.205, 0.37]] : [[0.165, 0.82], [0.163, 0.7], [0.135, 0.58], [0.142, 0.555], [0.16, 0.61], [0.157, 0.46], [0.167, 0.45], [0.171, 0.57], [0.173, 0.42], [0.184, 0.42], [0.185, 0.57], [0.191, 0.44], [0.201, 0.45], [0.199, 0.59], [0.208, 0.5], [0.217, 0.52], [0.207, 0.7], [0.205, 0.82]]).forEach(function (p, i) { c[i ? 'lineTo' : 'moveTo'](p[0] * W, p[1] * H); }); c.fill();
        [[word, 0], ['ATTENTION', 0.51]].forEach(function (t) { c.fillStyle = col; c.fillRect(x, H * (t[1] + 0.02), W * 0.625, H * 0.22); c.fillStyle = '#15171a'; c.font = '600 ' + Math.round(H * 0.2) + 'px sans-serif'; c.textAlign = 'center'; c.fillText(t[0], x + W * 0.31, H * (t[1] + 0.2), W * 0.56); for (k = 0; k < 2; k++) c.fillRect(x + 8, H * (t[1] + 0.3 + k * 0.1), W * (k ? 0.42 : 0.55), H * 0.03); });
      }, DX - 0.003, dy(v), dz(u), '-x');
    }
    hazard(0.68, 0.175, 0.97, 0.385, '#f2dc1c', 'CAUTION', 'bolt'); hazard(0.68, 0.39, 0.97, 0.35, '#e8892b', 'WARNING', 'hand');
    decal(g, 0.48, 0.56, 384, function (c, w, h) { c.fillStyle = '#eceff0'; c.fillRect(0, 0, w, h); c.fillStyle = '#26282b'; c.font = '700 30px serif'; c.textAlign = 'left'; c.fillText('Harmony', 12, 36); c.font = '700 18px sans-serif'; c.textAlign = 'center'; c.fillText('INSPECTION POINTS', w / 2, 66); [0, 1, 2].forEach(function (k) { lines(c, 14 + k * 122, 82, 100, 5, 13); }); c.fillStyle = '#6d7479'; for (var k = 0; k < 14; k++) { c.fillRect(14, 176 + k * 17, 80, 2); c.fillRect(108, 176 + k * 17, 40, 2); c.fillRect(162, 176 + k * 17, w - 176, 2); } }, DX - 0.003, dy(0.58), dz(0.145), '-x');
    decal(g, 0.56, 0.13, 512, function (c, w, h) { c.fillStyle = '#ec7d1f'; c.fillRect(0, 0, w, h); c.strokeStyle = '#3a2410'; c.lineWidth = 3; c.strokeRect(4, 4, w - 8, h - 8); c.fillStyle = '#2b1a0b'; c.font = '700 22px sans-serif'; c.fillText('WARNING!', 14, 30); c.fillRect(134, 18, w - 160, 7); for (var k = 0; k < 4; k++) c.fillRect(14, 42 + k * 15, w - 40 - (k === 3 ? 180 : 0), 5); }, DX - 0.003, dy(0.945), dz(0.82), '-x');
    g = boxG; [[-0.5, 0.05], [-0.1, 0.05], [0.12, 0.05], [0.34, 0.05]].forEach(function (c) { cyl(g, 0.05, 0.1, BLK2, EX + c[1], EY - EH / 2 - 0.05, EZ + c[0]); tube(g, [[EX + c[1], EY - EH / 2 - 0.08, EZ + c[0]], [EX + 0.12, 2.0, EZ + c[0]], [EX + 0.6, 1.94, EZ + c[0] * 0.6 + 0.1], [AX - 0.2, 1.94, 0.12 + c[0] * 0.3], [0.6, 1.94, 0.1 + c[0] * 0.25], [0.95, 2.05, -0.05 + c[0] * 0.2]], 0.035, CON); });
    [['side', 0.5], ['front', -0.76]].forEach(function (q) { var n = ver(q[0], g); cyl(n, 0.15, 0.2, BLK, EX, EY + EH / 2 + 0.1, EZ + q[1], 'y', 0.11); var T = EY + EH / 2, z = EZ + q[1]; tag = 'supply'; tube(n, [[EX, T + 0.12, z], [EX - 0.08, T + 0.26, z], [EX - 0.4, T + 0.55, z], [EX - 0.72, T + 1.0, z], [EX - 0.85, T + 2.2, z + 0.05], [EX - 0.9, T + 4.4, z + 0.1]], 0.085, BLK, 60); tag = ''; });       /* power feed, leaning out past the chute box (photos), cut short at the top: top right on the side version, top left on the front version */
    cyl(g, 0.1, 0.1, STEEL, EX + 0.16, EY - 0.7, EZ + ED / 2 + 0.05, 'z');

    g = part('pu_e_disc', 'Main disconnect', 'left side', [DX - 0.1, EY + 0.6, EZ - 0.38]); var discG = g; alt.pu_e_disc = V([DX - 0.1, dy(0.26), dz(0.22)]);
    g = hinged(ver('front', discG));
    var hy = dy(0.265), hz = dz(0.22); cyl(g, 0.15, 0.04, YEL, DX - 0.02, hy, hz, 'x', 0.15, 8); cyl(g, 0.12, 0.1, RED, DX - 0.08, hy, hz, 'x', 0.12, 36); box(g, 0.08, 0.36, 0.075, RED, DX - 0.15, hy - 0.12, hz); box(g, 0.02, 0.18, 0.035, BLK, DX - 0.195, hy - 0.05, hz);
    g = hinged(ver('side', discG));
    cyl(g, 0.17, 0.04, YEL, DX - 0.02, EY + 0.58, EZ - 0.38, 'x', 0.17, 36); cyl(g, 0.12, 0.1, RED, DX - 0.08, EY + 0.58, EZ - 0.38, 'x'); var hd = box(g, 0.08, 0.4, 0.085, RED, DX - 0.15, EY + 0.5, EZ - 0.33); hd.rotation.x = -0.5; var hs = box(g, 0.02, 0.2, 0.035, BLK, DX - 0.195, EY + 0.55, EZ - 0.36); hs.rotation.x = -0.5;
    var SZ = EZ - ED / 2;
    /* one button or switch: on the left wall at (x, y) facing -z, or on the door at (x, y) facing -x */
    function spot(id, v, x, y) { var n = v === 'side' ? ver(v, P[id].group) : hinged(ver(v, P[id].group)), m = new THREE.Group(); if (v === 'side') { m.position.set(EX + x, EY + y, SZ); m.rotation.y = PI; } else { m.position.set(DX, dy(y), dz(x)); m.rotation.y = -PI / 2; if (/led|key|sel|reset/.test(id)) m.scale.setScalar(0.85); alt[id] = V([DX - 0.08, dy(y), dz(x)]); } n.add(m); return m; }
    function tab(m, a, b) { box(m, 0.115, 0.155, 0.014, BLK, 0, 0.015, 0.007); decal(m, 0.11, 0.15, 128, function (c, w, h) { legend(c, w, h, a, b); }, 0, 0.015, 0.0155); }
    function lampOn(m) { cyl(m, 0.044, 0.03, M(0xd8dadb, 0.5, 0.1), 0, -0.02, 0.028, 'z'); cyl(m, 0.038, 0.04, M(0xffffff, 0.3, 0), 0, -0.02, 0.05, 'z'); }
    function turn(m, a) { cyl(m, 0.047, 0.04, BLK2, 0, -0.02, 0.034, 'z'); var k = box(m, 0.03, 0.105, 0.045, BLK, 0, -0.02, 0.07); k.rotation.z = a; var w = box(m, 0.016, 0.045, 0.004, WHT, -Math.sin(a) * 0.03, -0.02 + Math.cos(a) * 0.03, 0.0945); w.rotation.z = a; }
    function stopBtn(m) { cyl(m, 0.085, 0.012, YEL, 0, 0, 0.006, 'z', 0.085, 36); var t = decal(m, 0.168, 0.168, 256, function (c, w) { ringText(c, w); }, 0, 0, 0.0135); t.material.alphaTest = 0.5; cyl(m, 0.04, 0.07, YEL, 0, 0, 0.045, 'z'); cyl(m, 0.05, 0.03, RED, 0, 0, 0.09, 'z', 0.06); cyl(m, 0.06, 0.035, RED, 0, 0, 0.12, 'z', 0.056); }
    function toggle(m, cap) { cyl(m, 0.022, 0.014, STEEL, 0, 0, 0.007, 'z', 0.022, 6); cyl(m, 0.014, 0.03, STEEL, 0, 0, 0.025, 'z'); var l = cyl(m, cap ? 0.013 : 0.007, 0.06, cap ? WGREYB : STEEL, 0, -0.018, 0.058, 'z'); l.rotation.x = PI / 2 + 0.5; }
    var WGREYB = M(0x6c7278, 0.7, 0.05), BLUEB = M(0x1f6fc4, 0.4, 0.1), m;
    part('pu_e_led', 'Power-on lamp', 'photos', [EX, EY + 0.52, SZ - 0.1]); m = spot('pu_e_led', 'side', 0, 0.5); tab(m, 'POWER ON'); lampOn(m); m = spot('pu_e_led', 'front', 0.41, 0.7); tab(m, 'POWER ON'); lampOn(m);
    part('pu_e_key', 'Key switch', 'photos', [EX, EY + 0.24, SZ - 0.1]);
    m = spot('pu_e_key', 'side', 0, 0.22); tab(m, 'START ON OFF'); cyl(m, 0.05, 0.055, BLK2, 0, -0.02, 0.04, 'z'); cyl(m, 0.026, 0.006, STEEL, 0, -0.02, 0.07, 'z'); box(m, 0.014, 0.03, 0.004, WHT, 0.012, 0.012, 0.069).rotation.z = -0.4;
    m = spot('pu_e_key', 'front', 0.42, 0.795); tab(m, 'RUN', 'START   OFF'); cyl(m, 0.046, 0.055, BLK2, 0, -0.02, 0.04, 'z'); cyl(m, 0.024, 0.006, STEEL, 0, -0.02, 0.07, 'z'); box(m, 0.014, 0.03, 0.004, WHT, 0, 0.012, 0.069); box(m, 0.008, 0.075, 0.04, STEEL, 0, -0.045, 0.09);
    part('pu_e_sel', 'Selector', 'photos', [EX, EY - 0.04, SZ - 0.1]); m = spot('pu_e_sel', 'side', 0, -0.04); tab(m, 'OFF   ON'); turn(m, -0.55); m = spot('pu_e_sel', 'front', 0.57, 0.705); tab(m, 'CONV', 'OFF   ON'); turn(m, -0.45);
    part('pu_e_stop', 'Emergency stop', 'photos', [EX, EY - 0.3, SZ - 0.14]); stopBtn(spot('pu_e_stop', 'side', 0, -0.3)); stopBtn(spot('pu_e_stop', 'front', 0.5, 0.89));
    part('pu_e_tog', 'Unmarked switches', 'photos', [EX - 0.13, EY - 0.45, SZ - 0.1]); m = spot('pu_e_tog', 'side', -0.14, -0.42); m.position.y += 0.02; turn(m, 0.25); toggle(spot('pu_e_tog', 'side', -0.13, -0.6), true); toggle(spot('pu_e_tog', 'front', 0.67, 0.71));
    part('pu_e_reset', 'Reset button', 'front photo', [DX - 0.08, dy(0.795), dz(0.575)]); m = spot('pu_e_reset', 'front', 0.575, 0.795); tab(m, 'RESET'); cyl(m, 0.046, 0.024, BLK2, 0, -0.02, 0.026, 'z'); cyl(m, 0.038, 0.03, BLUEB, 0, -0.02, 0.036, 'z');
    part('pu_e_hour', 'Hour meter', 'left front', [EX - 0.05, EY - 0.62, EZ + ED / 2 + 0.05]); g = ver('side', P.pu_e_hour.group); cyl(g, 0.1, 0.04, BLK, EX - 0.12, EY - 0.62, EZ + ED / 2 + 0.02, 'z', 0.1, 32); box(g, 0.1, 0.035, 0.012, WHT, EX - 0.12, EY - 0.6, EZ + ED / 2 + 0.045);
    m = spot('pu_e_hour', 'front', 0.485, 0.605); cyl(m, 0.092, 0.03, BLK, 0, 0, 0.015, 'z', 0.092, 36); cyl(m, 0.078, 0.02, BLK2, 0, 0, 0.032, 'z', 0.078, 36); decal(m, 0.11, 0.09, 128, function (c, w, h) { c.fillStyle = '#1d2023'; c.fillRect(0, 0, w, h); c.fillStyle = '#8b938c'; c.fillRect(14, 36, 62, 24); c.fillStyle = '#e9e9e4'; c.font = '600 13px sans-serif'; c.textAlign = 'center'; c.fillText('QUARTZ', w / 2, 16); c.fillText('HOURS', 44, 32); c.font = '700 18px sans-serif'; c.fillText('EMM', w / 2, 92); }, 0, 0, 0.0425);
    part('pu_e_contact', 'Contact blocks', 'manual', [EX, EY + 0.2, SZ + 0.12]);
    [[0, 0.48], [0, 0.2], [0, -0.06], [0, -0.3]].forEach(function (q) { box(spot('pu_e_contact', 'side', q[0], q[1]), 0.12, 0.13, 0.15, BLK2, 0, 0, -0.105); });
    [[0.41, 0.71], [0.57, 0.715], [0.42, 0.805], [0.575, 0.805], [0.5, 0.89]].forEach(function (q) { box(spot('pu_e_contact', 'front', q[0], q[1]), 0.11, 0.12, 0.14, BLK2, 0, 0, -0.15); }); alt.pu_e_contact = V([DX + 0.2, dy(0.8), dz(0.5)]);

    /* ---- inside the electrical box, from the owner's video (22 Dec 2026). Facing the open door: u runs left to right and v top to bottom
       across the white plate (0 to 1), d is how far a thing stands out from the plate ---- */
    var PX = EX + EW / 2 - 0.07, PW = ED - 0.14, PH = EH - 0.14;
    function Y(v) { return EY + PH / 2 - v * PH; } function Z(u) { return EZ - PW / 2 + u * PW; } function at(u, v, d) { return [PX - d, Y(v), Z(u)]; }
    function bx(g, u, v, w, h, d, mat, d0) { d0 = d0 || 0; return box(g, d, h, w, mat, PX - d0 - d / 2, Y(v), Z(u)); }
    function face(g, u, v, w, h, d, px, draw) { return decal(g, w, h, px, draw, PX - d - 0.002, Y(v), Z(u), '-x'); }
    function dot(g, u, v, r, d, mat, len) { return cyl(g, r, len || 0.012, mat, PX - d, Y(v), Z(u), 'x', r, 16); }
    function wire(g, pts, r, mat, raw) { return add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (p) { return V(raw ? p : at(p[0], p[1], p[2])); }), false, 'centripetal'), 26, r, 7, false), mat); }
    function lit(c) { var m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0, emissive: 0x000000 }); return m; }
    var CREAM = M(0xdad6c6, 0.6, 0.05), BEIGE = M(0xc9c4b0, 0.65, 0.05), LGREY = M(0xc4c6c1, 0.6, 0.05), MGREY = M(0x9da19c, 0.6, 0.05), CRED = M(0xb8292c, 0.5, 0.05), CBLUE = M(0x2f6fc0, 0.5, 0.05), NAVY = M(0x25307a, 0.6, 0.05),
      BROWN = M(0x8f4d32, 0.6, 0.05), WGREY = M(0x8d9398, 0.6, 0.05), GRN = M(0x2f8a57, 0.5, 0.05), COPPER = M(0xb87a4b, 0.4, 0.6), LGRN = lit(0x7be04a), LYEL = lit(0xffd84a), CONB = M(0x16181a, 0.6, 0.05);

    g = part('pu_e_rail', 'DIN rails', 'video', at(0.03, 0.47, 0.1));
    [[0.07, 0.62, 0.185], [0.05, 0.98, 0.475], [0.03, 0.98, 0.765]].forEach(function (q) {
      var w = (q[1] - q[0]) * PW, u = (q[0] + q[1]) / 2; bx(g, u, q[2], w, 0.115, 0.012, STEEL); [-1, 1].forEach(function (e) { bx(g, u, q[2] + e * 0.03, w, 0.02, 0.03, STEEL); });
      for (var k = q[0] + 0.025; k < q[1]; k += 0.045) bx(g, k, q[2], 0.045, 0.02, 0.003, BLK2, 0.012);
    });

    g = P.pu_e_disc.group;                                   /* the block on the plate; its red handle is on the door */
    bx(g, 0.215, 0.185, 0.3, 0.3, 0.17, BEIGE, 0.03); bx(g, 0.215, 0.185, 0.24, 0.36, 0.11, LGREY, 0.03); bx(g, 0.215, 0.19, 0.2, 0.2, 0.02, CREAM, 0.2);
    [[-1, -1], [0, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) { dot(g, 0.215 + c[0] * 0.062, 0.185 + c[1] * 0.07, 0.014, 0.205, STEEL); });
    [-1, 1].forEach(function (e) { var b = bx(g, 0.215 + e * 0.036, 0.15, 0.1, 0.01, 0.006, BLK, 0.2); b.rotation.x = e * 0.6; });
    var lv = bx(g, 0.2, 0.17, 0.05, 0.05, 0.03, M(0xe59a1c, 0.5, 0.05), 0.215); lv.rotation.x = 0.4; bx(g, 0.225, 0.21, 0.05, 0.13, 0.08, LGREY, 0.21); bx(g, 0.225, 0.21, 0.028, 0.028, 0.16, STEEL, 0.28);
    face(g, 0.268, 0.22, 0.05, 0.026, 0.203, 128, function (c, w, h) { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#222'; c.font = '700 40px sans-serif'; c.textAlign = 'center'; c.fillText('DISC', w / 2, h * 0.75); });

    g = part('pu_e_fuse', 'Circuit breaker and fuse blocks', 'video', at(0.5, 0.06, 0.3));
    bx(g, 0.472, 0.17, 0.06, 0.3, 0.17, LGREY, 0.03); bx(g, 0.472, 0.17, 0.06, 0.15, 0.05, CREAM, 0.2); bx(g, 0.472, 0.16, 0.04, 0.05, 0.05, CBLUE, 0.24); bx(g, 0.472, 0.195, 0.025, 0.02, 0.006, RED, 0.25);
    [0.095, 0.245].forEach(function (v) { dot(g, 0.472, v, 0.016, 0.205, STEEL); });
    [[0.512, '5A'], [0.545, '4A']].forEach(function (q) {
      bx(g, q[0], 0.175, 0.055, 0.27, 0.2, BLK, 0.03); [0.11, 0.24].forEach(function (v) { dot(g, q[0], v, 0.013, 0.235, STEEL); }); bx(g, q[0], 0.165, 0.035, 0.07, 0.02, BLK2, 0.23);
      face(g, q[0], 0.215, 0.036, 0.024, 0.231, 96, function (c, w, h) { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; c.font = '700 50px sans-serif'; c.textAlign = 'center'; c.fillText(q[1], w / 2, h * 0.8); });
    });

    g = part('pu_e_trans', '24 volt power supply', 'video', at(0.69, 0.05, 0.45));
    bx(g, 0.68, 0.2, 0.36, 0.44, 0.36, BLK, 0.03); for (var k = 0; k < 9; k++) bx(g, 0.68, 0.2, 0.3, 0.004, 0.02, MGREY, 0.06 + k * 0.034).position.y = Y(0.2) + 0.2215;
    for (k = 0; k < 6; k++) [0.12, 0.2, 0.28].forEach(function (d) { box(g, 0.05, 0.012, 0.004, DARK, PX - d, Y(0.13) - k * 0.035, Z(0.68) - 0.181); });
    face(g, 0.68, 0.2, 0.36, 0.44, 0.39, 512, function (c, w, h) {
      c.fillStyle = '#24272b'; c.fillRect(0, 0, w, h); c.fillStyle = '#e6e2d6'; c.beginPath(); c.moveTo(8, h - 10); c.lineTo(8, h * 0.5); c.quadraticCurveTo(10, h * 0.42, 70, h * 0.42); c.lineTo(w - 22, h * 0.42); c.lineTo(w - 22, h - 10); c.fill();
      c.fillStyle = '#fff'; c.fillRect(24, h * 0.24, 74, 44); c.fillStyle = '#222'; c.font = '600 30px sans-serif'; c.fillText('PWS', 30, h * 0.24 + 33); c.fillStyle = '#2b3f9a'; c.fillRect(24, h * 0.335, 52, 44); c.fillStyle = '#fff'; c.font = '700 30px sans-serif'; c.fillText('AB', 29, h * 0.335 + 32); c.font = 'italic 600 26px sans-serif'; c.fillText('Allen-Bradley', 88, h * 0.4);
      c.font = '600 26px sans-serif'; c.fillText('+  +  \u2212  \u2212', 300, h * 0.14); c.fillText('DC 24V / 20A', 286, h * 0.195); c.font = '22px sans-serif'; c.fillText('DC ok', 372, h * 0.3);
      c.fillStyle = '#2f3f8f'; c.font = 'italic 700 46px sans-serif'; c.fillText('1606-XLS', 272, h * 0.56); c.font = '22px sans-serif'; c.fillText('POWER SUPPLY', 280, h * 0.605); c.font = '26px sans-serif'; c.fillText('Input', 40, h * 0.86); c.font = '600 28px sans-serif'; c.fillText('N   L', 44, h * 0.915);
    });
    dot(g, 0.71, 0.13, 0.014, 0.394, LGRN); bx(g, 0.74, 0.085, 0.17, 0.05, 0.03, BLK2, 0.38); bx(g, 0.615, 0.325, 0.13, 0.055, 0.05, BLK, 0.37);
    [0.598, 0.615, 0.632].forEach(function (u) { dot(g, u, 0.322, 0.01, 0.422, STEEL); });

    g = part('pu_e_starter', 'Motor starter', 'video', at(0.2, 0.42, 0.42));
    bx(g, 0.235, 0.53, 0.29, 0.38, 0.22, BLK2, 0.03); bx(g, 0.24, 0.53, 0.31, 0.24, 0.1, BLK, 0.25); bx(g, 0.23, 0.53, 0.27, 0.2, 0.04, BLK2, 0.34);
    [0.445, 0.615].forEach(function (v, n) { bx(g, 0.23, v, 0.27, 0.085, 0.09, CREAM, 0.25); [-1, 0, 1].forEach(function (e) { dot(g, 0.23 + e * 0.045, v, 0.022, 0.342, n ? MGREY : STEEL); dot(g, 0.23 + e * 0.045, v, 0.01, 0.35, BLK); }); });
    [-1, 1].forEach(function (e) { bx(g, 0.23 + e * 0.034, 0.522, 0.09, 0.036, 0.015, RED, 0.38); }); bx(g, 0.23, 0.522, 0.05, 0.048, 0.022, RED, 0.38); bx(g, 0.23, 0.55, 0.075, 0.024, 0.008, WHT, 0.38);
    face(g, 0.19, 0.488, 0.09, 0.045, 0.381, 192, function (c, w, h) { c.fillStyle = '#2b2f33'; c.fillRect(0, 0, w, h); c.fillStyle = '#e8e8e4'; c.font = '600 40px sans-serif'; c.fillText('CJX2', 6, 40); c.fillText('D80 11', 6, 84); });
    face(g, 0.185, 0.572, 0.07, 0.026, 0.381, 160, function (c, w, h) { c.fillStyle = '#2b2f33'; c.fillRect(0, 0, w, h); c.fillStyle = '#e8e8e4'; c.font = '700 44px sans-serif'; c.fillText('CNC', 6, 46); });

    g = part('pu_e_overload', 'Motor overload', 'video', at(0.2, 0.7, 0.42));
    bx(g, 0.24, 0.69, 0.25, 0.12, 0.26, BLK, 0.05); bx(g, 0.24, 0.675, 0.23, 0.06, 0.03, BLK2, 0.31); bx(g, 0.282, 0.7, 0.05, 0.05, 0.035, M(0xe0452c, 0.45, 0.05), 0.31);
    face(g, 0.214, 0.708, 0.14, 0.036, 0.342, 256, function (c, w, h) { c.fillStyle = '#b9ae83'; c.fillRect(0, 0, w, h); c.fillStyle = '#2a261a'; c.font = '600 32px sans-serif'; c.fillText('80363', 10, 34); c.fillRect(120, 24, 120, 5); c.fillRect(120, 40, 90, 5); });
    for (k = 0; k < 6; k++) dot(g, 0.19 + k * 0.02, 0.73, 0.009, 0.312, STEEL);

    g = part('pu_e_relay', 'Small contactor', 'video', at(0.46, 0.4, 0.25));
    bx(g, 0.465, 0.485, 0.15, 0.17, 0.12, BEIGE, 0.03); bx(g, 0.465, 0.485, 0.145, 0.1, 0.05, CREAM, 0.15); bx(g, 0.472, 0.49, 0.035, 0.035, 0.012, MGREY, 0.2); bx(g, 0.472, 0.49, 0.014, 0.022, 0.012, BLK2, 0.21);
    [0.442, 0.53].forEach(function (v) { for (var i = 0; i < 4; i++) { dot(g, 0.438 + i * 0.018, v, 0.013, 0.153, STEEL); } });
    face(g, 0.44, 0.475, 0.045, 0.045, 0.202, 96, function (c, w, h) { c.fillStyle = '#f3dc1f'; c.fillRect(0, 0, w, h); c.fillStyle = '#26241a'; c.font = '700 34px cursive'; c.fillText('KM', 14, 38); c.fillText('194', 12, 80); });

    g = part('pu_e_safety', 'Safety relays', 'video', at(0.64, 0.38, 0.45));
    bx(g, 0.592, 0.485, 0.03, 0.2, 0.18, LGREY, 0.02);
    [[0.627, 'SR1'], [0.68, 'SR2']].forEach(function (q) {
      bx(g, q[0], 0.5, 0.092, 0.34, 0.3, CRED, 0.03); bx(g, q[0], 0.5, 0.092, 0.24, 0.05, CRED, 0.33);
      [0.405, 0.43].forEach(function (v, n) { bx(g, q[0], v, 0.086, 0.036, 0.03, BLK, 0.31 + n * 0.02); }); bx(g, q[0], 0.592, 0.086, 0.04, 0.03, BLK, 0.32);
      face(g, q[0], 0.505, 0.088, 0.22, 0.38, 160, function (c, w, h) { c.fillStyle = '#b8292c'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.fillRect(16, 96, 78, 44); c.fillStyle = '#111'; c.font = '700 34px sans-serif'; c.fillText(q[1], 22, 130); c.fillStyle = '#f4dcdc'; for (var i = 0; i < 4; i++) { c.fillRect(12 + i * 36, 18, 22, 9); c.fillRect(12 + i * 36, 44, 22, 9); c.fillRect(12 + i * 36, 350, 22, 9); } c.strokeStyle = '#f4dcdc'; c.lineWidth = 3; for (i = 0; i < 4; i++) { c.beginPath(); c.moveTo(84 + i * 18, 170); c.lineTo(84 + i * 18, 320); c.stroke(); } });
      [0.503, 0.523, 0.543].forEach(function (v) { dot(g, q[0] - 0.012, v, 0.009, 0.386, LYEL); });
    });

    g = part('pu_e_plc', 'PLC', 'video', at(0.82, 0.36, 0.42));
    bx(g, 0.826, 0.425, 0.42, 0.19, 0.33, LGREY, 0.03); bx(g, 0.748, 0.5, 0.13, 0.42, 0.33, LGREY, 0.03); bx(g, 0.862, 0.56, 0.29, 0.22, 0.17, MGREY, 0.03); bx(g, 0.95, 0.46, 0.05, 0.24, 0.12, LGREY, 0.02); bx(g, 0.95, 0.355, 0.05, 0.06, 0.1, WHT, 0.02);
    for (k = 0; k < 8; k++) box(g, 0.022, 0.004, 0.36, MGREY, PX - 0.07 - k * 0.035, Y(0.425) + 0.096, Z(0.826)); [0.78, 0.87].forEach(function (u) { bx(g, u, 0.36, 0.05, 0.03, 0.05, BLK, 0.05); });
    face(g, 0.826, 0.4, 0.41, 0.085, 0.36, 512, function (c, w, h) {
      c.fillStyle = '#d9dad4'; c.fillRect(0, 0, w, h); c.fillStyle = '#333'; c.font = '600 14px sans-serif'; c.fillText('Allen-Bradley', 12, 18); c.fillStyle = '#2f6fc0'; c.fillRect(176, 22, 26, 38); c.fillStyle = '#2f8a57'; c.fillRect(176, 62, 26, 34);
      for (var y = 0; y < 3; y++) { c.fillStyle = '#e9e060'; c.fillRect(40, 30 + y * 24, 18, 11); c.fillStyle = '#8a8d86'; c.fillRect(92, 32 + y * 24, 34, 7); for (var i = 0; i < 9; i++) { c.fillStyle = (i * 5 + y * 3) % 7 < 2 ? '#ffc44a' : '#8d908a'; c.fillRect(222 + i * 31, 30 + y * 24, 15, 9); } }
    });
    face(g, 0.862, 0.462, 0.27, 0.06, 0.36, 320, function (c, w, h) { c.fillStyle = '#c4c6c1'; c.fillRect(0, 0, w, h); c.fillStyle = '#f6f6f2'; c.fillRect(20, 4, w - 60, h - 8); c.fillStyle = '#777'; c.fillRect(46, 18, w - 130, 7); c.fillRect(46, 40, w - 160, 6); });
    bx(g, 0.752, 0.575, 0.04, 0.04, 0.02, RED, 0.36); bx(g, 0.81, 0.55, 0.05, 0.13, 0.1, CBLUE, 0.17);
    [0.845, 0.878, 0.911].forEach(function (u) { bx(g, u, 0.555, 0.05, 0.2, 0.09, BLK, 0.2); for (var i = 0; i < 9; i++) bx(g, u - 0.008, 0.507 + i * 0.012, 0.022, 0.012, 0.012, ORG, 0.29); });

    g = part('pu_e_term', 'Terminal blocks', 'video', at(0.5, 0.85, 0.25));
    [[0.05, 0.3, MGREY], [0.13, 0.15, LGREY], [0.2, 0.06, CREAM]].forEach(function (q, n) { bx(g, 0.535, 0.77, 0.83, q[1], n ? 0.07 : 0.1, q[2], 0.03 + n * 0.07); });
    [[0.715, 0.05, 0.131, '#c9cbc5'], [0.752, 0.055, 0.241, '#dedbd0'], [0.79, 0.055, 0.171, '#c2c4be'], [0.83, 0.05, 0.131, '#c9cbc5']].forEach(function (q) {
      face(g, 0.535, q[0], 0.83, q[1], q[2], 1024, function (c, w, h) { c.fillStyle = q[3]; c.fillRect(0, 0, w, h); for (var i = 0; i < 44; i++) { var x = i * w / 44; c.fillStyle = '#6f736e'; c.fillRect(x, 0, 2, h); c.fillStyle = '#4c504c'; c.beginPath(); c.arc(x + 12, h * 0.6, 5, 0, 7); c.fill(); c.fillStyle = '#f7f7f3'; c.fillRect(x + 5, 4, 15, 12); } });
    });
    bx(g, 0.385, 0.785, 0.2, 0.026, 0.012, YEL, 0.24); bx(g, 0.765, 0.765, 0.05, 0.22, 0.2, BLK, 0.03);

    g = part('pu_e_outrel', 'Output relays', 'video', at(0.88, 0.66, 0.3));
    bx(g, 0.878, 0.765, 0.36, 0.26, 0.1, BLK, 0.03); for (k = 0; k < 12; k++) { var ru = 0.79 + k * 0.016; bx(g, ru, 0.752, 0.026, 0.2, 0.13, k % 2 ? CREAM : LGREY, 0.1); bx(g, ru, 0.71, 0.016, 0.014, 0.006, k === 2 || k === 7 || k === 8 ? LGRN : MGREY, 0.23); bx(g, ru, 0.77, 0.012, 0.05, 0.004, WHT, 0.23); }

    /* the voltage monitor is on the wall at the hinge side, facing across the box */
    var WZ = EZ + ED / 2 - 0.03, MX2 = EX - 0.02, MY2 = Y(0.33);
    g = part('pu_e_phase', 'Voltage monitor', 'video', [MX2, MY2 + 0.3, WZ - 0.12]);
    box(g, 0.36, 0.46, 0.07, BLK, MX2, MY2, WZ - 0.035); box(g, 0.25, 0.44, 0.035, BLK2, MX2 + 0.02, MY2, WZ - 0.085); box(g, 0.33, 0.17, 0.035, BLK2, MX2, MY2 - 0.135, WZ - 0.085);
    decal(g, 0.32, 0.43, 512, function (c, w, h) {
      c.clearRect(0, 0, w, h); c.fillStyle = '#17191c'; c.fillRect(0, 0, w, h); c.fillStyle = '#222c6e'; c.beginPath(); c.moveTo(8, 8); c.lineTo(w * 0.8, 8); c.lineTo(w * 0.8, h * 0.6); c.lineTo(w - 8, h * 0.66); c.lineTo(w - 8, h - 8); c.lineTo(8, h - 8); c.fill(); c.strokeStyle = '#3f8be0'; c.lineWidth = 3; c.stroke();
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '700 58px sans-serif'; c.fillText('ICM', w * 0.42, 66); c.font = '600 18px sans-serif'; c.fillText('CONTROLS', w * 0.46, 88); c.font = '700 30px sans-serif'; c.fillText('ICM450A', w * 0.42, 124);
      c.font = '600 24px sans-serif'; c.textAlign = 'left'; c.fillText('LOAD', 18, 108); c.fillText('LINE', w * 0.68, 108); ['3', '2', '1'].forEach(function (n, i) { c.fillText('T' + n, 20, 160 + i * 74); c.fillText('L' + n, w * 0.71, 160 + i * 74); });
      c.strokeStyle = '#c9d2f0'; c.lineWidth = 2; c.strokeRect(w * 0.32, 190, 90, 130); [0, 1, 2].forEach(function (i) { c.beginPath(); c.moveTo(90, 152 + i * 14); c.lineTo(w * 0.66, 152 + i * 14); c.stroke(); }); c.fillStyle = '#7f8b78'; c.fillRect(64, 352, 290, 66);
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '600 21px sans-serif'; c.fillText('THREE PHASE VOLTAGE MONITOR', w * 0.42, 446, 380); c.font = '18px sans-serif'; c.fillText('190-600 VAC 50-60 Hz', w * 0.42, 470);
      c.strokeStyle = '#3f8be0'; c.lineWidth = 4; c.strokeRect(30, 492, 400, 84); ['\u25B2', '\u25BC', 'SETUP', 'READ', 'FAULT'].forEach(function (t, i) { c.fillStyle = '#c8c6bd'; c.fillRect(42 + i * 77, 506, 66, 56); c.fillStyle = '#2c2c2c'; c.font = '600 ' + (i < 2 ? 34 : 18) + 'px sans-serif'; c.fillText(t, 75 + i * 77, i < 2 ? 546 : 540); });
      c.fillStyle = '#6fe06a'; c.fillRect(300, 610, 14, 8); c.fillStyle = '#fff'; c.font = '15px sans-serif'; c.fillText('LOAD ENERGIZED', 390, 620);
    }, MX2, MY2, WZ - 0.104, '-z');
    [0.08, 0.02, -0.04].forEach(function (y) { [-1, 1].forEach(function (e) { box(g, 0.035, 0.035, 0.03, STEEL, MX2 + e * 0.16, MY2 + y + 0.03, WZ - 0.085); }); }); [[-0.13, -0.24], [0.13, 0.24]].forEach(function (c) { cyl(g, 0.016, 0.02, STEEL, MX2 + c[0], MY2 + c[1] * 0.92, WZ - 0.075, 'z'); });

    g = part('pu_e_lug', 'Ground lug', 'video', [EX - 0.1, Y(0.78), EZ - ED / 2 + 0.12]);
    box(g, 0.08, 0.06, 0.07, COPPER, EX - 0.16, Y(0.8), EZ - ED / 2 + 0.07); cyl(g, 0.014, 0.07, STEEL, EX - 0.16, Y(0.8) + 0.05, EZ - ED / 2 + 0.07); cyl(g, 0.012, 0.09, BRASS, EX - 0.16, Y(0.75), EZ - ED / 2 + 0.07, 'z');
    wire(g, [[EX - 0.16, Y(0.81), EZ - ED / 2 + 0.07], [EX - 0.15, Y(0.9), EZ - ED / 2 + 0.09], [EX - 0.05, Y(0.98), EZ - ED / 2 + 0.2], [EX + 0.05, Y(1.0), EZ - 0.5]], 0.018, CONB, true);

    g = part('pu_e_wires', 'Wiring', 'video', at(0.1, 0.3, 0.2));
    var wiresG = g; g = ver('front', wiresG);
    wire(g, [[0.17, 0.08, 0.1], [0.16, 0.02, 0.13], [0.11, -0.01, 0.2], [0.09, -0.06, 0.24]], 0.021, CBLUE); wire(g, [[0.215, 0.08, 0.1], [0.21, 0.01, 0.15], [0.13, -0.01, 0.24], [0.1, -0.06, 0.26]], 0.021, WGREY);
    g = wiresG; wire(g, [[0.26, 0.08, 0.1], [0.255, 0.015, 0.17], [0.17, 0.0, 0.18], [0.115, 0.08, 0.14], [0.1, 0.3, 0.1], [0.105, 0.7, 0.1], [0.12, 0.93, 0.1], [0.15, 1.03, 0.1]], 0.021, BROWN);                    /* supply to the disconnect */
    g = ver('side', wiresG); [[0.17, CBLUE], [0.215, WGREY]].forEach(function (q, i) { wire(g, [[q[0], 0.08, 0.1], [q[0] + 0.01, 0.0, 0.14], [q[0] + 0.12, -0.018, 0.19 + i * 0.05], [0.6, -0.018, 0.2 + i * 0.05], [0.73, -0.025, 0.21 + i * 0.04], [0.765, -0.06, 0.22 + i * 0.04]], 0.021, q[1]); }); g = wiresG;       /* the cable comes in at the other end of the box here */
    [[0.17, -0.055, 0], [0.215, -0.01, 0.05], [0.26, 0.07, 0.02]].forEach(function (q, i) { wire(g, [[q[0], 0.29, 0.1], [q[0] + q[1], 0.32, 0.26 + q[2]], [q[0] + q[1] * 1.3, 0.38, 0.33 + q[2]], [q[0] + q[1] * 0.4, 0.4, 0.31 + q[2]], [q[0] + 0.012, 0.35, 0.26], [0.185 + i * 0.045, 0.4, 0.28]], 0.017, CONB); });          /* disconnect to starter, each with its loop */
    [[0.19, CBLUE], [0.22, WGREY], [0.25, CONB]].forEach(function (q, i) { wire(g, [[q[0] + 0.02, 0.73, 0.16], [q[0], 0.82, 0.18], [q[0] - 0.03, 0.93, 0.17], [q[0] - 0.02, 1.03, 0.2 + i * 0.03]], 0.018, q[1]); });                                       /* overload to motor */
    ['front', 'side'].forEach(function (v) { var n = ver(v, wiresG); [[0.02, CBLUE], [0.045, CBLUE], [0.068, WGREY]].forEach(function (q, i) { wire(n, (v === 'front' ? [[0.075 + i * 0.012, -0.06, 0.22], [0.06 + i * 0.012, 0.03, 0.2]] : [[0.75 + i * 0.012, -0.06, 0.32], [0.7, -0.02, 0.3 + i * 0.03], [0.3, -0.02, 0.29 + i * 0.03], [0.07, -0.005, 0.24 + i * 0.02]]).concat([[q[0], 0.2, 0.13], [q[0] + 0.03, 0.45, 0.1], [q[0] + 0.05, 0.75, 0.11], [q[0] + 0.12, 0.95, 0.14], [0.25, 1.03, 0.15]]), 0.017, q[1]); }); });
    [CBLUE, NAVY, BROWN, CONB, WHT, CBLUE].forEach(function (m, i) { wire(g, [[0.33 + i * 0.02, 0.0, 0.1], [0.36 + i * 0.006, 0.2, 0.08 + (i % 3) * 0.02], [0.372 + i * 0.005, 0.45, 0.09 + (i % 2) * 0.02], [0.375 + i * 0.005, 0.62, 0.12 + (i % 2) * 0.02], [0.4 + i * 0.03, 0.71, 0.17]], 0.009, m); }); [0.45, 0.6].forEach(function (v) { bx(g, 0.385, v, 0.08, 0.014, 0.05, WHT, 0.075); });
    for (k = 0; k < 4; k++) wire(g, [[0.71 + k * 0.02, 0.08, 0.4], [0.7 + k * 0.02, 0.01 - k * 0.008, 0.34], [0.55, -0.01 + k * 0.006, 0.26 - k * 0.02], [0.43 - k * 0.012, 0.09, 0.16], [0.41 - k * 0.008, 0.25, 0.1], [0.4, 0.42, 0.1]], 0.009, k === 1 ? WGREY : CONB);
    [0.6, 0.62].forEach(function (u, i) { wire(g, [[u, 0.345, 0.4], [u - 0.02, 0.39, 0.38], [u - 0.07, 0.4, 0.26], [0.5, 0.37 + i * 0.02, 0.14], [0.4, 0.42, 0.1]], 0.011, CBLUE); });
    wire(g, [[0.472, 0.27, 0.15], [0.49, 0.32, 0.18], [0.475, 0.37, 0.16], [0.45, 0.44, 0.15]], 0.009, BROWN); wire(g, [[0.512, 0.27, 0.15], [0.505, 0.33, 0.2], [0.46, 0.38, 0.17], [0.4, 0.44, 0.12]], 0.009, BROWN); wire(g, [[0.472, 0.08, 0.15], [0.45, 0.06, 0.22], [0.425, 0.2, 0.18], [0.4, 0.4, 0.12]], 0.009, CBLUE); wire(g, [[0.45, 0.54, 0.14], [0.452, 0.62, 0.14], [0.43, 0.71, 0.17]], 0.009, BROWN);
    for (k = 0; k < 8; k++) { var su = 0.6 + k * 0.014; wire(g, [[su, 0.4, 0.34], [su - 0.02, 0.37, 0.3], [0.56 - k * 0.004, 0.42, 0.22], [0.555 - k * 0.004, 0.58, 0.18], [0.44 + k * 0.03, 0.715, 0.17]], 0.007, k % 4 === 1 ? CRED : NAVY); wire(g, [[su, 0.6, 0.34], [su, 0.64, 0.33], [su - 0.02 * (k % 3), 0.715, 0.17]], 0.007, NAVY); bx(g, su, 0.625, 0.013, 0.035, 0.013, WHT, 0.33); }
    for (k = 0; k < 12; k++) { var pu = 0.84 + k * 0.007; wire(g, [[pu, 0.53 + (k % 4) * 0.02, 0.29], [pu + 0.01, 0.6, 0.36], [pu + 0.01, 0.665, 0.34], [0.8 - k * 0.012, 0.67, 0.28], [0.7 - k * 0.022, 0.715, 0.18]], 0.007, k % 5 === 2 ? CBLUE : NAVY); bx(g, pu + 0.004, 0.57 + (k % 3) * 0.012, 0.012, 0.03, 0.012, WHT, 0.32); }
    for (k = 0; k < 34; k++) { var tu = 0.325 + k * 0.0188, tv = 0.9 + (k % 3) * 0.012; wire(g, [[tu, 0.835, 0.1], [tu + 0.003, 0.865, 0.15], [tu + (k % 2 ? 0.02 : -0.015), tv, 0.11]], 0.007, k % 6 === 4 ? WGREY : NAVY); if (k % 2) bx(g, tu + 0.002, 0.855, 0.011, 0.03, 0.011, WHT, 0.135); }
    [0, 1, 2].forEach(function (i) { wire(g, [[0.3, 0.92 + i * 0.012, 0.08 + i * 0.03], [0.6, 0.925 + i * 0.008, 0.1 + i * 0.025], [0.9, 0.91 + i * 0.01, 0.1 + i * 0.025], [0.985, 0.82, 0.12], [0.985, 0.7, 0.1], [0.94, 0.66, 0.12]], 0.022, NAVY); });
    wire(g, [[0.93, 0.655, 0.12], [0.975, 0.66, 0.17], [0.985, 0.74, 0.26], [0.98, 0.9, 0.36], [0.97, 1.03, 0.4]], 0.036, CONB);
    [0.08, 0.02, -0.04].forEach(function (y, i) {
      wire(g, [[MX2 + 0.16, MY2 + y + 0.03, WZ - 0.1], [MX2 + 0.22, MY2 + y + 0.05, WZ - 0.14], [MX2 + 0.25, MY2 + y - 0.02, WZ - 0.1], [PX - 0.06, MY2 - 0.25, WZ - 0.06 - i * 0.02], [PX - 0.06, Y(0.66), WZ - 0.09 - i * 0.015]], 0.009, CONB, true);
      wire(g, [[MX2 - 0.16, MY2 + y + 0.03, WZ - 0.1], [MX2 - 0.22, MY2 + y, WZ - 0.12], [MX2 - 0.235, MY2 + y + 0.12, WZ - 0.07 - i * 0.02], [MX2 - 0.23, Y(0.04), WZ - 0.05 - i * 0.02], [PX - 0.12, Y(0.0), WZ - 0.06 - i * 0.02]], 0.011, CONB, true);
    });
    [0.05, 0.08].forEach(function (d) { wire(g, [[MX2 + d, MY2 - 0.22, WZ - 0.08], [MX2 + d, MY2 - 0.34, WZ - 0.1], [PX - 0.14, Y(0.68), WZ - 0.12]], 0.009, CBLUE, true); });
    [-0.5, -0.1, 0.12, 0.34].forEach(function (d) { cyl(g, 0.075, 0.05, BLK, EX + 0.05, EY - EH / 2 + 0.05, EZ + d); });                    /* cable bushings in the floor of the box */
    wire(g, [[PX - 0.2, Y(1.0), Z(0.2)], [EX, Y(1.03), Z(0.3)], [EX + 0.05, EY - EH / 2 + 0.06, EZ - 0.5]], 0.014, GRN, true);

    /* ---- hoses ---- */
    g = part('pu_hoses', 'Hoses on the unit', 'back, right side', [0.75, 1.75, -2.95]);
    tube(g, [[1.62, 0.92, -3.02], [1.6, 0.9, -3.14], [1.46, 0.92, -3.18], [1.22, 1.06, -3.18]], 0.1, BRASS);                                                /* outlet elbow */
    hose(g, [[1.24, 1.04, -3.18], [0.92, 1.4, -3.14], [0.66, 1.95, -2.7], [0.52, 2.24, -1.95], [0.42, 2.12, -1.2], [0.3, 2.06, -0.5], [0.24, 2.12, 0.1], [0.22, 2.2, 0.44]], 0.125, null, false, true);
    hose(g, [[1.98, 1.22, MZ], [1.98, 1.72, MZ + 0.02], [1.9, 1.98, -2.0], [1.68, 1.7, -1.62], [1.56, 1.55, -1.38]], 0.06, null, false, true);
    hose(g, [[1.34, 1.54, MZ], [1.3, 1.85, -2.2], [1.05, 2.05, -1.6], [0.95, 2.0, -1.0], [0.98, 2.06, -0.6]], 0.055);
    hose(g, [[CX + 0.62, CY - 0.36, -0.74], [0.8, 2.6, -0.76], [0.95, 2.42, -0.9], [1.2, 2.2, -0.95], [1.38, 2.12, -0.78]], 0.055);
    hose(g, [[1.72, 1.28, -1.46], [1.86, 1.36, -1.86], [1.96, 1.9, -1.7], [1.86, 2.3, -1.1], [1.62, 2.1, -0.52]], 0.065);
    hose(g, [[1.36, 1.72, -1.56], [1.34, 2.1, -1.52], [1.34, 2.7, -1.2], [1.4, 2.95, -0.8]], 0.055, CON);
    [2.45, 2.7].forEach(function (y, k) { tube(g, [[BX - 0.1, y + 0.02, BZ + 0.3], [1.1, y - 0.08, 0.1], [0.95, 2.1, 0.12 + k * 0.08], [0.6, 1.96, 0.2]], 0.045, CON); });
    tube(g, [[AX + 0.16, 3.06, AZ - 0.1], [0.45, 3.02, 0.45], [0.5, 2.6, 0.25], [0.46, 2.1, 0.16], [0.35, 1.96, 0.14]], 0.045, CON);
    tube(g, [[CX + 0.3, CY - 0.18, 0.02], [0.32, 2.5, 0.12], [0.1, 2.1, 0.1], [-0.4, 1.96, 0.05]], 0.035, CON);

    return { group: root, parts: P, doors: doors, alt: alt, box: { x: EX, y: EY, z: EZ } };
  }
};
