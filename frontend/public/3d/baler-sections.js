/* The T60XDRC baler taken apart section by section (t60xdrc-baler.html). The view itself is section-viewer.js.

   Most pieces are copies of the whole model's own shapes, picked out of its part groups, so the two always match.
   Parts the whole model leaves out are drawn here from the photos and the manual's assembly drawings.

   Every part says how we know about it:
     pic  it can be seen in the site photos
     man  it is in the manual's drawings, but no photo shows it clearly, so its shape or place is approximate
     mod  it was already in the earlier model
     asm  assumed, to be confirmed on site
   Units are feet. The front of the baler is +z and the power unit is at +x. */
(function () {
  var PI = Math.PI
  var YEL = 0xe0aa12, YEL_DK = 0xc99508, BLK = 0x23262a, STEEL = 0x9aa2a8, PUCK = 0xd9d2bd, RED = 0xc62828, GREY = 0x8e979f, OXIDE = 0x7a2a2c, BRASS = 0xb08a2a

  var LIST = [
    { id: 'all', title: 'The whole baler', view: { th: .95, ph: 1.12 } },
    { id: 'body', title: 'Frame and chamber', view: { th: 2.5, ph: 1.2 } },
    { id: 'load', title: 'Load door', view: { th: .62, ph: 1.2 } },
    { id: 'bale', title: 'Bale door', view: { th: .5, ph: 1.2 } },
    { id: 'latch', title: 'Bale door latch', view: { th: .95, ph: 1.2 } },
    { id: 'platen', title: 'Platen and guides', view: { th: 2.5, ph: 1.2 } },
    { id: 'cyl', title: 'Main cylinder', view: { th: .6, ph: 1.32 } },
    { id: 'chute', title: 'Rear chute', view: { th: 2.2, ph: 1.12 } },
    { id: 'conv', title: 'Conveyor and hopper', view: { th: 1.1, ph: 1.1 } },
    { id: 'eject', title: 'Bale ejector', view: { th: 2.5, ph: 1.12 } },
    { id: 'pump', title: 'Motor and pumps', view: { th: 2.6, ph: 1.05 } },
    { id: 'tank', title: 'Oil tank and cooler', view: { th: -2.25, ph: 1.12 } },
    { id: 'valves', title: 'Control valves', view: { th: 1.3, ph: 1.08 } },
    { id: 'elec', title: 'Electrical box, side buttons', view: { th: -1.92, ph: 1.25 } },
    { id: 'elec2', title: 'Electrical box, front buttons', view: { th: -1.92, ph: 1.25 } },
    { id: 'cp2', title: 'Control box', view: { th: 1.08, ph: 1.28 } },
    { id: 'ctrl', title: 'Controls and switches', view: { th: 1.25, ph: 1.25 } },
  ]

  function mesh(parent, geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = m.receiveShadow = true; parent.add(m); return m }
  function box(parent, w, h, d, mat, x, y, z) { return mesh(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z) }
  /* ax: the way the round part points, 'x', 'y' or 'z' */
  function rod(parent, r, len, mat, x, y, z, ax, seg, r2) {
    var m = mesh(parent, new THREE.CylinderGeometry(r2 == null ? r : r2, r, len, seg || 24), mat, x, y, z)
    if (ax === 'x') m.rotation.z = PI / 2; else if (ax === 'z') m.rotation.x = PI / 2
    return m
  }
  function ring(parent, r, t, mat, x, y, z, ax) {
    var m = mesh(parent, new THREE.TorusGeometry(r, t, 8, 32), mat, x, y, z)
    if (ax === 'x') m.rotation.y = PI / 2; else if (ax === 'y') m.rotation.x = PI / 2
    return m
  }
  function tube(parent, pts, r, mat) { return mesh(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]) })), 40, r, 10, false), mat) }
  /* a hex bolt: head at the start, shank along dir (1 or -1) */
  function bolt(parent, r, len, mat, x, y, z, ax, dir) {
    var k = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[ax], d = dir * (len / 2 + r * .6)
    rod(parent, r * 1.75, r * 1.2, mat, x, y, z, ax, 6)
    rod(parent, r, len, mat, x + k[0] * d, y + k[1] * d, z + k[2] * d, ax, 12)
  }
  /* a plate cut out in the upright front-to-back plane. pts are [z, y] */
  function sidePlate(parent, pts, thick, mat, x, y, z, holes) {
    var s = new THREE.Shape()
    pts.forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]) })
    s.closePath()
    ;(holes || []).forEach(function (h) { var c = new THREE.Path(); c.absarc(h[0], h[1], h[2], 0, PI * 2, true); s.holes.push(c) })
    var m = mesh(parent, new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }), mat, x + thick / 2, y, z)
    m.rotation.y = -PI / 2
    return m
  }

  /* ---------- the bale door latch (photos of the door locks, manual p.40) ----------
     Two hook latches turn on pins in the frame. The link bar joins their back ends, and the ratchet turnbuckle pushes and
     pulls the link bar, so both hooks close on the door's round pins together. The middle hook is part of the frame.
     Used by the whole model and by the exploded view. */
  var LY = [2.62, 1.85, 1.08], LX = 3.4
  function latch(M) {
    var paint = M(YEL), dark = M(YEL_DK), steel = M(STEEL), ox = M(OXIDE, { roughness: .7 }), G = {}
    function g(n) { return (G[n] = new THREE.Group()) }
    var hooks = g('hooks')
    ;[LY[0], LY[2]].forEach(function (y) {
      sidePlate(hooks, [[-.56, .03], [-.5, .17], [-.1, .24], [.14, .2], [.22, .12], [.25, 0], [.31, -.07], [.41, -.07], [.47, 0], [.5, .14], [.6, .2], [.74, .12], [.78, -.02], [.72, -.24], [.62, -.31], [.26, -.31], [-.12, -.12], [-.5, -.06]], .13, dark, LX, y, 1.5)
      rod(hooks, .1, .1, paint, LX + .1, y + .06, 1.36, 'x')
      rod(hooks, .055, .34, steel, LX + .15, y + .05, 1.02, 'x')
    })
    var fixed = g('fixed')
    sidePlate(fixed, [[-.3, .19], [.64, .19], [.64, .09], [.44, .09], [.32, .05], [.29, -.01], [.33, -.07], [.44, -.1], [.64, -.1], [.6, -.22], [-.3, -.22]], .13, paint, LX, LY[1], 1.5)
    var link = g('link')
    box(link, .1, 1.98, .26, paint, LX + .2, (LY[0] + LY[2]) / 2 + .05, 1.02)
    ;[.11, .31].forEach(function (d) { box(link, .07, .22, .5, dark, LX + d + .02, 2.28, .84) })
    var turn = g('turn'), TX = LX + .21, TZ = .72
    ;[[2.12, 1.9], [.86, 1.06]].forEach(function (e, n) { rod(turn, .05, .34, steel, TX, n ? .98 : 1.98, TZ, 'y'); ring(turn, .085, .035, ox, TX, n ? .76 : 2.2, TZ, 'x') })
    rod(turn, .09, .86, ox, TX, 1.47, TZ, 'y')
    ring(turn, .11, .045, ox, TX, 1.5, TZ, 'y')
    box(turn, .1, .12, .3, ox, TX, 1.5, TZ - .2)
    var hd = rod(turn, .035, .85, ox, TX, 1.6, TZ - .72, 'z'); hd.rotation.x = PI / 2 + .2
    var tab = g('tab')
    box(tab, .08, .62, .24, paint, LX + .06, .62, TZ)
    var pins = g('pins')
    ;[2.2, .76].forEach(function (y) { bolt(pins, .04, .36, steel, TX + .2, y, TZ, 'x', -1) })
    return G
  }
  /* the three round pins on the door that the hooks grab. dx, dy: from the door's own zero */
  function doorPins(parent, M, dx, dy, dz) {
    LY.forEach(function (y) {
      rod(parent, .09, .52, M(STEEL), dx + 3.24, dy + y, dz + 1.86, 'x')
      box(parent, .16, .34, .26, M(YEL_DK), dx + 2.92, dy + y, dz + 1.8)
    })
  }

  /* a lever-arm limit switch: teal body, silver arm with a roller (photos, manual pp.30 and 31) */
  function leverSwitch(parent, M, x, y, z) {
    box(parent, .17, .36, .15, M(0x2f8f98, { roughness: .5 }), x, y, z)
    box(parent, .19, .1, .17, M(0x267a82), x, y + .2, z)
    rod(parent, .05, .07, M(STEEL), x, y + .1, z + .1, 'z')
    var a = box(parent, .34, .06, .02, M(0xc9d0d5), x - .14, y + .13, z + .15); a.rotation.z = -.25
    rod(parent, .05, .04, M(PUCK), x - .29, y + .17, z + .17, 'z')
    rod(parent, .04, .12, M(0xb9bec3), x, y - .23, z, 'y')
  }

  /* the chamber photo eye with the yellow cable (photo): a black block hanging from a small bracket, looking in through a hole in the side wall.
     x is the outside face of the wall. Returns the two small lights at the bottom */
  function photoEye(parent, M, x, y, z) {
    var X = x + .19, i
    rod(parent, .085, .012, M(0x0b0c0d), x + .008, y - .06, z, 'x')                          /* hole in the wall */
    box(parent, .2, .44, .2, M(0x1b1d20, { roughness: .5 }), X, y, z)                         /* body */
    box(parent, .215, .05, .215, M(0x2b2e32), X, y - .2, z)                                   /* lens end */
    rod(parent, .06, .05, M(0x7a2320, { roughness: .2 }), X - .115, y - .06, z, 'x')          /* lens, facing the chamber */
    for (i = 0; i < 4; i++) box(parent, .004, .022, i % 2 ? .1 : .14, M(0xc9cdd0), X + .102, y + .13 - i * .05, z)   /* printing on the case */
    box(parent, .3, .025, .3, M(0x24272b), X - .02, y + .235, z)                              /* bracket shelf */
    box(parent, .02, .42, .2, M(0xaeb4b8), x + .02, y + .42, z)                               /* slotted tab up the wall */
    box(parent, .006, .2, .05, M(0x2a2d31), x + .033, y + .5, z - .05)
    rod(parent, .085, .05, M(0x9aa2a8, { metalness: .7 }), X, y + .275, z, 'y')               /* lock nut */
    rod(parent, .065, .09, M(0x1b1d20), X, y + .34, z, 'y')
    rod(parent, .055, .13, M(0xe3bb2a, { roughness: .5, metalness: .05 }), X, y + .44, z, 'y')   /* yellow plug */
    return [
      box(parent, .012, .03, .05, M(0x35d07a), X + .108, y - .2, z + .045),
      box(parent, .012, .03, .05, M(0x55595e), X + .108, y - .2, z - .045)
    ]
  }
  /* the smaller one on the other baler (photo): orange frame, black face, on a black plate held by one bolt */
  function photoEyeSmall(parent, M, x, y, z) {
    box(parent, .03, .5, .34, M(0x202327), x, y, z)
    box(parent, .03, .12, .26, M(0x202327), x, y + .3, z)
    rod(parent, .055, .05, M(0xb9bec3, { metalness: .7 }), x + .03, y + .3, z, 'x')
    rod(parent, .1, .012, M(0x0b0c0d), x + .018, y - .06, z, 'x')
    box(parent, .1, .26, .13, M(0xd9912a, { roughness: .5 }), x + .07, y - .06, z)
    box(parent, .012, .2, .085, M(0x17191c), x + .124, y - .06, z)
    box(parent, .012, .1, .02, M(0xd8dcdf), x + .13, y - .04, z)
    rod(parent, .035, .07, M(0xb9bec3, { metalness: .7 }), x + .07, y - .225, z, 'y')
    rod(parent, .025, .3, M(0x15171a), x + .07, y - .4, z, 'y')
  }

  /* a round threaded sensor with a bent orange plug, pointing along x. Used for the chute door and the upper limit. Returns the ring that lights up */
  var ZINC = 0xb4babf
  var PROX = .7                                                     /* size against the chute box, measured from the photo */
  function proxGroup(parent, x, y, z) { var k = new THREE.Group(); k.position.set(x, y, z); k.scale.setScalar(PROX); parent.add(k); return k }
  function prox(s, M, all) {
    all.push(rod(s, .1, .012, M(ZINC, { metalness: .7 }), .057, 0, 0, 'x'))
    var n = mesh(s, new THREE.CylinderGeometry(.085, .085, .035, 6), M(ZINC, { metalness: .7 }), .08, 0, 0); n.rotation.z = PI / 2; all.push(n)
    all.push(rod(s, .058, .2, M(ZINC, { metalness: .7 }), .19, 0, 0, 'x'))
    for (var i = 0; i < 6; i++) all.push(ring(s, .058, .005, M(0x868d93, { metalness: .7 }), .12 + i * .026, 0, 0, 'x'))
    var led = rod(s, .05, .03, M(0x55595e), .305, 0, 0, 'x'); all.push(led)
    all.push(rod(s, .062, .05, M(ZINC, { metalness: .7 }), .345, 0, 0, 'x'))
    var OR = { roughness: .55, metalness: .05 }
    all.push(rod(s, .05, .12, M(0xc4541a, OR), .43, 0, 0, 'x', 20, .058), mesh(s, new THREE.SphereGeometry(.056, 18, 12), M(0xc4541a, OR), .485, 0, 0))
    all.push(rod(s, .042, .15, M(0xc4541a, OR), .5, -.08, .01, 'y', 20, .054))
    return led
  }
  /* the upper limit switch (photos): a yellow plate on two bolts, a black plate beside it, and the sensor with its plug pointing forward */
  /* ejector limit sensor (photo of 23 Dec 2026): it lies across the back wall and points at the link arm. The orange plug is at the outer end with its
     cable going up. A bright slotted angle bracket holds it on the slat, with a sloping black hood over it. x is the face of the bracket the big nuts grip */
  function ejectSensor(parent, M, x, y, z) {
    var all = [], S0 = M(0xb9bdc0, { metalness: .55, roughness: .4 }), Z = M(ZINC, { metalness: .7 }), K = M(0x15171a, { roughness: .45, metalness: .2 }), DK = M(0x2a2522)
    var g = proxGroup(parent, x - .028, y, z - .085), s = new THREE.Group(); s.rotation.x = PI; g.add(s)
    var led = prox(s, M, all); led.scale.setScalar(1.12)
    all.push(rod(s, .058, .24, Z, -.05, 0, 0, 'x')); var n = mesh(s, new THREE.CylinderGeometry(.08, .08, .035, 6), Z, .015, 0, 0); n.rotation.z = PI / 2; all.push(n)
    for (var i = 0; i < 7; i++) all.push(ring(s, .058, .005, M(0x868d93, { metalness: .7 }), -.02 - i * .021, 0, 0, 'x'))
    all.forEach(function (m) { m.userData.tag = 'ejs' })
    var b = [box(parent, .17, .3, .014, S0, x + .085, y, z - .007), box(parent, .014, .32, .16, S0, x, y, z - .08), box(parent, .03, .27, .004, DK, x + .07, y, z - .015)]
    ;[-.095, .095].forEach(function (d) { b.push(rod(parent, .032, .008, Z, x + .07, y + d, z - .019, 'z', 18), rod(parent, .021, .03, DK, x + .07, y + d, z - .034, 'z', 14)) })
    b.forEach(function (m) { m.userData.tag = 'ejb' })
    var c = [box(parent, .17, 1.98, .1, K, x + .1, y + 1.51, z - .05), box(parent, .17, .1, 1.5, K, x + .1, y + 2.45, z - .75)], h = box(parent, .24, .36, .014, K, x + .1, y + .35, z - .13)
    h.rotation.x = .42; c.push(h, box(parent, .24, .014, .2, K, x + .1, y + .515, z - .1)); [-1, 1].forEach(function (k) { c.push(box(parent, .012, .3, .1, K, x + .1 + k * .114, y + .36, z - .06)) })
    c.forEach(function (m) { m.userData.tag = 'ejc' })
    return led
  }
  /* the lever switch in the same place on the other baler (ejector photo) */
  function ejectLever(g, M, x, y, z) {
    var GR = M(0x8e969c, { metalness: .2, roughness: .6 })
    box(g, .17, .3, .15, GR, x, y, z); box(g, .1, .16, .006, M(0x1c1e21), x, y - .02, z - .078)
    box(g, .16, .12, .14, GR, x, y + .22, z); rod(g, .05, .06, M(STEEL), x, y + .22, z - .1, 'z'); rod(g, .035, .1, M(0xe6e8ea), x, y - .2, z, 'y')
    var a = new THREE.Group(); a.position.set(x, y + .22, z - .13); a.rotation.z = -.6; g.add(a)
    box(a, .4, .02, .02, M(STEEL), .14, .035, 0); box(a, .4, .02, .02, M(STEEL), .14, -.035, 0); box(a, .02, .09, .02, M(STEEL), .34, 0, 0); box(a, .1, .09, .02, M(STEEL), -.03, 0, 0)
  }
  function upperSensor(parent, M, x, y, z, tag) {
    parent = proxGroup(parent, x, y, z); x = y = z = 0
    var all = [], s = new THREE.Group(); s.position.set(x, y, z); s.rotation.x = -PI / 2; parent.add(s)
    var led = prox(s, M, all)
    all.push(rod(s, .058, .3, M(ZINC, { metalness: .7 }), -.12, 0, 0, 'x'))                      /* the sensing end, through the plate */
    all.push(box(parent, .03, .46, .34, M(0x15171a, { roughness: .8, metalness: .05 }), x + .035, y + .02, z))
    all.push(box(parent, .03, .42, .3, M(YEL), x + .065, y - .02, z + .27))
    ;[-.12, .1].forEach(function (d) {
      all.push(rod(parent, .05, .01, M(ZINC, { metalness: .7 }), x + .085, y + d, z + .27, 'x'))
      var b = mesh(parent, new THREE.CylinderGeometry(.036, .036, .04, 6), M(ZINC, { metalness: .7 }), x + .11, y + d, z + .27); b.rotation.z = PI / 2; all.push(b)
    })
    all.forEach(function (m) { m.userData.tag = tag })
    return led
  }

  /* one chute door sensor (photo): a black plate between two yellow bars, held by a clip and bolt on each, with the threaded sensor and its orange plug.
     x is the outside face of the chute box. turn: how far the plate is rolled over. Returns the ring that lights up */
  function chuteSensor(parent, M, x, y, z, turn, tag) {
    parent = proxGroup(parent, x, y, z); x = y = z = 0
    var all = [], g = new THREE.Group(); g.position.set(x, y, z); g.rotation.x = turn; parent.add(g)
    var s = new THREE.Group(); s.position.set(x, y, z); parent.add(s)
    all.push(box(g, .03, .42, .4, M(0x15171a, { roughness: .8, metalness: .05 }), .035, 0, 0))
    ;[-1, 1].forEach(function (e) {
      all.push(box(g, .1, .6, .075, M(YEL), .05, 0, e * .24))
      all.push(box(g, .014, .13, .12, M(0x202327, { metalness: .5 }), .107, -.05 * e, e * .225), box(g, .06, .13, .014, M(0x202327, { metalness: .5 }), .08, -.05 * e, e * .165), box(g, .014, .13, .06, M(0x202327, { metalness: .5 }), .057, -.05 * e, e * .14))   /* bent clip */
      var b = mesh(g, new THREE.CylinderGeometry(.036, .036, .035, 6), M(ZINC, { metalness: .7 }), .13, -.05 * e, e * .24); b.rotation.z = PI / 2; all.push(b)
    })
    var led = prox(s, M, all)
    all.forEach(function (m) { m.userData.tag = tag })
    return led
  }

  /* ---------- bale door sensor (photo of the bale door sensor) ----------
     Two red halves side by side, both facing the front. x, y, z is the middle of the back of a half. */
  function redHalf(g, M, x, y, z, screwX, tag) {
    var RED = 0xb3102a, R = M(RED, { metalness: .05, roughness: .55 }), all = []
    var s = new THREE.Shape(); [[-.065, 0], [.065, 0], [.065, .07], [.036, .105], [-.036, .105], [-.065, .07]].forEach(function (p, i) { s[i ? 'lineTo' : 'moveTo'](p[0], p[1]) })
    var b = mesh(g, new THREE.ExtrudeGeometry(s, { depth: .27, bevelEnabled: false }), R, x, y + .09, z); b.rotation.x = PI / 2
    /* extruded along +z, turned so it runs downward with its front to +z */
    all.push(b, box(g, .14, .36, .018, R, x, y, z + .009))
    all.push(box(g, .045, .022, .004, M(0x15171a), x - screwX * .8, y + .14, z + .019))
    all.push(rod(g, .02, .014, M(ZINC, { metalness: .5, roughness: .35 }), x + screwX, y + .14, z + .025, 'z'), rod(g, .009, .004, M(0x15171a), x + screwX, y + .14, z + .033, 'z', 6))
    var c = document.createElement('canvas'); c.width = 64; c.height = 192; var k = c.getContext('2d')
    k.fillStyle = '#b3102a'; k.fillRect(0, 0, 64, 192); k.fillStyle = k.strokeStyle = '#5c0d1a'; k.lineWidth = 3
    k.save(); k.translate(32, 74); k.rotate(PI / 2); k.textAlign = 'center'; k.textBaseline = 'middle'; k.font = '600 20px sans-serif'; k.fillText('Guardmaster', 0, 0); k.restore()
    k.beginPath(); k.arc(32, 162, 17, 0, 7); k.stroke(); k.font = '700 16px sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('AB', 32, 163)
    all.push(mesh(g, new THREE.PlaneGeometry(.06, .18), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), metalness: .05, roughness: .55 }), x, y - .025, z + .1062))
    all.forEach(function (m) { m.userData.tag = tag })
  }
  /* on the door: the magnet half on its slotted bracket. x is the edge of the door */
  function doorMagnet(g, M, x, y, z) {
    var br = [box(g, .27, .46, .03, M(YEL), x + .13, y - .03, z - .015)]
    ;[-.2, -.09, .02, .13].forEach(function (d) { br.push(box(g, .2, .026, .004, M(0x23272b), x + .125, y + d, z + .001)) })
    br.forEach(function (m) { m.userData.tag = 'actbr' })
    redHalf(g, M, x + .185, y, z, -.04, 'act')
  }
  /* on the frame: the switch half, its black angle bracket and the yellow plate behind it. Returns the light */
  function doorSwitch(g, M, x, y, z) {
    var K = M(0x17191c, { metalness: .1, roughness: .75 }), Z = M(ZINC, { metalness: .6, roughness: .35 }), px = x + .1
    var br = [box(g, .19, .44, .016, K, x + .005, y, z - .008), box(g, .016, .44, .3, K, px, y, z - .15), box(g, .022, .52, .34, M(YEL), px - .02, y - .02, z - .2), box(g, .2, .3, .05, M(YEL), px - .12, y - .02, z - .3)]
    ;[.09, -.09].forEach(function (d) {
      br.push(box(g, .004, .035, .13, M(0x8a7a2a), px + .009, y + d, z - .16), rod(g, .043, .008, Z, px + .013, y + d, z - .16, 'x'), rod(g, .027, .026, Z, px + .028, y + d, z - .16, 'x', 6))
    })
    br.forEach(function (m) { m.userData.tag = 'swbr' })
    redHalf(g, M, x, y, z, .04, 'sw')
    var led = box(g, .076, .03, .012, M(0x39d353, { metalness: 0, roughness: .3 }), x, y - .155, z + .1005)
    var c = [led, rod(g, .034, .03, M(0xb3102a, { metalness: .05, roughness: .55 }), x, y + .105, z + .055, 'y'), rod(g, .025, .1, M(0x15171a, { metalness: .05, roughness: .8 }), x, y + .165, z + .055, 'y')]
    for (var i = 0; i < 4; i++) c.push(ring(g, .025, .004, M(0x15171a, { metalness: .05, roughness: .8 }), x, y + .14 + i * .02, z + .055, 'y'))
    c.forEach(function (m) { m.userData.tag = 'sw' })
    return led
  }

  /* ---------- feed door sensor (the user's close-ups of 23 Dec 2026) ----------
     The same two halves as on the bale door, but lying on their backs along the top edge of the door, one behind the other. */
  function flatHalf(g) {      /* in this group, what faced front faces up, and the cable end points left */
    var q = new THREE.Group(); q.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0))); g.add(q); return q
  }
  function feedMagnet(g, M, x, y, z) {      /* y is the top of the door. A bent yellow plate with slots sits on it, and the magnet half is screwed to that */
    var h = .085, Y = M(YEL), br = [box(g, .54, .018, .25, Y, x + .02, y + h, z), box(g, .018, h, .25, Y, x - .24, y + h / 2, z), box(g, .018, h, .25, Y, x + .28, y + h / 2, z), box(g, .1, .014, .25, Y, x - .29, y + .008, z)]
    ;[-.18, -.06, .06, .18].forEach(function (d) { br.push(box(g, .026, .004, .2, M(0x23272b), x + d, y + h + .009, z + .005)) })
    br.forEach(function (m) { m.userData.tag = 'actbr2' })
    var q = flatHalf(g); q.position.set(x, y + h + .009, z); redHalf(q, M, 0, 0, 0, -.04, 'act2')
  }
  function feedSwitch(g, M, x, y, z) {      /* y is the top of its black slotted angle. Returns the light */
    var K = M(0x17191c, { metalness: .1, roughness: .75 }), CB = M(0x15171a, { metalness: .05, roughness: .8 }), NUT = M(0xaeb4b9, { metalness: .6, roughness: .35 }), i
    var br = [box(g, .5, .018, .2, K, x + .02, y - .009, z - .025), box(g, .5, .22, .018, K, x + .02, y - .11, z - .12), box(g, .05, .2, .03, M(YEL), x - .22, y - .13, z - .14)]
    for (i = 0; i < 6; i++) br.push(box(g, .024, .004, .05, M(0x050506), x - .18 + i * .08, y, z - .095))
    br.forEach(function (m) { m.userData.tag = 'swbr2' })
    var q = flatHalf(g); q.position.set(x, y, z); redHalf(q, M, 0, 0, 0, .04, 'sw2')
    var led = box(q, .076, .035, .012, M(0x39d353, { metalness: 0, roughness: .3 }), -.02, -.14, .1015)
    var c = [led, rod(q, .034, .03, M(0xb3102a, { metalness: .05, roughness: .55 }), 0, .105, .055, 'y'), rod(q, .027, .1, CB, 0, .165, .055, 'y')]
    for (i = 0; i < 4; i++) c.push(ring(q, .027, .004, CB, 0, .135 + i * .02, .055, 'y'))
    c.forEach(function (m) { m.userData.tag = 'sw2' })
    /* the cable loops out to the left and up to a screwed connector, clipped to the front of the beam, then runs away behind the post */
    var y1 = y + .055, F = z + .055
    c = [tube(g, [[x - .21, y1, z], [x - .36, y1 - .02, z + .01], [x - .56, y1 + .05, F - .02], [x - .66, y1 + .2, F], [x - .6, y1 + .33, F], [x - .51, y1 + .4, F]], .022, CB),
      tube(g, [[x - .2, y1 + .62, F], [x + .05, y1 + .75, F], [x + .3, y1 + .85, F - .02], [x + .36, y1 + .87, F - .15], [x + .34, y1 + .84, F - .6], [x + .36, y1 + .76, F - 1.1], [x + .6, y1 + .6, F - 1.25], [x + .9, y1 + .4, F - 1.35], [x + .94, y1 + .15, F - 1.9], [x + .8, y1 + .2, F - 2.48]], .022, CB)]
    var a = Math.atan2(.22, .31), cg = new THREE.Group(); cg.position.set(x - .355, y1 + .51, F); cg.rotation.z = a; g.add(cg)
    c.push(rod(cg, .036, .15, CB, -.105, 0, 0, 'x'), rod(cg, .04, .04, NUT, -.012, 0, 0, 'x', 20), rod(cg, .042, .05, NUT, .036, 0, 0, 'x', 20), rod(cg, .034, .13, CB, .125, 0, 0, 'x'))
    ;[-.17, -.145, -.12].forEach(function (d) { c.push(ring(cg, .036, .005, CB, d, 0, 0, 'x')) })
    c.push(box(cg, .025, .085, .075, CB, .16, 0, 0), box(g, .2, .03, .02, M(YEL), x - .29, y1 + .6, F - .042), box(g, .03, .07, .02, M(YEL), x - .38, y1 + .6, F - .042))
    c.forEach(function (m) { m.userData.tag = 'cable2' })
    return led
  }
  /* ---------- feed door lift chain (same photos) ----------
     From the door up over two wheels, one behind the other in a square tube that is open at the front, and down to the weight.
     Returns { set(y) }: y is how high the door has gone up. */
  function liftChain(g, M, x) {
    var CY = 8.6, R = .16, ZF = 1.585, ZR = 1.16, YA = 5.95, N = 46, L = CY - YA + PI * R + ZF - ZR + CY - 7.6, P = L / N, a1, a2, a3, a4, i
    var RUST = M(0x6b3b2c, { roughness: .8, metalness: .2 }), Z = M(ZINC, { metalness: .6, roughness: .35 }), Y = M(YEL)
    function t(tag, m) { m.userData.tag = tag; return m }
    ;[ZF, ZR].forEach(function (z) {
      [-1, 1].forEach(function (k) { t('pulley', rod(g, R + .035, .014, RUST, x + k * .05, CY, z, 'x', 32)) })
      t('pulley', rod(g, R - .03, .086, RUST, x, CY, z, 'x', 32)); t('pulley', rod(g, .05, .16, M(BRASS), x, CY, z, 'x'))
      t('pulley', rod(g, .022, .4, Z, x, CY, z, 'x', 12)); [-1, 1].forEach(function (k) { t('pulley', rod(g, .045, .06, Z, x + k * .17, CY, z, 'x', 6)) })
    })
    /* the tube round them */
    t('ptube', box(g, .02, .56, .99, Y, x - .13, CY + .02, 1.235)); t('ptube', box(g, .02, .56, .99, Y, x + .13, CY + .02, 1.235))
    t('ptube', box(g, .28, .02, .99, Y, x, CY + .3, 1.235)); t('ptube', box(g, .28, .02, .3, Y, x, CY - .26, 1.56))
    function join(list) {
      var pos = [], nor = []; list.forEach(function (q) { q = q.toNonIndexed(); pos.push.apply(pos, q.attributes.position.array); nor.push.apply(nor, q.attributes.normal.array) })
      var o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return o
    }
    function link(w) {
      var l = []; [-w, w].forEach(function (d) { var b = new THREE.BoxGeometry(.011, .034, P + .01); b.translate(d, 0, 0); l.push(b); [-1, 1].forEach(function (e) { var c = new THREE.CylinderGeometry(.029, .029, .011, 12); c.rotateZ(PI / 2); c.translate(d, 0, e * P / 2); l.push(c) }) })
      var r = new THREE.CylinderGeometry(.02, .02, .07, 10); r.rotateZ(PI / 2); r.translate(0, 0, -P / 2); l.push(r); return join(l)
    }
    var geo = [link(.036), link(.024)], mt = [M(0x4b4f53, { metalness: .7, roughness: .3 }), M(0x6a6f74, { metalness: .7, roughness: .3 })], links = []
    for (i = 0; i < N; i++) links.push(t('liftchain', mesh(g, geo[i % 2], mt[i % 2], x, 0, 0)))
    function at(s, ya) {
      a1 = CY - ya; a2 = a1 + PI / 2 * R; a3 = a2 + ZF - ZR; a4 = a3 + PI / 2 * R
      if (s < a1) return [ZF + R, ya + s]
      if (s < a2) return [ZF + R * Math.cos((s - a1) / R), CY + R * Math.sin((s - a1) / R)]
      if (s < a3) return [ZF - (s - a2), CY + R]
      if (s < a4) return [ZR - R * Math.sin((s - a3) / R), CY + R * Math.cos((s - a3) / R)]
      return [ZR - R, CY - (s - a4)]
    }
    var last = null
    function set(up) {
      if (up === last) return; last = up
      links.forEach(function (m, k) { var p = at(k * P, YA + up), q = at((k + 1) * P, YA + up); m.position.z = (p[0] + q[0]) / 2; m.position.y = (p[1] + q[1]) / 2; m.rotation.x = -Math.atan2(q[1] - p[1], q[0] - p[0]) })
    }
    set(0)
    return { set: set }
  }

  /* ---------- control box CP2 (the user's photos of 23 Dec 2026) ----------
     The label in the door ends in 1614CH: 16 in tall, 14 in wide, with a full-length hinge. The door faces the side (+x)
     and is hinged at the front; the lamps and the emergency stop are on the narrow front wall (+z).
     Facing the open door: u runs left to right (front to back) and v top to bottom over the back plate, d stands out from it.
     Returns { door, inside, skins, set(t) }: t is how far the door is open, 0 to 1. */
  var CP2 = { x: 3.81, y: 3.94, z: .33, w: .5, h: 1.33, d: 1.17 }
  function decal(g, w, h, px, draw, x, y, z, face) {
    var c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * h / w); draw(c.getContext('2d'), c.width, c.height)
    var t = new THREE.CanvasTexture(c); t.anisotropy = 8
    var m = mesh(g, new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: .6, metalness: 0 }), x, y, z)
    m.castShadow = false; if (face) m.rotation.y = face === '+x' ? PI / 2 : -PI / 2
    return m
  }
  function ink(c, t, x, y, size, color) { c.fillStyle = color; c.font = '700 ' + size + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x, y) }
  function controlBox(parent, M0) {
    var mats = {}, M = function (c, o) { var k = c + (o ? JSON.stringify(o) : ''); return mats[k] || (mats[k] = M0(c, o)) }
    var B = CP2, X0 = B.x, X1 = B.x + B.w, Y0 = B.y, Y1 = B.y + B.h, Z0 = B.z, Z1 = B.z + B.d, XM = X0 + B.w / 2, YM = Y0 + B.h / 2, ZM = Z0 + B.d / 2, i
    var SKIN = M0(0xaab6b8, { roughness: .55, metalness: .1 }), LID = M0(0xb3bfc1, { roughness: .55, metalness: .1 }), BK = M(0x1b1d20, { roughness: .55, metalness: .05 }), BK2 = M(0x2f3236, { roughness: .6, metalness: .05 }), ST = M(ZINC, { metalness: .6, roughness: .35 }), CR = M(0xc9ced1, { metalness: .2, roughness: .35 })
    var NAVY = M(0x2b3f66, { roughness: .6, metalness: .05 }), SKY = M(0x2f8fd0, { roughness: .55, metalness: .05 }), BRN = M(0x6b4436, { roughness: .6, metalness: .05 }), GRN = M(0x1f6b45, { roughness: .6, metalness: .05 }), TAG = M(0xe2e0d8, { roughness: .7, metalness: 0 }), ORG = M(0xe8641f, { roughness: .55, metalness: .05 })
    var inside = new THREE.Group(), hinge = new THREE.Group()
    parent.add(inside, hinge); hinge.position.set(X1 + .012, YM, Z1)
    function set(tag, list, inner) { list.forEach(function (m) { m.userData.tag = tag; if (inner) m.userData.inner = true }) }

    /* the box, with the hinge down its front edge, two clamps at the back, and feet to the frame */
    var a = [box(parent, .015, B.h, B.d, SKIN, X0 + .008, YM, ZM), box(parent, B.w, .015, B.d, SKIN, XM, Y1 - .008, ZM), box(parent, B.w, .015, B.d, SKIN, XM, Y0 + .008, ZM), box(parent, B.w, B.h, .015, SKIN, XM, YM, Z1 - .008), box(parent, B.w, B.h, .015, SKIN, XM, YM, Z0 + .008)]
    a.push(rod(parent, .014, B.h - .06, ST, X1 + .006, YM, Z1 + .012, 'y', 10), box(parent, .05, B.h - .06, .006, ST, X1 - .03, YM, Z1 + .003))
    for (i = 0; i < 16; i++) a.push(box(parent, .032, .003, .03, BK, X1 + .006, Y0 + .07 + i * .079, Z1 + .012))
    ;[.13, B.h - .13].forEach(function (y) { a.push(box(parent, .1, .1, .03, ST, X1 - .05, Y0 + y, Z0 - .018), rod(parent, .018, .03, ST, X1 - .05, Y0 + y, Z0 - .045, 'z', 6), box(parent, .1, .08, .1, SKIN, X0 - .045, Y0 + y, Z0 + .18)) })
    set('shell', a)

    /* door, drawn shut. In its own space x is out, y is from the middle, and it runs back from the hinge along -z */
    var W = B.d + .02, dz = -W / 2, lip = .055
    a = [box(hinge, .015, B.h + .03, W, LID, lip, 0, dz)]
    ;[-1, 1].forEach(function (k) { a.push(box(hinge, lip, .015, W, LID, lip / 2, k * (B.h / 2 + .008), dz)) })
    a.push(box(hinge, lip, B.h + .03, .015, LID, lip / 2, 0, -W + .008))
    var GK = M(0x241f1d, { roughness: .95, metalness: 0 })
    ;[-1, 1].forEach(function (k) { a.push(box(hinge, .02, .06, W - .05, GK, lip - .017, k * (B.h / 2 - .035), dz), box(hinge, .02, B.h - .03, .06, GK, lip - .017, 0, dz + k * (W / 2 - .045))) })
    /* what is on it: the shock warning, the torn sticker and the rust line outside; the maker's labels inside */
    var OX = lip + .009, IX = lip - .009
    function DY(v) { return B.h / 2 - v * B.h } function DZ(u) { return -u * W }
    var tri = new THREE.Shape(); tri.moveTo(-.09, -.08); tri.lineTo(.09, -.08); tri.lineTo(0, .085); tri.closePath()
    var tr = mesh(hinge, new THREE.ShapeGeometry(tri), M(0x15171a, { roughness: .7, metalness: 0 }), OX, DY(.895), DZ(.9)); tr.rotation.y = PI / 2; a.push(tr)
    var tri2 = new THREE.Shape(); tri2.moveTo(-.066, -.066); tri2.lineTo(.066, -.066); tri2.lineTo(0, .056); tri2.closePath()
    var ty = mesh(hinge, new THREE.ShapeGeometry(tri2), M(0xf2cb16, { roughness: .7, metalness: 0 }), OX + .002, DY(.895), DZ(.9)); ty.rotation.y = PI / 2; a.push(ty)
    var bs = new THREE.Shape(); [[.012, .03], [-.02, -.012], [0, -.008], [-.004, -.05], [.022, 0], [.004, -.004]].forEach(function (q, n) { bs[n ? 'lineTo' : 'moveTo'](q[0], q[1]) })
    var bo = mesh(hinge, new THREE.ShapeGeometry(bs), M(0x15171a, { roughness: .7, metalness: 0 }), OX + .004, DY(.9), DZ(.9)); bo.rotation.y = PI / 2; a.push(bo)
    var ts = new THREE.Shape(); [[-.13, -.075], [-.125, .02], [-.02, .05], [.05, .075], [.11, .055], [.125, -.035], [.02, -.05]].forEach(function (q, n) { ts[n ? 'lineTo' : 'moveTo'](q[0], q[1]) })
    var tn = mesh(hinge, new THREE.ShapeGeometry(ts), M(0x4d4038, { roughness: .95, metalness: 0 }), OX, DY(.895), DZ(.22)); tn.rotation.y = PI / 2; a.push(tn)
    var rl = box(hinge, .001, .012, .16, M(0x6e3a26, { roughness: .95, metalness: 0 }), OX, DY(.415), DZ(.93)); a.push(rl)
    a.push(decal(hinge, .1, .1, 96, function (c, w, h) { c.fillStyle = '#efefea'; c.fillRect(0, 0, w, h); ['TYPE', '1', 'ENCL'].forEach(function (t, n) { ink(c, t, w / 2, h * (.22 + n * .28), 26, '#222') }) }, IX, DY(.1), DZ(.88), '-x'))
    a.push(decal(hinge, .13, .13, 128, function (c, w, h) { c.fillStyle = '#b3bfc1'; c.fillRect(0, 0, w, h); c.beginPath(); c.arc(w / 2, h / 2, w * .49, 0, 7); c.fillStyle = '#efefea'; c.fill(); c.lineWidth = 6; c.strokeStyle = '#3f7f9c'; c.stroke(); ink(c, 'CSA', w / 2, h * .3, 26, '#3f7f9c'); ink(c, 'ELECTRIC BOX', w / 2, h * .54, 13, '#3f7f9c'); ink(c, '68385', w / 2, h * .74, 19, '#222') }, IX, DY(.9), DZ(.33), '-x'))
    a.push(decal(hinge, .28, .17, 256, function (c, w, h) { c.fillStyle = '#e4e2da'; c.fillRect(0, 0, w, h); c.fillStyle = '#c4243a'; c.fillRect(0, 0, 40, 34); ink(c, '1614CH', w * .24, h * .42, 20, '#222'); c.fillStyle = '#777'; for (var n = 0; n < 7; n++) { c.fillRect(w * .5, 14 + n * 18, w * .44, 4); if (n > 3) c.fillRect(14, 14 + n * 18, w * .36, 4) } }, IX, DY(.86), DZ(.15), '-x'))
    set('door', a)

    /* round lamps and the stop, each with its black name plate */
    ;[[.30, 0xf2f2f2, 'POWER ON'], [.42, 0xb3182c, 'BALE FULL'], [.545, 0x0f7a4c, 'CYCLING']].forEach(function (q, n) {
      var y = Y1 - q[0] * B.h, x = X0 + .28
      set('lamp' + n, [box(parent, .11, .15, .008, BK, x, y + .024, Z1 + .006), decal(parent, .1, .034, 128, function (c, w, h) { c.fillStyle = '#1b1d20'; c.fillRect(0, 0, w, h); ink(c, q[2], w / 2, h / 2, 21, '#e8e8e4') }, x, y + .078, Z1 + .0115),
        rod(parent, .054, .03, BK2, x, y, Z1 + .022, 'z'), rod(parent, .046, .04, M(q[1], { roughness: .3, metalness: 0 }), x, y, Z1 + .05, 'z', 28, .043)])
    })
    var sy = Y1 - .685 * B.h, sx = X0 + .28, RD = M(0xd01f33, { roughness: .4, metalness: .05 })
    var yr = decal(parent, .2, .2, 200, function (c, w, h) {
      c.fillStyle = '#aab6b8'; c.fillRect(0, 0, w, h); c.beginPath(); c.arc(w / 2, h / 2, w * .5, 0, 7); c.fillStyle = '#efc21a'; c.fill()
      'EMERGENCY'.split('').forEach(function (t, n) { c.save(); c.translate(w / 2, h / 2); c.rotate((n - 4) * .3); ink(c, t, 0, -w * .4, 25, '#15171a'); c.restore() })
      'STOP'.split('').forEach(function (t, n) { c.save(); c.translate(w / 2, h / 2); c.rotate((1.5 - n) * .3); ink(c, t, 0, w * .4, 25, '#15171a'); c.restore() })
    }, sx, sy, Z1 + .012)
    yr.geometry = new THREE.CircleGeometry(.1, 36)
    set('stop', [yr, rod(parent, .1, .01, M(0xefc21a, { roughness: .6, metalness: 0 }), sx, sy, Z1 + .006, 'z', 36), rod(parent, .038, .07, M(0xefc21a, { roughness: .6, metalness: 0 }), sx, sy, Z1 + .045, 'z'), rod(parent, .05, .03, RD, sx, sy, Z1 + .09, 'z', 28, .066), rod(parent, .066, .035, RD, sx, sy, Z1 + .12, 'z', 28, .056)])

    /* the two selectors on the door. Both point straight up in the photo */
    var SELU = .275
    ;[[.54, ['EJECT', 'AUTO', 'HAND']], [.72, ['FOR', 'OFF', 'REV']]].forEach(function (q, n) {
      var y = DY(q[0]), z = DZ(SELU + n * .005), l = [box(hinge, .01, .15, .11, BK2, OX + .005, y + .018, z)]
      l.push(decal(hinge, .1, .032, 160, function (c, w, h) { c.fillStyle = '#2f3236'; c.fillRect(0, 0, w, h); q[1].forEach(function (t, k) { ink(c, t, w * (.18 + k * .32), h * .5, 19, '#e8e8e4') }) }, OX + .0115, y + .074, z, '+x'))
      l.push(rod(hinge, .054, .02, CR, OX + .02, y, z, 'x', 30), rod(hinge, .045, .03, BK, OX + .03, y, z, 'x', 30), box(hinge, .06, .1, .034, BK2, OX + .065, y - .002, z), box(hinge, .004, .034, .022, M(0xe6dfc6, { roughness: .6, metalness: 0 }), OX + .097, y + .03, z))
      set('sel' + n, l)
      /* behind the door: the round neck and two contact blocks, normally open */
      var c2 = [rod(hinge, .05, .045, BK, IX - .022, y, z, 'x')]
      ;[-1, 1].forEach(function (k) {
        c2.push(box(hinge, .09, .15, .042, BK2, IX - .088, y, z + k * .033))
        c2.push(decal(hinge, .042, .15, 48, function (c, w, h) { c.fillStyle = '#3a3d41'; c.fillRect(0, 0, w, h); [.17, .83].forEach(function (v) { c.fillStyle = '#c9ced2'; c.beginPath(); c.arc(w / 2, h * v, 13, 0, 7); c.fill(); c.fillStyle = '#555'; c.fillRect(w / 2 - 10, h * v - 2, 20, 4); c.fillRect(w / 2 - 2, h * v - 10, 4, 20) }); ink(c, 'NO', w / 2, h / 2, 18, '#cfd2d4') }, IX - .134, y, z + k * .033, '-x'))
      })
      set('dcontact', c2, true)
    })
    /* wires on the door, with their numbers on white sleeves */
    function dl(u, v, d) { return [IX - d, DY(v), DZ(u)] }
    var dw = []
    ;[-1, 1].forEach(function (k) {
      var u1 = SELU + k * .028
      dw.push(tube(hinge, [dl(u1, .485, .09), dl(u1 + .01, .44, .1), dl(.33, .41, .08), dl(.4, .44, .05), dl(.4, .55, .04), dl(.36, .68, .04), dl(.37, .8, .04), dl(.28, .87, .05), dl(.17, .85, .06)], .0065, NAVY))
      dw.push(tube(hinge, [dl(u1, .597, .09), dl(u1 + .01, .625, .09), dl(.36, .655, .06), dl(.38, .78, .04), dl(.29, .875, .05), dl(.17, .855, .06)], .0065, NAVY))
      dw.push(tube(hinge, [dl(u1, .665, .09), dl(u1 + .02, .64, .1), dl(.365, .665, .06), dl(.385, .79, .04), dl(.3, .88, .05), dl(.17, .845, .06)], .0065, NAVY))
      dw.push(tube(hinge, [dl(u1, .777, .09), dl(u1 - .005, .82, .09), dl(u1 - .04, .865, .07), dl(.17, .85, .06)], .0065, NAVY))
      ;[[.46, .1], [.617, .09], [.8, .09]].forEach(function (q) { var p = dl(u1 + .004, q[0], q[1]); dw.push(rod(hinge, .0095, .05, TAG, p[0], p[1], p[2], 'y', 10)) })
    })
    dw.push(box(hinge, .02, .08, .08, TAG, IX - .01, DY(.8), DZ(.12)), rod(hinge, .02, .02, ST, IX - .01, DY(.93), DZ(.07), 'x', 6), rod(hinge, .008, .05, M(0xb87a4b, { metalness: .6, roughness: .4 }), IX - .025, DY(.93), DZ(.07), 'x', 10))
    set('doorwire', dw, true)

    /* ---------- inside the box ---------- */
    var PX = X0 + .04, PW = B.d - .1, PH = B.h - .12, PT = Y1 - .05, PF = Z1 - .05
    function at(u, v, d) { return [PX + d, PT - v * PH, PF - u * PW] }
    function bx(u, v, w, h, d, m, d0) { d0 = d0 || 0; var p = at(u, v, d0 + d / 2); return box(inside, d, h, w, m, p[0], p[1], p[2]) }
    function wire(list, r, m) { return tube(inside, list.map(function (q) { return at(q[0], q[1], q[2]) }), r, m) }
    a = [bx(.5, .5, PW, PH, .008, M(0xe9ebea, { roughness: .35, metalness: .05 }), -.008)]
    ;[[.02, .025], [.98, .025], [.02, .975], [.98, .975]].forEach(function (q) { var p = at(q[0], q[1], .005); a.push(rod(inside, .013, .012, ST, p[0], p[1], p[2], 'x', 14)) })
    a.push(bx(.49, .5, .1, PH - .03, .008, CR, 0)); [-1, 1].forEach(function (k) { a.push(bx(.49 + k * .044, .5, .008, PH - .03, .03, CR, 0)) })
    ;[.07, .9].forEach(function (v) { var p = at(.49, v, .012); a.push(rod(inside, .014, .012, ST, p[0], p[1], p[2], 'x', 6)) })
    set('plate', a, true)

    /* terminal blocks: two levels on the rail. Numbers as read from the photo; the lower level is partly hidden */
    var ROW = ['', '318', '312', '310', '308', '', '', '85', '81', '79', '77', '75', '73', '71', '43', '41', '40', '', '19', '17', '13', '11', '5', '5', '1', '1', '1', '1', '0', '0', '0', '0', '0', 'GND']
    var LOW = ['', '', '311', '', '', '', '89', '84', '80', '78', '', '74', '72', '', '42', '', '', '', '', '12', '', '', '', '1', '1', '1', '', '0', '0', '0', '0', 'GND'], TV = .31, TH = .56
    function strip(list, wide, front) {
      return function (c, w, h) {
        var n = list.length, r = h / n
        c.fillStyle = '#a7a9a6'; c.fillRect(0, 0, w, h)
        for (var j = 0; j < n; j++) {
          var y = j * r
          c.fillStyle = '#e9e7e0'; c.fillRect(3, y + 2, w * wide - 3, r - 4); c.fillRect(w - w * wide, y + 2, w * wide - 3, r - 4)
          if (list[j]) { ink(c, list[j], w * wide / 2, y + r / 2 + 1, list[j] === 'GND' ? 15 : 19, '#6e2431'); ink(c, list[j], w - w * wide / 2, y + r / 2 + 1, list[j] === 'GND' ? 15 : 19, '#6e2431') }
          ;[wide + .075, 1 - wide - .075].forEach(function (f) { c.fillStyle = '#5c5e5c'; c.beginPath(); c.arc(w * f, y + r / 2, r * .36, 0, 7); c.fill(); c.fillStyle = '#b9a77a'; c.beginPath(); c.arc(w * f, y + r / 2, r * .25, 0, 7); c.fill(); c.fillStyle = '#4a4234'; c.fillRect(w * f - 7, y + r / 2 - 1.5, 14, 3) })
          if (front) { c.fillStyle = '#26282a'; c.fillRect(w * .42, y + 5, w * .16, r - 10) }
          c.fillStyle = '#7d7f7c'; c.fillRect(0, y, w, 2)
        }
        if (front) { c.fillStyle = '#d9a63a'; [[22, 24], [24, 28], [28, 33]].forEach(function (q) { c.fillRect(w * .56, q[0] * r + 4, 11, (q[1] - q[0]) * r - 8) }) }
      }
    }
    var tp = at(.49, TV + .012 + TH / 2, .13), tf = at(.49, TV + TH / 2, .222), tm = M(0x9da09d, { roughness: .7, metalness: .02 })
    set('terms', [bx(.49, TV + .012 + TH / 2, .24, TH * PH, .1, tm, .028), decal(inside, .24, TH * PH, 340, strip(LOW, .2, false), tp[0], tp[1], tp[2], '+x'),
      bx(.49, TV + TH / 2, .15, TH * PH, .092, tm, .128), decal(inside, .15, TH * PH, 256, strip(ROW, .24, true), tf[0], tf[1], tf[2], '+x'), bx(.49, TV - .008, .17, .02, .1, tm, .03), bx(.49, TV + TH + .018, .17, .02, .1, tm, .03)], true)

    /* the backs of the lamps and the stop, on the front wall */
    a = []
    ;[.30, .42, .545, .685].forEach(function (v, n) {
      var y = Y1 - v * B.h, x = X0 + .28
      a.push(rod(inside, .052, .05, BK, x, y, Z1 - .04, 'z'), box(inside, .11, .12, .03, BK, x, y, Z1 - .075), box(inside, .1, .1, .1, n < 3 ? BK : BK2, x, y, Z1 - .14))
      if (n === 3) [-1, 1].forEach(function (k) { a.push(box(inside, .01, .1, .1, BK, x, y + k * .001, Z1 - .14), rod(inside, .011, .006, ST, x + .053, y + k * .028, Z1 - .17, 'x', 10)) })
    })
    set('contact', a, true)

    /* wiring: simplified, following the photo */
    function rnd(n) { var q = Math.sin(n * 12.9898) * 43758.5453; return q - Math.floor(q) }
    var w2 = []
    function sleeve(u, v, d) { var p = at(u, v, d); w2.push(rod(inside, .0095, .055, TAG, p[0], p[1], p[2], 'z', 10)) }
    for (i = 0; i < 17; i++) {   /* left side: out of the blocks, down in a loop, and across the bottom to the right */
      var v1 = TV + .05 + i * .0275, e = rnd(i + 1), hi = i % 2
      w2.push(wire([[hi ? .42 : .38, v1, hi ? .18 : .09], [.35, v1 + .012, hi ? .2 : .11], [.29 + e * .03, v1 + .1 + .1 * e, .16 + e * .06], [.3 + e * .03, .84, .17 + e * .06], [.42 + e * .03, .985 - e * .02, .17 + e * .07], [.65, 1.0 + e * .015, .16 + e * .07], [.86, .985 - e * .04, .16 + e * .06]], .0075, NAVY))
      if (hi) sleeve(.355, v1 + .008, .195)
    }
    for (i = 0; i < 19; i++) {   /* right side: out, over, and down in the thick bundle */
      var v2 = TV + .045 + i * .0215, f = rnd(i + 40), h2 = i % 2
      w2.push(wire([[h2 ? .56 : .6, v2, h2 ? .18 : .09], [.66, v2 + .008, h2 ? .19 : .12], [.79 + f * .04, v2 + .06 + f * .04, .13 + f * .06], [.91 + f * .035, .68 + f * .05, .12 + f * .07], [.93 + f * .03, .84, .12 + f * .07], [.88 + f * .06, .98, .13 + f * .08], [.98, 1.0 - f * .06, .14 + f * .06]], .0075, NAVY))
      if (h2) sleeve(.655, v2 + .006, .188)
    }
    for (i = 0; i < 7; i++) { var g1 = rnd(i + 80); w2.push(wire([[.61, .77 + i * .012, .1], [.68, .8 + g1 * .08, .14], [.72 + g1 * .08, .77 + g1 * .03, .16], [.86, .8 + g1 * .05, .15], [.87, .92 - g1 * .03, .15], [.72, .975 - g1 * .04, .13], [.6, .96, .12]], .005, SKY)) }
    for (i = 0; i < 6; i++) { var g2 = rnd(i + 120); w2.push(wire([[.6, .5 + i * .05, .1], [.7, .55 + i * .05, .16], [.78 + g2 * .05, .72, .17], [.75 + g2 * .08, .88, .13], [.62 + g2 * .06, .97, .11]], .0038, i % 3 ? BRN : BK)) }
    w2.push(wire([[.62, .34, .1], [.72, .33, .16], [.85, .36, .17], [.8, .5, .16], [.72, .72, .16], [.58, .93, .12]], .0045, BK), wire([[.44, .85, .2], [.42, .8, .2], [.44, .92, .2], [.55, .985, .19], [.68, 1.0, .18]], .009, GRN))
    ;[.30, .42, .545, .685].forEach(function (v, n) {   /* from the lamps */
      var vv = (v * B.h - .05) / PH, x = .24
      w2.push(wire([[.1, vv - .045, x], [.17, vv - .05 + n * .005, .22], [.2 - n * .012, vv + .06, .14], [.13 + n * .008, .62 + n * .02, .1], [.2, .74 + n * .02, .11], [.31, .72 + n * .02, .15]], .0065, NAVY), wire([[.1, vv + .045, x], [.12, vv + .07, .2], [.115 + n * .008, .66 + n * .025, .1], [.2, .79 + n * .015, .11], [.31, .77 + n * .015, .15]], .0065, NAVY))
    })
    ;[[.93, .69], [.93, .86], [.62, .99]].forEach(function (q) { w2.push(bx(q[0], q[1], q[0] > .9 ? .1 : .02, q[0] > .9 ? .018 : .07, .1, BK, .1)) })
    set('wires', w2, true)

    a = []
    for (i = 0; i < 7; i++) { var co = ring(inside, .185 - (i % 3) * .013, .0135, ORG, X0 + .26, Y0 + .032 + i * .02, Z1 - .27 - (i % 2) * .008, 'y'); a.push(co) }
    a.push(wire([[.3, .985, .28], [.42, .97, .26], [.55, .95, .22], [.68, .965, .2], [.75, 1.01, .16]], .0135, ORG), rod(inside, .006, .16, BK, X0 + .43, Y0 + .1, Z1 - .27, 'y', 8), rod(inside, .006, .15, BK, X0 + .26, Y0 + .1, Z1 - .09, 'y', 8))
    set('orange', a, true)

    /* spare black cable tied up under the box, and one lead going down */
    a = []
    for (i = 0; i < 6; i++) { var q6 = (i % 3 - 1) * .022; a.push(tube(parent, [[XM + q6, Y0 + .01, Z1 - .42 - i * .012], [XM + q6, Y0 - .07 - i * .013, Z1 - .5], [XM + q6, Y0 - .13 - i * .012, Z1 - .68], [XM + q6, Y0 - .07 - i * .013, Z1 - .87], [XM + q6, Y0 + .01, Z1 - .93 + i * .012]], .011, BK)) }
    a.push(box(parent, .1, .1, .015, BK, XM, Y0 - .15, Z1 - .62))
    set('spare', a)

    /* the ribbed sleeve and the ground wire that cross the hinge. They bend as the door moves, so they are redrawn for each angle */
    var flex = mesh(parent, new THREE.BufferGeometry(), BK), gnd = mesh(parent, new THREE.BufferGeometry(), GRN)
    set('doorwire', [flex, gnd], true)
    var last = -1
    function pose(t) {
      if (t === last) return; last = t
      hinge.rotation.y = -1.95 * t; hinge.updateMatrix()
      var L = function (u, v, d) { var p = dl(u, v, d); return new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(hinge.matrix) }, A = function (u, v, d) { var p = at(u, v, d); return new THREE.Vector3(p[0], p[1], p[2]) }
      var cv = new THREE.CatmullRomCurve3([L(.17, .85, .06), L(.12, .78, .07), L(.06, .72 - .05 * t, .09 + .02 * t), A(.0, .7, .3), A(.03, .84, .2), A(.12, .87, .12), A(.3, .84, .09)]), geo = new THREE.TubeGeometry(cv, 150, .026, 10, false), ps = geo.attributes.position, nm = geo.attributes.normal
      for (var n = 0; n < ps.count; n++) { var k = Math.floor(n / 11) % 3 ? .004 : -.004; ps.setXYZ(n, ps.getX(n) + nm.getX(n) * k, ps.getY(n) + nm.getY(n) * k, ps.getZ(n) + nm.getZ(n) * k) }
      geo.computeVertexNormals(); flex.geometry.dispose(); flex.geometry = geo
      gnd.geometry.dispose(); gnd.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([L(.07, .93, .035), L(.05, .84, .06), L(.02, .76, .1), A(.02, .72, .27), A(.05, .85, .17)]), 40, .007, 8, false)
    }
    pose(0)
    return { door: hinge, inside: inside, skins: [SKIN, LID], set: pose, show: function (v) { inside.visible = flex.visible = gnd.visible = v } }
  }

  /* ---------- the sections ----------
     c: { parts: the whole model's parts, r: named shapes inside them } */
  var UNIT = [-7.4, -1.3]            /* how far the power unit stands from x 6.4, z -3.5 (PUX and PUZ in the page) */
  function build(c, rootG) {
    var OUT = {}, r = c.r, cur

    function open(id) { cur = { root: new THREE.Group(), parts: [] }; rootG.add(cur.root); OUT[id] = cur }

    /* a part of the open section. `like` takes the words and part numbers from the whole model's part */
    function part(id, name, src, how, desc, check, pn, like) {
      var b = like ? c.parts[like] : null
      var p = { id: id, num: cur.parts.length + 1, name: name, src: src, how: how, desc: desc || b.desc, check: check || b.check, pn: pn === undefined ? (b && b.pn) : pn, whole: like, mats: {}, pieces: [] }
      p.M = function (color, o) {
        var k = 'n' + color + (o ? JSON.stringify(o) : '')
        return p.mats[k] || (p.mats[k] = new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: .6, metalness: .3 }, o)))
      }
      p.piece = function (off, draw) {
        var g = new THREE.Group(); cur.root.add(g)
        p.pieces.push({ g: g, off: new THREE.Vector3(off[0], off[1], off[2]) })
        if (draw) draw(g)
        return g
      }
      /* copies shapes out of the whole model. from: a part id or a shape; ok(color, middle, size, shape) picks which ones */
      p.copy = function (off, from, ok) {
        /* the power unit's own sections were laid out with it at x 6.4, z -3.5, so its pieces are read from there. In the whole-baler section they start
           from where it really stands and still move out clear to the side */
        var unit = /^(pu_|valve_mid|ej_(valve|relief|gauge)$)/.test(Array.isArray(from) ? from[0] : from), all = cur === OUT.all
        if (unit && all) off = [off[0] - UNIT[0], off[1], off[2] - UNIT[1]]
        var g = p.piece(off), back = new THREE.Matrix4().makeTranslation(unit ? -UNIT[0] : 0, 0, unit ? -UNIT[1] : 0)
        ;(Array.isArray(from) ? from : [from]).forEach(function (f) {
          var top = typeof f === 'string' ? c.parts[f].group : f
          top.updateWorldMatrix(true, true)
          top.traverseVisible(function (o) {
            var line = o.isLineSegments
            var m = line ? o.parent : o
            if (o.userData.tag === 'supply') return                                    /* the long supply cable would dwarf the box */
            if (!(o.isMesh || line) || o.isInstancedMesh || (o.isMesh && o.material.isMeshBasicMaterial)) return
            if (ok) {
              m.geometry.computeBoundingBox()
              var bx = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).applyMatrix4(back)
              if (!ok(m.material.color.getHex(), bx.getCenter(new THREE.Vector3()), bx.getSize(new THREE.Vector3()), m)) return
            }
            var n
            if (line) n = new THREE.LineSegments(o.geometry, o.material)
            else {
              var k = 'c' + (o.material.map ? o.material.map.uuid : '') + o.material.side + '_' + o.material.color.getHex() + '_' + o.material.roughness + '_' + o.material.metalness
              if (!p.mats[k]) {
                var mt = p.mats[k] = o.material.clone()
                mt.transparent = false; mt.opacity = 1; mt.depthWrite = true; if (mt.emissive) mt.emissive.setHex(0)
              }
              n = new THREE.Mesh(o.geometry, p.mats[k]); n.castShadow = n.receiveShadow = true
            }
            n.matrixAutoUpdate = false; n.matrix.copy(o.matrixWorld)
            if (!all) n.matrix.premultiply(back)
            g.add(n)
          })
        })
        if (!g.children.length) console.warn('baler-sections: nothing to copy for ' + id)
        return g
      }
      cur.parts.push(p)
      return p
    }
    function under(top) { return function (col, m, s, o) { for (; o; o = o.parent) if (o === top) return true; return false } }
    /* pieces of the power unit carry a tag, see power-unit-detail.js. No names: the untagged ones */
    function tag() { var a = [].slice.call(arguments); return function (col, m, z, o) { return a.length ? a.indexOf(o.userData.tag) >= 0 : !o.userData.tag } }
    function man(pg, ill, item) { return 'Item ' + item + ' in the manual, Illustration ' + ill + ', page ' + pg + '. No photo shows it clearly, so its exact shape and place are approximate.' }
    function pic(what, pg) { return 'In your photos' + (what ? ' (' + what + ')' : '') + (pg ? ', and on manual page' + (/and/.test(pg) ? 's ' : ' ') + pg : '') + '.' }
    var p, i

    /* ===== the whole baler: each section stays in one piece, and its panel opens that section ===== */
    open('all')
    function main(id, name, desc, check, how) { p = part('w_' + id, name, 'pic', how || pic(''), desc, check, null); p.section = id }
    function outer(col, m, s, o) { return !o.userData.inner }   /* nothing that is behind the shut door of the control box */
    function notHose(col, m, s, o) { return o.geometry.type !== 'TubeGeometry' }
    main('body', 'Frame and chamber', 'The welded steel body that everything else bolts to. The bottles are pressed inside it.', 'Look for cracked welds, bent posts and bulging walls.')
    p.copy([0, 0, 0], ['frame', 'chamber'])
    main('load', 'Load door', 'The upper front door, with the counterweights and chains that balance it.', 'Check the chains, the pulleys and the door safety switch.')
    p.copy([0, 1.6, 4.2], 'feed'); p.copy([0, 1.6, 4.2], 'counter')
    main('bale', 'Bale door', 'The lower front door. It opens to let the finished bale out.', 'Look for bent hinges, cracked welds and worn door pins.')
    p.copy([0, -.3, 6], 'bale')
    main('latch', 'Bale door latch', 'The hooks and the turnbuckle that hold the bale door shut against the press force.', 'Check the hooks close fully on the pins and the turnbuckle turns freely.')
    p.copy([4.2, -.4, 6.4], 'latch')
    main('platen', 'Platen and guides', 'The heavy plate that presses the bottles, with its guide posts, rod and wear blocks. It is moved to the side here. In the baler it hangs under the cylinder.', 'Look for a platen that is not level, and for worn or missing wear blocks.')
    p.copy([-7.6, 1.2, 0], ['ram', 'ramrod', 'wear'])
    main('cyl', 'Main cylinder', 'The large hydraulic cylinder on top that pushes the platen down.', 'Look for oil at the cap and at the base weld.')
    p.copy([0, 4.2, 0], ['cylinder', 'cylweld', 'cylcap'])
    main('chute', 'Rear chute', 'The box at the back where the bottles come in, with its door, cylinder and door sensors.', 'Check the door closes fully and nothing is packed round it.')
    p.copy([0, 2.6, -5], ['catchment', 'chute', 'chutesw']); p.copy([0, 2.6, -5], [r.chBody, r.chRod])
    p = part('w_guard', 'Rear channel guard', 'pic', pic(''), '', '', undefined, 'changuard')
    p.copy([0, -1, -4.2], 'changuard'); p.pieces[0].at = new THREE.Vector3(2.9, 4.4, -1.7)
    main('conv', 'Conveyor and hopper', 'The feed conveyor that carries bottles from the hopper up to the rear chute, with its motor and pull-cord stop.', 'Test the pull-cord. Look for a torn belt and for leaks at the motor.')
    p.copy([0, 0, -7], ['conveyor', 'convchain', 'convbrg', 'convestop', 'hopper']); p.copy([0, 0, -7], 'convmotor', function (col) { return col !== 0x111214 })
    main('eject', 'Bale ejector', 'The plate in the chamber floor and the cylinder that tips the finished bale out.', 'Look for a bent plate, worn pins and leaks at the cylinder.')
    p.copy([0, -6.4, .6], ['ej_plate', 'ej_cyl', 'ej_guard', 'ej_switch']); p.pieces[0].at = new THREE.Vector3(.6, .15, 1)
    main('pump', 'Motor and pumps', 'The electric motor and the two pumps that make the oil pressure.', 'Listen for a noisy pump. Look for leaks and loose bolts.')
    p.copy([6.4, .5, -4.2], ['pu_motor', 'pu_nameplate', 'pu_coupling', 'pu_pump', 'pu_pump2'])
    main('tank', 'Oil tank and cooler', 'The oil tank on its skid, with the oil cooler, the return filter and the filler cap.', 'Check the oil level and temperature. Keep the cooler fins clean.')
    p.copy([6.4, 0, 0], ['pu_tank', 'pu_skid', 'pu_sight', 'pu_breather', 'pu_cooler', 'pu_return'])
    main('valves', 'Control valves', 'The valves and gauges that send oil to the main cylinder, the rear chute, the conveyor and the ejector.', 'Check the coil plugs are dry. Look for oil under the blocks.')
    p.copy([7.4, 5.2, 2.2], ['pu_relief_main', 'pu_regen', 'pu_dir_a', 'pu_relief_chute', 'pu_dir_b', 'pu_dir_conv', 'valve_mid', 'pu_gauges']); p.copy([7.4, 5.2, 2.2], ['ej_valve', 'ej_relief', 'ej_gauge'], notHose)
    main('elec', 'Electrical box', 'The control cabinet, with the main disconnect, the controller and the motor starter.', 'Lock out the power before opening it. Keep the door shut and dry.')
    /* both versions of the box are copied, and the page shows the one that is picked */
    ;['side', 'front'].forEach(function (v) {
      r.setBox(v)
      r.boxCopies.push({ ver: v, g: p.copy([4.2, 9, -4.5], 'pu_elec', function (col, m, z, o) { return m.y > 2.3 }) })
      r.boxCopies.push({ ver: v, g: p.copy([4.2, 9, -4.5], ['pu_e_disc', 'pu_e_led', 'pu_e_key', 'pu_e_sel', 'pu_e_stop', 'pu_e_tog', 'pu_e_hour'].concat(v === 'front' ? 'pu_e_reset' : [])) })
    })
    r.setBox('side')
    main('ctrl', 'Controls and switches', 'The operator control box, the splice box, the limit and safety switches, and the photo eye.', 'Test the emergency stop and the door safety switches.')
    p.copy([5.6, 1, .6], ['controls', 'warning', 'safety'], outer); p.copy([5.6, 1, .6], 'jb1', notHose); p.copy([5.6, 1, .2], ['switches', 'photoeye'], function (col, m) { return m.x > 0 })
    p = part('w_hclamp', 'Hose brackets and clamps', 'pic', pic('the hose brackets'), '', '', undefined, 'hoseclamps')
    p.copy([-4.4, 1.2, -1.8], 'hoseclamps', function (col, m, s, o) { return /hb[12]/.test(o.userData.tag) }); p.copy([0, -1.6, -7], 'hoseclamps', function (col, m, s, o) { return /hb[34]/.test(o.userData.tag) })
    p = part('w_hoses', 'Main cylinder hoses', 'pic', pic(''), '', '', undefined, 'hoses')
    p.copy([-2.6, 6.6, -1.8], 'hoses'); p.pieces[0].at = new THREE.Vector3(-3.1, 6, -2.55)

    /* ===== frame and chamber (manual p.40) ===== */
    open('body')
    p = part('b_body', 'Frame and chamber', 'pic', pic('', 40), 'The welded steel body of the baler: base, posts, slatted walls and floor, the open top frame and the rear chute box. It is one welded piece, so it does not come apart. It carries the whole press force.',
      'Look for cracked welds, bent posts or slats, bulging walls, loose anchor bolts, and material packed into the corners.', 'Chamber with hydraulic eject T60RC-1050-339', 'frame')
    p.copy([0, 0, 0], ['frame', 'chamber', 'catchment'], function (col, m) { return !(col === BLK && m.y < 7.6 && m.y > 7.3) })
    p = part('b_dogs', 'Rear dogs (8)', 'pic', pic('the back wall above the power unit', 40), 'Eight spring-loaded catches on the back wall, in two rows. They let the bottles pass on the way down and then hold them, so the pressed material does not spring back up when the platen lifts.',
      'Each one should push in and spring back. Look for broken springs, bent plates, loose bolts, and plastic packed in behind them.', 'Dog assembly T60XD-1217 (qty 8) · bolts 9022 (qty 16)')
    p.piece([0, 0, -1.9], function (g) {
      ;[-2.1, -1.5, 1.5, 2.1].forEach(function (x) {
        [3.75, 2.75].forEach(function (y) {
          [-.13, .13].forEach(function (d) { box(g, .05, .72, .26, p.M(YEL_DK), x + d, y, -1.78) })
          box(g, .22, .5, .05, p.M(BLK), x, y, -1.68)
          sidePlate(g, [[-.12, -.2], [.16, -.2], [.42, .02], [.16, .16], [-.12, .16]], .1, p.M(STEEL), x, y, -1.7)
          ;[-.24, .24].forEach(function (e) { rod(g, .035, .42, p.M(STEEL), x, y + e, -1.84, 'x', 6) })
        })
      })
    })
    p = part('b_guard', 'Rear corner guards (2)', 'pic', pic('the tall black covers on both back corners', 40), 'Tall black steel covers over the guide channels in both back corners. They keep hands and loose material away from the moving platen guides and the press switches.',
      'Check both are fitted before running. Look for bent panels, missing bolts, and plastic packed in behind them. Take them off only with the power locked out.', 'Ejector guard T60XD-1278 (qty 2) · bolts 9176', 'changuard')
    ;[-1, 1].forEach(function (s) { p.copy([s * 1.5, 0, -1.9], 'changuard', function (col, m) { return m.x * s > 0 }) })
    p = part('b_splash', 'Splash guard', 'man', man(40, 1, 48), 'A three-sided steel screen that bolts round the top of the rear chute box. It stops bottles bouncing out where the conveyor drops them in.',
      'Check it is bolted down, not bent, and that no bottles are jammed behind it.', 'Splash guard T60RC-1966')
    p.piece([0, 1.9, -1.6], function (g) {
      box(g, 5.3, 1.3, .06, p.M(YEL), 0, 8.2, -3.5)
      ;[-1, 1].forEach(function (s) { box(g, .06, 1.3, 1.9, p.M(YEL), s * 2.62, 8.2, -2.55); box(g, .3, .06, .3, p.M(YEL_DK), s * 2.45, 7.6, -2.9) })
    })
    p = part('b_clamps', 'Hose bracket and clamps', 'pic', pic('the hose brackets', 40), 'A sloping plate on the top left back corner, with a black strap over each of the two main cylinder hoses. The manual shows the clamps as items 130 and 135.', 'Check every bolt is tight and both straps are on. A loose hose rubs through. Look at the hoses under the straps for wear.', null, 'hoseclamps')
    p.copy([0, -.9, -2.4], 'hoseclamps', function (col, m, z, o) { return o.userData.tag === 'hb1' })
    p = part('b_rod', 'Clean-out rod', 'man', 'Drawn on manual page 47. It is an accessory, and the manual does not show where it is kept.', '', '', undefined, 'cleanout')
    p.copy([0, 0, -8.6], 'cleanout')

    /* ===== load door (manual p.40) ===== */
    open('load')
    p = part('l_door', 'Load door', 'pic', pic('', 40), 'The upper front door. It slides straight up to open. The weights on both sides carry its weight, so one person can lift it.',
      'It should slide freely, stay up when lifted and close fully.', 'Load door T60RC-7300', 'feed')
    p.copy([0, 0, 0], 'feed')
    function tagged(t) { return function (col, m, s, o) { return t.indexOf(o.userData.tag) >= 0 } }
    function onSide(k, ok) { return function (col, m, s, o) { return m.x * k > 0 && ok(col, m, s, o) } }
    var FD = 'In your close-up photos of the feed door', FD1 = FD + '. They show the right side, and the left is drawn the same.'
    p = part('l_guides', 'Door guides (2)', 'pic', FD1 + ' The part number is from manual page 40.', 'The outer strips in front of the posts. Each end of the door slides in the slot between the post and this strip.',
      'Keep the slot greased. Look for wear, dents and dirt that make the door stick or run crooked, and check the bolt at the top is tight.', 'Door guide M60STD-7212 (qty 2)', 'frame')
    ;[1, -1].forEach(function (s) { p.copy([s * .55, 0, 1.3], 'frame', onSide(s, tagged(['dguide']))) })
    p = part('l_weights', 'Door weights (2)', 'man', man(40, 1, 125) + ' They hang inside the pockets, out of sight in the photos.', 'One steel weight hangs on each side. They go down as the door goes up and balance it.',
      'They must hang and move freely. Never stand under the door or work on a chain with the door up.', 'Door weight T60XD-7310 (qty 2)', 'counter')
    ;[1, -1].forEach(function (s) { p.copy([s * 1.5, -1.0, 0], 'counter', onSide(s, function (col) { return col === 0x2c2f33 })) })
    p = part('l_chains', 'Lift chains (2)', 'pic', FD1 + ' Where it joins the door and the weight is hidden, so both ends are assumed.', 'Each chain runs from the door up over two wheels and down to a weight.',
      'Look for stretched, rusty or stiff links and worn connecting links. Keep them greased. Replace both together.', 'Chain U-379 (qty 2) · chain link M60-7207 (qty 4)', 'counter')
    ;[1, -1].forEach(function (s) { p.copy([s * 1.0, .1, 0], 'counter', onSide(s, tagged(['liftchain']))) })
    p = part('l_pulleys', 'Chain wheels (4)', 'pic', FD1 + ' The front one shows; the one behind it is placed from its bolt. The bushings are from manual page 40.', 'Two on each side, one behind the other in the square tube. They carry the chain over from the door to the weight. Each turns on a bronze bushing on its own bolt.',
      'They should turn freely and quietly. Look for worn grooves and dry or worn bushings. The wheel in your photo has surface rust.', 'Chain pulley M72HD-7201 (qty 4) · bronze bushing 1387 (qty 4) · bolt 9023 (qty 4)', 'counter')
    ;[1, -1].forEach(function (s) { p.copy([s * 1.0, .75, 0], 'counter', onSide(s, tagged(['pulley']))) })
    p = part('l_pockets', 'Weight pockets and wheel tubes (2)', 'pic', FD1 + ' The pockets are from your photos of the sides, and manual page 40.', 'The steel channel on each side that the weight runs in, with the square tube on top that holds the chain wheels. They keep people away from the moving weight and chain.',
      'Keep them clear of bottles and plastic, so the weight cannot jam. Keep fingers out of the open front of the tube.', 'Weight pocket T60XD-1458 (qty 2)', 'counter')
    ;[1, -1].forEach(function (s) { p.copy([s * .35, 0, -1.6], 'counter', onSide(s, function (col, m, z, o) { return o.userData.tag !== 'cwcover' && (col === YEL_DK || o.userData.tag === 'ptube') })) })
    p = part('l_cover', 'Weight pocket covers (2)', 'pic', 'In your photos of the left side of the baler. The edge of the right one shows in your feed door photo, so it is drawn the same.', 'A flat plate that closes the side of each weight pocket. Its front edge is folded round and bolted through slots.',
      'Keep both covers on. They stop anyone reaching the moving weight. Check the bolts are in: in your photo the top slot on the left cover has no bolt.', null, 'counter')
    ;[1, -1].forEach(function (s) { p.copy([s * 2.1, 0, .3], 'counter', onSide(s, tagged(['cwcover']))) })
    p = part('l_switch', 'Load door switch (SFS2)', 'pic', FD + '. The number is from manual page 59.', 'The red half with the cable. It lies flat behind the top edge of the door, at the right-hand end, and stays with the frame. It feels the magnet half in front of it. The press will not run unless it sees the load door closed. In your photos its light is green with the door closed.',
      'Open the door and confirm the press stops. Check the light, the cable and the screws. Wipe off dirt and grease. Never bypass it or tape over it.', 'Safety switch N60STD-9011', 'safety')
    p.copy([-.1, 1.75, .3], 'safety', tagged(['sw2']))
    p = part('l_magnet', 'Load door magnet', 'pic', FD + '. The part number is from the manual.', 'The red half without a cable. It lies on the top edge of the door and goes up with it. When the door is down it sits right in front of the switch.',
      'Check it lines up with the switch and is not loose. Look for cracks where the mounting tab meets the body. If the tab breaks, the magnet can move or fall off and the press will not run.', 'Magnet SC45-8610', 'safety')
    p.copy([-.1, .9, 1.3], 'safety', tagged(['act2']))
    p = part('l_swbr', 'Sensor brackets (2)', 'pic', FD + '. How the black one joins the frame is partly hidden, so that part is approximate.', 'The black slotted angle holds the switch on the frame. The yellow bent plate holds the magnet on top of the door. The slots let you move each half so they line up.',
      'Check the screws are tight and neither bracket is bent. After moving one, close the door and check the switch light.', null, 'safety')
    p.copy([-.1, 1.3, .3], 'safety', tagged(['swbr2'])); p.copy([-.1, .45, 1.3], 'safety', tagged(['actbr2']))
    p = part('l_cable', 'Switch cable and connector', 'pic', FD + '. Where it goes behind the post is assumed.', 'The switch cable loops up to a screwed connector clipped to the front beam, so the switch can be changed without rewiring. From there it runs behind the post to the splice box.',
      'Check the connector is screwed tight and the clip is holding it. The loop must stay clear of the door as it goes up.', null, 'safety')
    p.copy([-.9, 1.9, .3], 'safety', tagged(['cable2']))

    /* ===== bale door and latch (manual p.40, photos of the door locks) ===== */
    open('bale')
    p = part('d_door', 'Bale door', 'pic', pic('', 40), 'The heavy lower front door. It swings open on the left so the tied bale can come out. The openings in the top half are for passing the tie wires. Three round pins on its right edge are what the latch hooks grab.',
      'Look for cracked welds, a dropped hinge, worn or bent latch pins, and blocked tie slots.', 'Unloading door T60XD-5401', 'bale')
    p.copy([0, 0, 0], 'bale')
    p = part('d_hinge', 'Hinge pin', 'man', man(40, 1, 85), 'One long steel pin drops through the door and frame hinge sleeves.',
      'Grease it on schedule (manual page 26). Look for wear if the door has dropped or rubs.', 'Door pin T60XD-5414')
    p.piece([-1.1, 1.1, .4], function (g) { rod(g, .08, 4.5, p.M(STEEL), -3.02, 2.45, 1.66, 'y'); rod(g, .14, .07, p.M(STEEL), -3.02, 4.73, 1.66, 'y') })
    p = part('d_dogs', 'Door dogs and springs (8)', 'man', man(40, 1, 10), 'Eight small spring-loaded catches in the tie slots. They hold the pressed material down at the front, the way the rear dogs do at the back.',
      'Each one should swing in and spring back. Look for broken springs and bent dogs.', 'Retractable dog T60XD-1215 (qty 8) · spring 9073 (qty 8) · bolt 9258')
    p.piece([0, .3, 2.0], function (g) {
      ;[1.2, 2.4, 3.6, 4.8].forEach(function (x) {
        [4.0, 3.0].forEach(function (y) {
          sidePlate(g, [[-.26, .02], [-.05, .15], [.22, .15], [.22, -.13], [-.05, -.13]], .07, p.M(0x4a5158), x - 3, y, 1.8)
          rod(g, .035, .16, p.M(STEEL), x - 3, y, 1.9, 'x', 6)
          for (var k = 0; k < 5; k++) ring(g, .04, .012, p.M(STEEL), x - 3, y - .1, 2.06 + k * .045, 'z')
        })
      })
    })
    p = part('d_hood', 'Rubber hood latch', 'man', man(40, 1, 90), 'A small rubber pull-latch on the top edge of the door. It stops the door swinging while it is being latched.',
      'Replace it if the rubber is cracked or it no longer pulls tight.', 'Rubber hood latch T60RC-5425')
    p.piece([.2, .9, .3], function (g) { box(g, .22, .06, .2, p.M(STEEL), 2.4, 4.6, 1.6); rod(g, .05, .34, p.M(0x15171a), 2.4, 4.8, 1.6, 'y'); rod(g, .045, .34, p.M(0x15171a), 2.4, 4.98, 1.6, 'x') })

    var DS = 'In your close-up photo of the bale door sensor'
    p = part('d_switch', 'Bale door switch (SFS1)', 'pic', DS + '. The number is from manual page 59.', 'The red half with the cable, fixed to the frame just above the top hook. It feels the magnet half on the door beside it. The press will not run unless it sees the bale door closed. In your photo the light at the bottom is green with the door closed.',
      'Open the door and confirm the press stops. Check the light, the cable and the screw. Never bypass it or tape over it.', 'Safety switch N60STD-9011', 'safety')
    p.copy([1.0, .5, .9], 'safety', tagged(['sw']))
    p = part('d_magnet', 'Bale door magnet', 'pic', DS + '. The part numbers are from the manual.', 'The red half without a cable. It is screwed to the door and swings with it. When the door is shut it sits right beside the switch.',
      'Check it lines up with the switch and is not loose. Look for cracks where the mounting tab meets the body. If the tab breaks, the magnet can move or fall off and the press will not run.', 'Magnet SC45-8610 · magnetic pad T60XD-5405', 'safety')
    p.copy([.55, 1.25, 1.5], 'safety', tagged(['act']))
    p = part('d_swbr', 'Sensor brackets (2)', 'pic', DS + '. The way the yellow plate joins the frame is hidden, so that part is approximate.', 'The black angle bracket holds the switch on the frame with two bolts. The yellow slotted plate holds the magnet on the door. The slots let you move each half so they line up.',
      'Check the bolts are tight and neither bracket is bent. After moving one, close the door and check the switch light.', null, 'safety')
    p.copy([1.0, .5, -.2], 'safety', tagged(['swbr'])); p.copy([.55, 1.25, .7], 'safety', tagged(['actbr']))

    /* ===== bale door latch (photos of the door locks, manual p.40) ===== */
    open('latch')
    var LH = pic('the door locks', '30 and 40')
    p = part('d_pins', 'Door pins (3)', 'pic', LH + ' They are welded to the right edge of the bale door. Only that edge of the door is drawn here.', 'The round pins the hooks grab.', 'Look for wear, bends and cracked welds. A worn pin lets the door gape when the press runs.', 'Part of unloading door T60XD-5401', 'bale')
    p.piece([-.5, 0, .8], function (g) { box(g, .5, 2.5, .14, p.M(YEL), 2.75, 1.85, 1.58); doorPins(g, p.M, 0, 0, 0) })
    p = part('d_hooks', 'Hook latches (2)', 'pic', LH, 'Two thick steel hooks, top and bottom. Each turns on a pin in the frame. When the turnbuckle is tightened they swing up and pull the door shut by its round pins.',
      'Look for wear where the hook meets the pin, cracks, bends, and a loose pivot. Grease the pivots.', 'Short latch T60XD-1453 (qty 2) · roll pin 9287 (qty 2)', 'latch')
    p.copy([.1, 0, .35], r.latch.hooks)
    p = part('d_fixed', 'Fixed middle hook', 'pic', LH + ' It is welded to the frame, so it does not come off. It is moved out here so it can be seen.', 'The middle door pin slides into this open slot as the door closes. It lines the door up and holds its middle.',
      'Look for a worn or spread slot and cracked welds.', null, 'latch')
    p.copy([-.45, 0, -.1], r.latch.fixed)
    p = part('d_link', 'Link bar', 'pic', LH, 'The upright bar that joins the back ends of the two hooks, so they open and close together. The turnbuckle pushes and pulls it.',
      'Look for bends, worn holes and missing roll pins.', 'Link assembly T60XD-1408', 'latch')
    p.copy([.75, 0, 0], r.latch.link)
    p = part('d_turn', 'Ratchet turnbuckle', 'pic', LH, 'A screw jack with a ratchet handle. Working the handle one way tightens the latches, and the other way lets them go. Open it slowly, because the pressed bale pushes on the door.',
      'Keep the threads clean and greased. Check the ratchet clicks both ways, the handle is straight, and both eye bolts are tight.', 'Turnbuckle C2YC-1325', 'latch')
    p.copy([1.2, 0, -.5], r.latch.turn)
    p = part('d_bolts', 'Turnbuckle bolts (2)', 'pic', LH, 'One bolt pins the top of the turnbuckle to the link bar, and one pins the bottom to a tab on the base.',
      'Check the lock nuts are on and the bolts are not worn or bent.', 'Bolt G-8241 · lock nut 9180 · bushing M60STD-5301', 'latch')
    p.copy([1.75, 0, -.5], r.latch.pins)

    /* ===== platen (manual p.41) ===== */
    open('platen')
    var isPuck = function (col) { return col === PUCK }
    p = part('p_platen', 'Platen with guide posts', 'pic', pic('the platen assembly', 41), 'The steel plate that presses the bottles down. Its fingers pass between the slats, and two tall square posts welded on top keep it level. It is one welded piece.',
      'Look for bent fingers, cracked welds at the foot of the posts, and shiny worn strips on the posts.', 'Platen T60XD-30-115592', 'ram')
    p.copy([0, 0, 0], r.platen, function (col, m, s) { return !isPuck(col) && !(col === BLK && Math.abs(m.x) > 2.4 && s.y < .2) && !(col === STEEL && s.y < .1) && !(m.z < -1.4) })
    p = part('p_bolts', 'Rod bolts and washers (4)', 'man', man(41, 2, '10 and 11'), 'Four large bolts go up through the platen from below into the end of the cylinder rod. They hold the platen on.',
      'Check they are tight at every service. A loose rod bolt lets the platen tilt and can bend the rod.', '1-1/4 x 3 in bolt 9294 (qty 4) · washer 9295 (qty 4)')
    p.piece([0, -1.5, 0], function (g) { [.78, 2.35, 3.93, 5.5].forEach(function (a) { var x = Math.cos(a) * .36, z = Math.sin(a) * .36; bolt(g, .065, .5, p.M(STEEL), x, 6.35, z, 'y', 1); rod(g, .13, .03, p.M(0xc9d0d5), x, 6.41, z, 'y') }) })
    p = part('p_cover', 'Rod bolt cover plate', 'man', man(41, 2, 12), 'A flat plate under the platen that covers the four rod bolts and keeps dirt out.',
      'Check it is there and its four bolts are tight.', 'Cover plate T60XD-30-115708 · bolt 9113 (qty 4)')
    p.piece([0, -2.4, 0], function (g) { box(g, 1.3, .06, 1.3, p.M(0x4f5861), 0, 6.25, 0); [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { rod(g, .05, .06, p.M(STEEL), a * .52, 6.2, b * .52, 'y', 6) }) }) })
    p = part('p_guides', 'Rear platen guides (2)', 'pic', pic('behind the chamber', 41), 'A wear block bolted to each back corner of the platen. It slides in the channel behind the chamber and stops the platen twisting.',
      'Look for worn or cracked blocks and loose bolts. Replace both together.', 'Platen guide T60XD-30-116605 (qty 2) · bushing T60XD-3030 (qty 2) · bolt 9269', 'ram')
    ;[-1, 1].forEach(function (s) { p.copy([s * .8, 0, -1.2], r.platen, function (col, m) { return m.z < -1.4 && m.x * s > 0 }) })
    p = part('p_trip', 'Switch trip bracket', 'pic', pic('the black bracket in the back channel', 41), 'A bent steel strip on a back corner of the platen. As the platen moves it passes the three press switches, and each one senses it. On the lever type it pushes the arm. The manual calls it the bale full trip.',
      'If the baler loses track of the platen, check this first. It must be straight, tight and lined up with the switches.', 'Bale full trip T60XD-3021 · bolt 9176 (qty 4)')
    p.piece([.7, -.4, -1.9], function (g) { var x = 2.76, y = 7.0; box(g, .05, .6, .12, p.M(BLK), x, y, -1.95); [.3, -.3].forEach(function (d) { box(g, .05, .05, .34, p.M(BLK), x, y + d, -1.8); rod(g, .03, .1, p.M(STEEL), x + .05, y + d, -1.7, 'x', 6) }) })
    p = part('p_brackets', 'Side puck brackets (2)', 'man', man(41, 2, 18), 'A bracket on each end of the platen that holds two wear blocks against the chamber side wall.',
      'Check the bolts are tight and the bracket is not bent.', 'Puck bracket T60XD-3319 (qty 2) · bolt 9042 (qty 4)', 'ram')
    ;[-1, 1].forEach(function (s) { p.piece([s * .8, 0, 0], function (g) { box(g, .06, .6, 1.9, p.M(BLK), s * 2.8, 6.98, 0); box(g, .4, .6, .05, p.M(BLK), s * 2.62, 6.98, .96); [-.18, .18].forEach(function (d) { rod(g, .05, .05, p.M(STEEL), s * 2.6, 6.98 + d, 1.0, 'z', 6) }) }) })
    p = part('p_side', 'Side wear blocks and shims (4)', 'man', man(41, 2, '19 and 21'), 'Hard plastic blocks that rub on the chamber side walls. Thin shims behind them take up wear.',
      'Measure the gap to the wall at every service. Add shims, or replace the blocks when they are thin. They are the same block as the ones round the posts.', 'Wear block T60XD-3055 (qty 4) · shim T60XD-3059 (qty 4)', 'ram')
    ;[-1, 1].forEach(function (s) { p.copy([s * 1.45, 0, 0], r.platen, function (col, m) { return isPuck(col) && m.z > -1.4 && m.x * s > 0 }) })
    p = part('p_holders', 'Puck holders and puck plates (6)', 'pic', pic('under the top frame', 40), 'Six holders bolt to the top frame round the two posts: four boxes front and back, and two plates on the outside. They do not move. The posts slide between them.',
      'Check the bolts are tight and the holders are not cracked.', 'Puck holder T60XD-3080 (qty 4) · puck plate T60XD-3316 (qty 2)', 'wear')
    ;[-1, 1].forEach(function (s) {
      p.copy([s * 1.0, 1.6, 0], 'wear', function (col, m) { return col === BLK && Math.abs(m.x) > 2.2 && m.x * s > 0 })
      p.copy([0, 1.6, s * 1.3], 'wear', function (col, m) { return !isPuck(col) && Math.abs(m.x) < 2.2 && m.z * s > 0 })
    })
    p.pieces.unshift(p.pieces.splice(2, 1)[0])
    p = part('p_wear', 'Post wear blocks and shims (8)', 'pic', pic('under the top frame', 40), 'Hard plastic blocks inside the holders that the posts slide against. The model shows six, and the manual lists eight: two in each side plate.',
      'If the platen rattles or leans, measure the gap to the post here. Shim or replace the blocks in pairs.', 'Wear block T60XD-3055 (qty 8) · shim T60XD-3059 (qty 8)', 'wear')
    ;[-1, 1].forEach(function (s) {
      p.copy([s * .45, .8, 0], 'wear', function (col, m) { return isPuck(col) && Math.abs(m.x) > 2.2 && m.x * s > 0 })
      p.copy([0, .8, s * .7], 'wear', function (col, m) { return isPuck(col) && Math.abs(m.x) < 2.2 && m.z * s > 0 })
    })
    p = part('p_cable', 'Safety cable', 'man', man(41, 2, '2 and 3'), 'A steel cable looped between the two posts, held with cable clamps. The manual does not explain it. It looks like a safety tie for the platen during service.',
      'Look for broken strands and loose clamps. Do not rely on it to hold the platen: block the platen up before anyone goes under it.', 'Safety cable T60XD-3020 · cable clamp 9282 (qty 2)')
    p.piece([0, .3, .9], function (g) { tube(g, [[-1.12, 10, 0], [-.9, 9.75, .1], [-.4, 9.45, .12], [.4, 9.45, .12], [.9, 9.75, .1], [1.12, 10, 0]], .03, p.M(0xb9bec3, { metalness: .5 })); [-.75, .75].forEach(function (x) { box(g, .14, .12, .12, p.M(STEEL), x, 9.65, .11) }); [-1, 1].forEach(function (s) { ring(g, .1, .028, p.M(0xb9bec3, { metalness: .5 }), s * 1.12, 10.05, 0, 'z') }) })

    /* ===== main cylinder (manual p.42) ===== */
    open('cyl')
    var CP = pic('the cylinder', 42)
    p = part('c_cyl', 'Cylinder with base plate', 'pic', CP, 'The big black press cylinder. The tube and its square base plate are one welded piece. Bore 10 in, stroke 52 in, about 235,620 lb of press force (manual page 37).',
      'Look for oil at the ports and round the base, and for the platen creeping down on its own.', 'Cylinder T60XD-8140', 'cylinder')
    p.copy([0, 0, 0], 'cylinder', function (col, m, s) { return !(col === STEEL && m.y < 7.8) })
    p = part('c_weld', 'Base weld (weak point)', 'pic', CP + ' You told us it has leaked before.', '', '', null, 'cylweld')
    p.copy([1.5, -.2, 0], 'cylweld')
    p = part('c_bolts', 'Mounting bolts, nuts and washers (12)', 'pic', CP + ' The photos show some of the bolts. The count of 12 is from the manual.', 'Twelve 1 in bolts hold the base plate up against the top frame. Six of them have bevelled washers, so the nut sits flat on the sloping beam.',
      'Check they are tight at every service. A loose one makes the plate rock and strains the base weld.', '1-8 x 5-1/2 in bolt 9288 (qty 12) · bevelled washer 9200 (qty 6) · lock washer M60-1534 (qty 12) · nut 9195 (qty 12)', 'cylinder')
    p.piece([0, -.8, 0], function (g) { PLATE.forEach(function (q) { bolt(g, .045, .5, p.M(STEEL), q[0], 7.68, q[1], 'y', 1) }) })
    p.piece([0, .75, 0], function (g) { PLATE.forEach(function (q, n) { rod(g, .1, .09, p.M(STEEL), q[0], 8.2, q[1], 'y', 6); rod(g, .1, .03, p.M(0xc9d0d5), q[0], 8.1, q[1], 'y'); if (n % 2) box(g, .22, .04, .22, p.M(0x6f7a84), q[0], 8.04, q[1]) }) })
    p = part('c_cap', 'Cylinder cap', 'pic', CP, 'The big ring that screws into the bottom of the cylinder and holds the rod seals. Three lugs let it be turned with a spanner.',
      'Look for oil round the edge, damaged lugs, and a cap that has backed off.', null, 'cylcap')
    p.copy([0, -1.9, 0], 'cylcap', function (col) { return [0x7a5a45, 0x8c8f92, STEEL].indexOf(col) >= 0 })
    p = part('c_oring', 'Cap O-ring', 'pic', pic('the cylinder cap'), 'A rubber ring that seals the cap to the cylinder.', 'Oil round the outside of the cap means this ring. Fit a new one every time the cap comes off.', null, 'cylcap')
    p.copy([0, -1.25, 0], 'cylcap', function (col, m, s) { return col === 0x15171a && s.x > .9 })
    p = part('c_seals', 'Rod seals', 'pic', pic('the cylinder cap'), 'Rings inside the cap that grip the rod and keep the oil in.', 'Oil running down the rod means these are worn. Check the rod for scoring before fitting new ones.', null, 'cylcap')
    p.piece([1.6, -1.7, 0], function (g) { [7.75, 7.93].forEach(function (y) { ring(g, .31, .05, p.M(0xd9c39a), 0, y, 0, 'y') }); ring(g, .31, .03, p.M(0x2a2420), 0, 7.84, 0, 'y') })
    p = part('c_scraper', 'Rod scraper', 'pic', pic('the cylinder cap'), 'The bottom ring in the cap. It wipes dirt off the rod each time the rod goes back in.', 'A torn scraper lets dirt in and ruins the rod seals. Replace it whenever the seals are done.', null, 'cylcap')
    p.piece([1.6, -2.1, 0], function (g) { ring(g, .32, .05, p.M(0x15171a), 0, 7.42, 0, 'y') })
    var RX = -2.6
    p = part('c_rod', 'Ram rod', 'pic', pic('the platen assembly', 41), 'The 6 in chrome rod between the piston and the platen. Its end sits in the round socket on the platen, held by four bolts from below.',
      'Look for scoring, pits, rust and bends. A damaged rod cuts the new seals.', null, 'ramrod')
    p.copy([RX, 0, 0], r.rod)
    p.piece([RX, 0, 0], function (g) { rod(g, .43, .14, p.M(0x3a3f44), 0, 7.24, 0, 'y') })
    p = part('c_piston', 'Piston', 'pic', pic('the piston'), 'The steel piston on top of the rod. Oil above it pushes the platen down, and oil below it lifts the platen.',
      'Look for scoring on the sides. Check it is tight on the rod.', null, 'ramrod')
    p.piece([RX, .7, 0], function (g) { var y = 12.79; [[.34, .1, 0xe3e7ea], [.37, .5, 0x9a6a4a], [.43, .05, 0x9a6a4a], [.2, .14, 0xb8bec3]].forEach(function (q) { rod(g, q[0], q[1], p.M(q[2], { metalness: .1 }), 0, y + q[1] / 2, 0, 'y', 32); y += q[1] }) })
    p = part('c_bands', 'Piston bearing bands (2)', 'pic', pic('the piston'), 'Two black bands that keep the piston from touching the cylinder wall.', 'Replace them with the seal whenever the cylinder is rebuilt.', null, 'ramrod')
    ;[1.75, 2.75].forEach(function (d) { p.piece([RX, d, 0], function (g) { mesh(g, new THREE.CylinderGeometry(.44, .44, .16, 32, 1, true), p.M(0x15171a, { side: THREE.DoubleSide }), 0, 12.95, 0) }) })
    p = part('c_seal', 'Piston seal', 'pic', pic('the piston'), 'The tan ring in the middle of the piston. It stops oil slipping from one side to the other.', 'A worn seal makes the press weak or lets the platen sink, with no oil showing outside.', null, 'ramrod')
    p.piece([RX, 2.25, 0], function (g) { mesh(g, new THREE.CylinderGeometry(.44, .44, .12, 32, 1, true), p.M(0xd9c39a, { side: THREE.DoubleSide }), 0, 12.95, 0) })
    p = part('c_fit', 'Hose fittings (2)', 'pic', CP, 'A 90° fitting at the top port and a straight fitting at the bottom port join the hoses to the cylinder.', 'Look for oil at the threads. Tighten with the pressure off, and replace a fitting with damaged threads.', '90° adaptor T60XD-8111 · adaptor T60XD-8070', 'cylinder')
    p.piece([.8, 0, 0], function (g) { box(g, .3, .3, .3, p.M(0xb8bec3, { metalness: .5 }), 1.05, 13.5, 0); rod(g, .13, .26, p.M(STEEL), 1.05, 13.25, 0, 'y'); rod(g, .16, .1, p.M(0xb8bec3, { metalness: .5 }), 1.05, 13.32, 0, 'y', 6) })
    p.piece([.8, 0, 0], function (g) { rod(g, .13, .34, p.M(STEEL), 1.05, 8.3, 0, 'x'); rod(g, .17, .1, p.M(0xb8bec3, { metalness: .5 }), 1.05, 8.3, 0, 'x', 6) })
    p = part('c_hoses', 'Main hoses (2)', 'pic', CP + ' Only the cylinder end of each hose is drawn here.', 'The two big hoses from the power unit, marked EXTEND and RETRACT. One pushes the platen down and the other lifts it.', 'Look for rubbing, bulges, cracks and leaks. Keep the labels readable so the hoses are never swapped.', undefined, 'hoses')
    ;[[13.5, 1], [8.3, 0]].forEach(function (h) {
      p.piece([1.7, h[1] ? -.5 : 0, 0], function (g) {
        var y = h[0], b = p.M(0x111214, { roughness: .8, metalness: .1 }), st = p.M(0xb8bec3, { metalness: .5 })
        if (h[1]) { rod(g, .17, .16, st, 1.05, 12.98, 0, 'y', 6); rod(g, .15, .3, st, 1.05, 12.78, 0, 'y'); tube(g, [[1.05, 12.65, 0], [1.05, 12.2, 0], [1.25, 11.6, 0], [1.9, 11.2, 0], [2.5, 11.1, 0]], .11, b) }
        else { rod(g, .17, .16, st, 1.35, y, 0, 'x', 6); rod(g, .15, .3, st, 1.55, y, 0, 'x'); tube(g, [[1.7, y, 0], [2.0, y, 0], [2.4, y + .3, 0], [2.6, y + .9, 0], [2.6, y + 1.4, 0]], .11, b) }
      })
    })

    /* ===== rear chute (manual pp.31, 42 and 45) ===== */
    open('chute')
    p = part('r_box', 'Rear chute box', 'pic', pic('', 31), 'The yellow box on the back of the baler where the conveyor drops the bottles. It is welded to the frame.', '', 'Part of the chamber, T60RC-1050-339', 'catchment')
    p.copy([0, 0, 0], 'catchment', function (col, m, z, o) { return o.userData.tag !== 'cover' })
    p = part('r_cover', 'Access cover', 'pic', pic('the chute door open and close sensors'), 'A bolted plate on the back of the chute box. It comes off to reach the chute cylinder inside.', 'Check all its screws are in. Take it off only with the power locked out.', null)
    p.copy([.4, -.5, -1.4], 'catchment', function (col, m, z, o) { return o.userData.tag === 'cover' })
    p = part('r_door', 'Chute door', 'pic', pic('the chamber with the chute door open', 31), 'The door between the chute box and the chamber. It is hinged at the bottom and drops open towards the back, so the bottles slide over it into the chamber. It must be fully shut before the press runs.', 'Check the hinge, and that it closes fully and squarely. Look for bottles jammed under it.', null, 'chute')
    p.copy([0, 0, 2.2], 'chute', function (col) { return col !== RED })
    p = part('r_magnet', 'Door magnet', 'man', 'Listed in the manual, page 45. No photo shows it, so its place on the door is approximate.', 'A small magnet on the chute door. The two sensors feel it to know if the door is open or closed.', 'Check it is tight and clean. A missing magnet stops the baler from cycling.', 'Magnet SC45-8610 (the manual lists 2)', 'chute')
    p.copy([.9, .8, 1.6], 'chute', function (col) { return col === RED })
    p = part('r_cyl', 'Chute cylinder', 'pic', pic('inside the chute box', '31 and 42'), 'The small cylinder that opens and closes the chute door. It pulls to open and pushes to close.', 'Look for oil at the rod and ports, and check the door moves smoothly all the way.', 'Rear chute cylinder T60RC-8200', 'chutecyl')
    p.copy([0, 2.9, 0], [r.chBody, r.chRod])
    p.copy([0, 2.9, 0], 'chutecyl', function (col) { return col === YEL_DK })
    p = part('r_pins', 'Cylinder pins and cotter keys (2)', 'man', man(42, 9, '11 and 12'), 'One pin at each end holds the cylinder to the box and to the door.', 'Look for worn pins and missing cotter keys.', 'Pin G-3070 (qty 2) · cotter key 9164 (qty 2)', 'chutecyl')
    ;[[2.2, 5.6, -3.48, -.5], [2.2, 6.0, -1.75, .4]].forEach(function (q) { p.piece([0, 3.8, q[3]], function (g) { rod(g, .045, .46, p.M(STEEL), q[0], q[1], q[2], 'y'); rod(g, .09, .04, p.M(STEEL), q[0], q[1] + .24, q[2], 'y'); rod(g, .012, .26, p.M(BRASS), q[0], q[1] - .18, q[2], 'x') }) })
    p = part('r_hoses', 'Chute hoses and elbows (2)', 'pic', pic('', 42) + ' You confirmed that the two small hoses in the bracket under the left side of the conveyor are the chute hoses.', 'Two small hoses that run underneath the chute box, from the power unit to the chute cylinder, with an elbow fitting at each port.', 'Look for rubbing or snagging under the box, and for oil at the elbows.', 'Hydraulic hose T60XD-8106 (qty 2) · elbow T60XD-8127 (qty 2)', 'chutecyl')
    p.piece([1.3, 1.5, -1.3], function (g) {
      var b = p.M(0x111214, { roughness: .8, metalness: .1 })
      ;[[5.75, -3.3, .06], [5.95, -2.75, -.06]].forEach(function (q) { tube(g, [[2.3, q[0], q[1]], [2.36, q[0] - .4, q[1]], [2.3 + q[2] * .6, 4.66, -3.2], [2.34 + q[2] * .6, 4.1, -3.12], [2.8, 3.6 + q[2], -3.0]], .05, b); box(g, .12, .12, .12, p.M(BRASS), 2.3, q[0], q[1]); rod(g, .05, .14, p.M(BRASS), 2.2, q[0], q[1], 'x') })
    })
    p = part('r_hclamp', 'Main hose bracket', 'pic', pic('the hose brackets'), 'A plate on the left back edge of the chute box, with a black strap that holds both main cylinder hoses where they cross.', 'Check both bolts are tight and the strap is not worn. Look at the hoses under it for rubbing.', null, 'hoseclamps')
    p.copy([-1.6, 0, 0], 'hoseclamps', function (col, m, s, o) { return o.userData.tag === 'hb2' })
    p = part('r_grommet', 'Hose grommet', 'man', man(42, 9, 15) + ' You told us the hoses run under the chute box, so it is drawn in the bottom. Its exact place is approximate.', 'A rubber ring where the hoses leave the bottom of the box. It stops the steel edge cutting them.', 'Replace it if it is split or missing.', 'Grommet C200-8051', 'chutecyl')
    p.piece([.9, -1.5, -.4], function (g) { ring(g, .11, .05, p.M(0x15171a), 2.27, 4.66, -3.2, 'y') })
    var CS = pic('the chute door open and close sensors', '31 and 59')
    ;[['r_ls4', 'Chute closed sensor (LS4)', 1, 'The upper sensor, on the plate turned like a diamond. It tells the controller the chute door is shut. The press will not start without it.', [2.3, .75, -.3]], ['r_ls5', 'Chute open sensor (LS5)', -1, 'The lower sensor. It tells the controller the chute door is open, so the conveyor can feed.', [1.6, -.9, .5]]].forEach(function (q) {
      p = part(q[0], q[1], 'pic', CS, q[3] + ' It screws into a black plate and feels the door magnet through it.', 'Check the two clip bolts and the big nut are tight, the orange plug is pushed fully home, and the cable is not rubbing on the guard.', 'Magnetic switch SC45-9103', 'chutesw')
      p.copy(q[4], 'chutesw', function (col, m, z, o) { return o.userData.tag === (q[2] > 0 ? 'ls4' : 'ls5') })
    })

    /* ===== conveyor and hopper ===== */
    open('conv')
    p = part('v_frame', 'Conveyor frame', 'pic', pic(''), 'The sloping frame that carries the belt from the hopper up to the rear chute. The rounded end closes in the tail roller.', 'Look for cracked welds, loose bolts, and plastic packed under the belt.', null, 'conveyor')
    p.copy([0, 0, 0], 'conveyor', function (col, m, s, o) { return !o.userData.tag && [YEL, YEL_DK, 0x3a3f45, 0xffffff].indexOf(col) >= 0 })
    function vt(t) { return function (col, m, s, o) { return o.userData.tag === t } }
    var LG = 'In your photos of the conveyor legs. The sizes are judged from the photos.'
    p = part('v_legs', 'Legs (2)', 'pic', LG, 'The only two legs, one on each side near the hopper. The top half is welded to the frame. The bottom half slides and is bolted through rows of holes, which sets the height of the conveyor.', 'Check both legs are set to the same hole and all the bolts are tight. Look for bends, and cracks where the leg is welded to the frame. The foot has an open slot for a floor bolt, but no bolt shows in your photos.', null, 'conveyor')
    p.copy([1.1, -1.5, .6], 'conveyor', vt('legR')); p.copy([-1.1, -1.5, .6], 'conveyor', vt('legL'))
    p = part('v_brace', 'Cross beam and leg braces', 'pic', LG, 'The beam joins the two sides under the tail end. A brace runs from each end of it down to the leg and stops the leg folding.', 'Look for loose or missing bolts and bent braces.', null, 'conveyor')
    p.copy([0, -2.3, -1.2], 'conveyor', vt('brace'))
    p = part('v_belt', 'Belt with cleats', 'pic', pic(''), 'The rubber belt, one loop that goes round the head and tail rollers. The bars across it, called cleats, carry the bottles up the slope.', 'Look for tears, missing or bent cleats, and a belt running to one side.', null, 'conveyor')
    p.copy([0, 2.0, 1.2], 'conveyor', function (col, m, s) { return col === 0x1b1d20 || col === 0x2e3236 })
    p = part('v_head', 'Head roller', 'mod', 'It was in the earlier model. It is inside the frame, so no photo shows it.', 'The top roller. The hydraulic motor turns it through the chain, and it pulls the belt.', 'Listen for a rumbling bearing. Look for a worn roller face if the belt slips.', null, 'conveyor')
    p.copy([0, 1.3, 2.2], 'conveyor', function (col, m) { return col === 0xd3d7db && m.z > -7 })
    p = part('v_tail', 'Tail roller', 'mod', 'It was in the earlier model. It is inside the frame, so no photo shows it.', 'The bottom roller, under the hopper. The belt turns round it.', 'Clear wire and plastic from round the shaft. Check it turns freely.', null, 'conveyor')
    p.copy([0, -1.7, -.6], 'conveyor', function (col, m) { return col === 0xd3d7db && m.z < -7 })
    var MOTC = 0xd4a20a, CV = pic('the conveyor motor and chain guard')
    p = part('v_motor', 'Hydraulic drive motor', 'pic', CV, 'The motor that drives the belt. It runs on oil from the power unit, not on electricity. One hose fitting has a spare outlet with a black cap on it.', 'Look for oil at the shaft, the hose fittings and the black cap, and check the mounting bolts are tight.', undefined, 'convmotor')
    p.copy([3.4, .6, 0], 'convmotor', vt('motor'))
    p = part('v_plate', 'Motor shelf and mounting plates', 'pic', CV, 'The shelf that carries the motor on the side of the frame. The bolt holes are slots, so the motor can slide to tighten the chain. The long bolt on the low side sets it.', 'Check the four shelf bolts and the long bolt are tight. Look for cracks where the shelf joins the frame.', null, 'convmotor')
    p.copy([1.5, -.5, 0], 'convmotor', vt('mount'))
    p = part('v_chain', 'Drive chain and sprockets', 'con', 'You told us about the chain. It runs under the guard, so the sprocket sizes and number of teeth are approximate.', undefined, undefined, null, 'convchain')
    p.copy([2.3, .9, .5], 'convchain', function (col, m, s, o) { return o.userData.tag !== 'guard' })
    p = part('v_guard', 'Chain guard', 'pic', CV, 'The yellow box over the drive chain, with a smaller housing round the motor sprocket. It keeps hands, clothing and bottles out of the chain.', 'Never run the conveyor with it off. Check every bolt is in and the box is not bent onto the chain.', null, 'convchain')
    p.copy([3.4, 1.5, 1.2], 'convchain', vt('guard'))
    p = part('v_bhead', 'Head roller bearings (2)', 'pic', pic('the top end of the conveyor') + ' The photos show the one by the motor. You told us about the others.', 'One at each end of the head roller. The bolt beside each one moves it to set the belt tension.', undefined, null, 'convbrg')
    p.copy([1.0, 1.3, 2.2], 'convbrg', function (col, m, s, o) { return o.userData.tag === 'headR' })
    p.copy([-1.0, 1.3, 2.2], 'convbrg', function (col, m, s, o) { return o.userData.tag === 'headL' })
    p = part('v_btail', 'Tail roller bearings (2)', 'pic', pic('the legs and tail end'), 'One at each end of the tail roller, down by the hopper. Each has a yellow cover over the shaft and a bolt that sets the belt tension.', undefined, null, 'convbrg')
    p.copy([1.0, -1.7, -.6], 'convbrg', function (col, m, s, o) { return o.userData.tag === 'tailR' })
    p.copy([-1.0, -1.7, -.6], 'convbrg', function (col, m, s, o) { return o.userData.tag === 'tailL' })
    p = part('v_hoses', 'Motor hoses (2)', 'pic', CV, 'Two hoses to the conveyor valve on the power unit. Oil goes out in one and comes back in the other.', 'Look for rubbing, bulges and leaks at both ends.', null, 'convmotor')
    p.copy([4.1, -.8, 0], 'convmotor', function (col) { return col === 0x111214 })
    p = part('v_hclamp', 'Hose brackets (2)', 'pic', pic('the hose brackets'), 'Two plates on the bottom edges of the conveyor. The left one has a strap over each of the two chute hoses. The right one has a hanging strap that the motor hoses pass through.', 'Check the bolts are tight and the straps are not worn through. Look at the hoses where they touch.', null, 'hoseclamps')
    p.copy([-1.4, -1.0, 0], 'hoseclamps', function (col, m, s, o) { return o.userData.tag === 'hb3' }); p.copy([1.0, -1.3, 0], 'hoseclamps', function (col, m, s, o) { return o.userData.tag === 'hb4' })
    p = part('v_hopper', 'Feed hopper', 'pic', pic('', 37), 'The wide hopper at the low end. Bottles are tipped in here and the belt takes them up.', 'Look for bends and sharp edges. Clear jammed bottles and wire.', null, 'hopper')
    p.copy([0, 2.4, -2.6], 'hopper')
    var ES = pic('the side of the conveyor with the emergency button') + ' You told us both sides have one, so the other side is drawn the same.'
    p = part('v_cable', 'Pull-cord cables and eyebolts (2)', 'pic', ES, 'A red cable along each side of the conveyor. Pulling it anywhere trips the emergency stop on that side.', 'Pull each one at several places and confirm the machine stops each time. It must be tight, but not over-tight. Keep cardboard and bottles off it.', null, 'convestop')
    p.copy([1.7, 1.3, 0], 'convestop', vt('cordR')); p.copy([-1.7, 1.3, 0], 'convestop', vt('cordL'))
    p = part('v_estop', 'Emergency stop switches (2)', 'pic', ES, 'A yellow switch on each side, near the hopper. Pressing the red button or pulling the cable trips it. It has to be reset with the blue knob before the machine will start again.', 'Test both every shift. Check the cover is sealed, the reset works, and nothing is packed round the button.', null, 'convestop')
    p.copy([2.6, 1.7, -.4], 'convestop', vt('swR')); p.copy([-2.6, 1.7, -.4], 'convestop', vt('swL'))
    p = part('v_lead', 'Emergency stop wiring', 'pic', ES + ' The last part, behind the stack light, is assumed.', 'An orange cable from each switch. The one on the left crosses under the conveyor, then both run along the right side of the baler to the splice box.', 'Look for rubbed or hanging cable and missing clips.', null, 'convestop')
    p.copy([1.2, -.5, 0], 'convestop', vt('leadR')); p.copy([-1.2, -.5, 0], 'convestop', vt('leadL'))

    /* ===== bale ejector (manual pp.51 and 52) ===== */
    open('eject')
    var E51 = pic('the bale ejector', 51), E52 = pic('the bale ejector', 52)
    p = part('e_plate', 'Ejector plate', 'pic', E51, 'The narrow steel plate in the middle of the chamber floor. Its long edges are bent down. Its back edge lifts and tips the finished bale out through the bale door.', 'Look for a bent or cracked plate, worn holes, and material jammed under it. Check the lines where the parts underneath are welded on. The plate in your photo has been welded there.', 'Ejector base T60XD-6002-AR (serial T60XDRC-0346 and later) or T60XD-6002 · rear base pin T60XD-6017', 'ej_plate')
    p.copy([0, 0, 2.8], r.ejPivot)
    p = part('e_arms', 'Link arms (2)', 'pic', E51, 'Two arms that reach through the back wall and join the plate to the cylinder.', 'Look for bends, worn holes and missing spring pins.', 'Link arm T60XD-6020 (qty 2) · bolt 9208 · nut 9170 · spring pin G-2020 (qty 2)', 'ej_plate')
    r.ejArms.forEach(function (a, n) { p.copy([(n ? 1 : -1) * 1.0, .4, .7], a) })
    p = part('e_cross', 'Cross pin', 'pic', E51, 'Goes through the round barrel on the end of the rod and ties the tops of the two arms to it.', 'Look for wear and check it cannot slide out.', 'Cylinder pin T60XD-8002', 'ej_plate')
    p.copy([0, 1.9, -.6], r.ejCrossPin)
    p = part('e_cyl', 'Ejector cylinder', 'pic', E52, 'The upright cylinder on the back wall. When its rod goes up, the plate tips.', 'Look for oil at the rod and ports and scoring on the rod.', 'Cylinder P6FL-8104 (P6FL-8100 on the newer page you sent, which notes a change from serial 0403) · adaptor T60XD-8090 (qty 2)', 'ej_cyl')
    var RODS = [r.ejRod, r.ejClevis], PINC = 0x8f979e
    p.copy([0, 0, -1.6], 'ej_cyl', function (col, m, s, o) { return RODS.indexOf(o) < 0 && col !== PINC && col !== 0x3a3f45 && col !== YEL_DK })
    p = part('e_rod', 'Cylinder rod and end', 'pic', E52, 'The chrome rod and the round barrel on its end. It is part of the cylinder, drawn apart so it can be seen.', 'Look for scoring, bends and a worn barrel.', 'Part of the cylinder', 'ej_cyl')
    p.copy([0, .9, -1.6], RODS)
    p = part('e_pin', 'Bottom pin and mount', 'pic', E52, 'The pin that holds the foot of the cylinder to its mount on the base.', 'Look for a worn pin and cracked welds on the mount.', 'Cylinder pin T60XD-8002', 'ej_cyl')
    p.copy([0, -.7, -1.6], 'ej_cyl', function (col) { return col === PINC || col === YEL_DK })
    p = part('e_clamp', 'Cylinder clamp', 'man', man(52, 13, 'T60XD-8001'), 'A band that holds the cylinder steady against the back wall.', 'Check it is tight.', 'Cylinder clamp T60XD-8001', 'ej_cyl')
    p.copy([1.1, 0, -1.6], 'ej_cyl', function (col, m, s, o) { return col === 0x3a3f45 && RODS.indexOf(o) < 0 })
    p = part('e_guard', 'Ejector guard', 'pic', E52, 'The tall cover over the cylinder. It keeps bottles and strapping off it.', 'Check it is bolted on and not crushed onto the cylinder.', 'Hydraulic eject guard T60XD-1240 · screw M-7083', 'ej_guard')
    p.copy([0, .3, -3.1], 'ej_guard', function (col, m, s, o) { return o.userData.tag !== 'pad' })
    p = part('e_pads', 'Wear pads (2)', 'pic', 'In your photo of the back of the baler, behind the rod, and on manual page 52.', 'Two narrow pads on the slat behind the rod. The end of the rod slides against them.', 'Replace them before they wear through to the wall.', 'Wear pad T60XD-1242 (qty 2) · T60XD-60-122491 on the newer page you sent, which notes a change from serial 0403', 'ej_guard')
    ;[-1, 1].forEach(function (s) { p.copy([1.3 + s * .12, .3, -.4], 'ej_guard', function (col, m, z, o) { return o.userData.tag === 'pad' && m.x * s > 0 }) })
    var EB = 'In your photo of the back of the baler'
    var EC = 'In your close-up photo of the ejector limit sensor'
    p = part('e_switch', 'Ejector limit sensor', 'pic', EC + '. The wiring diagram (page 58) has a switch LS8, "Hyd Eject Home". This is most likely it.', 'Points at the link arm and tells the controller the ejector is back down, without touching it. The press will not run until it is. Its yellow light is on in your photo, with the ejector down.', 'Check both big nuts are tight, the sensing end is clean and the orange plug is pushed fully home. If the light stays off with the ejector down, check the gap to the arm.', 'Read the number off the sensor. The manual lists only the lever type, M72-9664. The newer page you sent says the switch was changed from serial 0403, but does not give the new number.', 'ej_switch')
    p.copy([2.0, .1, -1.8], 'ej_switch', function (col, m, s, o) { return o.userData.tag === 'ejs' })
    p = part('e_swbr', 'Sensor bracket', 'pic', EC + '.', 'A bent metal bracket that holds the sensor on the slat. The long slot lets it slide up and down to line the sensor up.', 'Check the two bolts are tight and the bracket is not bent. If you move it, test that the light comes on with the ejector down.', null, 'ej_switch')
    p.copy([2.0, .1, -1.2], 'ej_switch', function (col, m, s, o) { return o.userData.tag === 'ejb' })
    p = part('e_swcov', 'Sensor hood and cable channel', 'pic', EC + '. The channel above it is from your photo of the back of the baler.', 'The sloping black hood shields the sensor from falling bottles, and the black channel protects its cable on the way up the wall and out under the chute box.', 'Check both are bolted on and not bent onto the sensor or the cable. Clear out anything packed round them.', null, 'ej_switch')
    p.copy([3.3, -1.7, -1.8], 'ej_switch', function (col, m, s, o) { return o.userData.tag === 'ejc' })
    p = part('e_lever', 'Ejector switch, other type', 'pic', 'In your photo of the bale ejector (the grey switch with a silver arm), and on manual page 52.', 'The lever type. It does the same job from the same place, but the ejector pushes its arm.', 'Check it is tight, the arm is straight and springs back, and the cable is sound.', 'Limit switch M72-9664 · lever arm M72-9667')
    ejectLever(p.piece([2.0, -.8, -1.8]), p.M, .42, 1.72, -1.76)

    /* ===== motor and pumps (manual p.46) ===== */
    open('pump')
    var P46 = pic('the power unit', 46), Y0 = 1.02, Z0 = -5.88
    p = part('m_motor', 'Electric motor', 'pic', P46, 'The 20 hp motor that drives both pumps.', 'Keep the fan cover clear. Listen for bearing noise, feel for heat, and check the mounting bolts.', 'Electric motor T60XD-8136', 'pu_motor')
    p.copy([-1.7, 0, 0], 'pu_motor', tag())
    p.piece([-1.7, 0, 0], function (g) { rod(g, .08, .4, p.M(STEEL), 6.75, Y0, Z0, 'x') })
    p = part('m_plate', 'Motor nameplate', 'pic', pic('the motor'), '', '', null, 'pu_nameplate')
    p.copy([-1.7, .7, 0], 'pu_nameplate')
    p = part('m_rails', 'Motor rails and base plate', 'pic', pic('the power unit') + ' Drawn without a number on manual page 46, which also shows rubber mounts underneath.', 'Two steel channels and a plate that the motor bolts down to.', 'Check the bolts are tight and any rubber mounts are not crushed. A loose motor wears the coupling out.', null)
    p.copy([-1.7, -.6, 0], 'pu_motor', tag('rail'))
    p = part('m_wire', 'Terminal box and motor cable', 'pic', pic('', 28), '', '', null, 'pu_wiring')
    p.copy([-1.7, .9, .9], 'pu_wiring')
    p = part('m_bell', 'Bell housing', 'pic', P46, 'The cone that bolts the pump to the motor and covers the coupling.', 'Keep the cover and bolts on. Look for cracks and rubber dust, which means the coupling is wearing.', 'Adaptor with cover T60XD-8320', 'pu_coupling')
    p.copy([-.85, 0, 0], 'pu_coupling')
    /* the coupling is drawn a little larger than life would fit in the housing, so the teeth can be seen */
    function half(pt, x, d) { return function (g) { rod(g, .2, .2, pt.M(0x6f7a84), x, Y0, Z0, 'x'); [0, 1, 2].forEach(function (n) { var a = n * PI * 2 / 3; var t = box(g, .16, .11, .14, pt.M(0x6f7a84), x + d * .17, Y0 + Math.cos(a) * .14, Z0 + Math.sin(a) * .14); t.rotation.x = a }) } }
    p = part('m_half1', 'Coupling half, motor side', 'man', man(46, 7, 8), 'Sits on the motor shaft with a key.', 'Look for worn teeth and a loose set screw.', 'Coupling half (motor) T60XD-8321', 'pu_coupling')
    p.piece([-.3, 0, 0], half(p, 6.9, 1))
    p = part('m_spider', 'Coupling insert', 'man', man(46, 7, 6), 'A star-shaped rubber piece between the two halves. It takes the shock and is meant to wear out.', 'Replace it at the first sign of cracks or play. This is the cheap part that protects the pump.', 'Insert for coupling T60XD-8322', 'pu_coupling')
    p.piece([0, 0, 0], function (g) { rod(g, .09, .12, p.M(0xc4572e, { roughness: .8 }), 7.0, Y0, Z0, 'x'); for (var n = 0; n < 6; n++) { var a = n * PI / 3 + .5, t = box(g, .12, .16, .06, p.M(0xc4572e, { roughness: .8 }), 7.0, Y0 + Math.cos(a) * .14, Z0 + Math.sin(a) * .14); t.rotation.x = a } })
    p = part('m_half2', 'Coupling half, pump side', 'man', man(46, 7, 7), 'Sits on the pump shaft with a key.', 'Look for worn teeth and a loose set screw.', 'Coupling half (pump) T60XD-8323', 'pu_coupling')
    p.piece([.3, 0, 0], half(p, 7.1, -1))
    p = part('m_pump', 'Main piston pump', 'pic', P46, 'Pushes the oil that drives the main cylinder.', 'Look for oil at the shaft and fittings. Whining or knocking often means air or a blocked strainer.', 'Main piston pump T60XD-8324', 'pu_pump')
    p.copy([.5, 0, 0], 'pu_pump', tag())
    p = part('m_pump2', 'Secondary pump', 'pic', P46, 'A small pump on the back of the main one. It feeds the secondary valves: the chute, and most likely the conveyor and ejector.', 'If the small movements are slow but the press is strong, check this pump.', 'Secondary pump T60XD-8325', 'pu_pump2')
    p.copy([.9, 0, 0], 'pu_pump2')
    p = part('m_hilo', 'Pump control (hi/low valve)', 'pic', 'In your photos, on the side of the main pump. The manual lists a hi/low valve on this pump (item 1, page 46), and I have taken this to be it.', 'A small valve on the main pump. It switches the pump between fast filling and full pressure.', 'If the press never speeds up or never builds pressure, have this valve checked.', 'Hi/low valve T60XD-8329', 'pu_pump')
    p.copy([.5, .8, -.5], 'pu_pump', tag('ctl'))
    p = part('m_suction', 'Suction hose and shut-off valve', 'pic', 'In your photos (back and left side), and on manual pages 28 and 46. The lever is only clear on page 28.', 'The large hose that brings oil from the tank to the pump, with a lever valve to close it for repairs.', 'The valve must be fully open before the motor is started. Running with it closed ruins the pump in seconds.', null, 'pu_filter')
    p.copy([.1, -1.0, -1.7], 'pu_filter')
    p = part('m_strain', 'Suction strainers (2)', 'man', man(46, 7, '5 and 10'), 'Two mesh filters on the ends of the suction lines, inside the tank: a large one for the main pump and a small one for the secondary pump.', 'Clean or replace them when the oil is changed. A blocked strainer makes the pump whine.', 'Strainer T60XD-8332 · strainer T60XD-8333', 'pu_filter')
    ;[[5.0, .17, .62, -.5], [5.9, .1, .42, .4]].forEach(function (q) { p.piece([q[3] - .5, -1.2, -3.0], function (g) { rod(g, q[1], q[2], p.M(0x6f7a84), q[0], Y0 - .3, -3.9, 'x'); for (var n = 0; n < 6; n++) ring(g, q[1], .012, p.M(0x2a2e33), q[0] - q[2] / 2 + (n + .5) * q[2] / 6, Y0 - .3, -3.9, 'x'); rod(g, q[1] * .8, .1, p.M(STEEL), q[0] + q[2] / 2 + .05, Y0 - .3, -3.9, 'x', 6) }) })

    /* ===== oil tank and cooler (manual p.49) ===== */
    open('tank')
    var P49 = pic('the power unit', '28 and 49')
    p = part('t_tank', 'Oil tank', 'pic', P49, 'The grey tank everything else sits on. It holds about 100 gallons of hydraulic oil.', 'Look for leaks at the seams. Keep the top clean so leaks show and dirt stays out.', 'Tank assembly H60XD-8141 · elbox mount E60XD-8070 · support arm T-8070', 'pu_tank')
    p.copy([0, 0, 0], 'pu_tank', tag())
    p = part('t_skid', 'Skid with end braces', 'pic', pic('the power unit') + ' The manual gives it no number.', 'The steel floor the motor, pumps and tank stand on, with a sloping brace at each end, forklift slots and lifting lugs.', '', null, 'pu_skid')
    p.copy([0, -.5, -1.1], 'pu_skid')
    p = part('t_cover', 'Access covers (2)', 'pic', P49, 'The round covers that come off to clean the inside of the tank, one at each end.', 'Look for oil round the edge. Fit a new gasket if it has been off.', 'Access cover assembly T60XD-8142A (qty 2)', 'pu_tank')
    p.copy([-1.0, 0, 0], 'pu_tank', function (col, m, z, o) { return o.userData.tag === 'cover' && m.x < 6.4 })
    p.copy([1.0, 0, 0], 'pu_tank', function (col, m, z, o) { return o.userData.tag === 'cover' && m.x > 6.4 })
    p = part('t_sight', 'Sight gauge', 'pic', P49, 'Shows how much oil is in the tank.', 'Read it with the platen at the top. Milky oil means water, and dark oil means it is burnt.', 'Sight gauge T60XD-8148', 'pu_sight')
    p.copy([-.2, .25, -.7], 'pu_sight')
    p = part('t_plugs', 'Drain plugs', 'pic', pic('left side', 49), 'Threaded plugs low on the tank, for draining the oil.', 'Look for drips. Drain into a clean drum.', '3/4 in plug T60XD-8198 (qty 2) · 2 in plug T60XD-8199 (qty 2)', 'pu_tank')
    p.copy([-.6, -.15, 0], 'pu_tank', tag('plug'))
    p = part('t_breather', 'Filler and breather cap', 'pic', P49, 'Lets air in and out as the oil level moves. Oil is filled here too.', 'It must be fitted when the baler runs. Clean it, and replace it yearly.', 'Filter breather assembly T60XD-8147', 'pu_breather')
    p.copy([-.4, 1.35, -.3], 'pu_breather')
    p = part('t_element', 'Breather element', 'man', man(49, 10, 6), 'The filter ring under the cap that keeps dust out of the oil.', 'Replace it if it is dirty, oily or over a year old.', 'Element for breather T60XD-8132', 'pu_breather')
    p.piece([-.4, .75, -.3], function (g) { rod(g, .16, .2, p.M(0x15171a), 4.65, 1.95, -4.25, 'y'); for (var n = 0; n < 16; n++) { var a = n * PI / 8; box(g, .02, .18, .02, p.M(0x4a5158), 4.65 + Math.cos(a) * .165, 1.95, -4.25 + Math.sin(a) * .165) } })
    p = part('t_return', 'Return filter', 'pic', P49, 'Cleans the oil as it comes back from the valves.', 'Look for oil round the cover. Watch its gauge and change the cartridge when it reads high.', 'Return filter assembly T60XD-8340', 'pu_return')
    p.copy([1.5, .9, -.2], 'pu_return')
    p = part('t_cart', 'Return filter cartridge', 'man', man(49, 10, 11), 'The replaceable filter inside the return filter.', 'Change it on schedule and after any pump or cylinder failure. Cut the old one open and look for metal.', 'Replacement cartridge T60XD-8341', 'pu_return')
    p.piece([1.5, 1.95, -.2], function (g) { rod(g, .17, .56, p.M(0xd8cfae, { roughness: .9 }), 8.1, 2.16, -2.9, 'y'); for (var n = 0; n < 18; n++) { var a = n * PI / 9; box(g, .015, .5, .03, p.M(0xa89c78, { roughness: .9 }), 8.1 + Math.cos(a) * .172, 2.16, -2.9 + Math.sin(a) * .172).rotation.y = -a } [1.88, 2.44].forEach(function (y) { rod(g, .18, .04, p.M(BLK), 8.1, y, -2.9, 'y') }) })
    p = part('t_cooler', 'Oil cooler', 'pic', pic('the power unit') + ' It is not in the manual, so it was probably an option or added later.', 'A radiator that cools the oil.', 'Blow the fins clean often, because plastic dust blocks them. Look for oil at the hose connections.', null, 'pu_cooler')
    p.copy([.3, 1.2, -.3], 'pu_cooler', tag())
    p = part('t_fan', 'Cooler fan and motor', 'pic', pic('the power unit'), 'Blows air through the cooler.', 'Check it runs when the oil is hot, the guard is on and the blades are not cracked.', null, 'pu_cooler')
    p.copy([-.9, 1.5, 1.0], 'pu_cooler', tag('fan'))

    /* ===== control valves (manual pp.48 and 53) ===== */
    open('valves')
    var P48 = pic('the power unit', '28 and 48'), P53 = man(53, 14, 'drawing')
    p = part('a_man', 'Main manifold', 'pic', P48, 'The steel block all the main cylinder oil passes through. The EXTEND hose is on port A and the RETRACT hose is on port B.', 'Look for oil round every plug and fitting. Wipe it clean so a new leak shows.', 'Manifold T60XD-8331', 'pu_dir_a')
    p.copy([0, 0, 1.2], 'pu_relief_main', tag())
    p = part('a_dir', 'Main directional valve', 'pic', P48, 'Sends oil to push the platen down or lift it. An electric coil at each end moves it.', 'Check the coil plugs are dry and tight, and listen for a click when the platen changes direction.', 'Directional valve T60XD-8326 · choke assembly T60XD-8339', 'pu_dir_a')
    p.copy([0, .7, 1.2], 'pu_dir_a')
    p = part('a_relief', 'Main relief valve', 'pic', P48, 'Limits the main cylinder pressure. The manual sets it at 3,000 psi.', 'Adjust it only with a gauge fitted and the right training. Never screw it in to get more force.', 'Main relief cartridge T60XD-8327', 'pu_relief_main')
    p.copy([.7, -.05, .75], 'pu_relief_main', tag('relief'))
    p = part('a_regen', 'Regen valve', 'man', 'On manual pages 28 and 48. It is hidden in your photos, so its place is approximate.', 'Sends oil from under the piston back to the top, so the platen comes down faster.', 'If the platen comes down slowly but presses hard, suspect this valve.', 'Regen valve T60XD-8334', 'pu_regen')
    p.copy([0, 0, 2.0], 'pu_regen')
    p = part('a_check', 'Check valves (2)', 'man', man(48, 9, '1 and 3'), 'Two one-way valves screwed into the main manifold. They stop oil running backwards.', 'If the platen sinks with the motor off, these and the cylinder seals are the first suspects.', 'Check valve T60XD-8338 · check valve T60XD-8335', 'pu_dir_a')
    p.piece([.65, -.05, 1.2], function (g) { [-2.95, -2.65].forEach(function (z) { rod(g, .07, .18, p.M(STEEL), 6.75, 2.2, z, 'x'); rod(g, .1, .06, p.M(0xb8bec3), 6.86, 2.2, z, 'x', 6) }) })
    p = part('a_gauge', 'Pressure gauges (2)', 'pic', P48, 'One on each valve block. They should read 3,000 psi on the main side and 800 psi on the chute side when each is at full pressure.', 'Replace a gauge that is cracked, stuck or does not fall to zero. The relief valves are set by these.', 'Pressure gauge T60XD-8337 (qty 2)', 'pu_gauges')
    p.copy([.5, .25, 1.0], 'pu_gauges', tag('g1')); p.copy([.6, .5, .1], 'pu_gauges', tag('g2'))
    p = part('a_man2', 'Secondary manifold', 'pic', P48, 'The smaller valve block. It feeds the chute cylinder.', 'Look for oil round every plug and fitting.', 'Manifold T60XD-8330 · closing plates T60XD-8129 and S60RC-8129', 'pu_dir_b')
    p.copy([0, 0, -1.0], 'pu_relief_chute', tag())
    p = part('a_chute', 'Chute valve (red plate)', 'pic', P48 + ' You confirmed that the red plate valve is the chute valve.', 'Opens and closes the rear chute door.', 'Check the coil plugs, and listen for a click when the chute moves.', 'Directional valve H60-8605', 'pu_dir_b')
    p.copy([0, .45, -1.0], 'pu_dir_b')
    p = part('a_rel2', 'Chute relief valve', 'pic', P48, 'Limits the chute pressure. The manual sets it at 800 psi.', 'Adjust it only with a gauge fitted and the right training.', 'Secondary relief valve T60XD-8328', 'pu_relief_chute')
    p.copy([.35, -.1, -1.3], 'pu_relief_chute', tag('relief'))
    p = part('a_conv', 'Conveyor valve', 'pic', pic('the power unit') + ' It is not in the manual drawing. You confirmed that it is the top valve of the stack.', 'Starts and stops the conveyor motor.', 'If the belt will not run, check this coil before the motor.', null, 'pu_dir_conv')
    p.copy([0, .95, -1.0], 'pu_dir_conv')
    p = part('a_mid', 'Middle valve (use not confirmed)', 'pic', pic('the power unit, back and right side') + ' What it runs is not clear.', '', '', null, 'valve_mid')
    p.copy([.2, 0, .35], 'valve_mid')
    p = part('a_eman', 'Ejector manifold', 'pic', pic('the power unit, back') + ' You confirmed that the upright valve on the side of the tank is the ejector valve. It is on manual page 53.', 'The small block under the ejector valve.', 'Look for oil round the fittings.', null, 'ej_valve')
    p.copy([0, .7, -1.7], 'ej_valve', tag())
    p = part('a_eject', 'Ejector valve', 'pic', pic('the power unit, back') + ' You confirmed that the upright valve on the side of the tank is the ejector valve. It is on manual page 53.', 'Raises and lowers the ejector plate.', 'Check the coil plugs, and listen for a click when the ejector runs.', 'Directional valve H60-8605', 'ej_valve')
    p.copy([0, .7, -2.3], 'ej_valve', tag('valve'))
    p = part('a_erel', 'Ejector relief valve', 'man', man(53, 14, 5), 'Limits the ejector pressure. The manual pages do not give a setting.', 'Leave it alone unless a trained person has a gauge fitted.', 'Eject relief valve T60XD-8328', 'ej_relief')
    p.copy([.5, .3, -1.7], 'ej_relief')
    p = part('a_egauge', 'Ejector gauge', 'pic', pic('the power unit, back') + ' You confirmed that the upright valve on the side of the tank is the ejector valve. It is on manual page 53.', 'Shows the pressure in the ejector lines.', 'It should fall to zero when the ejector is not moving.', 'Pressure gauge T60XD-8337', 'ej_gauge')
    p.copy([0, 1.2, -1.7], 'ej_gauge')

    /* ===== electrical box (manual p.43) ===== */
    var P43 = 'In your photos of the box with the buttons on the side, and on manual pages 32 and 43.', PF = 'In your photo of the box with the buttons on the front.', M43 = 'In the manual, Illustration 4, page 43 (serial T60XDRC-0342 and later). It is inside the closed box, so its exact place is approximate.'
    ;['side', 'front'].forEach(function (v) {
    var F = v === 'front', X = F ? 'y_' : 'x_', PV = F ? PF : P43
    r.setBox(v); open(F ? 'elec2' : 'elec')
    p = part(X + 'box', 'Box and back panel', 'pic', PV, 'The grey steel cabinet and the white plate inside it that everything screws to.', 'Lock out the power before opening it. Look for water, dust and burnt wires, and keep the seal clean.', undefined, 'pu_elec')
    p.copy([.7, 0, 0], 'pu_elec', tag('shell', 'plate'))
    p = part(X + 'door', 'Box door', 'pic', PV, 'The hinged front of the cabinet.', 'It must close tight and lock. A bent door lets dust in.', null, 'pu_elec')
    p.copy([-.5, -2.8, 0], r.encDoor)
    var VID = 'In your video of the electrical box', BOTH = VID + ', and on manual page 43 (Illustration 4).', ONLY = VID + '. The manual does not list it.'
    /* right, up, forward, facing the door */
    ;[['pu_e_rail', 'DIN rails (3)', [0, 0, 0], BOTH], ['pu_e_wires', 'Wiring', [0, 0, 0], ONLY],
      ['pu_e_disc', 'Main disconnect', [-.35, .75, .8], BOTH], ['pu_e_fuse', 'Circuit breaker and fuse blocks', [-.05, .8, .8], BOTH], ['pu_e_trans', 'Power supply, 24 volts', [.35, .75, .8], VID + '. The manual shows a transformer here.'], ['pu_e_phase', 'Voltage monitor', [.75, .45, .5], ONLY],
      ['pu_e_starter', 'Motor starter', [-.35, 0, .8], BOTH], ['pu_e_overload', 'Motor overload', [-.35, -.25, .8], BOTH], ['pu_e_relay', 'Small contactor', [-.05, .1, .8], ONLY], ['pu_e_safety', 'Safety relays (2)', [.12, .1, .8], ONLY], ['pu_e_plc', 'PLC', [.45, .1, .8], BOTH],
      ['pu_e_term', 'Terminal blocks', [0, -.4, .8], BOTH], ['pu_e_outrel', 'Slim relays (12)', [.4, -.4, .8], ONLY], ['pu_e_lug', 'Ground lug', [-.3, -.35, .3], BOTH],].concat(F ? [
      ['pu_e_led', 'Power-on lamp', [-1.15, -2.1, 1], PF], ['pu_e_key', 'Key switch', [-1.15, -2.25, 1], PF], ['pu_e_stop', 'Emergency stop', [-1.15, -2.45, 1], PF],
      ['pu_e_hour', 'Hour meter', [1.05, -2.0, 1], PF], ['pu_e_sel', 'Conveyor off/on selector', [1.05, -2.15, 1], PF], ['pu_e_tog', 'Unmarked toggle switch', [1.05, -2.3, 1], PF], ['pu_e_reset', 'Reset button', [1.05, -2.45, 1], PF], ['pu_e_contact', 'Contact blocks (5)', [0, -3.25, .3], '', 'The manual lists contact blocks. On this version they have to sit behind the buttons on the door, but no photo shows them.']
    ] : [
      ['pu_e_led', 'Power-on lamp', [-1.0, .35, 0], P43], ['pu_e_key', 'Key switch', [-1.0, .15, 0], P43], ['pu_e_sel', 'Off/on selector', [-1.0, -.05, 0], P43], ['pu_e_stop', 'Emergency stop', [-1.0, -.25, 0], P43], ['pu_e_tog', 'Unmarked switches (2)', [-1.0, -.5, 0], 'In your photo of the box with the buttons on the side.'], ['pu_e_contact', 'Contact blocks (4)', [-.55, 0, 0], ''], ['pu_e_hour', 'Hour meter', [.95, .1, 0], P43]]).forEach(function (q) {
      p = part(X + q[0].slice(5), q[1], q[3] ? 'pic' : q[4] ? 'asm' : 'man', q[3] || q[4] || M43, '', '', undefined, q[0])
      p.copy([-q[2][2] * 1.18, q[2][1] * 1.18, q[2][0] * 1.18], q[0])
    })
    })
    r.setBox('side')

    /* ===== control box (photos of 23 Dec 2026, manual p.44) ===== */
    open('cp2')
    var C44 = 'In your photos of the control box, and on manual page 44.', C23 = 'In your photos of the control box, taken with the door open.', CB = 'controls'
    function ct(t) { return function (col, m, s, o) { return o.userData.tag === t } }
    p = part('q_box', 'Box', 'pic', C44, 'The grey steel box, 16 inches tall and 14 inches wide going by the label inside the door. It hangs on the right side of the baler near the front, under the door weight.', 'Look for water, dust and loose bolts. The cable openings must be sealed.', 'Remote box C200-9115', CB)
    p.copy([0, 0, 0], CB, ct('shell'))
    p = part('q_door', 'Door', 'pic', C44, 'Opens towards the front of the baler on a hinge that runs the full height. A black rubber seal runs round the inside edge.', 'Two clamps hold it shut at the back edge. Check both are tight and the seal is not torn. The sticker at the bottom has been torn off, and there is rust along a scratch.', null, CB)
    p.copy([.2, 0, 1.4], CB, ct('door'))
    ;[['White lamp, power on', 'On when the control power is on.', 'HBCB05-9506'], ['Red lamp, bale full', 'On when the bale is big enough. Tie it off and eject it.', 'HBCB05-9510'], ['Green lamp, cycling', 'On while the press is running.', 'HBCB05-9509']].forEach(function (q, n) {
      p = part('q_lamp' + n, q[0], 'pic', C44, q[1], 'If it stays dark, check the lamp before anything else.', 'LED ' + q[2], CB)
      p.copy([0, 1.0, .3], CB, ct('lamp' + n))
    })
    p = part('q_stop', 'Emergency stop', 'pic', C44, 'The red button on the yellow ring. Pressing it stops the baler at once.', 'Test it at the start of every shift.', 'Red push button TB04-9452', CB)
    p.copy([0, 1.0, .3], CB, ct('stop'))
    p = part('q_sel0', 'Selector: EJECT, AUTO, HAND', 'pic', C44, 'Chooses how the baler runs. AUTO is for normal baling, HAND lets you move the press with the lower switch, and EJECT is for tipping the bale out.', 'It should click firmly into each position. A baler that will not cycle is often just in the wrong mode.', '3-position selector TB04-9447', CB)
    p.copy([.3, 1.2, 1.4], CB, ct('sel0'))
    p = part('q_sel1', 'Selector: FOR, OFF, REV', 'pic', C44 + ' The words on its plate are worn in the photo, so they are taken from the manual.', 'Moves the press or the ejector forward or back when the upper switch is on HAND or EJECT.', 'It should click firmly into each position. The plate is hard to read and is worth replacing.', '3-position selector TB04-9447', CB)
    p.copy([.3, 1.0, 1.4], CB, ct('sel1'))
    p = part('q_dcon', 'Selector contact blocks (4)', 'pic', C23, 'Two behind each selector, all marked NO (normally open). Turning the selector closes one of them and tells the controller which way it points.', 'With the power locked out, check the screws are tight and each block is clipped on firmly. If one position does nothing, suspect its block.', null, CB)
    p.copy([0, -.95, 1.6], CB, ct('dcontact'))
    p = part('q_dwire', 'Door wiring and sleeve', 'pic', C23, 'Numbered blue wires from the selectors run through the ribbed black sleeve into the box. The green wire grounds the door.', 'The sleeve bends every time the door opens. Look for wires pulled tight or rubbed through at the hinge, and check the green wire is firmly on its stud.', null, CB)
    p.copy([0, -1.2, .85], CB, ct('doorwire'))
    p = part('q_con', 'Lamp and stop contact blocks (4)', 'pic', C23, 'The backs of the three lamps and the emergency stop, on the front wall. They are Allen-Bradley.', 'With the power locked out, check the screws and clips. A loose block behind the emergency stop can stop the baler for no clear reason.', null, CB)
    p.copy([0, 1.0, -.45], CB, ct('contact'))
    p = part('q_plate', 'Back plate and rail', 'pic', C23, 'The white plate at the back, with one upright metal rail.', 'Check the corner screws and the rail are tight.', null, CB)
    p.copy([0, 0, -1.3], CB, ct('plate'))
    p = part('q_term', 'Terminal blocks', 'pic', C23 + ' The front row is numbered from the photo. The row behind is partly hidden, so only the numbers that show are drawn.', 'Two levels of numbered blocks where the wires from the lamps, selectors and sensors join. The number on a wire matches the number on its block. Wires marked 0 and 1, and the one marked GND, share linked blocks at the bottom.', 'With the power locked out, tug each wire gently and tighten any loose screw. Use the numbers to follow a fault, and note any wire that has lost its number.', null, CB)
    p.copy([.2, 1.15, -1.25], CB, ct('terms'))
    p = part('q_wire', 'Inside wiring', 'pic', C23 + ' Simplified: the colours and routes follow the photo, but it is not a wiring diagram.', 'Dark blue wires carry the control signals. The thin light blue, brown and black ones look like sensor leads.', 'With the power locked out, look for loose ends, rubbed covering, and wires caught in the door.', null, CB)
    p.copy([.2, -1.35, -1.3], CB, ct('wires'))
    p = part('q_orange', 'Coiled orange cable', 'pic', C23 + ' What it connects to does not show.', 'A long spare length of orange cable, coiled up in the bottom of the box.', 'Ask your electrician what it feeds and label it.', null, CB)
    p.copy([0, -1.2, 0], CB, ct('orange'))
    p = part('q_spare', 'Spare cable under the box', 'pic', 'In your photos of the control box.', 'Loops of black cable tied up under the box.', 'Keep it tied up and clear of the bale door latch just below.', null, CB)
    p.copy([0, -.75, -.1], CB, ct('spare'))

    /* ===== controls and switches (manual pp.30, 31, 44 and 45) ===== */
    open('ctrl')
    p = part('k_box', 'Control box (CP2)', 'pic', pic('the grey box on the side', 44), 'The grey box the operator uses, on the right side near the front, under the door weight. It has its own section, where it comes apart.', 'Keep the door shut and sealed. Check the conduit is not loose.', undefined, 'controls')
    p.section = 'cp2'
    p.copy([.5, 0, .9], 'controls', outer)
    p = part('k_jb', 'Splice box (JB1)', 'pic', pic('', '31 and 45'), 'The box where the wiring from the switches joins. Conduit runs from it to the control box and the power unit.', 'Keep the lid sealed. With the power locked out, look for loose or burnt wires.', undefined, 'jb1')
    p.copy([.9, .7, -.2], 'jb1', function (col) { return col !== 0x6b747c })
    var SW = 'In your photos (the teal switches on the right back corner), and on manual pages 30, 31 and 59. The heights in the model are approximate.'
    ;[['Upper limit switch (LS1)', 'Tells the controller the platen is fully up.', .2, 1], ['Bale full switch (LS2)', 'Tells the controller the bale has reached full size. It turns on the red lamp.', 0, 0], ['Lower limit switch (LS3)', 'Tells the controller the platen is at the bottom of its stroke.', 0, -1]].forEach(function (q, n) {
      if (!n) {
        p = part('k_ls0', q[0], 'pic', pic('the orange plug just above the rear guard') + ' You told us it is the upper limit switch.', q[1] + ' It senses the press without touching it.', 'Check the two bolts and the big nut are tight, the end is clean, and the orange plug is pushed fully home. If the press will not start, check this one first.', 'Read the number off the sensor. The manual lists only the lever type, N60STD-9481.', 'switches')
        p.copy([.9, .75, -.3], 'switches', function (col, m, s, o) { return o.userData.tag === 'ls1' })
        return
      }
      p = part('k_ls' + n, q[0], 'con', 'You told us it is the same orange-plug type as the upper one. No photo shows it behind the guard, so its place is approximate.', q[1] + ' It senses the press without touching it.', 'Take the rear guard off with the power locked out. Check the bolts and the big nut are tight, the end is clean, and the orange plug is pushed fully home.', 'Read the number off the sensor. The manual lists only the lever type, N60STD-9481.', 'switches')
      p.copy([1.3, q[2], -.3], 'switches', function (col, m, s, o) { return o.userData.tag === 'ls' + (n + 1) })
    })
    p = part('k_lsb', 'Limit switch, other type', 'pic', SW, 'The lever type. It does the same job as the three orange-plug sensors, but a bracket on the platen pushes its arm.', 'Check it is tight, the arm is straight and springs back, and the cable is sound.', 'Limit switch N60STD-9481')
    leverSwitch(p.piece([1.3, 0, -.3]), p.M, 2.82, 3.45, -1.78)
    var UP = function (col, m, s, o) { return o.userData.tag !== 'refl' && s.y < 1.5 }
    p = part('k_eye', 'Chamber photo eye (ER2)', 'pic', pic('the black sensor with the yellow cable, just above the yellow band', '31'), 'It sends a light beam across the chamber through a hole in the wall. When bottles block the beam, the controller knows the chamber is full and starts the press.', 'Wipe the lens. Check it points straight at the reflector, the bracket is tight and the yellow plug is screwed in fully.', 'Photo eye M72-9676', 'photoeye')
    p.copy([1.0, 1.0, -.1], 'photoeye', UP)
    p = part('k_eye2', 'Photo eye, other type', 'pic', pic('the small orange and black sensor on a black plate, next to the control box'), 'Your two balers do not have the same photo eye. This is the one on the other baler. It does the same job from the same place.', 'Wipe the lens and check the bolt at the top of the plate is tight. Read the part number off the sensor before ordering, because the manual lists only one.', '')
    photoEyeSmall(p.piece([1.0, 1.0, -.1]), p.M, 3.25, 4.65, -2.0)
    p = part('k_refl', 'Photo eye reflector', 'man', 'Listed in the manual, page 45, with a cover. None of your photos show it, so its look is approximate. It is on the opposite wall of the chamber and is moved across here so it can be seen.', 'The disc on the far wall that sends the beam back to the photo eye.', 'Wipe it clean every shift. A dirty reflector looks like a full chamber.', 'Reflector M60HPRC-9104 · cover SC45-7015', 'photoeye')
    p.copy([3.6, 1.0, -.1], 'photoeye', function (col, m, s, o) { return o.userData.tag === 'refl' })
    p = part('k_light', 'Stack light', 'pic', pic('the red, amber and green light on the right side'), '', '', null, 'warning')
    p.copy([.9, 0, .2], 'warning')
    /* a faint outline of the baler, so it is clear where the switches sit */
    var ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(6.4, 8.6, 3.4)), new THREE.LineBasicMaterial({ color: 0x8a8f94, transparent: true, opacity: .5 }))
    ghost.position.set(0, 4.3, 0); cur.root.add(ghost)

    return OUT
  }

  /* where the 12 cylinder bolts go through the base plate */
  var PLATE = []
  ;[-.5, 0, .5].forEach(function (a) { PLATE.push([a, .82], [a, -.82], [.82, a], [-.82, a]) })

  window.BalerSections = {
    controlBox: controlBox, feedMagnet: feedMagnet, feedSwitch: feedSwitch, liftChain: liftChain, LIST: LIST, build: build, latch: latch, doorPins: doorPins, leverSwitch: leverSwitch, photoEye: photoEye, chuteSensor: chuteSensor, doorMagnet: doorMagnet, doorSwitch: doorSwitch, upperSensor: upperSensor, ejectSensor: ejectSensor, PLATE: PLATE,
    NOTE: 'In photos: seen in your photos of the baler. In manual: from the manual’s assembly drawings, with no clear photo, so the shape or place is approximate. Earlier model: drawn before and not confirmed. Sizes are not measured.',
  }
})()
