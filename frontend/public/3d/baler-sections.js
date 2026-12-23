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

  /* ---------- the sections ----------
     c: { parts: the whole model's parts, r: named shapes inside them } */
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
        var g = p.piece(off)
        ;(Array.isArray(from) ? from : [from]).forEach(function (f) {
          var top = typeof f === 'string' ? c.parts[f].group : f
          top.updateWorldMatrix(true, true)
          top.traverseVisible(function (o) {
            var line = o.isLineSegments
            var m = line ? o.parent : o
            if (!(o.isMesh || line) || o.isInstancedMesh || (o.isMesh && o.material.isMeshBasicMaterial)) return
            if (ok) {
              m.geometry.computeBoundingBox()
              var bx = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)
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
    p.copy([5.6, 1, .6], ['controls', 'warning', 'safety']); p.copy([5.6, 1, .6], 'jb1', notHose); p.copy([5.6, 1, .2], ['switches', 'photoeye'], function (col, m) { return m.x > 0 })
    p = part('w_hoses', 'Main cylinder hoses', 'pic', pic(''), '', '', undefined, 'hoses')
    p.copy([2.2, 7.6, -1.2], 'hoses'); p.pieces[0].at = new THREE.Vector3(3.75, 9, -2.45)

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
    p = part('b_clamps', 'Hose clamps and hanger bracket', 'man', man(40, 1, '130 and 135'), 'Two shaped steel clamps on the top frame hold the big cylinder hoses. A round hanger bracket holds the cable conduit.',
      'Check the bolts are tight and the hoses are not rubbing on an edge.', 'Hose clamp T60XD-8105 (qty 2) · hanger bracket T60XD-8115')
    p.piece([0, 1.5, 0], function (g) {
      ;[-.4, 1.1].forEach(function (x) {
        box(g, .8, .05, .2, p.M(STEEL), x, 8.63, -1.4)
        ;[-.18, .18].forEach(function (d) { var t = mesh(g, new THREE.TorusGeometry(.13, .035, 8, 18, PI), p.M(STEEL), x + d, 8.65, -1.4) })
        rod(g, .05, .1, p.M(BLK), x, 8.72, -1.4, 'y', 6)
      })
      var h = mesh(g, new THREE.TorusGeometry(.2, .04, 8, 24, PI), p.M(STEEL), 2.3, 8.65, -1.4)
      ;[-.27, .27].forEach(function (d) { box(g, .14, .04, .16, p.M(STEEL), 2.3 + d, 8.65, -1.4) })
    })
    p = part('b_rod', 'Clean-out rod', 'man', 'Drawn on manual page 47. It is an accessory, and the manual does not show where it is kept.', '', '', undefined, 'cleanout')
    p.copy([0, 0, -8.6], 'cleanout')

    /* ===== load door (manual p.40) ===== */
    open('load')
    p = part('l_door', 'Load door', 'pic', pic('', 40), 'The upper front door. It slides straight up to open. The weights on both sides carry its weight, so one person can lift it.',
      'It should slide freely, stay up when lifted and close fully.', 'Load door T60RC-7300', 'feed')
    p.copy([0, 0, 0], 'feed')
    p = part('l_guides', 'Door guides (2)', 'man', man(40, 1, 115), 'The two upright strips the door slides between, one on each side.',
      'Look for wear, dents and dirt that make the door stick or run crooked.', 'Door guide M60STD-7212 (qty 2)')
    ;[1, -1].forEach(function (s) { p.piece([s * .9, 0, .9], function (g) { box(g, .1, 3.6, .16, p.M(0xd9d2bd), s * 3.06, 6.0, 1.9); box(g, .16, 3.6, .05, p.M(STEEL), s * 3.09, 6.0, 2.0) }) })
    p = part('l_weights', 'Door weights (2)', 'man', man(40, 1, 125) + ' They hang inside the pockets, out of sight in the photos.', 'One steel weight hangs on each side. They go down as the door goes up and balance it.',
      'They must hang and move freely. Never stand under the door or work on a chain with the door up.', 'Door weight T60XD-7310 (qty 2)', 'counter')
    ;[1, -1].forEach(function (s) { p.copy([s * 1.25, -1.0, 0], 'counter', function (col, m) { return col === 0x2c2f33 && m.x * s > 0 }) })
    p = part('l_chains', 'Chains (2)', 'pic', pic('top of the door posts', 40), 'Each chain runs from the door up over the pulleys and down to a weight.',
      'Look for stretched, rusty or stiff links and worn connecting links. Oil them lightly. Replace both together.', 'Chain U-379 (qty 2) · chain link M60-7207 (qty 4)', 'counter')
    ;[1, -1].forEach(function (s) { p.copy([s * 1.25, .3, 0], 'counter', function (col, m) { return col === 0x16181a && m.x * s > 0 }) })
    p = part('l_pulleys', 'Chain pulleys (4)', 'pic', pic('top of the door posts', 40), 'Two pulleys at the top of each side carry the chain over from the door to the weight. Each pair turns on bronze bushings on one bolt.',
      'They should turn freely and quietly. Look for worn grooves and dry or worn bushings.', 'Chain pulley M72HD-7201 (qty 4) · bronze bushing 1387 (qty 4) · bolt 9023 (qty 4)', 'counter')
    ;[1, -1].forEach(function (s) {
      p.piece([s * 1.25, 1.2, 0], function (g) {
        ;[3.12, 3.38].forEach(function (x) { rod(g, .17, .06, p.M(BLK), s * x, 8.4, 1, 'z'); ring(g, .17, .035, p.M(0x3a424a), s * x, 8.4, .96, 'z'); ring(g, .17, .035, p.M(0x3a424a), s * x, 8.4, 1.04, 'z'); rod(g, .06, .16, p.M(BRASS), s * x, 8.4, 1, 'z'); bolt(g, .03, .3, p.M(STEEL), s * x, 8.4, 1.16, 'z', -1) })
      })
    })
    p = part('l_pockets', 'Weight pockets (2)', 'pic', pic('sides of the frame', 40), 'The steel channel on each side that the weight runs in. It keeps people away from the moving weight.',
      'Keep it bolted on and clear of bottles and plastic, so the weight cannot jam.', 'Weight pocket T60XD-1458 (qty 2)', 'counter')
    ;[1, -1].forEach(function (s) { p.copy([s * .35, 0, -1.6], 'counter', function (col, m) { return col === YEL_DK && m.x * s > 0 }) })
    p = part('l_switch', 'Door safety switch (SFS2)', 'pic', pic('', '30 and 59'), 'A red magnetic switch at the top of the door. The press will not run unless this switch sees the load door closed.',
      'Open the door and confirm the press stops. Check the switch and magnet line up and the cable is sound. Never bypass it or tape over it.', 'Safety switch N60STD-9011 · magnet SC45-8610', 'safety')
    p.copy([.5, .9, 1.4], 'safety', function (col, m) { return m.y > 6 })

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
    p = part('d_switch', 'Bale door safety switch (SFS1)', 'pic', LH + ' The number is from page 59.', 'A red magnetic switch just above the top hook. The press will not run unless this switch sees the bale door closed.',
      'Open the door and confirm the press stops. Check the switch and magnet line up and the cable is sound. Never bypass it or tape over it.', 'Safety switch N60STD-9011 · magnet SC45-8610 · magnetic pad T60XD-5405', 'safety')
    p.copy([0, .25, .1], 'safety', function (col, m) { return m.y < 6 })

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
    p = part('r_hoses', 'Chute hoses and elbows (2)', 'pic', pic('', 42), 'Two small hoses that run underneath the chute box, from the power unit to the chute cylinder, with an elbow fitting at each port.', 'Look for rubbing or snagging under the box, and for oil at the elbows.', 'Hydraulic hose T60XD-8106 (qty 2) · elbow T60XD-8127 (qty 2)', 'chutecyl')
    p.piece([1.3, 1.5, -1.3], function (g) {
      var b = p.M(0x111214, { roughness: .8, metalness: .1 })
      ;[[5.75, -3.3, .06], [5.95, -2.75, -.06]].forEach(function (q) { tube(g, [[2.3, q[0], q[1]], [2.36, q[0] - .4, q[1]], [2.3 + q[2] * .6, 4.66, -3.2], [2.34 + q[2] * .6, 4.1, -3.12], [2.8, 3.6 + q[2], -3.0]], .05, b); box(g, .12, .12, .12, p.M(BRASS), 2.3, q[0], q[1]); rod(g, .05, .14, p.M(BRASS), 2.2, q[0], q[1], 'x') })
    })
    p = part('r_grommet', 'Hose grommet', 'man', man(42, 9, 15) + ' You told us the hoses run under the chute box, so it is drawn in the bottom. Its exact place is approximate.', 'A rubber ring where the hoses leave the bottom of the box. It stops the steel edge cutting them.', 'Replace it if it is split or missing.', 'Grommet C200-8051', 'chutecyl')
    p.piece([.9, -1.5, -.4], function (g) { ring(g, .11, .05, p.M(0x15171a), 2.27, 4.66, -3.2, 'y') })
    var CS = pic('the chute door open and close sensors', '31 and 59')
    ;[['r_ls4', 'Chute closed sensor (LS4)', 1, 'The upper sensor, on the plate turned like a diamond. It tells the controller the chute door is shut. The press will not start without it.', [2.3, .75, -.3]], ['r_ls5', 'Chute open sensor (LS5)', -1, 'The lower sensor. It tells the controller the chute door is open, so the conveyor can feed.', [1.6, -.9, .5]]].forEach(function (q) {
      p = part(q[0], q[1], 'pic', CS, q[3] + ' It screws into a black plate and feels the door magnet through it.', 'Check the two clip bolts and the big nut are tight, the orange plug is pushed fully home, and the cable is not rubbing on the guard.', 'Magnetic switch SC45-9103', 'chutesw')
      p.copy(q[4], 'chutesw', function (col, m, z, o) { return o.userData.tag === (q[2] > 0 ? 'ls4' : 'ls5') })
    })

    /* ===== conveyor and hopper ===== */
    open('conv')
    p = part('v_frame', 'Conveyor frame and legs', 'pic', pic(''), 'The sloping frame that carries the belt from the hopper up to the rear chute.', 'Look for cracked welds, loose bolts, and plastic packed under the belt.', null, 'conveyor')
    p.copy([0, 0, 0], 'conveyor', function (col, m, s) { return [YEL, YEL_DK, 0x3a3f45, 0xffffff].indexOf(col) >= 0 })
    p = part('v_belt', 'Belt with cleats', 'pic', pic(''), 'The rubber belt, one loop that goes round the head and tail rollers. The bars across it, called cleats, carry the bottles up the slope.', 'Look for tears, missing or bent cleats, and a belt running to one side.', null, 'conveyor')
    p.copy([0, 2.0, 1.2], 'conveyor', function (col, m, s) { return col === 0x1b1d20 || col === 0x2e3236 })
    p = part('v_head', 'Head roller', 'mod', 'It was in the earlier model. It is inside the frame, so no photo shows it.', 'The top roller. The hydraulic motor turns it through the chain, and it pulls the belt.', 'Listen for a rumbling bearing. Look for a worn roller face if the belt slips.', null, 'conveyor')
    p.copy([0, 1.3, 2.2], 'conveyor', function (col, m) { return col === 0xd3d7db && m.z > -7 })
    p = part('v_tail', 'Tail roller', 'mod', 'It was in the earlier model. It is inside the frame, so no photo shows it.', 'The bottom roller, under the hopper. The belt turns round it.', 'Clear wire and plastic from round the shaft. Check it turns freely.', null, 'conveyor')
    p.copy([0, -1.7, -.6], 'conveyor', function (col, m) { return col === 0xd3d7db && m.z < -7 })
    var MOTC = 0xd4a20a, CV = pic('the hydraulic motor on the side of the conveyor')
    p = part('v_motor', 'Hydraulic drive motor', 'pic', CV, 'The motor that drives the belt. It runs on oil from the power unit, not on electricity.', 'Look for oil at the shaft and hose fittings, and check the mounting bolts are tight.', undefined, 'convmotor')
    p.copy([3.6, .6, 0], 'convmotor', function (col) { return [MOTC, 0x8a6a00, 0x8c8f94, BRASS].indexOf(col) >= 0 })
    p = part('v_plate', 'Motor mounting plate', 'pic', CV, 'The plate that holds the motor on the side of the frame.', 'Look for cracks and loose bolts.', null, 'convmotor')
    p.copy([1.2, .2, 0], 'convmotor', function (col) { return col === YEL })
    p = part('v_chain', 'Drive chain and sprockets', 'con', 'You told us about the chain and that it runs on the outside. Your photos show a toothed wheel on the head shaft, but the chain is not on it. The sprocket sizes and number of teeth are approximate.', undefined, undefined, null, 'convchain')
    p.copy([2.3, .9, .5], 'convchain')
    p = part('v_bhead', 'Head roller bearings (2)', 'pic', pic('the top end of the conveyor') + ' The photos show the one by the motor. You told us about the others.', 'One at each end of the head roller. The bolt beside each one moves it to set the belt tension.', undefined, null, 'convbrg')
    p.copy([1.0, 1.3, 2.2], 'convbrg', function (col, m, s, o) { return o.userData.tag === 'headR' })
    p.copy([-1.0, 1.3, 2.2], 'convbrg', function (col, m, s, o) { return o.userData.tag === 'headL' })
    p = part('v_btail', 'Tail roller bearings (2)', 'con', 'You told us about these. No photo shows them, so they are drawn the same as the head bearing.', 'One at each end of the tail roller, down by the hopper.', undefined, null, 'convbrg')
    p.copy([1.0, -1.7, -.6], 'convbrg', function (col, m, s, o) { return o.userData.tag === 'tailR' })
    p.copy([-1.0, -1.7, -.6], 'convbrg', function (col, m, s, o) { return o.userData.tag === 'tailL' })
    p = part('v_hoses', 'Motor hoses (2)', 'pic', CV, 'Two hoses to the conveyor valve on the power unit. Oil goes out in one and comes back in the other.', 'Look for rubbing, bulges and leaks at both ends.', null, 'convmotor')
    p.copy([4.1, -.8, 0], 'convmotor', function (col) { return col === 0x111214 })
    p = part('v_hopper', 'Feed hopper', 'pic', pic('', 37), 'The wide hopper at the low end. Bottles are tipped in here and the belt takes them up.', 'Look for bends and sharp edges. Clear jammed bottles and wire.', null, 'hopper')
    p.copy([0, 2.4, -2.6], 'hopper')
    p = part('v_cable', 'Pull-cord cable and eyebolts', 'pic', pic('the cable along the conveyor'), 'A steel cable along the conveyor. Pulling it anywhere trips the emergency stop.', 'Pull it at several places and confirm the machine stops each time. It must be tight, but not over-tight.', null, 'convestop')
    p.copy([1.9, 1.3, 0], 'convestop', function (col) { return [0x3a3f45, 0x888d93, 0xc9cdd2, 0x2a2d31].indexOf(col) >= 0 })
    p = part('v_estop', 'Pull-cord switch', 'pic', pic('the red switch at the hopper end'), 'The switch the cable pulls. It has to be reset by hand before the machine will start again.', 'Test it every shift. Check the cover is sealed and the reset works.', null, 'convestop')
    p.copy([3.0, 1.9, -.4], 'convestop', function (col) { return [0xe0a800, RED, 0xf0b800, 0x1a1c1f].indexOf(col) >= 0 })

    /* ===== bale ejector (manual pp.51 and 52) ===== */
    open('eject')
    var E51 = pic('the bale ejector', 51), E52 = pic('the bale ejector', 52)
    p = part('e_plate', 'Ejector plate', 'pic', E51, 'The steel plate in the chamber floor. Its back edge lifts and tips the finished bale out through the bale door.', 'Look for a bent or cracked plate, worn holes, and material jammed under it.', 'Ejector base T60XD-6002-AR (serial T60XDRC-0346 and later) or T60XD-6002 · rear base pin T60XD-6017', 'ej_plate')
    p.copy([0, 0, 1.8], r.ejPivot)
    p = part('e_arms', 'Link arms (2)', 'pic', E51, 'Two arms that reach through the back wall and join the plate to the cylinder.', 'Look for bends, worn holes and missing spring pins.', 'Link arm T60XD-6020 (qty 2) · bolt 9208 · nut 9170 · spring pin G-2020 (qty 2)', 'ej_plate')
    r.ejArms.forEach(function (a, n) { p.copy([(n ? 1 : -1) * 1.0, .4, .7], a) })
    p = part('e_cross', 'Cross pin', 'pic', E51, 'Ties the tops of the two arms to the end of the cylinder rod.', 'Look for wear and check it cannot slide out.', 'Cylinder pin T60XD-8002', 'ej_plate')
    p.copy([0, 1.9, -.6], r.ejCrossPin)
    p = part('e_cyl', 'Ejector cylinder', 'pic', E52, 'The upright cylinder on the back wall. When its rod goes up, the plate tips.', 'Look for oil at the rod and ports and scoring on the rod.', 'Cylinder P6FL-8104 · adaptor T60XD-8090 (qty 2)', 'ej_cyl')
    var RODS = [r.ejRod, r.ejClevis], PINC = 0x8f979e
    p.copy([0, 0, -1.6], 'ej_cyl', function (col, m, s, o) { return RODS.indexOf(o) < 0 && col !== PINC && col !== 0x3a3f45 && col !== YEL_DK })
    p = part('e_rod', 'Cylinder rod and clevis', 'pic', E52, 'The chrome rod and its forked end. It is part of the cylinder, drawn apart so it can be seen.', 'Look for scoring, bends and a loose fork.', 'Part of cylinder P6FL-8104', 'ej_cyl')
    p.copy([0, .9, -1.6], RODS)
    p = part('e_pin', 'Bottom pin and mount', 'pic', E52, 'The pin that holds the foot of the cylinder to its mount on the base.', 'Look for a worn pin and cracked welds on the mount.', 'Cylinder pin T60XD-8002', 'ej_cyl')
    p.copy([0, -.7, -1.6], 'ej_cyl', function (col) { return col === PINC || col === YEL_DK })
    p = part('e_clamp', 'Cylinder clamp', 'man', man(52, 13, 'T60XD-8001'), 'A band that holds the cylinder steady against the back wall.', 'Check it is tight.', 'Cylinder clamp T60XD-8001', 'ej_cyl')
    p.copy([1.1, 0, -1.6], 'ej_cyl', function (col, m, s, o) { return col === 0x3a3f45 && RODS.indexOf(o) < 0 })
    p = part('e_guard', 'Ejector guard', 'pic', E52, 'The tall cover over the cylinder. It keeps bottles and strapping off it.', 'Check it is bolted on and not crushed onto the cylinder.', 'Hydraulic eject guard T60XD-1240 · screw M-7083', 'ej_guard')
    p.copy([0, .3, -3.1], 'ej_guard', function (col, m) { return Math.abs(m.x) < .1 })
    p = part('e_pads', 'Wear pads (2)', 'man', man(52, 13, 2), 'Flat pads that protect the back wall where the arms rub.', 'Replace them before they wear through to the wall.', 'Wear pad T60XD-1242 (qty 2)', 'ej_guard')
    ;[-1, 1].forEach(function (s) { p.copy([s * 1.5, 0, -.4], 'ej_guard', function (col, m) { return m.x * s > .1 }) })
    p = part('e_switch', 'Ejector limit switch', 'pic', E52 + ' The wiring diagram (page 58) has a switch LS8, "Hyd Eject Home". This is most likely it.', 'Tells the controller the ejector is back down. The press will not run until it is.', 'Check it is tight, and that the arm is pushed when the plate comes fully down.', 'Limit switch M72-9664', 'ej_switch')
    p.copy([2.9, .5, -1.8], 'ej_switch', function (col, m) { return m.y < 1.7 })
    p = part('e_lever', 'Switch lever arm', 'pic', E52, 'The arm on the switch that the ejector pushes.', 'A bent or loose arm stops the baler from cycling. Check it springs back.', 'Lever arm M72-9667', 'ej_switch')
    p.copy([2.9, 1.2, -1.8], 'ej_switch', function (col, m) { return m.y >= 1.7 })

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

    /* ===== controls and switches (manual pp.30, 31, 44 and 45) ===== */
    open('ctrl')
    var P44 = pic('the grey box on the side', 44)
    p = part('k_box', 'Control box (CP2)', 'pic', P44, 'The grey box the operator uses, on the right side near the front.', 'Keep the lid shut and sealed. Check the conduit is not loose.', 'Remote box C200-9115', 'controls')
    p.copy([.5, 0, .9], 'controls', function (col, m, s) { return m.z < .955 && !(m.x > 4.02 && m.z > .5) })
    ;[[5.03, 0xf4f4f0, 'White lamp, power on', 'On when the control power is on.', 'HBCB05-9506', .5], [4.8, RED, 'Red lamp, bale full', 'On when the bale is big enough. Tie it off and eject it.', 'HBCB05-9510', .2], [4.57, 0x2e9b4f, 'Green lamp, cycling', 'On while the press is running.', 'HBCB05-9509', -.1]].forEach(function (q, n) {
      p = part('k_lamp' + n, q[2], 'pic', P44, q[3], 'If it stays dark, check the lamp before anything else.', 'LED ' + q[4], 'controls')
      p.copy([.5, q[5], 1.7], 'controls', function (col, m) { return m.z > .955 && Math.abs(m.y - q[0]) < .05 })
    })
    p = part('k_stop', 'Emergency stop', 'pic', P44, 'The red button that stops the baler at once.', 'Test it at the start of every shift.', 'Red push button TB04-9452', 'controls')
    p.copy([.5, -.4, 1.7], 'controls', function (col, m) { return m.z > .955 && m.y < 4.3 })
    p = part('k_sel', 'Selector switches (2)', 'pic', P44, 'One is FOR, OFF, REV. The other is EJECT, AUTO, HAND.', 'Check they click firmly into each position. A baler that will not cycle is often just in the wrong mode.', '3-position selector TB04-9447 (qty 2)', 'controls')
    p.copy([1.4, .2, -1.1], 'controls', function (col, m) { return m.x > 4.02 && m.z > .5 })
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
    p = part('k_light', 'Stack light', 'pic', pic('the red and green light on the right side'), '', '', null, 'warning')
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
    LIST: LIST, build: build, latch: latch, doorPins: doorPins, leverSwitch: leverSwitch, photoEye: photoEye, chuteSensor: chuteSensor, upperSensor: upperSensor, PLATE: PLATE,
    NOTE: 'In photos: seen in your photos of the baler. In manual: from the manual’s assembly drawings, with no clear photo, so the shape or place is approximate. Earlier model: drawn before and not confirmed. Sizes are not measured.',
  }
})()
