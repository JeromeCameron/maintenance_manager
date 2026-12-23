/* Detailed, take-apart sections of the sorting line (sorting-line.html).
   Each section is built from named parts. A part has one or more pieces, and each piece knows which way it
   comes off, so the same geometry is used assembled in the whole line and pulled apart in the exploded view.

   Every part says how we know about it:
     pic  it can be seen in the site photos and videos of 10 and 22 Dec 2026
     con  told to us by the people who run the line, but not visible in a photo
     rec  the CMMS records mention it (work order, invoice, downtime, purchase order)
     mod  it was already in the earlier model, which was drawn by eye from site photos
     asm  assumed, to be confirmed on site
   To add a section: write a build function like pitConveyor, then pass it in `sections` at the end of sorting-line.html. */
(function () {
  'use strict'

  /* In line order. The ones without parts are shown greyed out in the picker. */
  var SECTIONS = [
    { id: 'pit', title: 'Pit and rotors', view: { th: 1.0, ph: .85 } },
    { id: 'inc1', title: 'Pit conveyor', view: { th: 2.72, ph: 1.12 } },
    { id: 'trommel', title: 'Trommel', view: { th: 2.62, ph: 1.12 } },
    { id: 'belt', title: 'Picking belt', view: { th: 2.72, ph: 1.08 } },
    { id: 'inc2', title: 'Hopper conveyor', view: { th: 2.72, ph: 1.12 } },
    { id: 'hopper', title: 'Surge hopper and chute', view: { th: .8, ph: 1.2 } },
    { id: 'elec', title: 'Buttons and electrics', view: { th: .62, ph: 1.05 } },
  ]

  /* ---------- building blocks ---------- */
  function sectionBuilder(mat, shells) {
    var parts = []
    /* Each part gets its own copy of a material so it can be lit up on its own */
    function part(id, name, src, how, desc, check) {
      var p = { id: id, num: parts.length + 1, name: name, src: src, how: how, desc: desc, check: check, pieces: [], mats: {} }
      p.mat = function (key) {
        if (!p.mats[key]) {
          p.mats[key] = mat[key].clone()
          if (shells.indexOf(mat[key]) >= 0) shells.push(p.mats[key])
        }
        return p.mats[key]
      }
      /* mark: where the label points, for hollow pieces whose middle is empty */
      p.piece = function (parent, off, mark) {
        var g = new THREE.Group()
        parent.add(g)
        p.pieces.push({ g: g, off: new THREE.Vector3(off[0], off[1], off[2]), at: mark && new THREE.Vector3(mark[0], mark[1], mark[2]) })
        return g
      }
      parts.push(p)
      return p
    }
    return { parts: parts, part: part }
  }
  function add(g, geo, m, x, y, z) { var o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o }
  function box(g, w, h, d, m, x, y, z) { return add(g, new THREE.BoxGeometry(w, h, d), m, x, y, z) }
  /* a cylinder lying across the belt (along z) */
  function round(g, r, len, m, x, y, z, seg) { var o = add(g, new THREE.CylinderGeometry(r, r, len, seg || 24), m, x, y, z); o.rotation.x = Math.PI / 2; return o }
  /* a cylinder lying along the belt (along x) */
  function rod(g, r, len, m, x, y, z, seg) { var o = add(g, new THREE.CylinderGeometry(r, r, len, seg || 12), m, x, y, z); o.rotation.z = Math.PI / 2; return o }
  /* thin outlines, so the near-black covers still read in dark mode */
  function outline(g) {
    var m = new THREE.LineBasicMaterial({ color: 0x8a929a, transparent: true, opacity: .55 })
    g.children.slice().forEach(function (o) { o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry), m)) })
  }
  function own(p, name, color, rough, metal) { return p.mats[name] || (p.mats[name] = new THREE.MeshStandardMaterial({ color: color, roughness: rough == null ? .55 : rough, metalness: metal || 0 })) }
  function plate(g, pts, t, m, z) {
    var sh = new THREE.Shape()
    pts.forEach(function (q, i) { i ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1]) })
    return add(g, new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }), m, 0, 0, z - t / 2)
  }
  /* The bearing and tensioner on each end of the head and tail shafts, from the close-up photo of 22 Dec 2026.
     The bearing is a block that slides in the side frame between two guide strips. h is its height,
     k the side of the belt, d the way to the middle of the belt (+1 at the tail, -1 at the head). */
  function slideBearing(g, p, x, y, z, k, h) {
    var m = own(p, 'cast', 0x858a8e, .7, .1), a = h / 2, n = h * .2
    plate(g, [[-a, -a], [a, -a], [a, a], [-a, a]], h * .36, m, 0).position.set(x, y, z - h * .18)
    ;[-1, 1].forEach(function (e) { box(g, h * .22, n, h * .5, m, x + e * (a + h * .06), y + a - n / 2, z); box(g, h * .22, n, h * .5, m, x + e * (a + h * .06), y - a + n / 2, z) })
    round(g, h * .4, h * .12, m, x, y, z + k * h * .22)
    round(g, h * .3, h * .1, p.mat('steel'), x, y, z + k * h * .27)
    round(g, h * .2, h * .34, p.mat('steelL'), x, y, z + k * h * .3)
  }
  function tensioner(g, p, x, y, z, k, d, h) {
    var st = p.mat('steelL'), bl = p.mat('blue'), len = h * 3, x0 = x + d * h * .55, xb = x + d * h * 2.35, pts = [], i, n = 44, rr = h * .1
    for (i = 0; i <= 2 * n; i++) pts.push(new THREE.Vector2(i % 2 ? rr : rr * .8, len * (i / (2 * n) - .5)))
    add(g, new THREE.LatheGeometry(pts, 10), st, x0 + d * len / 2, y, z).rotation.z = Math.PI / 2
    /* nuts with a collar: at the bearing, and one each side of the bracket */
    ;[[x0 + d * h * .1, -1], [xb - d * h * .17, 1], [xb + d * h * .22, -1]].forEach(function (q) {
      rod(g, h * .19, h * .2, st, q[0], y, z, 6); rod(g, h * .23, h * .05, st, q[0] + q[1] * d * h * .1, y, z, 18)
    })
    /* bent bracket welded to the frame, its two wings leaning away from the bearing */
    var bz = z - k * h * .06
    box(g, h * .07, h * .62, h * .56, bl, xb, y, bz)
    ;[-1, 1].forEach(function (e) { box(g, h * .07, h * .5, h * .56, bl, xb + d * h * .16, y + e * h * .47, bz).rotation.z = -e * d * .75 })
    /* guide strips the bearing slides between */
    ;[-1, 1].forEach(function (e) { box(g, h * 2.3, h * .08, h * .26, bl, x + d * h * .55, y + e * h * .56, z - k * h * .16) })
  }
  /* Return roller under a cleated belt: a shaft with three wheels, which run on the clear strips beside and between
     the two rows of cleats. The guard plates move out sideways, so the wheels show when it is apart. */
  function returnWheels(p, gg, x, y, w, guard) {
    var q = p.piece(gg, [0, -1.6, 0], [x, y - .15, w / 2 - .09]), cheek = new THREE.Shape(), tyre = own(p, 'tyre', 0x3a3e43, .8)
    y -= .15
    round(q, .025, w + .06, p.mat('steelL'), x, y, 0, 14)
    ;[-1, 0, 1].forEach(function (k) {
      var z = k * (w / 2 - .09)
      round(q, .145, .08, tyre, x, y, z, 32)
      round(q, .085, .086, p.mat('steelL'), x, y, z, 24); round(q, .045, .11, p.mat('steel'), x, y, z, 18)
    })
    ;[[-.42, .28], [.42, .28], [.3, -.12], [-.2, -.22]].forEach(function (v, i) { i ? cheek.lineTo(v[0], v[1]) : cheek.moveTo(v[0], v[1]) })
    var geo = new THREE.ExtrudeGeometry(cheek, { depth: .025, bevelEnabled: false })
    ;[-1, 1].forEach(function (k) {
      var c = p.piece(gg, [0, -1.6, k * .8])
      add(c, geo, guard, x, y, k * (w / 2 + .01) - .0125)
      if (guard !== p.mats.blue) [-.1, .06].forEach(function (d) { box(c, .025, .13, .035, p.mat('black'), x + d, y - .02, k * (w / 2 + .01)) })
    })
  }
  var SLIDE = 'Site photo of 22 December 2026: a square bearing block that slides between guide strips. Confirmed on site for every head and tail pulley bearing.'
  var TENSION = 'Site photo of 22 December 2026, and confirmed on site: every head and tail pulley bearing has one. Where the nuts sit differs between the photos, so their places here are typical.'
  var TENSION_JOB = 'A threaded rod pushes or pulls each bearing along the frame, to tighten the belt and keep it running straight.'
  var TENSION_CHECK = 'Both sides of a pulley set the same, or the belt runs off to one side. Nuts tight against the bracket, threads greased and not seized with rust, and guide strips not rusted through.'

  /* a belt with cleats running round both pulleys. Adds place, update and park to the conveyor c, and carries
     c.joint (the stapled joint) round with it when there is one. */
  function cleatedBelt(c, belt, beltG, R, T, YC, XT, XH) {
    var RO = R + T, w = c.w
    function loop(r, path) {
      path.absarc(XT, YC, r, Math.PI / 2, Math.PI * 1.5, false)
      path.absarc(XH, YC, r, -Math.PI / 2, Math.PI / 2, false)
      path.closePath()
      return path
    }
    var ring = loop(RO, new THREE.Shape())
    ring.holes.push(loop(R, new THREE.Path()))
    add(beltG, new THREE.ExtrudeGeometry(ring, { depth: w, bevelEnabled: false, curveSegments: 20 }), belt.mat('belt'), 0, 0, -w / 2)
    var run = XH - XT, arc = Math.PI * RO, P = 2 * run + 2 * arc
    /* where a point s along the loop is, h off the belt surface */
    function onLoop(o, s, h) {
      s = ((s % P) + P) % P
      var r = RO + h, a
      if (s < run) { o.position.set(XT + s, YC + r, 0); o.rotation.set(0, 0, 0) }
      else if (s < run + arc) { a = (s - run) / RO; o.position.set(XH + r * Math.sin(a), YC + r * Math.cos(a), 0); o.rotation.set(0, 0, -a) }
      else if (s < 2 * run + arc) { o.position.set(XH - (s - run - arc), YC - r, 0); o.rotation.set(0, 0, Math.PI) }
      else { a = (s - 2 * run - arc) / RO; o.position.set(XT - r * Math.sin(a), YC - r * Math.cos(a), 0); o.rotation.set(0, 0, Math.PI - a) }
    }
    var N = Math.round(P / .6), SP = P / N, dummy = new THREE.Object3D()
    var cleats = new THREE.InstancedMesh(new THREE.BoxGeometry(.06, .11, .27), belt.mat('steelL'), 2 * N)
    cleats.frustumCulled = false
    beltG.add(cleats)
    c.off = 0
    c.place = function () {
      for (var i = 0; i < N; i++) {
        onLoop(dummy, c.off + i * SP + .1, .055)
        for (var k = 0; k < 2; k++) { dummy.position.z = k ? .2 : -.2; dummy.updateMatrix(); cleats.setMatrixAt(2 * i + k, dummy.matrix) }
      }
      cleats.instanceMatrix.needsUpdate = true
      /* half way between two cleats */
      if (c.joint) onLoop(c.joint, c.off + 5.5 * SP + .1, .008)
    }
    c.update = function (dt, on, v) { if (on && !c.hold) { c.off = (c.off + v * dt) % P; c.place() } }
    /* the belt stops with its joint on top while the conveyor is apart */
    c.park = function () { c.off = 0; c.place() }
    c.place()
  }
  function staples(g, p, w) {
    box(g, .16, .012, w - .02, p.mat('black'), 0, 0, 0)
    var st = new THREE.InstancedMesh(new THREE.BoxGeometry(.15, .025, .022), p.mat('steelL'), 20)
    var dummy = new THREE.Object3D()
    for (var i = 0; i < 20; i++) { dummy.position.set(0, .012, -w / 2 + .06 + i * (w - .12) / 19); dummy.updateMatrix(); st.setMatrixAt(i, dummy.matrix) }
    g.add(st)
  }
  /* two I-beam legs, cross-braced, standing on `floor` and meeting the conveyor at s along its slope */
  function legPair(c, lg, legs, s, floor, lz) {
    var x = c.p0[0] + c.dir[0] * s - c.n[0] * .3, top = c.p0[1] + c.dir[1] * s - c.n[1] * .3, h = top - floor
    ;[-1, 1].forEach(function (k) {
      /* I-beam */
      box(lg, .03, h, .13, legs.mat('blue'), x, floor + h / 2, k * lz)
      ;[-1, 1].forEach(function (f) { box(lg, .16, h, .022, legs.mat('blue'), x, floor + h / 2, k * lz + f * .065) })
      box(lg, .32, .03, .32, legs.mat('blue'), x, floor + .015, k * lz)
    })
    if (floor < 0) return
    /* one cross on short legs, two above each other on tall ones */
    var rows = h < 2 ? [0] : [0, 1], ch = (h - .5) / rows.length
    rows.forEach(function (n) {
      ;[-1, 1].forEach(function (k) {
        var br = box(lg, .05, Math.hypot(2 * lz, ch), .09, legs.mat('blue'), x + k * .03, .2 + ch * (n + .5), 0)
        br.rotation.x = k * Math.atan2(2 * lz, ch)
      })
    })
  }
  /* The geared motor on all three belts, from the close-up photo of 22 Dec 2026. The shaft goes through the
     origin along z and the outside faces -z. gg holds the gearbox (part gp), mg the motor (part mp), y is up the motor. */
  function gearedMotor(gp, gg, mp, mg, toFrame) { /* toFrame: length of the pipe under the gearbox, 0 for no arm */
    var i, a, G = own(gp, 'paint', 0x7f9296, .55, .1), M = own(mp, 'paint', 0x7f9296, .55, .1), sl = gp.mat('steelL'), dk = gp.mat('black')
    function can(g, m, r1, r2, h, y) { return add(g, new THREE.CylinderGeometry(r1, r2, h, 28), m, 0, y, 0) }
    /* gearbox */
    plate(gg, [[-.13, -.09], [.16, -.09], [.165, .04], [.115, .16], [.1, .285], [-.1, .285], [-.15, .22]], .2, G, 0)
    plate(gg, [[-.075, .12], [.05, .12], [.085, .27], [-.095, .27]], .03, G, -.11)
    round(gg, .098, .03, G, 0, 0, -.112, 32); round(gg, .045, .03, G, -.095, .075, -.105, 20); round(gg, .022, .03, G, .1, .095, -.108, 16)
    for (i = 0; i < 8; i++) { a = i * Math.PI / 4 + .2; round(gg, .007, .004, dk, .086 * Math.cos(a), .086 * Math.sin(a), -.128, 8) }
    /* clamp ring that grips the shaft: two discs and seven bolts */
    round(gg, .068, .022, sl, 0, 0, -.142, 28); round(gg, .068, .022, sl, 0, 0, -.17, 28); round(gg, .06, .03, gp.mat('steel'), 0, 0, -.155, 28)
    for (i = 0; i < 7; i++) { a = i * Math.PI * 2 / 7 + Math.PI / 2; round(gg, .009, .014, gp.mat('steel'), .056 * Math.cos(a), .056 * Math.sin(a), -.186, 6) }
    /* neck up to the motor flange */
    can(gg, G, .105, .105, .02, .29); can(gg, G, .1, .078, .12, .355)
    can(gg, G, .148, .148, .022, .425)
    /* blue arm under the gearbox with a pipe through its eye, which stops the gearbox turning with the shaft */
    if (toFrame) plate(gg, [[-.135, -.17], [-.125, -.215], [-.085, -.24], [-.02, -.225], [.13, -.08], [-.12, -.08]], .025, gp.mat('blue'), -.02)
    if (toFrame) { round(gg, .045, toFrame, gp.mat('blue'), -.08, -.185, toFrame / 2 - .06, 24); round(gg, .033, .004, dk, -.08, -.185, -.062, 20) }
    /* motor: flange, finned body, end cap, fan cover */
    can(mg, M, .148, .148, .022, .448)
    for (i = 0; i < 4; i++) { a = i * Math.PI / 2 + .78; add(mg, new THREE.CylinderGeometry(.013, .013, .02, 6), mp.mat('steelL'), .125 * Math.cos(a), .468, .125 * Math.sin(a)) }
    can(mg, M, .1, .1, .31, .615)
    var fins = new THREE.InstancedMesh(new THREE.BoxGeometry(.03, .26, .006), M, 36), o = new THREE.Object3D()
    for (i = 0; i < 36; i++) { a = i * Math.PI / 18; o.position.set(.108 * Math.cos(a), .62, .108 * Math.sin(a)); o.rotation.y = -a; o.updateMatrix(); fins.setMatrixAt(i, o.matrix) }
    mg.add(fins)
    can(mg, M, .112, .112, .035, .765)
    for (i = 0; i < 4; i++) { a = i * Math.PI / 2 + .78; box(mg, .045, .035, .035, M, .125 * Math.cos(a), .765, .125 * Math.sin(a)).rotation.y = -a }
    can(mg, mp.mat('steel'), .1, .115, .07, .815)
    /* terminal box, its cable, and the maker's plate */
    box(mg, .1, .15, .14, M, .17, .6, -.02); box(mg, .012, .16, .15, M, .224, .6, -.02)
    var cv = new THREE.CatmullRomCurve3([[.2, .53, -.02], [.215, .44, -.02], [.24, .25, 0], [.27, .08, .02], [.22, -.05, .06]].map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]) }))
    add(mg, new THREE.TubeGeometry(cv, 24, .009, 8, false), mp.mat('black'), 0, 0, 0)
    box(mg, .062, .12, .004, own(mp, 'label', 0xd9d6d0, .5), -.03, .62, -.124)
  }
  var MOTOR = 'Close-up site photo of 22 December 2026. The maker\u2019s plate reads Guangdong Starshine Drive Co., Ltd, three-phase. The power and speed are not readable. The same motor is used on both incline conveyors and the picking belt. '
  var MOTOR_CHECK = 'Heat, noise, oil leaks, and the clamp ring bolts on the shaft all in place. Fan cover on: it looks missing in the photo, which leaves the fan open to hands and strapping. Humming or cutting out can mean a lost phase. '

  /* ---------- pit conveyor (incline 1): tail in the pit, head at the trommel ----------
     c is the conveyor from sorting-line.html. c.gg runs along the belt: x up the slope, y off the belt, z across.
     c.g is upright: y is height above the floor.
     The motor is on the side of the pickers' mesh screens (z < 0), so k = -1 comes first: labels point at that side. */
  function pitConveyor(c, mat, shells, cageMat, pitDepth) {
    var b = sectionBuilder(mat, shells), gg = c.gg, g = c.g, L = c.L, w = c.w
    var R = .17, T = .05, RO = R + T, YC = .02 - RO, XT = .1, XH = L - .1, side = w / 2 + .05, out = w / 2 + .17, run = XH - XT, i

    /* belt: one loop round both pulleys, with cleats and a stapled joint that travel with it */
    var belt = b.part('belt', 'Belt with cleats', 'pic', 'The belt and its cleats show on the underside: rows of two short blocks. Jams on this belt are in the downtime log (Feb and Sep 2026).',
      'Carries bottles up out of the pit to the trommel. The cleats stop them sliding back down.',
      'Tracking, tension, torn edges and missing cleats. Look for bottles trapped between the belt and the table.')
    var beltG = belt.piece(gg, [0, 1.35, 0])
    cleatedBelt(c, belt, beltG, R, T, YC, XT, XH)

    var joint = b.part('joint', 'Belt joint with staples', 'rec', 'New fastener staples were bought and fitted in April 2026. The record does not say which of the three belts.',
      'Joins the two ends of the belt into a loop with a row of metal staples.',
      'Lifted, broken or missing staples, and tearing at the ends of the joint.')
    var jointG = new THREE.Group()
    joint.piece(gg, [0, 2.05, 0]).add(jointG)
    staples(jointG, joint, w)
    c.joint = jointG
    c.place()

    var table = b.part('table', 'Conveyor table', 'rec', 'The October 2026 invoice says the belt was taken off and debris cleared from the conveyor table. Its shape is assumed.',
      'The steel bed the belt slides on. It holds the belt flat under the load.',
      'Bottles and debris packed under the belt, worn or sharp edges, and rust.')
    var tb = table.piece(gg, [0, .72, 0])
    box(tb, run - .6, .025, w - .04, table.mat('steelL'), L / 2, -.045, 0)
    ;[-1, 1].forEach(function (k) { box(tb, run - .6, .09, .025, table.mat('steelL'), L / 2, -.09, k * (w / 2 - .03)) })

    var frames = b.part('frames', 'Side frames', 'pic', 'Blue channels under the side walls. The conveyor was treated for rust in January 2026.',
      'The two long beams that carry the table, pulleys and side walls.',
      'Rust, bent sections, cracked welds and loose bolts.')
    ;[-1, 1].forEach(function (k) {
      var f = frames.piece(gg, [0, 0, k * .95])
      box(f, L, .53, .05, frames.mat('blue'), L / 2, -.17, k * side)
      box(f, L, .035, .1, frames.mat('blue'), L / 2, .08, k * (side + .05))
      box(f, L, .035, .1, frames.mat('blue'), L / 2, -.42, k * (side + .05))
    })

    var cross = b.part('cross', 'Cross members', 'asm', 'Number and position are assumed.',
      'Tie the two side frames together and hold up the table.', 'Cracked welds and rust, especially low down near the pit.')
    var cr = cross.piece(gg, [0, 0, 0])
    ;[1, 2.9, 4.9, 6.9].forEach(function (x) { box(cr, .09, .09, w + .04, cross.mat('blue'), x, YC, 0) })

    var headP = b.part('headpulley', 'Head pulley and drive shaft', 'rec', 'The bearings and shaft were found misaligned on 18 Dec 2026. Pulley size is assumed.',
      'The top pulley. The motor turns its shaft and the pulley pulls the belt up the slope.',
      'Shaft alignment, wear on the pulley face, and bags or wire wrapped on the shaft.')
    var hp = headP.piece(gg, [1.15, 0, 0])
    round(hp, R, w - .04, headP.mat('steelL'), XH, YC, 0)
    round(hp, .05, w + .875, headP.mat('chrome'), XH, YC, -.243, 16)

    var BH = .24, bz = w / 2 + .135
    var headB = b.part('headbearings', 'Head shaft bearings', 'pic', SLIDE + ' Work order 1292 (December 2026) calls the ones it replaced pillow block bearings, taken from a similar unit because the right ones were not available.',
      'Two bearings that hold the drive shaft, one each side. They slide along the frame so the belt can be tightened.',
      'Squealing, heat and play in the shaft. Grease at each service, and check the shaft is square after any change. Check that the ones fitted in December 2026 are the sliding type.')
    ;[-1, 1].forEach(function (k) { slideBearing(headB.piece(gg, [1.15, 0, k * .75]), headB, XH, YC, k * bz, k, BH) })

    var slides = b.part('slides', 'Belt tensioners', 'pic', TENSION, TENSION_JOB, TENSION_CHECK)
    ;[[XH, -1], [XT, 1]].forEach(function (q) { [-1, 1].forEach(function (k) { tensioner(slides.piece(gg, [-q[1] * .3, 0, k * 1.3]), slides, q[0], YC, k * bz, k, q[1], BH) }) })

    /* the gearbox sits on the end of the shaft and the motor stands up from it */
    var gz = -(w / 2 + .46)
    var gear = b.part('gearbox', 'Gearbox', 'pic', MOTOR + 'The gearbox is hollow and slides over the end of the head shaft, on the side of the pickers\u2019 mesh screens.',
      'Turns the motor\u2019s speed into slow, strong turning of the head shaft. The blue arm under it stops it swinging round.', 'Oil level and leaks, noise, heat, the ring of clamp bolts on the shaft, and the arm under it.')
    var motor = b.part('motor', 'Drive motor', 'pic', MOTOR + 'Named in the October and December 2026 downtime records.',
      'Electric motor (M1) that drives the belt through the gearbox.', MOTOR_CHECK + 'Check the isolator too.')
    var gx = new THREE.Group(), mo = new THREE.Group()
    gx.position.set(XH, YC, gz); mo.position.copy(gx.position)
    gear.piece(gg, [1.15, 0, -1.4]).add(gx); motor.piece(gg, [1.15, .55, -1.4]).add(mo)
    gearedMotor(gear, gx, motor, mo, .34)

    var tailP = b.part('tailpulley', 'Tail pulley and shaft', 'mod', 'The earlier model notes a bag on the tail shaft, seen in the pit photos. Pulley size is assumed.',
      'The bottom pulley, down in the pit, where the belt turns back up.',
      'Bags, strapping and wire wrapped on the shaft, water in the pit, and built-up dirt on the pulley face.')
    var tp = tailP.piece(gg, [-1.15, 0, 0])
    round(tp, R, w - .04, tailP.mat('steelL'), XT, YC, 0)
    round(tp, .045, w + .55, tailP.mat('chrome'), XT, YC, 0, 16)

    var tailB = b.part('tailbearings', 'Tail shaft bearings', 'pic', SLIDE,
      'Two sliding bearings that hold the tail shaft. They sit low in the pit, so they see the most dirt and water.',
      'Seized or noisy bearings, water, rust and missing grease.')
    ;[-1, 1].forEach(function (k) { slideBearing(tailB.piece(gg, [-1.15, 0, k * .75]), tailB, XT, YC, k * bz, k, BH) })

    var ret = b.part('return', 'Return rollers and guards', 'pic', 'One shows under the belt in the photos, with debris packed in it. Two sets with three wheels each is confirmed on site; their exact places, size and what they are made of are assumed.',
      'Three wheels on each shaft hold up the empty belt on its way back down. They run beside and between the rows of cleats. The blue plates each side guard them.',
      'Rubbish packed around the wheels, which the photos show now. All three should turn freely, with no flat spots, and line up with the gaps between the cleats.')
    ;[2.6, 5.15].forEach(function (x) { returnWheels(ret, gg, x, YC - RO, w, ret.mat('blue')) })

    var S1 = 1.35, S2 = 6.1, lz = w / 2 + .19
    var plates = b.part('plates', 'Leg mounting plates', 'pic', 'Bolted plates where each leg meets the frame.',
      'Join the legs to the side frames.', 'Loose or missing bolts, and cracks around the holes.')
    ;[-1, 1].forEach(function (k) {
      var pg = plates.piece(gg, [0, 0, k * 1.55])
      ;[S1, S2].forEach(function (x) {
        box(pg, .62, .42, .02, plates.mat('blue'), x, -.24, k * (w / 2 + .12))
        ;[[-.22, -.12], [0, -.12], [.22, -.12], [-.12, -.34], [.12, -.34]].forEach(function (q) { round(pg, .028, .03, plates.mat('steelL'), x + q[0], q[1], k * (w / 2 + .14), 6) })
      })
    })

    var legs = b.part('legs', 'Legs and bracing', 'pic', 'A tall cross-braced pair near the top and a short pair standing down in the pit.',
      'Hold the conveyor up at its slope.', 'Loose floor bolts, rust at the feet of the pair in the pit, rubbish caught on the bracing, and forklift damage.')
    var lg = legs.piece(g, [0, -1.9, 0])
    ;[[S1, -pitDepth], [S2, 0]].forEach(function (q) { legPair(c, lg, legs, q[0], q[1], lz) })

    var walls = b.part('walls', 'Side walls', 'pic', 'Tall grey walls in bolted lengths, all the way up. They run past the head pulley, where the bottles drop into the trommel chute.',
      'Keep the bottles on the belt.', 'Loose joints, bent or rusted sheets, and gaps where bottles can get under the belt.')
    walls.mats.grey = new THREE.MeshStandardMaterial({ color: 0x6d737a, roughness: .7, metalness: .15 })
    shells.push(walls.mats.grey)
    ;[-1, 1].forEach(function (k) {
      var wg = walls.piece(gg, [0, 1.75, k * .75]), z = k * (w / 2 + .06), X0 = .05, X1 = L + .38
      box(wg, X1 - X0, .62, .02, walls.mats.grey, (X0 + X1) / 2, .41, z)
      box(wg, X1 - X0, .02, .07, walls.mats.grey, (X0 + X1) / 2, .72, z + k * .03)
      ;[1.5, 4.1, 6.7].forEach(function (x) { box(wg, .03, .6, .06, walls.mat('steel'), x, .41, z + k * .03) })
      outline(wg)
    })

    var mesh = b.part('topmesh', 'Top mesh guards', 'pic', 'Framed mesh panels lie across the top of the side walls. How many there are is estimated.',
      'Keep hands and falling bottles away from the moving belt, while the belt can still be seen.',
      'All panels in place and tied or bolted down before the line starts.')
    mesh.mats.cage = cageMat(5, 4)
    var mg = mesh.piece(gg, [0, 3.35, 0]), PN = 5, PL = (L - .3) / PN
    for (i = 0; i < PN; i++) {
      var mx = .2 + PL * (i + .5)
      var pane = add(mg, new THREE.PlaneGeometry(PL - .08, w), mesh.mats.cage, mx, .75, 0); pane.rotation.x = -Math.PI / 2
      ;[-1, 0, 1].forEach(function (k) { box(mg, .035, .03, w + .1, mesh.mat('steelL'), mx + k * (PL / 2 - .04), .75, 0) })
      ;[-1, 1].forEach(function (k) { box(mg, PL - .06, .03, .035, mesh.mat('steelL'), mx, .75, k * (w / 2 + .03)) })
    }

    var pinch = b.part('pinch', 'Pinch point guards', 'rec', 'Made and fitted in April 2026 (purchase order R19334). I could not pick them out in the photos, so places and shape are assumed.',
      'Cover the spots where the belt runs onto a pulley, so nobody can get a hand caught.',
      'All in place and bolted on. Never run the belt with one off.')
    ;[[XT, -1], [XT, 1], [XH, 1]].forEach(function (q) {
      var pg = pinch.piece(gg, [q[0] === XT ? -.35 : .35, 0, q[1] * 1.75]), z = q[1] * (out + .13), m = pinch.mat('steelL')
      box(pg, .56, .44, .025, m, q[0], YC, z)
      box(pg, .56, .025, .1, m, q[0], YC + .22, z - q[1] * .05)
      ;[-1, 1].forEach(function (k) { box(pg, .025, .44, .1, m, q[0] + k * .27, YC, z - q[1] * .05) })
    })

    var flap = b.part('flap', 'Bottle guard flap', 'rec', 'Built in October 2026 (work order 1253) to limit bottles getting in under the belt. Not clear in the photos, so shape and position are assumed.',
      'Closes the gap at the bottom end so bottles do not get in under the belt.',
      'Not bent, torn or missing. If bottles are building up under the belt, look here first.')
    var fl = flap.piece(gg, [-2.05, .55, 0])
    var plate = box(fl, .3, .02, w - .02, flap.mat('steelL'), XT - .32, .06, 0)
    plate.rotation.z = -.35
    round(fl, .025, w, flap.mat('steel'), XT - .19, .02, 0, 12)

    return b.parts
  }

  /* ---------- the pit: a stepped steel hopper with two finger rotors at the bottom ----------
     World space. H.x0 is the bottle bay end, H.wall the plate at the conveyor end, H.x1 the end of the trench. */
  function pit(g, H, mat, shells, cageMat) {
    var b = sectionBuilder(mat, shells)
    function quad(p, parent, m, a, c, d, e) {
      var geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute([].concat(a, c, d, a, d, e), 3))
      geo.computeVertexNormals()
      return add(parent, geo, p.mat(m), 0, 0, 0)
    }
    var Z = H.hz, X0 = H.x0, XW = H.wall
    /* the step half way down, and the throat at the bottom */
    var SX = X0 + .95, SY = -.72, SZ = .98, LZ = .8, TX = X0 + 1.3, TY = -1.28, TZ = .5

    var ramp = b.part('ramp', 'Entry ramp', 'pic', 'The pale plate on the bottle bay side. It looks newer than the rest.',
      'Bottles are pushed down this plate from the bay into the pit.', 'Lifted edges, loose fixings and worn spots.')
    ramp.mats.pale = new THREE.MeshStandardMaterial({ color: 0x85837a, roughness: .85, metalness: .1, side: THREE.DoubleSide })
    quad(ramp, ramp.piece(g, [-1.5, .7, 0]), 'pale', [X0, 0, -Z], [X0, 0, Z], [SX, SY, SZ], [SX, SY, -SZ])

    var sides = b.part('sides', 'Upper side plates', 'pic', 'The two wide rusty plates, one each side.',
      'Slide bottles in towards the middle of the pit.', 'Holes, rust and bottles or dirt caught along the step.')
    ;[-1, 1].forEach(function (k) {
      var q = sides.piece(g, [0, .7, k * 1.5])
      quad(sides, q, 'rust', [X0, 0, k * Z], [XW, 0, k * Z], [XW, SY, k * SZ], [SX, SY, k * SZ])
      quad(sides, q, 'rust', [SX, SY, k * SZ], [XW, SY, k * SZ], [XW, SY - .06, k * LZ], [SX + .1, SY - .06, k * LZ])
    })

    var throat = b.part('throat', 'Throat plates', 'pic', 'The steep plates below the step, closing in to the opening over the rotors.',
      'Funnel the bottles down onto the rotors.', 'Holes, wear and strapping caught on the edges.')
    var tg = throat.piece(g, [0, -.1, 0])
    ;[-1, 1].forEach(function (k) { quad(throat, tg, 'rust', [SX + .1, SY - .06, k * LZ], [XW, SY - .06, k * LZ], [XW, TY, k * TZ], [TX, TY, k * TZ]) })
    quad(throat, tg, 'rust', [SX, SY, -SZ], [SX, SY, SZ], [TX, TY, TZ], [TX, TY, -TZ])

    var wall = b.part('wall', 'End wall plates', 'pic', 'Two dark plates bolted side by side at the conveyor end.',
      'Hold the bottles in the pit, away from the conveyor above them.', 'Missing bolts, and the gap between the two plates.')
    var wg = wall.piece(g, [1.5, .7, 0])
    ;[-1, 1].forEach(function (k) {
      box(wg, .03, .84, Z - .02, wall.mat('steel'), XW + .02, -.42, k * Z / 2)
      ;[.25, .85, 1.45].forEach(function (z) { ;[-.08, -.76].forEach(function (y) { rod(wg, .022, .03, wall.mat('steelL'), XW - .005, y, k * z, 6) }) })
    })
    outline(wg)

    /* rotors: a shaft along the pit with bars through it. Left and right as seen from the bottle bay:
       the page mirrors the finished line, so left is z > 0. */
    var RATE = 2.2 /* turning speed, radians a second: assumed */, RY = -1.12, RX0 = TX - .1, RX1 = XW - .05, rotors = []
    ;[[1, 'left', 'Left rotor', 'Stopped turning in January 2026.'], [-1, 'right', 'Right rotor', 'In the photos it is wrapped in rags and a black bag.']].forEach(function (d) {
      var p = b.part('rotor' + d[1], d[2], 'pic', d[3] + ' Left and right are as seen from the bottle bay. Confirmed on site: the two rotors turn inwards at the top, pulling bottles down between them. The speed is assumed.',
        'A shaft with a row of steel fingers. It turns to stir the bottles and feed them down to the conveyor.',
        'Bags, wire and strapping wrapped on the shaft, which is cleaned off often. Also bent fingers and pallets or wood in the pit.')
      var q = p.piece(g, [0, 1.75, d[0] * .3]), spin = new THREE.Group()
      spin.position.set(0, RY, d[0] * .26); q.add(spin); rotors.push({ o: spin, k: d[0] })
      rod(spin, .045, RX1 - RX0 + .25, p.mat('rust'), (RX0 + RX1) / 2, 0, 0, 14)
      var n = 9
      for (var i = 0; i < n; i++) {
        var f = add(spin, new THREE.CylinderGeometry(.015, .015, .42, 8), p.mat('steelL'), RX0 + .08 + i * (RX1 - RX0 - .16) / (n - 1), 0, 0)
        f.rotation.x = Math.PI / 2
      }
    })

    var bear = b.part('rotorbearings', 'Rotor bearings', 'asm', 'Hidden in the photos. One at each end of each shaft is assumed.',
      'Hold the ends of the rotor shafts.', 'Noise, play in the shaft, and water or dirt getting in.')
    ;[RX0 - .1, RX1 + .1].forEach(function (x, i) {
      var q = bear.piece(g, [i ? .5 : -.5, 1.75, 0])
      ;[-1, 1].forEach(function (k) {
        box(q, .05, .24, .2, bear.mat('steelL'), x, RY, k * .26)
        rod(q, .085, .1, bear.mat('blue'), x, RY, k * .26, 20)
      })
    })

    var mot = b.part('rotormotors', 'Rotor motors', 'rec', 'One rotor motor was replaced in March 2026 (work order 1058), and a damaged fan on the left rotor in January. They are not in the photos: one each at the bottle bay end is assumed.',
      'Turn the rotors, one motor each.', 'If one rotor stops, check its motor, fan and breaker before anything else.')
    var mq = mot.piece(g, [-1.35, 1.75, 0])
    ;[-1, 1].forEach(function (k) {
      var z = k * .26
      rod(mq, .1, .36, mot.mat('steelL'), RX0 - .38, RY, z, 20)
      for (var i = 0; i < 6; i++) rod(mq, .118, .012, mot.mat('steelL'), RX0 - .5 + i * .045, RY, z, 20)
      rod(mq, .118, .08, mot.mat('steel'), RX0 - .6, RY, z, 20)
      box(mq, .13, .07, .1, mot.mat('steel'), RX0 - .36, RY + .13, z)
    })

    var pan = b.part('pan', 'Bottom pan', 'asm', 'The bottom is hidden in the photos. A sloping plate under the rotors is assumed.',
      'Catches the bottles under the rotors and leads them to the tail of the conveyor.', 'Water, dirt and packed bottles.')
    var pq = pan.piece(g, [0, -.75, 0])
    quad(pan, pq, 'rust', [TX - .1, TY - .1, -TZ], [TX - .1, TY - .1, TZ], [XW + .3, -1.62, TZ], [XW + .3, -1.62, -TZ])
    ;[-1, 1].forEach(function (k) { quad(pan, pq, 'rust', [TX - .1, TY - .1, k * TZ], [XW + .1, -1.56, k * TZ], [XW + .1, TY, k * TZ], [TX - .1, TY, k * TZ]) })

    var trench = b.part('trench', 'Conveyor trench', 'pic', 'The open concrete trench behind the end wall, with the kerb round it. Depth is estimated. The photos show loose bottles and rubbish lying in it.',
      'Gives the bottom end of the conveyor room below the floor.', 'Water after rain, and bottles or rubbish building up around the conveyor legs.')
    var tr = trench.piece(g, [2.9, -.4, 0]), D = H.depth, TL = H.x1 - XW - .06, TM = (H.x1 + XW + .06) / 2
    box(tr, TL, .08, 2 * Z, trench.mat('conc'), TM, -D - .04, 0)
    box(tr, .1, D, 2 * Z, trench.mat('conc'), H.x1 + .05, -D / 2, 0)
    ;[-1, 1].forEach(function (k) {
      box(tr, TL, D, .1, trench.mat('conc'), TM, -D / 2, k * (Z + .05))
      box(tr, TL + .3, .16, .24, trench.mat('conc'), TM + .1, .08, k * (Z + .13))
    })
    box(tr, .24, .16, 2 * Z + .5, trench.mat('conc'), H.x1 + .13, .08, 0)

    var rim = b.part('rim', 'Pit edge', 'mod', 'Shown as a steel edge in the earlier model.', 'Finishes the edge between the floor and the plates.', 'Lifted edges that can trip people or catch the loader bucket.')
    var rg = rim.piece(g, [0, 1.5, 0])
    ;[-1, 1].forEach(function (k) { box(rg, XW - X0, .1, .16, rim.mat('steelL'), (X0 + XW) / 2, .05, k * (Z + .08)) })

    var fence = b.part('fence', 'Pit fence', 'pic', 'Chain-link on pipe rails, standing on the kerb all round the trench. One panel looks like a gate, but I could not tell which way it opens, so it is not drawn.',
      'Keeps people out of the trench and away from the conveyor.', 'Mesh whole, posts firm, and the gate shut before the line starts.')
    fence.mats.cage = cageMat(7, 2)
    var fg = fence.piece(g, [2.9, 1.3, 0]), FH = 1.0, FY = .16 + FH / 2, FZ = Z + .13, FX = H.x1 + .13, FL = FX - XW
    function pane(len, x, z, turn) { var o = add(fg, new THREE.PlaneGeometry(len, FH), fence.mats.cage, x, FY, z); if (turn) o.rotation.y = Math.PI / 2 }
    ;[-1, 1].forEach(function (k) {
      pane(FL, XW + FL / 2, k * FZ)
      rod(fg, .035, FL, fence.mat('steelL'), XW + FL / 2, .16 + FH, k * FZ)
      rod(fg, .02, FL, fence.mat('steelL'), XW + FL / 2, FY, k * FZ)
      for (var i = 0; i < 4; i++) add(fg, new THREE.CylinderGeometry(.03, .03, FH, 10), fence.mat('steelL'), XW + i * FL / 3, FY, k * FZ)
    })
    ;[FX, XW + .06].forEach(function (x) {
      pane(2 * FZ, x, 0, true)
      round(fg, .035, 2 * FZ, fence.mat('steelL'), x, .16 + FH, 0, 12)
    })

    /* the emergency stop hangs from the roof on its cable, just below the top rail on the boxes side */
    var es = b.part('estop', 'Emergency stop button', 'pic', 'You confirmed that it hangs from the ceiling by the pit fence. The site photos show the cable coming down to the top rail on the boxes side, towards the bottle bay, with a small box on the end. The button itself is too small to see, so its look is assumed.',
      'Stops the pit rotors, both incline conveyors, the trommel and the picking belt. It does not stop the balers, which have their own emergency stops.',
      'Press it with the line running to prove that it stops the line, then check that it stays in until released. Look for a damaged cable, a cracked box, and anything that blocks the way to it.')
    var EX = -11.3, EY = 1.03, EZ = FZ + .09, eg = es.piece(g, [.6, .5, 2.2], [EX, EY, EZ + .05])
    var ebox = es.mats.box = new THREE.MeshStandardMaterial({ color: 0xa9aca8, roughness: .7, metalness: .05 }), ered = es.mats.red = new THREE.MeshStandardMaterial({ color: 0xc4201c, roughness: .45, metalness: 0 }), eyel = es.mats.yellow = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: .6, metalness: 0 })
    box(eg, .11, .17, .08, ebox, EX, EY, EZ); outline(eg)
    round(eg, .045, .006, eyel, EX, EY, EZ + .043, 28)
    var knob = new THREE.Group(); eg.add(knob)
    round(knob, .018, .03, es.mat('steelL'), EX, EY, EZ + .055, 16); round(knob, .034, .022, ered, EX, EY, EZ + .078, 28)
    add(eg, new THREE.CylinderGeometry(.014, .017, .04, 12), es.mat('black'), EX, EY + .105, EZ)
    var tail = new THREE.CatmullRomCurve3([[EX, EY + .12, EZ], [EX - .02, EY + .3, EZ + .02], [EX - .07, EY + .55, EZ + .08]].map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]) }))
    add(eg, new THREE.TubeGeometry(tail, 16, .011, 8, false), es.mat('black'), 0, 0, 0)

    /* --- loose bottles in the pit, for the simulation. They come off the pile, slide down the plates, are stirred
       by the rotor fingers, drop between the rotors onto the pan and slide to the foot of the conveyor. */
    var BR = .05, FR = .21, RZ0 = .26, turn = 0
    /* height and slope of a plate made of straight runs: [distance, height], from the outside in */
    function along(pts, v) {
      for (var i = 1; i < pts.length; i++) if (v <= pts[i][0]) { var a = pts[i - 1], c = pts[i], m = (c[1] - a[1]) / (c[0] - a[0]); return [v <= a[0] ? a[1] : a[1] + (v - a[0]) * m, v <= a[0] ? 0 : m] }
      return [-9, 0]
    }
    var endWay = [[X0, 0], [SX, SY], [TX, TY]], sideWay = [[-Z, 0], [-SZ, SY], [-LZ, SY - .06], [-TZ, TY]]
    function panY(x) { return TY - .1 + (x - TX + .1) / (XW + .4 - TX) * (-1.62 - TY + .1) + BR }
    function dropIn(p) {
      p.x = X0 - .1 - Math.random() * .3; p.y = .35 + Math.random() * .55; p.z = (Math.random() - .5) * 2.1
      p.vx = .9 + Math.random() * 1.5; p.vy = .3 + Math.random() * .7; p.vz = -p.z * .3
      p.hold = .8 + Math.random() * 3.2; p.low = false; p.out = false
      p.tum = Math.random() * 6; p.w = (Math.random() < .5 ? -1 : 1) * (4 + Math.random() * 5); p.tz = (Math.random() - .5) * .55
    }
    function fall(p, h, run) {
      if (p.low) { /* on the pan: the rotors keep it moving to the conveyor */
        p.vy -= 9.8 * h; p.y += p.vy * h
        var py = panY(p.x); if (p.y < py) { p.y = py; p.vy = 0 }
        if (run) { p.x += .9 * h; p.z += (p.tz - p.z) * Math.min(1, 3 * h); p.tum += p.w * .3 * h }
        if (p.x > XW + .15) p.out = true
        return
      }
      p.vy -= 9.8 * h; p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h
      if (p.x > XW - .12) { p.x = XW - .12; p.vx = -Math.abs(p.vx) * .3 }
      if (p.y < TY + BR + .02) { p.z = Math.max(-TZ + BR, Math.min(TZ - BR, p.z)); p.x = Math.max(TX + BR, p.x) } else {
        var e = along(endWay, p.x), s = along(sideWay, -Math.abs(p.z)), byEnd = e[0] > s[0], top = byEnd ? e : s
        if (p.y < top[0] + BR) {
          var nx = byEnd ? -top[1] : 0, nz = byEnd ? 0 : top[1] * (p.z < 0 ? -1 : 1), nl = Math.sqrt(1 + nx * nx + nz * nz)
          nx /= nl; nz /= nl
          var vn = p.vx * nx + p.vy / nl + p.vz * nz, dr = Math.exp(-2 * h)
          p.y = top[0] + BR
          if (vn < 0) { var bounce = vn < -.8 ? 1.3 : 1; p.vx -= vn * nx * bounce; p.vy -= vn / nl * bounce; p.vz -= vn * nz * bounce }
          p.vx *= dr; p.vy *= dr; p.vz *= dr
        }
      }
      if (p.y < RY + FR + .2) {
        if (run) p.hold -= h
        /* the bar through each shaft, seen end on: find the nearest point on it and push the bottle off */
        for (var k = -1; k < 2; k += 2) {
          var bz = Math.cos(turn), by = k * Math.sin(turn), dz = p.z - k * RZ0, dy = p.y - RY
          var t = Math.max(-FR, Math.min(FR, dz * bz + dy * by)), ox = dz - bz * t, oy = dy - by * t, d = Math.sqrt(ox * ox + oy * oy), min = BR + .015
          if (d < min) {
            if (d < .001) { ox = 0; oy = d = .001 }
            ox /= d; oy /= d; p.z += ox * (min - d); p.y += oy * (min - d)
            var sp = run ? k * RATE * t : 0, rel = (p.vz + sp * by) * ox + (p.vy - sp * bz) * oy /* speed onto the bar, which is moving too */
            if (rel < 0) { p.vz -= rel * ox * 1.25; p.vy -= rel * oy * 1.25 }
            p.vx *= Math.exp(-5 * h)
          }
        }
        /* bottles wait their turn over the gap, as they do when they bridge against each other */
        if (p.hold > 0 && p.y < RY + BR) { p.y = RY + BR; if (p.vy < 0) p.vy = run ? .5 + Math.random() * .7 : 0; if (run) p.vz += (Math.random() - .5) * .8 }
        p.vz *= Math.exp(-1.5 * h)
        if (!run) { var still = Math.exp(-14 * h); p.vx *= still; p.vy *= still; p.vz *= still }
        if (p.y < RY - .06 && p.hold <= 0) { p.low = true; p.vy = Math.min(p.vy, -.3) }
      }
      var fast = Math.sqrt(p.vx * p.vx + p.vy * p.vy + p.vz * p.vz); if (fast > .2) p.tum += p.w * Math.min(1, fast) * h
    }
    function bottles(list, dt, run) {
      var n = Math.max(1, Math.ceil(dt / .0125)), h = dt / n, i, j
      for (var s = 0; s < n; s++) {
        for (i = 0; i < list.length; i++) if (!list[i].out) fall(list[i], h, run)
        for (i = 0; i < list.length; i++) for (j = 0; j < i; j++) {
          var a = list[i], c = list[j]; if (a.low || c.low) continue
          var x = a.x - c.x, y = a.y - c.y, z = a.z - c.z, d2 = x * x + y * y + z * z
          if (d2 < .0144 && d2 > 1e-6) { var d = Math.sqrt(d2), m = (.12 - d) / d * .25; a.x += x * m; a.y += y * m; a.z += z * m; c.x -= x * m; c.y -= y * m; c.z -= z * m }
        }
      }
    }

    return { parts: b.parts,
      /* the button in the whole line, where its cable starts, and the button going in when pressed */
      stop: { g: eg, top: [EX - .07, EY + .55, EZ + .08], press: function (on) { knob.position.z = on ? -.02 : 0 } }, dropIn: dropIn, bottles: bottles,
      /* both turn inwards at the top, so the fingers draw bottles down between them */
      spin: function (dt) { turn = (turn + RATE * dt) % (Math.PI * 2); rotors.forEach(function (r) { r.o.rotation.x = -r.k * turn }) },
      /* fingers flat, so both rotors show them while the pit is apart */
      level: function () { rotors.forEach(function (r) { r.o.rotation.x = 0 }) } }
  }

  /* ---------- the trommel: a turning drum screen on four wheels, with one motor and one guide wheel ----------
     Line space: x along the flow, z < 0 is the side of the mesh screens, z > 0 the side of the boxes.
     T.x0 and T.x1 are the ends of the drum, T.y its centre line, T.r its radius. The rails sit at height T.rail. */
  function trommel(g, frameG, T, mat, shells, drumMat) {
    var b = sectionBuilder(mat, shells), i
    var X0 = T.x0, X1 = T.x1, Y = T.y, R = T.r, END = .65, RT = T.rail + .15, RZ = 1.0
    var rings = [X0 + END / 2, X1 - END / 2], RR = R + .07
    var spin = new THREE.Group(); spin.position.y = Y; g.add(spin)
    /* an open tube lying along the belt */
    function tube(parent, r, len, m, x, seg) { var o = add(parent, new THREE.CylinderGeometry(r, r, len, seg || 56, 1, true), m, x, 0, 0); o.rotation.z = Math.PI / 2; return o }
    /* a flat ring standing across the belt */
    function flange(parent, r0, r1, m, x, t) {
      var sh = new THREE.Shape(); sh.absarc(0, 0, r1, 0, Math.PI * 2, false)
      var h = new THREE.Path(); h.absarc(0, 0, r0, 0, Math.PI * 2, true); sh.holes.push(h)
      var o = add(parent, new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 40 }), m, x - t / 2, 0, 0); o.rotation.y = Math.PI / 2; return o
    }
    function plate(parent, pts, t, m, z) {
      var sh = new THREE.Shape(); pts.forEach(function (q, n) { n ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1]) })
      return add(parent, new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }), m, 0, 0, z - t / 2)
    }
    function quad(parent, m, a, c, d, e) {
      var geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute([].concat(a, c, d, a, d, e), 3)); geo.computeVertexNormals()
      return add(parent, geo, m, 0, 0, 0)
    }
    function own(part, name, color) { var m = part.mats[name] = new THREE.MeshStandardMaterial({ color: color, roughness: .65, metalness: .25, side: THREE.DoubleSide }); return m }

    /* --- the turning drum, kept in one piece */
    var drum = b.part('drum', 'Drum', 'pic', 'Perforated in the middle, plain steel at both ends, with a bright worn band between two rims round each end, where the wheels run. The size and number of holes are estimated.',
      'Turns on its two end rings. The spiral inside moves the bottles along, while caps, labels and dirt are thrown out through the holes.',
      'Holes blocked with labels or bags, cracks between holes, and loose rim bolts. On the rings: grooves, flat spots, cracked welds, and oil or dirt that makes the drive wheels slip.')
    var PX = X0 + END, PL = (X1 - X0 - 2 * END) / 3
    var dg = drum.piece(spin, [0, 2.1, 0], [(X0 + X1) / 2, 0, -R])
    drum.mats.holes = drumMat(); shells.push(drum.mats.holes)
    var plain = own(drum, 'plain', 0x4a5558); shells.push(plain)
    for (i = 0; i < 3; i++) {
      tube(dg, R - .01, PL, drum.mats.holes, PX + PL * (i + .5))
      if (i) flange(dg, R - .01, R + .035, drum.mat('steelL'), PX + PL * i, .06)
    }
    rings.forEach(function (x) {
      tube(dg, R, END - .02, plain, x)
      ;[-1, 1].forEach(function (f) { flange(dg, R, R + .06, drum.mat('steelL'), x + f * (END / 2 - .03), .03) })
      flange(dg, R + .005, RR, drum.mat('chrome'), x, .25)
      ;[-1, 1].forEach(function (f) { flange(dg, R + .005, RR + .07, drum.mat('steelL'), x + f * .135, .02) })
    })

    /* --- the spiral: a strip standing on edge round the inside of the drum. The drum turns the bottom of the wall
       towards z < 0, and the strip winds the other way, so it pushes what lies at the bottom towards the outlet. */
    var PITCH = 1.04, DEPTH = .3, RATE = 1.6, SX0 = X0 + .08, SX1 = X1 - END + .05, angle = 0
    var spiral = b.part('spiral', 'Spiral', 'con', 'Confirmed on site: a spiral channel runs along the inside of the drum. Site photos show only a dark edge just inside the outlet, which may be the end of it. Its height, the distance between turns and where it starts are assumed.',
      'Guides the bottles from the feed end to the outlet as the drum turns, and keeps them tumbling so that trash is thrown out through the holes.',
      'Bags, strapping and wire wrapped round it, bent or worn edges, and broken welds where it meets the drum. If bottles stay in the drum too long, look here first.')
    var sg = spiral.piece(spin, [0, 4.5, 0], [(SX0 + SX1) / 2, R - .1, 0]), sm = own(spiral, 'flight', 0x8b979d)
    ;(function () {
      var N = 220, pos = [], idx = [], ro = R - .015, ri = R - DEPTH, h = .012
      /* back, front and inner edge, each with its own corners so the edges stay crisp */
      ;[[[ro, -h], [ri, -h]], [[ro, h], [ri, h]], [[ri, -h], [ri, h]]].forEach(function (face) {
        var base = pos.length / 3
        for (var n = 0; n <= N; n++) {
          var x = SX0 + (SX1 - SX0) * n / N, f = -Math.PI * 2 * (x - X0) / PITCH
          face.forEach(function (c) { pos.push(x + c[1], c[0] * Math.cos(f), c[0] * Math.sin(f)) })
          if (n) { var k = base + n * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1) }
        }
      })
      var geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals()
      add(sg, geo, sm, 0, 0, 0)
    })()

    /* --- wheels and drives */
    var WR = .13, WY = Y - Math.sqrt(Math.pow(RR + WR, 2) - RZ * RZ)
    var TYRE = 0x5f8048
    function wheel(p, n, k) {
      var x = rings[n], q = p.piece(g, [n ? .35 : -.35, .75, k * .75]), cast = own(p, 'cast', 0x6f7478)
      rod(q, WR, .15, own(p, 'pu', TYRE), x, WY, k * RZ, 28)
      rod(q, WR - .03, .156, p.mat('steelL'), x, WY, k * RZ, 24)
      rod(q, .024, .56, p.mat('chrome'), x, WY, k * RZ, 12)
      /* a flange bearing on the outside of each holder plate */
      ;[-1, 1].forEach(function (f) {
        box(q, .025, .2, .11, cast, x + f * .213, WY, k * RZ)
        rod(q, .055, .05, cast, x + f * .235, WY, k * RZ, 20)
        ;[-.078, .078].forEach(function (dy) { rod(q, .013, .03, p.mat('steelL'), x + f * .235, WY + dy, k * RZ, 6) })
      })
    }
    var drive = b.part('drivewheels', 'Drive wheel', 'con', 'Confirmed on site: the motor turns only the wheel beside it, at the feed end on the left-hand side (the side of the mesh screens). The wheel itself is hidden in the photos, so its size is assumed.',
      'Presses on the bright band and turns the drum by friction. It is the only driven wheel; the other three turn freely.', 'Worn, split or glazed polyurethane, and the wheel slipping while the motor runs. If it slips, the drum stops even though the motor is running.')
    wheel(drive, 0, -1)

    var carry = b.part('supportwheels', 'Support wheels', 'pic', 'The bearings of the left-hand one at the outlet show in the video of 22 December 2026, one each side of its holder. The two on the right-hand side are hidden; one at each end is assumed. Worn right-hand polyurethane wheels were replaced in November 2025 (work order 1049).',
      'Carry the weight of the drum with the drive wheel, one near each corner.', 'Worn or split polyurethane, flat spots, noisy bearings, loose bearing bolts and missing grease.')
    wheel(carry, 1, -1); wheel(carry, 0, 1); wheel(carry, 1, 1)

    /* the guide wheel lies flat against the drum, between the two rims, on a post with a Y-shaped head */
    var guide = b.part('guidewheels', 'Guide wheel', 'pic', 'Site video of 22 December 2026. There is one, at the outlet end on the left-hand side (the side of the mesh screens). Part number 1000. A worn one was replaced on 28 April 2026 (work order 1134).',
      'Runs between the two rims on the drum and stops the drum sliding endways. It does not carry weight.',
      'Worn edge, wobble, noise, loose bearing bolts, and rims worn sharp where it touches. New wheels needed extra holes drilled to fit the holder, so check that before fitting.')
    var gq = guide.piece(g, [.75, .35, -2.0], [rings[1], Y - .15, -RR - .16]), GX = rings[1], GY = Y - .15, GZ = -(RR + .1), gb = guide.mat('blue'), gc = own(guide, 'cast', 0x6f7478)
    round(gq, .12, .05, own(guide, 'pu', TYRE), GX, GY, -(RR + .037), 36)
    round(gq, .108, .056, guide.mat('steelL'), GX, GY, -(RR + .037), 32)
    round(gq, .026, .2, guide.mat('chrome'), GX, GY, -(RR + .12), 16)
    box(gq, .13, GY - .17 - RT, .1, gb, GX, (RT + GY - .17) / 2, GZ + .05)
    box(gq, .26, .02, .2, gb, GX, RT + .01, GZ + .05)
    plate(gq, [[-.13, .06], [-.13, -.04], [-.05, -.15], [-.05, -.27], [.05, -.27], [.05, -.15], [.13, -.04], [.13, .06]].map(function (v) { return [GX + v[0], GY + v[1]] }), .016, gb, GZ - .008)
    ;[-1, 1].forEach(function (f) {
      box(gq, .012, .14, .035, gb, GX + f * .091, GY - .097, GZ - .03).rotation.z = -f * .63
      box(gq, .012, .13, .035, gb, GX + f * .047, GY - .215, GZ - .03)
    })
    plate(gq, [[-.12, 0], [-.105, .022], [0, .068], [.105, .022], [.12, 0], [.105, -.022], [0, -.068], [-.105, -.022]].map(function (v) { return [GX + v[0], GY + v[1]] }), .022, gc, GZ - .027)
    round(gq, .058, .03, gc, GX, GY, GZ - .045, 28); round(gq, .042, .036, guide.mat('steelL'), GX, GY, GZ - .046, 24)
    ;[-.095, .095].forEach(function (dx) { round(gq, .014, .03, guide.mat('steelL'), GX + dx, GY, GZ - .045, 6) })

    var hold = b.part('holders', 'Wheel holders', 'pic', 'Two blue plates at each corner with the wheel between them, and a short post beside it. At the outlet on the left-hand side the taller post of the guide wheel stands there instead.',
      'Hold the wheel shafts at the right height and distance from the drum.', 'Loose bolts, cracked plates, and wheels that no longer line up with the band.')
    ;[-1, 1].forEach(function (k) {
      rings.forEach(function (x, n) {
        var hg = hold.piece(frameG, [n ? .35 : -.35, .3, k * 1.15]), post = !(n && k < 0)
        if (post) box(hg, .14, .72, .03, hold.mat('blue'), x, RT + .36, k * (RZ + .2))
        ;[-1, 1].forEach(function (f) {
          if (post) box(hg, .02, .72, .1, hold.mat('blue'), x + f * .07, RT + .36, k * (RZ + .16))
          box(hg, .02, .34, .3, hold.mat('blue'), x + f * .19, RT + .17, k * (RZ - .01))
        })
        box(hg, .42, .02, .34, hold.mat('blue'), x, RT + .01, k * (RZ - .01))
      })
    })

    var mot = b.part('motors', 'Drive motor and gearbox', 'pic', 'Site photo of 22 December 2026: one motor, at the feed end on the left-hand side (the side of the mesh screens), leaning back towards the pit conveyor. It is drawn like the motors on the belts, which it resembles; the make and size are not readable.',
      'Turns the drive wheel (M2).', 'Heat, noise, oil leaks and loose mounting bolts. It is the only motor on the drum, so if it stops the whole drum stops.')
    var mq = mot.piece(g, [-.7, .95, -1.75]), tilt = new THREE.Group(), turn = new THREE.Group()
    tilt.position.set(rings[0] - .4, WY, -RZ); tilt.rotation.set(-.2, 0, .5); turn.rotation.y = Math.PI / 2; turn.scale.setScalar(.9)
    mq.add(tilt); tilt.add(turn)
    gearedMotor(mot, turn, mot, turn, 0)
    rod(mq, .03, .16, mot.mat('chrome'), rings[0] - .28, WY, -RZ, 14)

    /* --- guards and hopper */
    var GX0 = PX - .06, GX1 = X1 - END + .06
    var side = b.part('sideguards', 'Side plates', 'pic', 'A large blue plate on each side of the drum, leaning out at the top.',
      'Catch what comes out through the holes and lead it down into the collection hopper. They also keep people away from the drum.', 'Both fitted and bolted before the drum turns, and no dirt packed behind them.')
    var blue = side.mats.bp = mat.bp.clone(); blue.side = THREE.DoubleSide; shells.push(blue)
    ;[-1, 1].forEach(function (k) {
      var pg = side.piece(frameG, k < 0 ? [0, -.95, -3.1] : [0, .5, 2.35])
      var z0 = k * (R + .06), z1 = k * (R + .36), y0 = RT + .02, y1 = RT + .24, y2 = Y + .42
      quad(pg, blue, [GX0, y0, z0], [GX1, y0, z0], [GX1, y1, z0], [GX0, y1, z0])
      quad(pg, blue, [GX0, y1, z0], [GX1, y1, z0], [GX1, y2, z1], [GX0, y2, z1])
      box(pg, GX1 - GX0, .03, .06, blue, (GX0 + GX1) / 2, y2, z1 - k * .02)
      ;[GX0, GX1].forEach(function (x) { quad(pg, blue, [x, y1, z0], [x, y2, z1], [x, y2, z1 - k * .06], [x, y1, z0 - k * .05]) })
    })

    var hop = b.part('collect', 'Collection hopper', 'pic', 'Blue, sloping in under the drum. Short chains hang along its lower edge on the boxes side: I do not know what they are for.',
      'Gathers what falls through the drum and drops it into the boxes below.', 'Rubbish built up on the slopes, holes, and full boxes underneath.')
    var hb = hop.mats.bp = mat.bp.clone(); hb.side = THREE.DoubleSide; shells.push(hb)
    var hg2 = hop.piece(frameG, [0, .95, 0]), hy = RT - .03, ly = RT - .36, hz = RZ - .16, lz = .42, hx0 = GX0 + .02, hx1 = GX1 - .02, lx0 = GX0 + .3, lx1 = GX1 - .3
    ;[-1, 1].forEach(function (k) { quad(hg2, hb, [hx0, hy, k * hz], [hx1, hy, k * hz], [lx1, ly, k * lz], [lx0, ly, k * lz]) })
    quad(hg2, hb, [hx0, hy, -hz], [hx0, hy, hz], [lx0, ly, lz], [lx0, ly, -lz])
    quad(hg2, hb, [hx1, hy, -hz], [hx1, hy, hz], [lx1, ly, lz], [lx1, ly, -lz])
    ;[.15, .5, .85].forEach(function (f) { add(hg2, new THREE.CylinderGeometry(.012, .012, .3, 6), hop.mat('steelL'), hx0 + (hx1 - hx0) * f, RT - .42, RZ - .14) })

    /* --- frame */
    var FX0 = X0 - .95, FX1 = X1 + .12, LX = [rings[0] + .02, rings[1] - .02]
    var fr = b.part('frame', 'Frame beams', 'pic', 'A blue channel along each side. They run on past the drum at the feed end to carry the chute posts. The two cross beams are assumed.',
      'Carry the drum, wheels, motor and side plates.', 'Cracks near the legs, loose bolts and rust.')
    var fg = fr.piece(frameG, [0, 0, 0])
    ;[-1, 1].forEach(function (k) {
      box(fg, FX1 - FX0, .3, .03, fr.mat('blue'), (FX0 + FX1) / 2, T.rail, k * (RZ + .1))
      ;[-1, 1].forEach(function (f) { box(fg, FX1 - FX0, .025, .16, fr.mat('blue'), (FX0 + FX1) / 2, T.rail + f * .1375, k * (RZ + .03)) })
      LX.forEach(function (x) { [-.16, 0, .16].forEach(function (dx) { [-.08, .08].forEach(function (dy) { round(fg, .026, .03, fr.mat('steelL'), x + dx, T.rail + dy, k * (RZ + .125), 8) }) }) })
    })
    LX.forEach(function (x) { box(fg, .1, .14, 2 * RZ, fr.mat('blue'), x, T.rail - .05, 0) })

    var legs = b.part('tlegs', 'Legs and bracing', 'pic', 'Four blue posts with corner plates at the top, cross-braced at each end.',
      'Hold the trommel up, high enough for the boxes to go under it.', 'Loose floor bolts, forklift damage, bent bracing and rust at the feet.')
    var lg = legs.piece(frameG, [0, -2.0, 0]), LH = T.rail - .15
    LX.forEach(function (x) {
      ;[-1, 1].forEach(function (k) {
        box(lg, .03, LH, .13, legs.mat('blue'), x, LH / 2, k * RZ)
        ;[-1, 1].forEach(function (f) { box(lg, .18, LH, .022, legs.mat('blue'), x, LH / 2, k * RZ + f * .065) })
        box(lg, .3, .03, .3, legs.mat('blue'), x, .015, k * RZ)
        plate(lg, [[x - .24, LH], [x + .24, LH], [x + .09, LH - .24], [x - .09, LH - .24]], .02, legs.mat('blue'), k * (RZ + .085))
        var br = box(lg, .05, Math.hypot(2 * RZ, LH - .25), .08, legs.mat('blue'), x + k * .03, LH / 2, 0)
        br.rotation.x = k * Math.atan2(2 * RZ, LH - .25)
      })
    })

    /* --- feed end */
    var chute = b.part('feedchute', 'Feed chute', 'pic', 'Grey steel, open at the top, with a rounded far corner, narrowing into the drum below.',
      'Catches the bottles coming off the pit conveyor and turns them into the drum.', 'Bags and strapping caught on the edges, which the photos show at the gap beside the belt. Also loose plates and worn spots.')
    var grey = own(chute, 'grey', 0x6d737a); shells.push(grey)
    var cg = chute.piece(g, [-1.35, 1.5, 0]), CW = .66, HX0 = X0 - .78, HX1 = X0 - .06, FY = Y + .62, HT = Y + 1.32
    ;[-1, 1].forEach(function (k) {
      var sh = new THREE.Shape()
      sh.moveTo(HX0 + .12, FY); sh.lineTo(HX0 - .02, HT - .3); sh.lineTo(HX1 - .26, HT); sh.quadraticCurveTo(HX1, HT, HX1, HT - .3); sh.lineTo(HX1, FY)
      add(cg, new THREE.ExtrudeGeometry(sh, { depth: .02, bevelEnabled: false, curveSegments: 14 }), grey, 0, 0, k * CW - .01)
      box(cg, HX1 - HX0 - .1, .025, .07, chute.mat('steelL'), (HX0 + HX1) / 2 + .06, FY, k * (CW + .03))
      plate(cg, [[HX0 + .12, FY], [HX1, FY], [HX1 + .1, FY - .06], [HX1 + .1, Y - .45], [HX1 - .08, Y - .45]], .02, grey, k * CW)
    })
    /* rounded far end, and the sloping bottom */
    var bend = [[HX1, FY], [HX1, HT - .3], [HX1 - .03, HT - .17], [HX1 - .1, HT - .07], [HX1 - .2, HT - .02]]
    for (i = 1; i < bend.length; i++) quad(cg, grey, [bend[i - 1][0], bend[i - 1][1], -CW], [bend[i - 1][0], bend[i - 1][1], CW], [bend[i][0], bend[i][1], CW], [bend[i][0], bend[i][1], -CW])
    quad(cg, grey, [HX0 + .12, FY, -CW], [HX0 + .12, FY, CW], [HX1 - .08, Y - .45, CW], [HX1 - .08, Y - .45, -CW])
    quad(cg, grey, [HX1 - .08, Y - .45, -CW], [HX1 - .08, Y - .45, CW], [HX1 + .16, Y - .6, CW], [HX1 + .16, Y - .6, -CW])

    var posts = b.part('chuteposts', 'Chute posts', 'pic', 'A blue post each side, bent part way up, standing on the frame beams.',
      'Hold the feed chute in place in front of the drum.', 'Loose bolts at the foot and where the chute is fixed on.')
    ;[-1, 1].forEach(function (k) {
      var pg = posts.piece(frameG, [-1.15, .45, k * .6]), px = X0 - .62, y1 = Y - .1, y2 = FY + .02
      var low = box(pg, .2, Math.hypot(.2, y1 - RT), .06, posts.mat('blue'), px + .1, (RT + y1) / 2, k * (CW + .16)); low.rotation.z = -Math.atan2(.2, y1 - RT)
      box(pg, .2, y2 - y1 + .04, .06, posts.mat('blue'), px + .2, (y1 + y2) / 2, k * (CW + .16))
      box(pg, .26, .02, .36, posts.mat('blue'), px, RT + .01, k * (CW + .24))
      box(pg, .16, .16, .14, posts.mat('blue'), px + .2, y2 - .1, k * (CW + .08))
    })

    /* --- outlet */
    var og = b.part('outguards', 'Outlet guards', 'pic', 'A grey plate with a folded top on each side, where the drum empties onto the picking belt.',
      'Keep bottles on the belt as they drop out of the drum.', 'Loose plates, and bottles or labels jammed between plate and belt.')
    var og1 = own(og, 'grey', 0x555b62)
    ;[-1, 1].forEach(function (k) {
      var q = og.piece(g, [2.9, .55, k * .5]), a = X1 + .02, c = X1 + 1.05, z = k * .64
      box(q, c - a, .3, .02, og1, (a + c) / 2, 1.38, z)
      quad(q, og1, [a, 1.53, z], [c, 1.53, z], [c - .12, 1.72, z - k * .12], [a, 1.72, z - k * .12])
    })

    return { parts: b.parts, rate: RATE, adv: PITCH / (Math.PI * 2), pitch: PITCH, end: SX1,
      spin: function (dt) { angle = (angle + RATE * dt) % (Math.PI * 2); spin.rotation.x = angle }, level: function () { spin.rotation.x = 0 },
      /* how far past the last turn of the spiral a point is (0 to 1), a = angle up the wall from the bottom */
      gap: function (x, a) { var f = (x - X0) / PITCH - (angle - Math.PI - a) / (Math.PI * 2); return f - Math.floor(f) } }
  }

  /* ---------- picking belt: level, from the trommel to the bottom of the hopper conveyor ----------
     B: { x0, x1, y, w } ends of the belt, height of its top, width.
     The motor is at the discharge end on the side of the mesh screens (z < 0), so k = -1 comes first. */
  function pickingBelt(g, B, mat, shells) {
    var b = sectionBuilder(mat, shells), i, w = B.w, Y = B.y, mid = (B.x0 + B.x1) / 2, SIDES = [-1, 1]
    var R = .11, T = .03, RO = R + T, YC = Y - RO, XT = B.x0 + RO, XH = B.x1 - RO, side = w / 2 + .05, out = w / 2 + .17
    function shape(parent, sh, t, m, z) { return add(parent, new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }), m, 0, 0, z - t / 2) }

    var belt = b.part('belt', 'Belt', 'mod', 'The belt surface does not show clearly in the photos. Flat, with no cleats, is carried over from the earlier model. New joint staples were fitted on one of the three belts in April 2026; the record does not say which.',
      'Carries what comes out of the trommel past the pickers and drops the good bottles onto the hopper conveyor.',
      'Tracking, tension, cuts and torn edges. Check the joint for lifted or missing staples.')
    var bg = belt.piece(g, [0, 1.7, 0], [mid, Y, -w / 2])
    function loop(rad, path) {
      path.absarc(XT, YC, rad, Math.PI / 2, Math.PI * 1.5, false)
      path.absarc(XH, YC, rad, -Math.PI / 2, Math.PI / 2, false)
      path.closePath()
      return path
    }
    var ring = loop(RO, new THREE.Shape())
    ring.holes.push(loop(R, new THREE.Path()))
    add(bg, new THREE.ExtrudeGeometry(ring, { depth: w, bevelEnabled: false, curveSegments: 16 }), belt.mat('belt'), 0, 0, -w / 2)
    var top = add(bg, new THREE.PlaneGeometry(XH - XT, w), belt.mat('beltTop'), mid, Y + .003, 0); top.rotation.x = -Math.PI / 2
    /* the joint travels round with the belt */
    var joint = new THREE.Group(), run = XH - XT, arc = Math.PI * RO, P = 2 * run + 2 * arc
    bg.add(joint)
    box(joint, .13, .01, w - .02, belt.mat('black'), 0, 0, 0)
    for (i = 0; i < 18; i++) box(joint, .12, .02, .02, belt.mat('steelL'), 0, .008, -w / 2 + .06 + i * (w - .12) / 17)
    var conv = { off: 0, hold: false }
    conv.place = function () {
      var q = ((conv.off % P) + P) % P, rr = RO + .006, a
      if (q < run) { joint.position.set(XT + q, YC + rr, 0); joint.rotation.z = 0 }
      else if (q < run + arc) { a = (q - run) / RO; joint.position.set(XH + rr * Math.sin(a), YC + rr * Math.cos(a), 0); joint.rotation.z = -a }
      else if (q < 2 * run + arc) { joint.position.set(XH - (q - run - arc), YC - rr, 0); joint.rotation.z = Math.PI }
      else { a = (q - 2 * run - arc) / RO; joint.position.set(XT - rr * Math.sin(a), YC - rr * Math.cos(a), 0); joint.rotation.z = Math.PI - a }
    }
    conv.update = function (dt, on, v) { if (on && !conv.hold) { conv.off = (conv.off + v * dt) % P; conv.place() } }
    conv.park = function () { conv.off = run * .3; conv.place() }
    conv.place()

    var table = b.part('table', 'Conveyor table', 'asm', 'Hidden under the belt. Assumed to be a flat steel bed like the one on the pit conveyor.',
      'Holds the belt flat while the pickers work.', 'Bottles and caps packed under the belt, sharp or worn edges, and rust.')
    var tg = table.piece(g, [0, .85, 0], [mid + 1.2, Y - .05, -w / 2])
    box(tg, run - .5, .02, w - .04, table.mat('steelL'), mid, Y - T - .015, 0)
    SIDES.forEach(function (k) { box(tg, run - .5, .06, .02, table.mat('steelL'), mid, Y - T - .05, k * (w / 2 - .03)) })

    var fr = b.part('frame', 'Side frames', 'pic', 'A blue channel along each side, under the grey side walls. The cross members between them are assumed.',
      'Carry the table, rollers, side walls and motor.', 'Rust, bent sections, cracked welds and loose bolts.')
    SIDES.forEach(function (k) {
      var f = fr.piece(g, [0, 0, k * .7])
      box(f, B.x1 - B.x0 - .06, .3, .04, fr.mat('blue'), mid, Y - .17, k * side)
      SIDES.forEach(function (n) { box(f, B.x1 - B.x0 - .06, .025, .09, fr.mat('blue'), mid, Y - .17 + n * .14, k * (side + .045)) })
    })
    var cg = fr.piece(g, [0, 0, 0])
    ;[.6, 3, 5.4, 7.8].forEach(function (x) { box(cg, .08, .07, w + .06, fr.mat('blue'), B.x0 + 1 + x, YC, 0) })

    var headP = b.part('headpulley', 'Drive pulley and shaft', 'asm', 'Hidden in the photos. It has to be at the discharge end, because the motor is there. Size is assumed.',
      'The motor turns this shaft and the pulley pulls the belt along.', 'Bags, labels or wire wrapped on the shaft, and wear on the pulley face.')
    var hp = headP.piece(g, [.75, 0, 0])
    round(hp, R, w - .04, headP.mat('steelL'), XH, YC, 0)
    round(hp, .035, w + .815, headP.mat('chrome'), XH, YC, -.233, 16)
    var tailP = b.part('tailpulley', 'Tail pulley and shaft', 'asm', 'Hidden behind the end covers at the trommel end. Size is assumed.',
      'Turns the belt back at the trommel end.', 'Labels, caps and dirt from the trommel packed around it, and anything wrapped on the shaft.')
    var tp = tailP.piece(g, [-.75, 0, 0])
    round(tp, R, w - .04, tailP.mat('steelL'), XT, YC, 0)
    round(tp, .035, w + .45, tailP.mat('chrome'), XT, YC, 0, 16)

    var BH = .165, bz = w / 2 + .125
    var bear = b.part('bearings', 'Shaft bearings', 'pic', SLIDE,
      'Hold the two shafts so they turn freely. They slide along the frame so the belt can be tightened.', 'Heat, squealing, play and missing grease.')
    ;[XH, XT].forEach(function (x) { SIDES.forEach(function (k) { slideBearing(bear.piece(g, [x === XH ? .75 : -.75, 0, k * .75]), bear, x, YC, k * bz, k, BH) }) })

    var ten = b.part('tension', 'Belt tensioners', 'pic', TENSION + ' One shows behind the gearbox in the motor photo.', TENSION_JOB, TENSION_CHECK)
    ;[[XH, -1], [XT, 1]].forEach(function (q) { SIDES.forEach(function (k) { tensioner(ten.piece(g, [-q[1] * .2, 0, k * 1.15]), ten, q[0], YC, k * bz, k, q[1], BH) }) })

    var roll = b.part('rollers', 'Return rollers', 'pic', 'The end of one shows under the frame beside the button box, in a round grey bearing. The other two and their places are assumed. A roller jam was cleared in March 2026 (work order 1072); the record does not say on which belt.',
      'Hold up the empty belt on its way back underneath.', 'Each one turns freely, with no flat spots or rubbish packed around it. Listen for dry bearings.')
    var rg = roll.piece(g, [0, -.75, 0], [B.x0 + 4.2, YC - RO - .05, -w / 2 - .06])
    ;[1.7, 4.2, 7.0].forEach(function (d) {
      var x = B.x0 + d, y = YC - RO - .05
      round(rg, .05, w - .04, roll.mat('steelL'), x, y, 0, 16)
      SIDES.forEach(function (k) {
        round(rg, .062, .06, roll.mat('steelL'), x, y, k * side, 20)
        round(rg, .036, .07, roll.mat('steel'), x, y, k * side, 16)
        box(rg, .2, .025, .06, roll.mat('steelL'), x, y + .055, k * side)
      })
    })

    /* the motor leans back towards the trommel */
    var mot = b.part('motor', 'Drive motor and gearbox', 'pic', MOTOR + 'This is the one in the photo: at the discharge end, on the side of the mesh screens.',
      'Turns the drive pulley (M3). The gearbox is clamped on the end of the shaft, and the blue arm under it stops it swinging round.', MOTOR_CHECK)
    var gz = -(w / 2 + .42), lean = new THREE.Group()
    lean.position.set(XH, YC, gz); lean.rotation.z = .16; mot.piece(g, [.75, .55, -1.5]).add(lean)
    gearedMotor(mot, lean, mot, lean, .3)

    var walls = b.part('walls', 'Side walls', 'pic', 'A grey wall with a flat top edge along each side, bolted up in lengths.',
      'Keep bottles on the belt. The pickers lean against the top edge.', 'Sharp edges, loose joints, and gaps where labels and caps get under the belt.')
    walls.mats.grey = new THREE.MeshStandardMaterial({ color: 0x6d737a, roughness: .7, metalness: .15 }); shells.push(walls.mats.grey)
    SIDES.forEach(function (k) {
      var q = walls.piece(g, [0, k < 0 ? 2.75 : 2.5, k * .7]), z = k * (w / 2 + .06)
      box(q, B.x1 - B.x0, .28, .02, walls.mats.grey, mid, Y + .14, z)
      ;[.01, .28].forEach(function (y) { box(q, B.x1 - B.x0, .02, .08, walls.mats.grey, mid, Y + y, z + k * .03) })
      ;[2.5, 5, 7.5].forEach(function (d) { box(q, .03, .26, .05, walls.mat('steel'), B.x0 + d, Y + .14, z + k * .03) })
      outline(q)
    })

    var guards = b.part('guards', 'Discharge guards', 'pic', 'A tall grey plate with a rounded corner on each side, reaching over the bottom of the hopper conveyor.',
      'Keep bottles in as they drop from this belt onto the hopper conveyor.', 'Loose plates, and bottles or bags jammed where the two belts meet.')
    guards.mats.grey = new THREE.MeshStandardMaterial({ color: 0x5f656c, roughness: .7, metalness: .15 }); shells.push(guards.mats.grey)
    var gs = new THREE.Shape(), e = B.x1
    gs.moveTo(e, Y - .05); gs.lineTo(e, Y + .48); gs.lineTo(e + .85, Y + 1.3); gs.quadraticCurveTo(e + 1.06, Y + 1.46, e + 1.2, Y + 1.26); gs.lineTo(e + 1.32, Y + 1.08); gs.closePath()
    SIDES.forEach(function (k) { var q = guards.piece(g, [1.2, 1.5, k * .55]); shape(q, gs, .02, guards.mats.grey, k * (w / 2 + .17)); outline(q) })

    var covers = b.part('covers', 'End covers', 'pic', 'Dark bolted plates below the side wall at both ends. At the trommel end a blue plate with a slot shows under the cover. The slot is taken to be for tightening the belt.',
      'Cover the turning shafts at the ends of the belt.', 'All fitted and bolted before the belt runs. Dirt packed behind them.')
    ;[[-1, -1], [1, -1], [1, 1]].forEach(function (q) {
      var k = q[0], tail = q[1] < 0, c = covers.piece(g, [q[1] * 1.15, -.1, k * 1.5]), x = tail ? B.x0 + .36 : B.x1 - .36, z = k * (out + .09)
      box(c, .72, .3, .02, covers.mat('cover'), x, Y - .18, z)
      SIDES.forEach(function (n) { box(c, .02, .3, .1, covers.mat('cover'), x + n * .35, Y - .18, z - k * .05) })
      outline(c)
      if (!tail) return
      box(c, .56, .15, .02, covers.mat('blue'), x - .02, Y - .405, z - k * .02)
      box(c, .24, .03, .03, covers.mat('black'), x - .02, Y - .4, z - k * .02)
    })

    var legs = b.part('legs', 'Legs and mounting plates', 'pic', 'Blue legs with a bolted plate at the top, and a dark brace at the trommel end. Boxes hide most of them, so the number and spacing are assumed.',
      'Hold the belt level at working height.', 'Loose floor bolts, forklift damage and rust at the feet.')
    var lg = legs.piece(g, [0, -1.7, 0], [B.x0 + 1.5, .5, -w / 2 - .1]), LH = Y - .32, lz = w / 2 + .07
    ;[1.5, 3.9, 6.3, 8.7].forEach(function (d, n) {
      var x = B.x0 + d
      SIDES.forEach(function (k) {
        box(lg, .025, LH, .11, legs.mat('blue'), x, LH / 2, k * lz)
        SIDES.forEach(function (f) { box(lg, .14, LH, .02, legs.mat('blue'), x, LH / 2, k * lz + f * .055) })
        box(lg, .26, .03, .26, legs.mat('blue'), x, .015, k * lz)
        var sh = new THREE.Shape()
        ;[[-.26, LH + .27], [.26, LH + .27], [.26, LH + .02], [.09, LH - .2], [-.09, LH - .2], [-.26, LH + .02]].forEach(function (v, j) { j ? sh.lineTo(x + v[0], v[1]) : sh.moveTo(x + v[0], v[1]) })
        shape(lg, sh, .02, legs.mat('blue'), k * (w / 2 + .155))
        ;[[-.17, .2], [0, .2], [.17, .2], [-.17, .07], [.17, .07]].forEach(function (v) { round(lg, .022, .03, legs.mat('steelL'), x + v[0], LH + v[1], k * (w / 2 + .17), 6) })
        if (!n) box(lg, 1.0, .05, .04, legs.mat('steel'), x - .42, LH - .3, k * lz).rotation.z = -.62
      })
      box(lg, .08, .08, 2 * lz, legs.mat('blue'), x, .3, 0)
    })

    return { parts: b.parts, conveyor: conv }
  }

  /* ---------- hopper conveyor (incline 2): from under the end of the picking belt up to the surge hopper ----------
     Same axes as the pit conveyor. The motor is at the top on the side of the mesh screens (z < 0). */
  function hopperConveyor(c, mat, shells) {
    var b = sectionBuilder(mat, shells), gg = c.gg, g = c.g, L = c.L, w = c.w, SIDES = [-1, 1]
    var R = .17, T = .05, RO = R + T, YC = .02 - RO, XT = .12, XH = L - .1, side = w / 2 + .05, out = w / 2 + .17, run = XH - XT

    var belt = b.part('belt', 'Belt with cleats', 'rec', 'Part number 1001 is an incline conveyor belt. This belt was badly damaged in a jam on 2 March 2026 and the records say a new one was fitted by 13 April. The rows of short cleats show on the underside in the videos.',
      'Lifts the sorted bottles from the picking belt up to the surge hopper. The cleats stop them sliding back.',
      'Tracking, tension, torn edges, missing cleats, and lifted staples at the joint. Stop and clear anything trapped before it tears the belt.')
    var bg = belt.piece(gg, [0, 1.35, 0], [L * .62, .03, -w / 2])
    cleatedBelt(c, belt, bg, R, T, YC, XT, XH)
    c.joint = new THREE.Group(); bg.add(c.joint)
    staples(c.joint, belt, w)
    c.place()

    var table = b.part('table', 'Conveyor table', 'asm', 'Hidden under the belt. Assumed to be a flat steel bed like the one on the pit conveyor.',
      'The steel bed the belt slides on. It holds the belt flat under the load.', 'Bottles and debris packed under the belt, worn or sharp edges, and rust.')
    var tb = table.piece(gg, [0, .72, 0], [L * .4, -.05, -w / 2])
    box(tb, run - .6, .025, w - .04, table.mat('steelL'), L / 2, -.045, 0)
    SIDES.forEach(function (k) { box(tb, run - .6, .09, .025, table.mat('steelL'), L / 2, -.09, k * (w / 2 - .03)) })

    var fr = b.part('frames', 'Side frames', 'pic', 'A blue channel along each side, joined end to end with bolted plates. The cross members between them are assumed.',
      'Carry the table, pulleys, motor and side walls.', 'Loose bolts at the joints, rust, bent sections and cracked welds.')
    SIDES.forEach(function (k) {
      var f = fr.piece(gg, [0, 0, k * .95])
      box(f, L, .42, .05, fr.mat('blue'), L / 2, -.13, k * side)
      SIDES.forEach(function (n) { box(f, L, .03, .1, fr.mat('blue'), L / 2, -.13 + n * .2, k * (side + .05)) })
      ;[L * .47, L * .86].forEach(function (x) {
        ;[[-.2, .07], [0, .07], [.2, .07], [-.2, -.07], [0, -.07], [.2, -.07]].forEach(function (q) { round(f, .022, .03, fr.mat('steelL'), x + q[0], -.13 + q[1], k * (side + .035), 6) })
      })
    })
    var cg = fr.piece(gg, [0, 0, 0])
    ;[.13, .38, .63, .87].forEach(function (q) { box(cg, .09, .09, w + .04, fr.mat('blue'), L * q, YC, 0) })

    var headP = b.part('headpulley', 'Head pulley and drive shaft', 'asm', 'Only the end of the shaft shows. Pulley size is assumed.',
      'The top pulley. The motor turns its shaft and the pulley pulls the belt up the slope.', 'Shaft alignment, wear on the pulley face, and bags, strapping or wire wrapped on the shaft.')
    var hp = headP.piece(gg, [1.0, 0, 0])
    round(hp, R, w - .04, headP.mat('steelL'), XH, YC, 0)
    round(hp, .045, w + .9, headP.mat('chrome'), XH, YC, -.26, 16)
    var tailP = b.part('tailpulley', 'Tail pulley and shaft', 'asm', 'Hidden behind the bottom end covers. Size is assumed.',
      'The bottom pulley, where the belt turns back up.', 'Bags and strapping wrapped on the shaft, and bottles packed around it.')
    var tp = tailP.piece(gg, [-1.0, 0, 0])
    round(tp, R, w - .04, tailP.mat('steelL'), XT, YC, 0)
    round(tp, .045, w + .5, tailP.mat('chrome'), XT, YC, 0, 16)
    var BH = .2, bz = w / 2 + .135
    var bear = b.part('bearings', 'Shaft bearings', 'pic', SLIDE,
      'Hold the two shafts so they turn freely. They slide along the frame so the belt can be tightened.', 'Heat, squealing, play in the shaft and missing grease.')
    ;[XH, XT].forEach(function (x) { SIDES.forEach(function (k) { slideBearing(bear.piece(gg, [x === XH ? 1.0 : -1.0, 0, k * .75]), bear, x, YC, k * bz, k, BH) }) })

    var ten = b.part('tension', 'Belt tensioners', 'pic', TENSION, TENSION_JOB, TENSION_CHECK)
    ;[[XH, -1], [XT, 1]].forEach(function (q) { SIDES.forEach(function (k) { tensioner(ten.piece(gg, [-q[1] * .25, 0, k * 1.3]), ten, q[0], YC, k * bz, k, q[1], BH) }) })

    var mot = b.part('motor', 'Drive motor and gearbox', 'pic', MOTOR + 'It stands upright at the top, on the side of the mesh screens. Its breaker tripped and it would not start on 8 September 2026.',
      'Turns the head pulley (M4). The gearbox is clamped on the end of the shaft, and the blue arm under it stops it swinging round.', MOTOR_CHECK + 'If the breaker trips, look for a jam before resetting it.')
    var gz = -(w / 2 + .46), lean = new THREE.Group()
    lean.position.set(XH, YC, gz); lean.rotation.z = -c.ang + .05; mot.piece(gg, [.55, .95, -1.5]).add(lean)
    gearedMotor(mot, lean, mot, lean, .34)

    var ret = b.part('return', 'Return rollers and guards', 'pic', 'Two show under the belt, one low down and one just below the tall legs, with slotted grey plates each side. Strips of plastic hang from the top one in the photos. Three wheels on each is confirmed on site; their size and what they are made of are assumed.',
      'Three wheels on each shaft hold up the empty belt on its way back down. They run beside and between the rows of cleats. The plates guard them.', 'Strapping and plastic wound round the wheels or shaft, as the photos show now. All three should turn freely and line up with the gaps between the cleats.')
    var grey2 = ret.mats.grey = new THREE.MeshStandardMaterial({ color: 0x7b828a, roughness: .6, metalness: .3 })
    ;[L * .27, L * .66].forEach(function (x) { returnWheels(ret, gg, x, YC - RO, w, grey2) })

    var walls = b.part('walls', 'Side walls', 'pic', 'Tall grey walls in bolted lengths, all the way up.',
      'Keep the bottles on the belt.', 'Loose joints, bent sheets, and gaps where bottles can get under the belt.')
    walls.mats.grey = new THREE.MeshStandardMaterial({ color: 0x6d737a, roughness: .7, metalness: .15 }); shells.push(walls.mats.grey)
    SIDES.forEach(function (k) {
      var q = walls.piece(gg, [0, k < 0 ? 2.3 : 2.1, k * .75]), z = k * (w / 2 + .06)
      box(q, L - .02, .62, .02, walls.mats.grey, L / 2, .41, z)
      box(q, L - .02, .02, .07, walls.mats.grey, L / 2, .72, z + k * .03)
      ;[.25, .5, .75].forEach(function (d) { box(q, .03, .6, .06, walls.mat('steel'), L * d, .41, z + k * .03) })
      outline(q)
    })

    var hood = b.part('hood', 'Discharge hood', 'pic', 'Grey hood past the top of the belt, closed at the end and open underneath, over the edge of the hopper. Whether its top is closed does not show, so that is assumed.',
      'Turns the bottles down into the surge hopper instead of letting them fly off the end.', 'Bags and strapping hanging inside it, bottles jammed at the opening, and loose bolts.')
    hood.mats.grey = new THREE.MeshStandardMaterial({ color: 0x5f656c, roughness: .7, metalness: .15, side: THREE.DoubleSide }); shells.push(hood.mats.grey)
    var hg = hood.piece(gg, [1.75, 1.35, 0], [L + .3, .5, -w / 2 - .07]), E = L + .62, hs = new THREE.Shape(), hz = w / 2 + .08
    ;[[L - .02, .1], [E, .1], [E, .5], [E - .22, .74], [L - .02, .74]].forEach(function (q, i) { i ? hs.lineTo(q[0], q[1]) : hs.moveTo(q[0], q[1]) })
    SIDES.forEach(function (k) { add(hg, new THREE.ExtrudeGeometry(hs, { depth: .02, bevelEnabled: false }), hood.mats.grey, 0, 0, k * hz - .01) })
    box(hg, .42, .02, 2 * hz, hood.mats.grey, L + .19, .74, 0)
    box(hg, .325, .02, 2 * hz, hood.mats.grey, E - .11, .62, 0).rotation.z = -Math.atan2(.24, .22)
    box(hg, .02, .4, 2 * hz, hood.mats.grey, E, .3, 0)
    outline(hg)

    var covers = b.part('covers', 'Bottom end covers', 'pic', 'Dark plates below the side walls at the bottom end, with a slotted blue plate under them.',
      'Cover the tail shaft and its bearings.', 'Fitted and bolted before the belt runs, and no bottles or dirt packed behind them.')
    SIDES.forEach(function (k) {
      var q = covers.piece(gg, [-1.15, -.1, k * 1.7]), z = k * (out + .1)
      box(q, 1.1, .42, .02, covers.mat('cover'), .53, -.14, z)
      SIDES.forEach(function (n) { box(q, .02, .42, .1, covers.mat('cover'), .53 + n * .54, -.14, z - k * .05) })
      outline(q)
      box(q, .6, .16, .02, covers.mat('blue'), .4, -.42, z - k * .03)
      box(q, .26, .03, .03, covers.mat('black'), .4, -.42, z - k * .03)
    })

    var legs = b.part('legs', 'Legs and mounting plates', 'pic', 'A tall cross-braced pair near the top and a short pair near the bottom, each with a bolted plate where it meets the frame.',
      'Hold the conveyor up at its slope.', 'Loose floor and plate bolts, bent bracing, and forklift damage.')
    var S1 = L * .2, S2 = L * .73, lz = w / 2 + .19, lg = legs.piece(g, [0, -1.9, 0])
    legPair(c, lg, legs, S2, 0, lz); legPair(c, lg, legs, S1, 0, lz)
    var onSlope = new THREE.Group(); onSlope.position.set(c.p0[0], c.p0[1], 0); onSlope.rotation.z = c.ang; lg.add(onSlope)
    ;[S1, S2].forEach(function (x) {
      SIDES.forEach(function (k) {
        add(onSlope, new THREE.CylinderGeometry(.3, .3, .02, 8), legs.mat('blue'), x, -.2, k * (w / 2 + .165)).rotation.x = Math.PI / 2
        ;[[-.17, -.06], [0, -.03], [.17, -.06], [-.17, -.3], [.17, -.3]].forEach(function (q) { round(onSlope, .028, .03, legs.mat('steelL'), x + q[0], q[1], k * (w / 2 + .185), 6) })
      })
    })

    return b.parts
  }

  /* ---------- surge hopper and split chute, between the hopper conveyor and the two balers ----------
     H: { x, w, top, z } middle, length along the line, height of the rim, half the width across the line.
     rimY, rimZ: where each leg of the chute ends, over a baler's own hopper. z > 0 is the boxes side.
     chuteG is the group of the chute, so it can still be picked on its own in the whole line. */
  function surgeHopper(g, chuteG, H, rimY, rimZ, mat, shells) {
    var b = sectionBuilder(mat, shells), SIDES = [-1, 1], X = H.x, HW = H.w / 2, HZ = H.z, IN = .17
    var Y2 = H.top, Y1 = Y2 - .55, Y0 = Y1 - .5, LW = HW - IN, LZ = HZ - IN
    function grey(p, name, color) { var m = p.mats[name] = new THREE.MeshStandardMaterial({ color: color, roughness: .6, metalness: .3, side: THREE.DoubleSide }); return m }
    function quad(parent, m, a, c, d, e) {
      var geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute([].concat(a, c, d, a, d, e), 3)); geo.computeVertexNormals()
      return add(parent, geo, m, 0, 0, 0)
    }
    /* four plates between two rectangles, one above the other */
    function band(parent, m, x0, z0, y0, x1, z1, y1) {
      SIDES.forEach(function (k) {
        quad(parent, m, [X - x0, y0, k * z0], [X + x0, y0, k * z0], [X + x1, y1, k * z1], [X - x1, y1, k * z1])
        quad(parent, m, [X + k * x0, y0, -z0], [X + k * x0, y0, z0], [X + k * x1, y1, z1], [X + k * x1, y1, -z1])
      })
    }

    var body = b.part('body', 'Hopper body', 'pic', 'Grey plates bolted together at the corners: straight at the top, sloping in below. Three diamond patterns of small holes show on the boxes side and none on the side of the mesh screens. An invoice from February 2026 mentions correcting the sound of a hopper, without saying which one.',
      'Holds bottles from the line while a baler is pressing or being tied, so the line can keep running. There is no level sensor: the operator watches how full it is.',
      'Bottles bridged across the inside, strapping and plastic hanging over the rim (the photos show some at the conveyor end), loose corner bolts, and worn or cracked plates.')
    var bm = grey(body, 'grey', 0x5b646d), bg = body.piece(g, [0, 1.75, 0], [X, Y1 + .1, HZ]); shells.push(bm)
    band(bg, bm, HW, HZ, Y1, HW, HZ, Y2)
    band(bg, bm, LW, LZ, Y0, HW, HZ, Y1)
    outline(bg)
    SIDES.forEach(function (k) {
      box(bg, H.w + .04, .04, .05, bm, X, Y2, k * HZ); box(bg, .05, .04, 2 * HZ, bm, X + k * HW, Y2, 0)
      box(bg, 2 * LW + .16, .03, .1, bm, X, Y0 + .015, k * (LZ + .04)); box(bg, .1, .03, 2 * LZ, bm, X + k * (LW + .04), Y0 + .015, 0)
      SIDES.forEach(function (n) {
        box(bg, .05, Y2 - Y1, .05, bm, X + n * HW, (Y1 + Y2) / 2, k * HZ)
        for (var i = 0; i < 4; i++) round(bg, .018, .02, body.mat('steelL'), X + n * (HW - .06), Y1 + .08 + i * .13, k * (HZ + .012), 6)
      })
    })
    var holes = []
    ;[-.72, 0, .72].forEach(function (d) {
      for (var i = -5; i <= 5; i++) for (var j = -5; j <= 5; j++) if (Math.abs(i) + Math.abs(j) <= 5) holes.push([X + d + i * .043, Y1 + .28 + j * .043])
    })
    body.mats.hole = new THREE.MeshBasicMaterial({ color: 0x0d0f11 })
    var dots = new THREE.InstancedMesh(new THREE.CircleGeometry(.015, 8), body.mats.hole, holes.length), o = new THREE.Object3D()
    holes.forEach(function (q, i) { o.position.set(q[0], q[1], HZ + .006); o.updateMatrix(); dots.setMatrixAt(i, o.matrix) })
    dots.frustumCulled = false; bg.add(dots)

    /* the frame: rails under the hopper, corner posts of folded plate, bracing */
    var PX = LW + .05, PZ = LZ + .05, RY = Y0 - .11
    var rail = b.part('rails', 'Top frame', 'pic', 'Grey beams under the bolted edge of the hopper, with a row of bolts along them.',
      'Carries the hopper and ties the four posts together.', 'Missing or loose bolts along the edge, and cracks at the corners.')
    var rm = grey(rail, 'grey', 0x69737d), rg = rail.piece(g, [0, .8, 0])
    SIDES.forEach(function (k) {
      box(rg, 2 * PX, .2, .03, rm, X, RY, k * PZ); box(rg, 2 * PX, .03, .1, rm, X, RY - .1, k * (PZ - .05))
      box(rg, .03, .2, 2 * PZ, rm, X + k * PX, RY, 0); box(rg, .1, .03, 2 * PZ, rm, X + k * (PX - .05), RY - .1, 0)
      for (var i = 0; i < 8; i++) round(rg, .02, .03, rail.mat('steelL'), X - PX + .5 + i * (2 * PX - 1) / 7, RY + .05, k * (PZ + .02), 6)
      for (i = 0; i < 6; i++) rod(rg, .02, .03, rail.mat('steelL'), X + k * (PX + .02), RY + .05, -PZ + .5 + i * (2 * PZ - 1) / 5, 6)
    })

    var chute = b.part('chute', 'Split chute', 'pic', 'Two dark sloping troughs under the hopper, back to back, one to each side. In this model they are longer than the real ones, because the balers stand further apart here.',
      'Splits the bottles left and right, into the hopper of baler A or baler B. They slide down by their own weight.',
      'Bottles or cardboard hung up on the slope, bent plates, and gaps where the chute meets the baler\u2019s hopper. A blockage starves that baler while this hopper still shows full.')
    var cm = grey(chute, 'grey', 0x3d444b); shells.push(cm)
    ;[1, -1].forEach(function (k) {
      var CW = PX - .36, ya = Y0 - .28, za = .02, zb = rimZ, yb = rimY, h0 = .1, h1 = .42
      var q = chute.piece(chuteG, [0, -.25, k * 1.55], [X, (ya + yb) / 2, k * (za + zb) / 2])
      quad(q, cm, [X - CW, ya, k * za], [X + CW, ya, k * za], [X + CW, yb, k * zb], [X - CW, yb, k * zb])
      SIDES.forEach(function (n) {
        var x = X + n * CW, zm = za + (zb - za) * .3, ym = ya + (yb - ya) * .3
        quad(q, cm, [x, ya, k * za], [x, ym, k * zm], [x, ym + h1, k * zm], [x, ya + h0, k * za])
        quad(q, cm, [x, ym, k * zm], [x, yb, k * zb], [x, yb + h1 * .8, k * zb], [x, ym + h1, k * zm])
      })
      outline(q)
    })

    var posts = b.part('posts', 'Corner posts', 'pic', 'Four grey posts of folded plate, wide at the top and narrower towards the floor. The floor plates are assumed.',
      'Hold the hopper up, high enough for both chutes to drain.', 'Loose floor and top bolts, forklift damage, and rust at the feet.')
    var pm = grey(posts, 'grey', 0x69737d)
    ;[[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(function (c) {
      var q = posts.piece(g, [c[0] * .75, -.75, c[1] * .45], [X + c[0] * (PX - .1), Y0 * .4, c[1] * (PZ + .03)]), x = X + c[0] * (PX + .03), z = c[1] * (PZ + .03), t = .36, f = .2, yt = Y0 - .01
      quad(q, pm, [x, 0, z], [x - c[0] * f, 0, z], [x - c[0] * t, yt, z], [x, yt, z])
      quad(q, pm, [x, 0, z], [x, 0, z - c[1] * f], [x, yt, z - c[1] * t], [x, yt, z])
      outline(q)
      box(q, .34, .03, .34, posts.mats.grey, x - c[0] * .1, .015, z - c[1] * .1)
      ;[-.1, -.24].forEach(function (d) { round(q, .02, .03, posts.mat('steelL'), x + c[0] * d, RY - .02, z, 6); rod(q, .02, .03, posts.mat('steelL'), x, RY - .02, z + c[1] * d, 6) })
    })

    var brace = b.part('bracing', 'Cross bracing', 'pic', 'A bolted cross between the posts at the conveyor end. The same cross at the other end is assumed.',
      'Stops the tall frame from swaying.', 'Loose centre and end bolts, and bent bars.')
    var gm = grey(brace, 'grey', 0x7a848e), by0 = .75, by1 = 2.95
    SIDES.forEach(function (k) {
      var q = brace.piece(g, [k * 1.75, -.75, 0]), x = X + k * (PX - .02), dz = 2 * (PZ - .1)
      SIDES.forEach(function (n) { box(q, .04, Math.hypot(dz, by1 - by0), .1, gm, x + n * .025, (by0 + by1) / 2, 0).rotation.x = n * Math.atan2(dz, by1 - by0) })
      rod(q, .03, .12, brace.mat('steelL'), x, (by0 + by1) / 2, 0, 8)
    })

    return { parts: b.parts }
  }

  /* ---------- electrical panel and button box, under and on the picking belt near the hopper conveyor ----------
     B is the picking belt. Both are on the boxes side (z > 0). The cabinet opens towards the trommel (x-). */
  function electrics(g, B, mat, shells) {
    var b = sectionBuilder(mat, shells), i, SIDES = [-1, 1]
    var LX = B.x0 + 8.7, X1 = LX - .3, X0 = X1 - .3, Z1 = .44, Z0 = Z1 - .5, Y0 = .06, Y1 = .74, YM = (Y0 + Y1) / 2, XM = (X0 + X1) / 2, ZM = (Z0 + Z1) / 2, t = .012

    var cab = b.part('cabinet', 'Panel cabinet', 'pic', 'Pale grey steel cabinet standing under the picking belt, beside the last leg before the hopper conveyor. The panel was checked and its breakers reset in October 2026 (work order 1267).',
      'Holds the breakers and motor starters for the sorting line and keeps water, dust and hands out.',
      'Door shut and locked, no water or bottles around it, and cable entries sealed. Only an electrician should work inside.')
    var cm = own(cab, 'paint', 0xb4b1a9), cg = cab.piece(g, [0, 0, 0], [XM, .2, Z1])
    box(cg, t, Y1 - Y0, Z1 - Z0, cm, X1, YM, ZM)
    ;[Z0, Z1].forEach(function (z) { box(cg, X1 - X0, Y1 - Y0, t, cm, XM, YM, z) })
    ;[Y0, Y1].forEach(function (y) { box(cg, X1 - X0, t, Z1 - Z0 + t, cm, XM, y, ZM) })
    ;[Z0 + .02, Z1 - .02].forEach(function (z) { box(cg, t, Y1 - Y0, .04, cm, X0, YM, z) })
    outline(cg)
    SIDES.forEach(function (k) { box(cg, X1 - X0, .05, .05, cab.mat('steel'), XM, .03, ZM + k * .2) })

    var door = b.part('door', 'Panel door', 'pic', 'Two locks on the edge. It is standing open in the video while the red light on the cabinet is lit, so it is drawn open here.',
      'Closes the cabinet.', 'Closed, both locks turned, and a clean unbroken seal. A door left open lets in dirt and water and leaves live parts within reach.')
    var hinge = new THREE.Group(), dg = door.piece(g, [-.62, -.02, .3])
    hinge.position.set(X0 - .012, YM, Z1); hinge.rotation.y = 1.1; dg.add(hinge)
    var dm = own(door, 'paint', 0xbbb8b1), DW = Z1 - Z0
    box(hinge, .018, Y1 - Y0, DW, dm, -.009, 0, -DW / 2)
    SIDES.forEach(function (k) { box(hinge, .02, .02, DW - .04, dm, .008, k * ((Y1 - Y0) / 2 - .02), -DW / 2); rod(hinge, .013, .012, door.mat('black'), -.021, k * .2, -DW + .05, 16) })
    box(hinge, .02, Y1 - Y0 - .04, .02, dm, .008, 0, -DW + .02)
    outline(hinge)

    var gear = b.part('gear', 'Breakers and motor starters', 'rec', 'The records mention breakers being reset (8 September and October 2026) and an overload relay (March 2026). The inside does not show in the video, so the number and layout are assumed.',
      'Breakers cut the power on a fault. Starters switch each motor on and off, and trip it when it draws too much current.',
      'For the electrician: tripped breakers, loose or burnt wires, and overload settings. A breaker that trips again means a jam or a fault, so find it before resetting.')
    var ig = gear.piece(g, [-.8, .1, -.45]), IX = X1 - .02, blk = own(gear, 'dark', 0x2b2f34), wht = own(gear, 'white', 0xe8e8e4), blu = own(gear, 'blue', 0x3f6fb5), plate = own(gear, 'plate', 0xb9bdc0, .5, .4)
    box(ig, .01, Y1 - Y0 - .08, DW - .08, plate, IX, YM, ZM)
    ;[.6, .36].forEach(function (y) { box(ig, .012, .03, DW - .12, gear.mat('steelL'), IX - .012, y, ZM) })
    for (i = 0; i < 6; i++) { var bz = Z0 + .1 + i * .06; box(ig, .06, .1, .05, wht, IX - .045, .6, bz); box(ig, .02, .025, .02, blu, IX - .083, .605, bz) }
    for (i = 0; i < 5; i++) { var sz = Z0 + .09 + i * .08; box(ig, .08, .09, .065, blk, IX - .055, .38, sz); box(ig, .065, .06, .06, wht, IX - .048, .3, sz); add(ig, new THREE.SphereGeometry(.008, 8, 8), gear.mat('rail'), IX - .084, .3, sz) }
    ;[.5, .2].forEach(function (y) { box(ig, .045, .04, DW - .1, plate, IX - .025, y, ZM) })

    var sw = b.part('mainswitch', 'Main switch', 'pic', 'Red handle on a yellow plate, on the side of the cabinet facing the pickers\u2019 step. A conveyor isolator was replaced in 2026; the record does not say whether it was this one.',
      'Turns the power to the whole panel on and off.', 'Turns firmly, handle not loose or cracked. Switch it off and lock it before anyone clears a jam or reaches into the line.')
    var sg = sw.piece(g, [.06, .16, .42]), SX = XM + .02, SY = .59, yel = own(sw, 'yellow', 0xf2c200), red = own(sw, 'red', 0xb3201c)
    box(sg, .085, .085, .012, yel, SX, SY, Z1 + .012)
    round(sg, .034, .022, red, SX, SY, Z1 + .028, 24)
    box(sg, .072, .024, .026, red, SX, SY, Z1 + .05).rotation.z = .5

    var pl = b.part('powerlight', 'Power light', 'pic', 'Round red light under the main switch. It goes out when the switch is turned off in the video.',
      'Lit when the panel has power.', 'Lit with the main switch on. Never treat a dark light as proof that the power is off: the bulb may have failed, so it must be tested.')
    var pg = pl.piece(g, [.06, -.02, .42]), glow = pl.mats.glow = new THREE.MeshBasicMaterial({ color: 0xff2a20 })
    round(pg, .021, .014, pl.mat('steelL'), SX, SY - .1, Z1 + .012, 20)
    var lamp = add(pg, new THREE.SphereGeometry(.0155, 16, 12), glow, SX, SY - .1, Z1 + .018); lamp.scale.z = .7

    /* the button box hangs on the side frame, its face tilted up towards the pickers */
    var BX = LX - 1.15, BW = .56, zf = B.w / 2 + .1, bx = b.part('buttonbox', 'Button box', 'pic', 'Bare steel box with a sloping face, fixed to the blue side frame of the picking belt. The records show it was cleaned at least four times between February and October 2026.',
      'Holds the start and stop buttons where the pickers can reach them.', 'Lid screws tight, no water or syrup inside, and both cable entries sealed.')
    var stl = own(bx, 'steel', 0x767a7c, .5, .1), qg = bx.piece(g, [-.1, .5, .2]), sh = new THREE.Shape(), Q = [[0, 0], [.15, 0], [.15, .055], [.035, .185], [0, .185]]
    Q.forEach(function (q, n) { n ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1]) })
    /* drawn in the z-y plane, then swept along the belt */
    var bodyM = add(qg, new THREE.ExtrudeGeometry(sh, { depth: BW, bevelEnabled: false }), stl, BX + BW / 2, .875, zf); bodyM.rotation.y = -Math.PI / 2
    SIDES.forEach(function (k) { var c = add(qg, new THREE.ExtrudeGeometry(sh, { depth: .006, bevelEnabled: false }), stl, BX + k * (BW / 2 + .006) + .003, .872, zf); c.rotation.y = -Math.PI / 2; c.scale.set(1.08, 1.06, 1) })
    outline(qg)

    var bt = b.part('buttons', 'Start and stop buttons', 'pic', 'Five in a row, each with a green start half, a red stop half and a light between them. Which button runs which motor cannot be read. Failures and sticking are on record in November 2025 and February, March and October 2026.',
      'Green starts a motor, red stops it.', 'Each one presses and springs back without sticking. Look for cracked covers: on the fourth one from the hopper conveyor the red half looks grey and worn in the video.')
    var hg = bt.piece(g, [-.1, .78, .46]), face = new THREE.Group(), A = Math.atan2(.13, .115)
    face.position.set(BX, .875 + .12, zf + .0925); face.rotation.x = -(Math.PI / 2 - A); hg.add(face)
    var grn = own(bt, 'green', 0x1f7a4d), rd = own(bt, 'red', 0xb02a30), lens = own(bt, 'lens', 0xe4e2dc), worn = own(bt, 'worn', 0x77716c), rim = own(bt, 'rim', 0xc4c7c9, .4, .1)
    function pill(m, w2, h2, d, x, z) { var s2 = new THREE.Shape(); s2.absarc(0, h2 - w2, w2, 0, Math.PI, false); s2.absarc(0, -(h2 - w2), w2, Math.PI, 2 * Math.PI, false); s2.closePath(); return add(face, new THREE.ExtrudeGeometry(s2, { depth: d, bevelEnabled: false, curveSegments: 14 }), m, x, 0, z) }
    function half(m, k, x) { var s2 = new THREE.Shape(); s2.absarc(0, .026, .021, 0, Math.PI, false); s2.lineTo(-.021, .012); s2.lineTo(.021, .012); s2.closePath(); var o = add(face, new THREE.ExtrudeGeometry(s2, { depth: .009, bevelEnabled: false, curveSegments: 14 }), m, x, 0, .012); if (k < 0) o.rotation.z = Math.PI }
    for (i = 0; i < 5; i++) {
      /* first one is nearest the hopper conveyor */
      var kx = .2 - i * .1
      pill(rim, .027, .054, .012, kx, 0)
      half(grn, 1, kx); half(i === 3 ? worn : rd, -1, kx)
      box(face, .04, .02, .006, lens, kx, 0, .015)
    }

    var cb = b.part('cables', 'Cables', 'pic', 'Two pale cables leave the front of the button box, loop along the frame and go down beside the leg. Where they enter the cabinet is assumed.',
      'Carry the button signals to the panel.', 'Cuts, loose cable ties, cracked seals where they enter the box, and cables hanging where they can be caught.')
    var pale = own(cb, 'pale', 0xc9c4b6), brass = own(cb, 'gland', 0xa89c78, .4, .6), wg = cb.piece(g, [.16, .3, .42], [LX - .4, .87, zf + .02])
    function cable(pts) { add(wg, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]) })), 60, .011, 8, false), pale, 0, 0, 0) }
    ;[.13, -.14].forEach(function (d, n) {
      var gx = BX + d, y = .9, z = zf + .15
      round(wg, .02, .05, brass, gx, y, z + .025, 8)
      cable([[gx, y, z + .05], [gx + .02, y - .06, z + .07], [gx + .12, y - .1 + n * .02, z + .03], [LX - .62, .82 + n * .02, zf + .03], [LX - .4, .87 + n * .02, zf + .02], [LX - .27, .8, zf + .01], [LX - .262, .5, .58], [LX - .262, .2 + n * .05, .5], [X1 - .02, .14 + n * .05, Z1 + .01]])
    })

    return { parts: b.parts }
  }

  window.ConveyorSections = { pit: pit, pitConveyor: pitConveyor, trommel: trommel, pickingBelt: pickingBelt, hopperConveyor: hopperConveyor, surgeHopper: surgeHopper, electrics: electrics, viewer: function (x) {
    x.list = SECTIONS; x.whole = 'Whole line'
    x.note = 'In photos: seen in the site photos and videos of 10 and 22 December. Confirmed: not in a photo, but confirmed by someone on site. On record: named in your maintenance records. Earlier model: drawn by eye earlier. Assumed: please check on site. Sizes are not measured.'
    return SectionViewer(x)
  } }
})()
