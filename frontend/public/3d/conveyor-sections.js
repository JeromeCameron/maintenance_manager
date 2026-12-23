/* Detailed, take-apart sections of the sorting line (sorting-line.html).
   Each section is built from named parts. A part has one or more pieces, and each piece knows which way it
   comes off, so the same geometry is used assembled in the whole line and pulled apart in the exploded view.

   Every part says how we know about it:
     pic  it can be seen in the site photos and videos of 10, 22 and 23 Dec 2026
     con  told to us by the people who run the line, but not visible in a photo
     rec  the CMMS records mention it (work order, invoice, downtime, purchase order)
     mod  it was already in the earlier model, which was drawn by eye from site photos
     asm  assumed, to be confirmed on site
   To add a section: write a build function like pitConveyor, then pass it in `sections` at the end of sorting-line.html. */
(function () {
  'use strict'

  /* In line order. The ones without parts are shown greyed out in the picker. */
  var SECTIONS = [
    { id: 'pit', title: 'Pit and rotors', view: { th: 2.2, ph: .95 } },
    { id: 'inc1', title: 'Pit conveyor', view: { th: 2.72, ph: 1.12 } },
    { id: 'trommel', title: 'Trommel', view: { th: 2.62, ph: 1.12 } },
    { id: 'belt', title: 'Picking belt', view: { th: 2.72, ph: 1.08 } },
    { id: 'inc2', title: 'Hopper conveyor', view: { th: 2.72, ph: 1.12 } },
    { id: 'hopper', title: 'Surge hopper and chute', view: { th: .8, ph: 1.2 } },
    { id: 'elec', title: 'Buttons and electrics', view: { th: .95, ph: 1.2 } },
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
    ;[1, 2.9, 4.9, 6.9, 8.9].forEach(function (x) { box(cr, .09, .09, w + .04, cross.mat('blue'), x, YC, 0) })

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

    var tailP = b.part('tailpulley', 'Tail pulley and shaft', 'con', 'Confirmed on site: this end of the conveyor sits under the rotors. The earlier model notes a bag on the tail shaft, seen in the pit photos. Pulley size is assumed.',
      'The bottom pulley, down in the pit under the hopper, where the belt turns back up.',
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
    ;[4.6, 7.15].forEach(function (x) { returnWheels(ret, gg, x, YC - RO, w, ret.mat('blue')) })

    var S1 = 1.35, S2 = 8.1, lz = w / 2 + .19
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
      ;[2.2, 4.6, 7, 9].forEach(function (x) { box(wg, .03, .6, .06, walls.mat('steel'), x, .41, z + k * .03) })
      outline(wg)
    })

    var mesh = b.part('topmesh', 'Top mesh guards', 'pic', 'Framed mesh panels lie across the top of the side walls. How many there are is estimated.',
      'Keep hands and falling bottles away from the moving belt, while the belt can still be seen.',
      'All panels in place and tied or bolted down before the line starts.')
    mesh.mats.cage = cageMat(5, 4)
    var mg = mesh.piece(gg, [0, 3.35, 0]), PN = 5, M0 = 2.15, PL = (L - .1 - M0) / PN /* none under the hopper, where the bottles drop in */
    for (i = 0; i < PN; i++) {
      var mx = M0 + PL * (i + .5)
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
  function pit(g, H, mat, shells, cageMat, c) {
    var b = sectionBuilder(mat, shells)
    function quad(p, parent, m, a, c, d, e) {
      var geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute([].concat(a, c, d, a, d, e), 3))
      geo.computeVertexNormals()
      return add(parent, geo, p.mat(m), 0, 0, 0)
    }
    var Z = H.hz, X0 = H.x0, XW = H.wall
    /* the step half way down, and the throat at the bottom */
    var SX = X0 + .95, SY = -.72, SZ = .98, LZ = .8, TX = X0 + 1.3, TZ = .5
    /* The tail of the conveyor c lies under the hopper, and the rotors and their motors slope with it (site photos of 23 Dec 2026).
       lineY: height, at x, of a line parallel to the belt and h off its surface. The bottom edge of the hopper follows the belt. */
    var CA = c.dir[0], TAN = c.dir[1] / c.dir[0], RH = .93
    function lineY(x, h) { return c.p0[1] + (x - c.p0[0]) * TAN + h / CA }
    function edge(x) { return lineY(x, .74) }
    function slope(q) { var t = new THREE.Group(); t.position.set(c.p0[0], c.p0[1], 0); t.rotation.z = c.ang; q.add(t); return t }
    function W(s, h, z) { return [c.p0[0] + c.dir[0] * s + c.n[0] * h, c.p0[1] + c.dir[1] * s + c.n[1] * h, z] }

    var ramp = b.part('ramp', 'Entry ramp', 'pic', 'The pale plate on the bottle bay side. It looks newer than the rest.',
      'Bottles are pushed down this plate from the bay into the pit.', 'Lifted edges, loose fixings and worn spots.')
    ramp.mats.pale = new THREE.MeshStandardMaterial({ color: 0x85837a, roughness: .85, metalness: .1, side: THREE.DoubleSide })
    quad(ramp, ramp.piece(g, [-1.6, 2.1, 0]), 'pale', [X0, 0, -Z], [X0, 0, Z], [SX, SY, SZ], [SX, SY, -SZ])

    var sides = b.part('sides', 'Upper side plates', 'pic', 'The two wide rusty plates, one each side.',
      'Slide bottles in towards the middle of the pit.', 'Holes, rust and bottles or dirt caught along the step.')
    ;[-1, 1].forEach(function (k) {
      var q = sides.piece(g, [0, .7, k * 1.5])
      quad(sides, q, 'rust', [X0, 0, k * Z], [XW, 0, k * Z], [XW, SY, k * SZ], [SX, SY, k * SZ])
      quad(sides, q, 'rust', [SX, SY, k * SZ], [XW, SY, k * SZ], [XW, SY - .06, k * LZ], [SX + .1, SY - .06, k * LZ])
    })

    var throat = b.part('throat', 'Throat plates', 'pic', 'The steep plates below the step, closing in to the opening over the rotors. Their bottom edge slopes with the conveyor (photos of 23 December 2026), whose bottom end sits under the rotors (confirmed on site).',
      'Funnel the bottles down onto the rotors.', 'Holes, wear and strapping caught on the edges.')
    var tg = throat.piece(g, [0, -.1, 0])
    ;[-1, 1].forEach(function (k) { quad(throat, tg, 'rust', [SX + .1, SY - .06, k * LZ], [XW, SY - .06, k * LZ], [XW, edge(XW), k * TZ], [TX, edge(TX), k * TZ]) })
    quad(throat, tg, 'rust', [SX, SY, -SZ], [SX, SY, SZ], [TX, edge(TX), TZ], [TX, edge(TX), -TZ])
    ;[-1, 1].forEach(function (k) { quad(throat, tg, 'rust', [SX, SY, k * SZ], [SX + .1, SY - .06, k * LZ], [TX, edge(TX), k * TZ], [TX, edge(TX), k * TZ]) })
    /* rusty steel edging along the bottom of each side plate */
    var ts = slope(tg); [-1, 1].forEach(function (k) { box(ts, (XW - TX) / CA, .09, .03, throat.mat('rust'), (.26 + 2.06) / 2, .79, k * (TZ + .025)) })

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
    var RATE = 2.2 /* turning speed, radians a second: assumed */, RX0 = .52, RX1 = 2.12 /* from and to, along the belt */, rotors = []
    ;[[1, 'left', 'Left rotor', 'Stopped turning in January 2026.'], [-1, 'right', 'Right rotor', 'In the photos it is wrapped in rags and a black bag.']].forEach(function (d) {
      var p = b.part('rotor' + d[1], d[2], 'pic', d[3] + ' Left and right are as seen from the bottle bay. Confirmed on site: the two rotors turn inwards at the top, pulling bottles down between them. The speed drive in the electrical panel sets their speed; the speed shown here is assumed. The rotors slope because their motors and gearboxes do, in the photos of 23 December 2026.',
        'A shaft with a row of steel fingers. It turns to stir the bottles and feed them down to the conveyor.',
        'Bags, wire and strapping wrapped on the shaft, which is cleaned off often. Also bent fingers and pallets or wood in the pit.')
      var q = p.piece(g, [0, 1.75, d[0] * .3]), spin = new THREE.Group()
      spin.position.set(0, RH, d[0] * .26); slope(q).add(spin); rotors.push({ o: spin, k: d[0] })
      rod(spin, .045, RX1 + .3 - .02, p.mat('rust'), (RX1 + .3 + .02) / 2, 0, 0, 14)
      var n = 9
      for (var i = 0; i < n; i++) {
        var f = add(spin, new THREE.CylinderGeometry(.015, .015, .42, 8), p.mat('steelL'), RX0 + .08 + i * (RX1 - RX0 - .16) / (n - 1), 0, 0)
        f.rotation.x = Math.PI / 2
      }
    })

    var bear = b.part('rotorbearings', 'Rotor bearings', 'asm', 'Hidden in the photos. One at each end of each shaft is assumed.',
      'Hold the ends of the rotor shafts.', 'Noise, play in the shaft, and water or dirt getting in.')
    ;[.22, RX1 + .22].forEach(function (x, i) {
      var q = slope(bear.piece(g, [i ? .5 : -.5, 1.75, 0]))
      ;[-1, 1].forEach(function (k) {
        box(q, .05, .24, .2, bear.mat('steelL'), x, RH, k * .26)
        rod(q, .085, .1, bear.mat('blue'), x, RH, k * .26, 20)
      })
    })

    /* one geared motor on the low end of each rotor. In here x runs up the slope, y is off the belt, and the rotor shaft is at y = RH.
       The motor sits beside the shaft (parallel to it), on the side away from the belt. */
    var PH = 'Site photos of 23 December 2026. ', MH = RH + .2, GREY = 0x87958f, CREAM = 0xa3a49c
    var gbx = b.part('rotorgear', 'Rotor gearboxes (2)', 'pic', PH + 'Grey, one on the low end of each rotor, under the entry ramp. The motor lies alongside the rotor shaft, not in line with it. The make cannot be read.',
      'Turn the motor\u2019s speed into slow, strong turning of the rotor. The rotor shaft goes into the back of the gearbox.', 'Oil leaks, loose bolts, rust, and noise. Keep the breather plug clear and the water below the gearboxes. The caution stickers are partly gone.')
    var mot = b.part('rotormotors', 'Rotor motors (2)', 'pic', PH + 'Pale grey motors, bolted to the gearboxes and hanging down towards the pit floor. The nameplate is there but cannot be read in the photo. One was replaced in March 2026 (work order 1058), and a damaged fan on the left one in January. Confirmed on site: they run from the speed drive in the electrical panel.',
      'Turn the rotors, one motor each.', 'Water and caps building up round them: they hang just above the pit floor. In the photos the outer cover of the pale cable to the left motor is stripped and its wires show. Lock out the power and have an electrician repair it. If both stop, look at the speed drive. If only one stops, look at its breaker in the rotor control box.')
    ;[1, -1].forEach(function (k) {
      var z = k * .26, q = slope(gbx.piece(g, [-1.5, .9, k * .35])), G = own(gbx, 'grey', GREY, .6, .15), st = gbx.mat('steelL'), i, a
      /* long flat housing: round by the motor, narrower round the shaft */
      var sh = new THREE.Shape(); sh.moveTo(-.105, -.05); sh.lineTo(-.15, .17); sh.absarc(0, .2, .15, Math.PI, 0, true); sh.lineTo(.105, -.05); sh.absarc(0, -.03, .107, 0, -Math.PI, true); sh.closePath()
      var ho = add(q, new THREE.ExtrudeGeometry(sh, { depth: .22, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2, curveSegments: 18 }), G, -.24, RH, z); ho.rotation.y = Math.PI / 2
      rod(q, .152, .13, G, -.31, MH, z, 32); rod(q, .158, .025, G, -.262, MH, z, 32); rod(q, .158, .02, G, -.375, MH, z, 32)
      var neck = add(q, new THREE.CylinderGeometry(.115, .092, .17, 28), G, -.465, MH, z); neck.rotation.z = -Math.PI / 2
      rod(q, .15, .022, G, -.556, MH, z, 32)
      for (i = 0; i < 6; i++) { a = i * Math.PI / 3 + .5; rod(q, .013, .02, st, -.39, MH + Math.cos(a) * .135, z + Math.sin(a) * .135, 6) }
      /* lifting ear with its hole, and a second one at the far corner */
      ;[[-.31, .33], [-.07, .335]].forEach(function (e, n) {
        var es = new THREE.Shape(), w = n ? .05 : .085, t = n ? .05 : .11; es.moveTo(-w, 0); es.lineTo(-.024, t); es.absarc(0, t, .024, Math.PI, 0, true); es.lineTo(w, 0); es.closePath()
        var ho2 = new THREE.Path(); ho2.absarc(0, t - .006, .012, 0, Math.PI * 2, true); es.holes.push(ho2)
        add(q, new THREE.ExtrudeGeometry(es, { depth: .035, bevelEnabled: false }), G, e[0], RH + e[1], z - .0175)
      })
      /* cover over the end of the rotor shaft, on the motor side */
      rod(q, .085, .03, G, -.262, RH - .02, z, 26); rod(q, .05, .03, gbx.mat('rust'), -.29, RH - .02, z, 20)
      rod(q, .014, .03, gbx.mat('black'), -.33, MH + .15, z + .05, 10)
      var sk = add(q, new THREE.CylinderGeometry(.1535, .1535, .05, 10, 1, true, .62, .5), own(gbx, 'caution', 0xe9bb1a, .6), -.32, MH, z); sk.rotation.z = Math.PI / 2

      var m = slope(mot.piece(g, [-2.5, .5, k * .35])), C = own(mot, 'cream', CREAM, .65, .05), sl = mot.mat('steelL')
      rod(m, .158, .024, C, -.58, MH, z, 32)
      for (i = 0; i < 4; i++) { a = i * Math.PI / 2 + Math.PI / 4; rod(m, .016, .05, mot.mat('rust'), -.6, MH + Math.cos(a) * .135, z + Math.sin(a) * .135, 6) }
      rod(m, .1, .36, C, -.76, MH, z, 28)
      for (i = 0; i < 30; i++) { a = i * Math.PI / 15; var fin = box(m, .29, .02, .005, C, -.765, MH + Math.cos(a) * .107, z + Math.sin(a) * .107); fin.rotation.x = a }
      rod(m, .115, .17, C, -1.0, MH, z, 32)
      var end = add(m, new THREE.CylinderGeometry(.092, .115, .035, 32), C, -1.102, MH, z); end.rotation.z = Math.PI / 2
      rod(m, .07, .006, mot.mat('black'), -1.121, MH, z, 24)
      ;[.6, 2.7, 4.8].forEach(function (t) { rod(m, .009, .02, mot.mat('rust'), -.95, MH + Math.cos(t) * .115, z + Math.sin(t) * .115, 8).rotation.set(t, 0, 0) })
      /* wiring box: on top of the right motor, on the outside of the left one */
      var tb = new THREE.Group(); tb.position.set(-.72, MH, z); tb.rotation.x = k > 0 ? Math.PI / 2 : 0; m.add(tb)
      box(tb, .11, .05, .11, C, 0, .115, 0); box(tb, .155, .05, .15, C, 0, .16, 0); box(tb, .162, .014, .157, C, 0, .19, 0)
      ;[-1, 1].forEach(function (u) { [-1, 1].forEach(function (v) { add(tb, new THREE.CylinderGeometry(.009, .009, .008, 8), mot.mat('rust'), u * .064, .2, v * .062) }) })
      round(tb, .02, .05, mot.mat('black'), .02, .155, -k * -.095 * (k > 0 ? -1 : 1), 10)
      if (k > 0) box(m, .14, .004, .07, own(mot, 'plate', 0x6d675b, .5, .3), -.75, MH + .119, z)
    })

    /* the control box for the rotors: outside of the right-hand hopper plate, on a level steel rail. Its face looks to -z */
    var BX = -12.95, BY = -1.28, BZ = -.74, BW = .3, BH = .38, BD = .27, SHELL = 0x9fa59d
    function quiet(p, n) { return own(p, n, SHELL, .7, .1) }
    function front(q, p, name, w, h, x, y, z, draw) {
      var cv = document.createElement('canvas'), k = cv.getContext('2d'); cv.width = 256; cv.height = Math.round(256 * h / w)
      k.translate(256, 0); k.scale(-1, 1); draw(k, 256, cv.height)
      p.mats[name] = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(cv), roughness: .6, metalness: 0 })
      add(q, new THREE.PlaneGeometry(w, h), p.mats[name], x, y, z).rotation.y = Math.PI
    }
    var cb = b.part('rotorbox', 'Rotor control box', 'pic', PH + 'A grey steel box on the outside of the hopper, on the side of the pickers\u2019 mesh screens, bolted to a level steel rail. Size and exact place are judged by eye.',
      'Holds a breaker for each rotor motor. The speed drive in the main electrical panel sets the speed.', 'The door latch is missing and the door is tied shut with wire, so water and dirt can get in and live parts can be reached. Fit a proper latch. Check the cable entries underneath are sealed.')
    var cq = cb.piece(g, [-.5, .3, -2.9]), cs = quiet(cb, 'shell'), t = .008
    box(cq, BW, BH, t, cs, BX, BY, BZ); [-1, 1].forEach(function (k) { box(cq, t, BH, BD, cs, BX + k * (BW / 2 - t / 2), BY, BZ - BD / 2); box(cq, BW, t, BD, cs, BX, BY + k * (BH / 2 - t / 2), BZ - BD / 2)
      box(cq, .022, BH, t, cs, BX + k * (BW / 2 - .011), BY, BZ - BD); box(cq, BW, .022, t, cs, BX, BY + k * (BH / 2 - .011), BZ - BD)
      box(cq, .04, BH * .8, t, cs, BX + k * (BW / 2 + .02), BY, BZ + .004) })
    box(cq, .72, .05, .012, cb.mat('rust'), BX, BY + .08, BZ + .045); [-1, 1].forEach(function (k) { box(cq, .72, .012, .04, cb.mat('rust'), BX, BY + .08 + k * .025, BZ + .028); box(cq, .04, .04, .06, cb.mat('rust'), BX + k * .33, BY + .08, BZ + .075) })
    ;[-.08, 0, .08].forEach(function (d) { add(cq, new THREE.CylinderGeometry(.02, .02, .03, 8), cb.mat('black'), BX + d, BY - BH / 2 - .012, BZ - .09) })

    var cd = b.part('rotordoor', 'Control box door and lights', 'pic', PH + 'Two round red lights at the top. It hinges on the uphill side. Their red wires go to the contacts beside the breakers; whether they light when a motor runs or when its breaker trips is not known.',
      'Closes the box and shows the state of the two rotor breakers.', 'Ask the electrician what each light means and label it. Replace a dead lamp. Fit a proper latch in place of the wire.')
    var dq = cd.piece(g, [-.5, .3, -4.3]), dz = BZ - BD - .012, dm = quiet(cd, 'shell'), red = own(cd, 'red', 0xd8262b, .35)
    box(dq, BW, BH, .012, dm, BX, BY, dz)
    ;[-.075, .085].forEach(function (d) { round(dq, .029, .012, cd.mat('steel'), BX + d, BY + .105, dz - .01, 24); round(dq, .025, .03, red, BX + d, BY + .105, dz - .025, 24); box(dq, .04, .05, .05, cd.mat('black'), BX + d, BY + .105, dz + .03) })
    ;[.05, -.09].forEach(function (d) { box(dq, .03, .05, .02, cd.mat('black'), BX + BW / 2, BY + d, dz - .004) })
    box(dq, .012, .04, .004, cd.mat('black'), BX - BW / 2 + .018, BY + .01, dz - .007)
    function wire(q, m, r, pts, n) { return add(q, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (v) { return new THREE.Vector3(v[0], v[1], v[2]) }), false, 'centripetal'), n || 40, r, 8, false), m, 0, 0, 0) }
    wire(dq, cd.mat('steelL'), .003, [[BX - .13, BY + .02, dz - .012], [BX - .16, BY + .01, dz - .02], [BX - .158, BY - .08, dz - .012], [BX - .13, BY - .2, dz - .004]])
    /* red wires across the back of the door, from the hinge side to each light */
    ;[-.075, .085].forEach(function (d, n) { [0, .012].forEach(function (o) { wire(dq, own(cd, 'redwire', 0xb3303a), .0035, [[BX + .149, BY - .06 - n * .03, dz + .003], [BX + .125, BY - .058 - n * .03, dz + .016], [BX + .1, BY - .05 - n * .03 + o, dz + .022], [BX + d + .03, BY + .02 + o, dz + .03], [BX + d - .008 + o, BY + .08, dz + .045]]) }) })
    shells.push(cs, dm) /* "See inside" makes the box and its door clear */
    /* the door hangs from a pivot on its hinge line, so it can swing open in the whole line */
    var hinge = new THREE.Group(), leaf = new THREE.Group(), swing = 0, apart = 0
    dq.children.slice().forEach(function (o) { leaf.add(o) })
    hinge.position.set(BX + BW / 2, 0, dz); leaf.position.copy(hinge.position).negate(); hinge.add(leaf); dq.add(hinge)
    function hang() { hinge.rotation.y = -1.95 * swing * (1 - apart) }

    var br = b.part('rotorbreakers', 'Rotor motor breakers (2)', 'pic', PH + 'On the left a Moeller PKZM0-4 with a turning handle, marked Q3.1, with a small contact block beside it. On the right a CNC GV2ME with a red stop and a black start button, marked 2.5 to 4 A. Which one feeds which motor is not marked. The wiring is simplified.',
      'One for each motor. Each switches its motor off if it draws too much current or a wire shorts.', 'If one rotor stops, look here for a breaker that has tripped. Clear the jam before resetting it. The dial must match the current on the motor\u2019s nameplate. Mark which breaker feeds which rotor.')
    var bq = br.piece(g, [-.5, .3, -3.7]), z0 = BZ - .012, wh = own(br, 'white', 0xdcdbd3), dk = own(br, 'dark', 0x26282c), MX = BX - .055, NX = BX + .058
    box(bq, .22, .27, .006, own(br, 'zinc', 0x9aa1a2, .45, .5), BX, BY + .01, z0); box(bq, .24, .035, .012, br.mat('steelL'), BX, BY + .02, z0 - .01)
    ;[[MX, wh], [NX, dk]].forEach(function (e, n) {
      box(bq, .082, .15, .055, e[1], e[0], BY + .02, z0 - .044); box(bq, .09, .085, .04, wh, e[0], BY + .02, z0 - .09)
      ;[-1, 1].forEach(function (k) { [-.026, 0, .026].forEach(function (d) { round(bq, .008, .004, n ? br.mat('steelL') : br.mat('black'), e[0] + d, BY + .02 + k * .058, z0 - .072, 10) }) })
    })
    box(bq, .018, .14, .07, wh, BX + .002, BY + .02, z0 - .05)
    front(bq, br, 'moeller', .09, .085, MX, BY + .02, z0 - .1105, function (k, w, h) {
      k.fillStyle = '#dcdbd3'; k.fillRect(0, 0, w, h); k.fillStyle = '#1f8a5a'; k.fillRect(8, 8, 130, 36); k.fillStyle = '#fff'; k.font = 'bold 26px Georgia'; k.fillText('MOELLER', 12, 35)
      k.fillStyle = '#e8b21c'; k.fillRect(148, 8, 98, 50); k.fillStyle = '#222'; k.font = 'bold 36px Arial'; k.fillText('Q3.1', 158, 46); k.font = '20px Arial'; k.fillText('PKZM0-4', 12, 70)
      k.fillStyle = '#e8a51c'; k.beginPath(); k.arc(40, 130, 26, 0, 7); k.fill(); k.fillStyle = '#222'; k.font = 'bold 22px Arial'; k.fillText('4', 34, 138) })
    round(bq, .021, .016, dk, MX + .006, BY + .012, z0 - .118, 24); box(bq, .011, .046, .012, dk, MX + .006, BY + .006, z0 - .13)
    front(bq, br, 'cnc', .09, .085, NX, BY + .02, z0 - .1105, function (k, w, h) {
      k.fillStyle = '#dcdbd3'; k.fillRect(0, 0, w, h); k.fillStyle = '#c4242c'; k.font = 'bold 44px Arial'; k.fillText('CNC', 28, h - 14); k.fillStyle = '#333'; k.font = '17px Arial'; k.fillText('GV2ME  2.5-4A', 20, h - 60); k.fillText('STOP', 88, h - 88); k.fillText('START', 172, h - 88) })
    box(bq, .02, .036, .012, own(br, 'stop', 0xc4242c), NX - .005, BY + .037, z0 - .115); box(bq, .02, .036, .012, dk, NX + .029, BY + .037, z0 - .115)
    ;[['brown', 0x9a6a4a], ['pale', 0xc9bf9c], ['black2', 0x2a2b2e]].forEach(function (e, i) {
      var d = (i - 1) * .026, m = own(br, e[0], e[1]), ty = BY + .095, by = BY - .055
      wire(bq, m, .0045, [[MX + d, ty, z0 - .045], [MX + d, ty + .035 + i * .005, z0 - .05], [BX + d, ty + .055 + i * .004, z0 - .055 - i * .01], [NX + d, ty + .035 + i * .005, z0 - .05], [NX + d, ty, z0 - .045]])
      ;[MX, NX].forEach(function (x, n) { wire(bq, m, .0045, [[x + d, by, z0 - .045], [x + d, by - .04, z0 - .06], [BX + (n ? 0 : -.08) + d * .4, by - .08, z0 - .08], [BX + (n ? 0 : -.08), BY - .185, z0 - .08]]) })
    })
    wire(bq, own(br, 'earth', 0xb9b536), .005, [[BX - .075, BY - .185, z0 - .075], [BX - .03, BY - .12, z0 - .07], [BX + .04, BY - .14, z0 - .1], [BX + .08, BY - .185, z0 - .078]])
    ;[MX + .06, NX + .05].forEach(function (x, n) { wire(bq, own(br, 'redwire', 0xb3303a), .0035, [[x, BY - .05, z0 - .05], [x + .02, BY - .1, z0 - .08], [BX + .11, BY - .12 - n * .02, z0 - .13], [BX + .13, BY - .06 - n * .03, z0 - .2], [BX + .124, BY - .06 - n * .03, dz + .03], [BX + .149, BY - .06 - n * .03, dz + .003]]) })

    var rc = b.part('rotorcables', 'Rotor motor cables', 'pic', PH + 'Two pale cables and a black one leave the bottom of the box, tied together, and drop to the low end of the hopper. The last cable to each motor and the way the supply gets to the box are simplified; only the start of the supply cable is drawn.',
      'Carry power from the box to the two motors.', 'Urgent: in the photos the cover of one pale cable is stripped back near the caps and water, with its wires showing. There are also taped joints and red connectors low down beside the hopper. Lock out the power and have an electrician replace the damaged cable and lift the joints clear of the water.')
    var rq = rc.piece(g, [-.9, -.5, -2.1]), pc = own(rc, 'pale', 0x857f69, .8), bk = rc.mat('black'), yb = BY - BH / 2 - .02
    var tr1 = W(-.64, MH + .155, -.355), tl1 = W(-.64, MH, .26 + .25)
    var lo = W(.25, .62, -.82), lo2 = W(-.35, .72, -.7)
    wire(rq, bk, .012, [[BX, yb, BZ - .09], [BX - .02, yb - .12, -.84], [BX - .25, yb - .4, -.86], [lo[0], lo[1], lo[2]], [lo2[0], lo2[1], lo2[2]], W(-.75, .85, -.62), W(-.82, MH + .1, -.5), W(-.76, MH + .17, -.42), W(-.7, MH + .155, -.38)], 90)
    wire(rq, pc, .013, [[BX - .08, yb, BZ - .09], [BX - .1, yb - .12, -.82], [BX - .3, yb - .4, -.83], [lo[0] - .02, lo[1] + .03, lo[2] + .03], [lo2[0], lo2[1] - .03, lo2[2] + .03], W(-.62, .74, -.4), W(-.72, .76, 0), W(-.78, .8, .4), W(-.8, MH - .06, .56), W(-.74, MH - .09, .47), W(-.7, MH - .09, .44)], 110)
    wire(rq, pc, .013, [[BX + .08, yb, BZ - .09], [BX + .06, yb - .14, -.85], [BX - .14, yb - .36, -.9], [BX - .1, yb - .6, -.95], [BX + .1, yb - .9, -.98], [BX + .5, -H.depth + .03, -1.0], [BX + 1.3, -H.depth + .02, -1.05]], 70)
    ;[[BX - .165, yb - .27], [BX - .3, yb - .46]].forEach(function (v) { var o = add(rq, new THREE.CylinderGeometry(.034, .034, .04, 12), bk, v[0], v[1], -.85); o.rotation.z = -.7 })

    var trench = b.part('trench', 'Conveyor trench', 'pic', 'The open concrete trench behind the end wall, with the kerb round it. It runs back under the hopper, where the rotor motors hang (photos of 23 December 2026). Depth is estimated. The photos show loose bottles, caps and water lying in it.',
      'Gives the bottom end of the conveyor room below the floor.', 'Water after rain, and bottles or rubbish building up around the conveyor legs.')
    var tr = trench.piece(g, [4.2, -2.0, 0]), D = H.depth, XC = X0 - .5, TL = H.x1 - XC, TM = (H.x1 + XC) / 2, KL = H.x1 - XW - .06, KM = (H.x1 + XW + .06) / 2
    box(tr, .1, D - .03, 2 * Z, trench.mat('conc'), XC - .05, -D / 2 - .015, 0)
    box(tr, TL, .08, 2 * Z, trench.mat('conc'), TM, -D - .04, 0)
    box(tr, .1, D, 2 * Z, trench.mat('conc'), H.x1 + .05, -D / 2, 0)
    ;[-1, 1].forEach(function (k) {
      box(tr, TL, D - .03, .1, trench.mat('conc'), TM, -D / 2 - .015, k * (Z + .05))
      box(tr, KL + .3, .16, .24, trench.mat('conc'), KM + .1, .08, k * (Z + .13))
    })
    box(tr, .24, .16, 2 * Z + .5, trench.mat('conc'), H.x1 + .13, .08, 0)

    var rim = b.part('rim', 'Pit edge', 'mod', 'Shown as a steel edge in the earlier model.', 'Finishes the edge between the floor and the plates.', 'Lifted edges that can trip people or catch the loader bucket.')
    var rg = rim.piece(g, [0, 1.5, 0])
    ;[-1, 1].forEach(function (k) { box(rg, XW - X0, .1, .16, rim.mat('steelL'), (X0 + XW) / 2, .05, k * (Z + .08)) })

    var fence = b.part('fence', 'Pit fence', 'pic', 'Chain-link on pipe rails, standing on the kerb all round the trench. One panel looks like a gate, but I could not tell which way it opens, so it is not drawn.',
      'Keeps people out of the trench and away from the conveyor.', 'Mesh whole, posts firm, and the gate shut before the line starts.')
    fence.mats.cage = cageMat(7, 2)
    var fg = fence.piece(g, [4.2, .6, 0]), FH = 1.0, FY = .16 + FH / 2, FZ = Z + .13, FX = H.x1 + .13, FL = FX - XW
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
       by the rotor fingers, and drop between the rotors onto the belt of the conveyor. */
    var BR = .05, FR = .21, RZ0 = .26, turn = 0
    /* height and slope of a plate made of straight runs: [distance, height], from the outside in */
    function along(pts, v) {
      for (var i = 1; i < pts.length; i++) if (v <= pts[i][0]) { var a = pts[i - 1], c = pts[i], m = (c[1] - a[1]) / (c[0] - a[0]); return [v <= a[0] ? a[1] : a[1] + (v - a[0]) * m, v <= a[0] ? 0 : m] }
      return [-9, 0]
    }
    var endWay = [[X0, 0], [SX, SY], [TX, edge(TX)]]
    function sideWay(x) { return [[-Z, 0], [-SZ, SY], [-LZ, SY - .06], [-TZ, edge(x)]] }
    function dropIn(p) {
      p.x = X0 - .1 - Math.random() * .3; p.y = .35 + Math.random() * .55; p.z = (Math.random() - .5) * 2.1
      p.vx = .9 + Math.random() * 1.5; p.vy = .3 + Math.random() * .7; p.vz = -p.z * .3
      p.hold = .8 + Math.random() * 3.2; p.low = false; p.out = false
      p.tum = Math.random() * 6; p.w = (Math.random() < .5 ? -1 : 1) * (4 + Math.random() * 5); p.tz = (Math.random() - .5) * .55
    }
    function fall(p, h, run) {
      if (p.low) { /* through the rotors: drop onto the belt, which carries it off when it runs */
        p.vy -= 9.8 * h; p.y += p.vy * h; p.z += (p.tz - p.z) * Math.min(1, 5 * h); p.x = Math.min(p.x, XW - .1)
        var py = lineY(p.x, .02 + BR); if (p.y < py) { p.y = py; p.vy = 0; if (run) p.out = true }
        return
      }
      var RY = lineY(p.x, RH), TY = edge(p.x)
      p.vy -= 9.8 * h; p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h
      if (p.x > XW - .12) { p.x = XW - .12; p.vx = -Math.abs(p.vx) * .3 }
      if (p.y < TY + BR + .02) { p.z = Math.max(-TZ + BR, Math.min(TZ - BR, p.z)); p.x = Math.max(TX + BR, p.x) } else {
        var e = along(endWay, p.x), s = along(sideWay(p.x), -Math.abs(p.z)), byEnd = e[0] > s[0], top = byEnd ? e : s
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
          var bz = Math.cos(turn), by = k * Math.sin(turn), dz = p.z - k * RZ0, dy = (p.y - RY) * CA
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

    return { parts: b.parts, pose: function (e) { apart = e; hang() },
      /* rotor control box door. v: 0 shut, 1 open */
      door: function (v) { swing = v; hang() },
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
      rod(q, .03, .33, p.mat('chrome'), x, WY, k * RZ, 18); rod(q, .022, .39, p.mat('chrome'), x, WY, k * RZ, 18)
    }
    /* Cast bearing with two bolts, from the close-up photo of 23 Dec 2026. It stands on the plate at z = 0 and faces +z; its two bolts are above and below. */
    function flangeBearing(q, p) {
      var c = p.mats.cast || own(p, 'cast', 0x5f6f6c), st = p.mat('steelL'), dk = p.mat('black'), sh = new THREE.Shape(), a, n
      /* oval base: a big circle in the middle and a small one round each bolt, joined by straight edges */
      var r0 = .058, r1 = .024, d = .088, t = Math.asin((r0 - r1) / d)
      sh.absarc(0, d, r1, t, Math.PI - t, false); sh.absarc(0, 0, r0, Math.PI - t, Math.PI + t, false); sh.absarc(0, -d, r1, Math.PI + t, -t, false); sh.absarc(0, 0, r0, -t, t, false); sh.closePath()
      add(q, new THREE.ExtrudeGeometry(sh, { depth: .02, bevelEnabled: true, bevelSize: .003, bevelThickness: .003, bevelSegments: 1, curveSegments: 14 }), c, 0, 0, .002)
      /* raised ring, open in the middle, with the inner race and shaft showing */
      var ring = new THREE.Shape(), hole = new THREE.Path(); ring.absarc(0, 0, .056, 0, Math.PI * 2, false); hole.absarc(0, 0, .044, 0, Math.PI * 2, true); ring.holes.push(hole)
      add(q, new THREE.ExtrudeGeometry(ring, { depth: .034, bevelEnabled: false, curveSegments: 24 }), c, 0, 0, .022)
      round(q, .044, .012, dk, 0, 0, .034, 28); round(q, .037, .03, st, 0, 0, .038, 28); round(q, .0302, .058, dk, 0, 0, .0265, 28) /* the bore: dark until the shaft is in it */
      ;[-d, d].forEach(function (y) { round(q, .018, .004, st, 0, y, .026, 18); round(q, .015, .016, st, 0, y, .035, 6); round(q, .008, .012, st, 0, y, .047, 12) })
      /* grease nipple on the side of the ring */
      var g1 = add(q, new THREE.CylinderGeometry(.005, .007, .02, 10), own(p, 'brass', 0xb08a3c), .062, .012, .036); g1.rotation.z = -Math.PI / 2
    }
    var drive = b.part('drivewheels', 'Drive wheel', 'con', 'Confirmed on site: the motor turns only the wheel beside it, at the feed end on the left-hand side (the side of the mesh screens). The wheel itself is hidden in the photos, so its size is assumed. Its shaft turns in a bearing on each side of the wheel.',
      'Presses on the bright band and turns the drum by friction. It is the only driven wheel; the other three turn freely.', 'Worn, split or glazed polyurethane, and the wheel slipping while the motor runs. If it slips, the drum stops even though the motor is running.')
    wheel(drive, 0, -1)

    var carry = b.part('supportwheels', 'Support wheels', 'pic', 'Site photos of 23 December 2026 show one between its two holder plates. Confirmed on site: each has a bearing on both sides. The model has three, plus the drive wheel. Worn right-hand polyurethane wheels were replaced in November 2025 (work order 1049).',
      'Carry the weight of the drum with the drive wheel, one near each corner.', 'Worn or split polyurethane, flat spots, and wheels that do not turn with the drum.')
    wheel(carry, 1, -1); wheel(carry, 0, 1); wheel(carry, 1, 1)

    /* the guide wheel lies flat against the drum, between the two rims, on a post with a Y-shaped head */
    var guide = b.part('guidewheels', 'Guide wheel', 'pic', 'Site video of 22 December and photo of 23 December 2026. There is one, at the outlet end on the left-hand side (the side of the mesh screens). Part number 1000. A worn one was replaced on 28 April 2026 (work order 1134).',
      'Runs between the two rims on the drum and stops the drum sliding endways. It does not carry weight, and it has a bearing on one side only.',
      'Worn edge, wobble, noise, and rims worn sharp where it touches. New wheels needed extra holes drilled to fit the holder, so check that before fitting.')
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
    round(gq, .022, .09, guide.mat('chrome'), GX, GY, GZ - .035, 16)

    /* --- bearings: both sides of the four wheels that carry the drum, one side of the guide wheel */
    var PLX = .1, PT2 = .014 /* holder plates: distance from the wheel's middle, and thickness */
    var brg = b.part('wheelbearings', 'Wheel bearings (9)', 'con', 'Site photos of 23 December 2026, and confirmed on site: every wheel that carries the drum has a bearing on both sides, and the guide wheel has one, on the outside only. Each is a cast housing with two bolts and a grease nipple. Size is estimated; the maker and number cannot be read.',
      'Let the wheels turn freely. The two on each carrying wheel are bolted to the outside of its holder plates; the one on the guide wheel is bolted to the head of its post.',
      'Grease them at each service and wipe the nipple first. Dirt is packed round the shafts in the photos and no end covers show, so look for grit getting in. Listen for grinding, feel for heat with the drum stopped and locked out, and check both bolts are tight.')
    ;[1, 0].forEach(function (n) { [-1, 1].forEach(function (k) { [-1, 1].forEach(function (f) { /* outlet first: the label points at the first one, clear of the motor */
      var x = rings[n], q = brg.piece(g, [(n ? .35 : -.35) + f * .3, .75, k * .75]), out = new THREE.Group(), tip = new THREE.Group()
      out.position.set(x + f * (PLX + PT2 / 2), WY, k * RZ); out.rotation.y = f * Math.PI / 2; tip.rotation.z = f * k * .5; q.add(out); out.add(tip); flangeBearing(tip, brg)
    }) }) })
    var gbq = brg.piece(g, [.75, .35, -2.45]), gbo = new THREE.Group(), gbt = new THREE.Group()
    gbo.position.set(GX, GY, GZ - .016); gbo.rotation.y = Math.PI; gbt.rotation.z = Math.PI / 2; gbq.add(gbo); gbo.add(gbt); flangeBearing(gbt, brg)

    var hold = b.part('holders', 'Wheel holders', 'pic', 'Site photos of 23 December 2026. A square post at each corner with a large blue plate bolted to each side of it, on round spacers. The plates reach in under the drum and the wheel turns between them. At the outlet on the left-hand side the post is the taller one that also carries the guide wheel.',
      'Hold the wheel bearings at the right height and distance from the drum.', 'Loose bolts, cracked plates or welds at the foot of the post, and wheels that no longer line up with the band. Clear the rubbish that packs in under the plates.')
    ;[-1, 1].forEach(function (k) {
      rings.forEach(function (x, n) {
        var hg = hold.piece(frameG, [n ? .35 : -.35, .3, k * 1.15]), post = !(n && k < 0), hb = hold.mat('blue'), st = hold.mat('steelL')
        if (post) { box(hg, .13, .74, .11, hb, x, RT + .38, k * (RZ + .2)); box(hg, .36, .016, .2, hb, x, RT + .012, k * (RZ + .16)); [-.15, .15].forEach(function (d) { add(hg, new THREE.CylinderGeometry(.017, .017, .02, 6), st, x + d, RT + .03, k * (RZ + .2)) }) }
        var sh = new THREE.Shape(); [[1.225, .03], [1.225, .7], [1.19, .74], [1.13, .62], [1, .41], [.86, .22], [.72, .1], [.72, .03]].forEach(function (v, i) { i ? sh.lineTo(-k * v[0], v[1]) : sh.moveTo(-k * v[0], v[1]) }); sh.closePath()
        var geo = new THREE.ExtrudeGeometry(sh, { depth: PT2, bevelEnabled: false })
        ;[-1, 1].forEach(function (f) {
          add(hg, geo, hb, x + f * PLX - PT2 / 2, RT, 0).rotation.y = Math.PI / 2
          ;[.15, .58].forEach(function (y) { rod(hg, .035, PLX - .065, hb, x + f * (PLX + .065) / 2, RT + y, k * 1.19, 20); rod(hg, .019, .018, st, x + f * (PLX + .016), RT + y, k * 1.19, 6) })
          ;[.88, .77].forEach(function (z) { rod(hg, .014, .014, st, x + f * (PLX + .013), RT + .065, k * z, 6) })
        })
      })
    })

    var mot = b.part('motors', 'Drive motor and gearbox', 'pic', 'Site photo of 22 December 2026: one motor, at the feed end on the left-hand side (the side of the mesh screens), leaning back towards the pit conveyor. It is drawn like the motors on the belts, which it resembles; the make and size are not readable.',
      'Turns the drive wheel (M2).', 'Heat, noise, oil leaks and loose mounting bolts. It is the only motor on the drum, so if it stops the whole drum stops.')
    var mq = mot.piece(g, [-.7, .95, -1.75]), tilt = new THREE.Group(), turn = new THREE.Group()
    tilt.position.set(rings[0] - .4, WY, -RZ); tilt.rotation.set(-.2, 0, .5); turn.rotation.y = Math.PI / 2; turn.scale.setScalar(.9)
    mq.add(tilt); tilt.add(turn)
    gearedMotor(mot, turn, mot, turn, 0)
    rod(mq, .03, .2, mot.mat('chrome'), rings[0] - .27, WY, -RZ, 14)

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

    var legs = b.part('legs', 'Legs and mounting plates', 'pic', 'Blue legs with a bolted plate at the top, and a dark brace at the trommel end. Boxes hide most of them, so the number and spacing are assumed. The pair by the hopper conveyor shows clearly in the photos of 23 December: two cross beams and a slanting brace, with the electrical panel hung on it.',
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
      if (n < 3) { box(lg, .08, .08, 2 * lz, legs.mat('blue'), x, .3, 0); return }
      /* the pair that carries the electrical panel, from the photos of 23 Dec */
      ;[.53, .12].forEach(function (y) { box(lg, .08, .08, 2 * lz, legs.mat('steel'), x, y, 0) })
      box(lg, .05, .07, .62, legs.mat('steel'), x + .06, .37, -.16).rotation.x = .45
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
     B is the picking belt. Both are on the boxes side (z > 0). The cabinet hangs on the trommel side of the last pair
     of legs and opens towards the trommel (x-), from the user's photos of 23 Dec 2026.
     Inside, parts are placed by u (from the left), v (from the top) and d (out from the mounting plate), as you see
     them with the door open. The line is mirrored at the end of sorting-line.html, so lettering is drawn backwards here. */
  function electrics(g, B, mat, shells) {
    var b = sectionBuilder(mat, shells), i, SIDES = [-1, 1]
    var LX = B.x0 + 8.7, X1 = LX - .13, X0 = X1 - .25, Z1 = .56, Z0 = Z1 - .49, Y0 = .13, Y1 = .81, YM = (Y0 + Y1) / 2, XM = (X0 + X1) / 2, ZM = (Z0 + Z1) / 2, t = .012
    var H = Y1 - Y0, W = Z1 - Z0, D = X1 - X0, PX = X1 - .03, PT = Y1 - .03, PL = Z1 - .02, inside = []
    var PHOTO = 'Site photos of 23 December 2026, taken with the door open. '
    function at(u, v, d) { return new THREE.Vector3(PX - d, PT - v, PL - u) }
    function bx(q, du, dv, dd, m, u, v, d) { return box(q, dd, dv, du, m, PX - d - dd / 2, PT - v, PL - u) }
    function tube(q, pts, r, m, seg) { return add(q, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg || 24, r, 6, false), m, 0, 0, 0) }
    function wire(q, r, m, list) { return tube(q, list.map(function (n) { return at(n[0], n[1], n[2]) }), r, m, 20) }
    function V(x, y, z) { return new THREE.Vector3(x, y, z) }
    /* a printed face: pw x ph picture, du wide and dv high */
    function face(q, p, key, pw, ph, draw, du, dv, u, v, d, bright) {
      var m = p.mats[key]
      if (!m) {
        var c = document.createElement('canvas'), k; c.width = pw; c.height = ph; k = c.getContext('2d')
        k.translate(pw, 0); k.scale(-1, 1); draw(k)
        var tx = new THREE.CanvasTexture(c); tx.anisotropy = 4
        m = p.mats[key] = bright ? new THREE.MeshBasicMaterial({ map: tx }) : new THREE.MeshStandardMaterial({ map: tx, roughness: .6, metalness: 0 })
      }
      var o = add(q, new THREE.PlaneGeometry(du, dv), m, PX - d - .0012, PT - v, PL - u); o.rotation.y = -Math.PI / 2
      return o
    }
    function inner(p, off, mark) { var q = p.piece(g, off, [mark.x, mark.y, mark.z]); inside.push(q); return q }

    var cab = b.part('cabinet', 'Panel cabinet', 'pic', 'Site photos of 23 December 2026. It hangs on two rails across the last pair of legs, clear of the floor. The panel was checked and its breakers reset in October 2026 (work order 1267).',
      'Holds the breakers, motor starters and speed drive for the sorting line and keeps water, dust and hands out.',
      'Door shut and locked, and cable entries in the bottom sealed. The photos show dirt and rust in the bottom corners, so look for where water gets in. Only an electrician should work inside.')
    var cm = own(cab, 'paint', 0xc9c6bd), cg = cab.piece(g, [0, 0, 0], [XM, Y0 + .1, Z1])
    box(cg, t, H, W, cm, X1, YM, ZM)
    ;[Z0, Z1].forEach(function (z) { box(cg, D, H, t, cm, XM, YM, z) })
    ;[Y0, Y1].forEach(function (y) { box(cg, D, t, W + t, cm, XM, y, ZM) })
    ;[Z0 + .015, Z1 - .015].forEach(function (z) { box(cg, t, H, .03, cm, X0, YM, z) })
    ;[Y0 + .012, Y1 - .012].forEach(function (y) { box(cg, t, .024, W, cm, X0, y, ZM) })
    outline(cg)

    var door = b.part('door', 'Panel door', 'pic', 'Hinged on the pickers\u2019 side, with two locks on the other edge. It is shut in the photo of 23 December. In the video of 22 December it stood open with the power light lit.',
      'Closes the cabinet.', 'Closed, both locks turned, and a clean unbroken seal. A door left open lets in dirt and water and leaves live parts within reach.')
    var dg = door.piece(g, [-.1, 0, 1.12], [X0 - .02, YM, ZM]), dm = own(door, 'paint', 0xd2cfc6)
    box(dg, .02, H + .01, W + .012, dm, X0 - .018, YM, ZM)
    ;[.2, -.22].forEach(function (y) { rod(dg, .017, .006, door.mat('steelL'), X0 - .03, YM + y, Z0 + .055, 20); rod(dg, .013, .012, door.mat('black'), X0 - .031, YM + y, Z0 + .055, 20) })
    ;[.21, -.21].forEach(function (y) { box(dg, .035, .045, .012, dm, X0 - .005, YM + y, Z1 + .012) })
    outline(dg)
    /* the door hangs from a pivot on its hinge line, so it can swing open in the whole line */
    var hinge = new THREE.Group(), leaf = new THREE.Group(), swing = 0, apart = 0
    dg.children.slice().forEach(function (o) { leaf.add(o) })
    hinge.position.set(X0 - .024, 0, Z1 + .012); leaf.position.copy(hinge.position).negate(); hinge.add(leaf); dg.add(hinge)
    function hang() {
      hinge.rotation.y = 1.95 * swing * (1 - apart)
      inside.forEach(function (q) { q.visible = apart > 0 || swing > 0 }) /* behind the shut door, nothing inside needs drawing */
    }

    var sw = b.part('mainswitch', 'Main switch', 'pic', 'Red handle on a yellow plate, on the side of the cabinet facing the pickers\u2019 step (video of 22 December). The photos show the blue switch body behind it, fed by one thick black cable. A conveyor isolator was replaced in 2026; the record does not say whether it was this one.',
      'Turns the power to the whole panel on and off.', 'Turns firmly, handle not loose or cracked, terminals tight with no burn marks. Switch it off and lock it before anyone clears a jam or reaches into the line. The cable coming into the switch stays live.')
    var SX = XM + .01, SY = PT - .11, sg = sw.piece(g, [0, .04, .22], [SX, SY, Z1 + .03]), yel = own(sw, 'yellow', 0xf2c200), red = own(sw, 'red', 0xb3201c), sb = own(sw, 'body', 0x27407a)
    box(sg, .085, .085, .012, yel, SX, SY, Z1 + .012)
    round(sg, .034, .022, red, SX, SY, Z1 + .028, 24)
    box(sg, .072, .024, .026, red, SX, SY, Z1 + .05).rotation.z = .5
    box(sg, .1, .1, .012, sw.mat('black'), SX, SY, Z1 - .014)
    round(sg, .042, .05, sb, SX, SY, Z1 - .044, 24)
    ;[-.02, .02].forEach(function (d) { SIDES.forEach(function (e) { round(sg, .007, .006, sw.mat('steelL'), SX + d, SY + e * .022, Z1 - .071, 8) }) })

    var pl = b.part('powerlight', 'Power light', 'pic', 'Round red light under the main switch. It goes out when the switch is turned off in the video.',
      'Lit when the panel has power.', 'Lit with the main switch on. Never treat a dark light as proof that the power is off: the bulb may have failed, so it must be tested.')
    var LY = PT - .225, pg = pl.piece(g, [0, -.06, .22], [SX, LY, Z1 + .02]), glow = pl.mats.glow = new THREE.MeshBasicMaterial({ color: 0xff2a20 })
    round(pg, .021, .014, pl.mat('steelL'), SX, LY, Z1 + .012, 20)
    var lamp = add(pg, new THREE.SphereGeometry(.0155, 16, 12), glow, SX, LY, Z1 + .018); lamp.scale.z = .7
    round(pg, .014, .045, pl.mat('black'), SX, LY, Z1 - .03, 16)

    /* ---------- inside ---------- */
    var bp = b.part('plate', 'Mounting plate', 'pic', PHOTO + 'A galvanised plate at the back, with metal rails that the breakers and starters clip onto.',
      'Carries everything inside the cabinet and bonds it to earth.', 'Fixing nuts in the corners tight, green earth wires firmly attached, and no rust.')
    var PW = W - .04, PH = H - .06, zinc = own(bp, 'zinc', 0xa9b0b3, .45, .35), bg = inner(bp, [-.5, 0, -.36], at(PW - .03, PH - .06, .01))
    bx(bg, PW, PH, .005, zinc, PW / 2, PH / 2, -.005)
    ;[[.215, .115, .36], [.215, .24, .37]].forEach(function (q) { bx(bg, q[2], .024, .01, bp.mat('steelL'), q[0], q[1], 0) })
    bx(bg, .024, .19, .01, bp.mat('steelL'), .29, .47, 0)
    ;[[.02, .02], [PW - .02, .02], [.02, PH - .02], [PW - .02, PH - .02]].forEach(function (q) { rod(bg, .009, .014, bp.mat('steelL'), PX - .007, PT - q[1], PL - q[0], 6) })
    ;[.02, .2].forEach(function (u) { bx(bg, .018, .03, .012, bp.mat('steelL'), u, .385, 0) })
    outline(bg)

    /* breakers: n poles side by side, with the bar that joins the levers */
    var POLE = .027
    function breaker(q, p, n, u, v, rating) {
      var w = n * POLE - .0015, m = own(p, 'white', 0xe4e3de), bl = own(p, 'lever', 0x2f62ad), c = u + n * POLE / 2, k
      bx(q, w, .105, .035, m, c, v, .01)
      bx(q, w, .056, .014, m, c, v, .045)
      bx(q, w - .006, .012, .012, bl, c, v + .006, .059)
      for (k = 0; k < n; k++) {
        var x = u + (k + .5) * POLE
        bx(q, .013, .018, .01, bl, x, v + .017, .057)
        SIDES.forEach(function (e) { rod(q, .0055, .004, p.mat('steelL'), PX - .046, PT - v - e * .04, PL - x, 8) })
      }
      face(q, p, 'face' + rating + n, 64 * n, 56, function (k2) {
        k2.fillStyle = '#e4e3de'; k2.fillRect(0, 0, 64 * n, 56); k2.fillStyle = '#1c6fb4'; k2.fillRect(0, 3, 64 * n, 4)
        k2.font = 'bold 17px Arial'; k2.fillText('CHNT', 5, 24); k2.fillStyle = '#333'; k2.font = '13px Arial'; k2.fillText('NB1-63', 5, 38); k2.fillText(rating, 5, 52)
        k2.fillStyle = '#c33'; for (var j = 0; j < n; j++) k2.fillRect(64 * j + 44, 34, 11, 9)
      }, w, .024, c, v - .0155, .059)
    }
    var mb = b.part('breakers', 'Motor breakers', 'pic', PHOTO + 'Four three-pole breakers in the top row, CHNT NB1-63, marked C16. All are switched on in the photos. Which motor each one feeds is not marked where the photos can show it. Breakers were reset on 8 September and in October 2026.',
      'Each one cuts the power to one circuit on a short circuit or heavy overload.', 'Any lever that is down. One that trips again means a jam or a fault, so find it before resetting. Electrician: loose or burnt wires.')
    var q1 = inner(mb, [-.9, .32, -.75], at(.25, .115, .06))
    for (i = 0; i < 4; i++) breaker(q1, mb, 3, .04 + POLE + i * 3 * POLE, .115, 'C16')

    var sm = b.part('smallbreakers', 'Small breakers', 'pic', PHOTO + 'One single-pole C6 at the left of the top row, and a two-pole C16 with a single-pole C6 at the right of the second row, all CHNT NB1-63. What each one feeds is not shown; control power, the fan and the speed drive are the likely ones.',
      'Protect the smaller circuits in the panel.', 'All levers up. If the buttons and lights are dead but the main switch is on, look here first.')
    breaker(inner(sm, [-.9, .32, -.67], at(.053, .115, .06)), sm, 1, .04, .115, 'C6')
    var q2 = inner(sm, [-.9, .15, -.83], at(.34, .24, .06))
    breaker(q2, sm, 2, .311, .24, 'C16'); breaker(q2, sm, 1, .311 + 2 * POLE, .24, 'C6')

    var ct = b.part('contactors', 'Contactors', 'pic', PHOTO + 'Four CHNT NC1-0910 contactors, each with a block of extra contacts clipped on the front. The line has five start and stop buttons but only four contactors, because the pit rotors run from the speed drive (confirmed on site). That leaves the two incline conveyors, the trommel and the picking belt for these four; which is which is not marked.',
      'Magnetic switches. A start button pulls one in and it switches its motor on.', 'Chattering or buzzing, burnt smell, and a contactor that stays in after the stop button is pressed. Extra contact blocks clipped on firmly.')
    var q3 = inner(ct, [-.9, .15, -.75], at(.16, .24, .1)), cw = own(ct, 'white', 0xdad9d3), cd = own(ct, 'dark', 0x24272b), PIT4 = .067
    for (i = 0; i < 4; i++) {
      var cu = .032 + (i + .5) * PIT4
      bx(q3, .062, .1, .035, cw, cu, .24, .01); bx(q3, .062, .058, .028, cd, cu, .24, .045)
      ;[-.042, .042].forEach(function (e) { for (var k = 0; k < 4; k++) rod(q3, .0045, .004, ct.mat('steelL'), PX - .046, PT - .24 - e, PL - cu - (k - 1.5) * .014, 8) })
      bx(q3, .036, .072, .036, cw, cu - .006, .243, .073)
      face(q3, ct, 'aux', 72, 144, function (k) {
        k.fillStyle = '#dad9d3'; k.fillRect(0, 0, 72, 144); k.fillStyle = '#8d9194'
        ;[[20, 20], [52, 20], [20, 124], [52, 124]].forEach(function (n) { k.beginPath(); k.arc(n[0], n[1], 11, 0, 7); k.fill() })
        k.fillStyle = '#1c6fb4'; k.font = 'bold 20px Arial'; k.fillText('CHNT', 8, 62); k.fillRect(0, 66, 72, 3); k.fillStyle = '#24272b'; k.fillRect(10, 76, 12, 22)
      }, .036, .072, cu - .006, .243, .109)
    }

    var ol = b.part('overloads', 'Overload relays', 'pic', PHOTO + 'Four CHNT NR2-25 relays, one under each contactor. Each has a blue dial for the trip current, a red stop button and a blue reset button. The dial settings cannot be read. An overload relay is in the records for March 2026.',
      'Trip a motor that draws too much current for too long, before it burns out.', 'Dial set to the current on the motor\u2019s nameplate. After a trip, find the jam first, let it cool, then press the blue reset.')
    var q4 = inner(ol, [-.9, 0, -.75], at(.16, .335, .05)), ow = own(ol, 'white', 0xdddcd6)
    for (i = 0; i < 4; i++) {
      var ou = .032 + (i + .5) * PIT4
      bx(q4, .06, .058, .05, ow, ou, .327, .012)
      bx(q4, .06, .02, .036, ow, ou, .366, .012)
      face(q4, ol, 'relay', 120, 116, function (k) {
        k.fillStyle = '#dddcd6'; k.fillRect(0, 0, 120, 116); k.fillStyle = '#1c6fb4'; k.font = 'bold 18px Arial'; k.fillText('CHNT', 6, 18); k.fillRect(56, 11, 60, 4)
        k.fillStyle = '#3a3f45'; k.font = '12px Arial'; k.fillText('STOP', 42, 52); k.fillText('RESET', 78, 52); k.fillText('TEST', 6, 88)
      }, .06, .058, ou, .327, .062)
      rod(q4, .0115, .01, own(ol, 'blue', 0x2d6fb8), PX - .066, PT - .321, PL - ou + .015, 18)
      rod(q4, .0065, .01, own(ol, 'red', 0xc22a3a), PX - .066, PT - .339, PL - ou - .004, 14)
      rod(q4, .0065, .008, ol.mats.blue, PX - .066, PT - .339, PL - ou - .019, 14)
      for (var k5 = 0; k5 < 4; k5++) rod(q4, .0045, .004, ol.mat('steelL'), PX - .049, PT - .366, PL - ou - (k5 - 1.5) * .014, 8)
    }

    var vd = b.part('drive', 'Speed drive', 'pic', PHOTO + 'Black drive with a red display and its own up, down, run, set and stop keys. It reads 20.5, most likely the motor\u2019s speed in hertz. It sits crooked in the photos, as drawn here. Confirmed on site: it runs the pit rotors.',
      'Runs the pit rotors at a speed that can be set, instead of straight on and off.', 'If the rotors stop, or run too slow or too fast, look at this display first. Ask the electrician why it sits crooked and whether it is screwed to the plate. Write down the normal reading and any fault code before resetting. Keep its cooling fins clear of dust. It stays charged after the power goes off, so wait the time given on its label.')
    var q5 = inner(vd, [-.9, -.2, -.7], at(.095, .5, .15)), tilt = new THREE.Group(), dk = own(vd, 'case', 0x1b1c1f, .5), fin = own(vd, 'fin', 0x8b9094, .4, .5), mid = at(.095, .515, 0)
    tilt.position.copy(mid); tilt.rotation.x = .2; q5.add(tilt)
    /* in here x is out of the plate (minus), y up and z to the left */
    box(tilt, .045, .2, .125, fin, -.03, 0, 0)
    for (i = 0; i < 9; i++) box(tilt, .04, .024, .004, fin, -.03, .111, (i - 4) * .014)
    box(tilt, .09, .19, .135, dk, -.097, -.006, 0)
    box(tilt, .012, .13, .125, dk, -.147, -.03, 0)
    box(tilt, .03, .012, .07, own(vd, 'terminals', 0x3f7d55), -.075, .094, 0)
    for (i = 0; i < 8; i++) box(tilt, .002, .022, .005, own(vd, 'slot', 0x050506), -.1425, .06, (i - 3.5) * .012)
    var pc = document.createElement('canvas'), k6 = pc.getContext('2d'); pc.width = 256; pc.height = 288
    k6.translate(256, 0); k6.scale(-1, 1)
    k6.fillStyle = '#1b1c1f'; k6.fillRect(0, 0, 256, 288); k6.fillStyle = '#c9c9c9'; k6.font = '14px Arial'; k6.fillText('DIGITAL OPERATOR', 58, 92)
    k6.fillStyle = '#2a0505'; k6.fillRect(52, 18, 152, 58); k6.fillStyle = '#ff3b2a'; k6.font = 'bold 54px Menlo, monospace'; k6.fillText('20.5', 64, 66)
    k6.fillStyle = '#8f9498'; k6.fillRect(40, 102, 176, 118)
    ;[['\u25b2', '#3a3d41', 68, 132], ['\u25bc', '#3a3d41', 68, 188], ['RUN', '#7c7440', 188, 136], ['STOP', '#c0232b', 188, 190], ['SET', '#e3b51c', 128, 196]].forEach(function (n) {
      k6.fillStyle = n[1]; k6.beginPath(); k6.ellipse(n[2], n[3], 21, 15, 0, 0, 7); k6.fill(); k6.fillStyle = n[0] === 'SET' ? '#222' : '#eee'; k6.font = 'bold 13px Arial'; k6.textAlign = 'center'; k6.fillText(n[0], n[2], n[3] + 5)
    })
    k6.fillStyle = '#7a1d20'; k6.beginPath(); k6.arc(128, 144, 19, 0, 7); k6.fill(); k6.fillStyle = '#c9ced4'; k6.fillRect(66, 238, 124, 32)
    var pm = vd.mats.screen = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(pc) }), ps = add(tilt, new THREE.PlaneGeometry(.1, .1125), pm, -.1545, -.032, 0); ps.rotation.y = -Math.PI / 2

    var tb = b.part('terminals', 'Terminal blocks', 'pic', PHOTO + 'A column of grey terminals with yellow and green earth terminals between them. The number of terminals is approximate.',
      'Where the cables from the motors, buttons and emergency stop join the panel\u2019s own wiring.', 'Electrician: every screw tight, no bare or green copper, and wires marked. Many wires here are bunched up with no labels showing.')
    var q6 = inner(tb, [-.9, -.2, -.88], at(.29, .47, .05)), tg = own(tb, 'grey', 0x8d9296), te = own(tb, 'earth', 0xc9a92c), tw = own(tb, 'pale', 0xcfcfc8)
    for (i = 0; i < 17; i++) {
      var tv = .385 + i * .0106, earth = i === 8 || i === 9 || i === 16, pale = i > 9 && i < 13
      bx(q6, .06, .0098, .034, earth ? te : pale ? tw : tg, .29, tv, .01); bx(q6, .026, .0098, .012, earth ? te : pale ? tw : tg, .29, tv, .044)
      ;[-.021, .021].forEach(function (e) { rod(q6, .0036, .004, tb.mat('steelL'), PX - .045, PT - tv, PL - .29 - e, 6) })
    }

    var fn = b.part('fan', 'Cooling fan', 'pic', PHOTO + 'A square black fan on the side wall, behind the upper vent.',
      'Moves air through the cabinet so the speed drive and starters do not overheat.', 'Turns freely when the panel is on, with no grinding, and blades not caked with dust.')
    var FY = PT - .17, GY = PT - .5, q7 = inner(fn, [-.6, .72, -.35], [XM, FY, Z0 + .04]), fk = own(fn, 'dark', 0x1f2124)
    ;[[0, .075, .16, .012], [0, -.075, .16, .012], [.075, 0, .012, .16], [-.075, 0, .012, .16]].forEach(function (n) { box(q7, n[2], n[3], .045, fk, XM + n[0], FY + n[1], Z0 + .034) })
    add(q7, new THREE.TorusGeometry(.068, .007, 8, 32), fk, XM, FY, Z0 + .05)
    round(q7, .028, .036, fk, XM, FY, Z0 + .034, 20)
    for (i = 0; i < 7; i++) { var blade = new THREE.Group(); blade.position.set(XM, FY, Z0 + .034); blade.rotation.z = i * Math.PI * 2 / 7; q7.add(blade); box(blade, .038, .03, .003, fk, .045, 0, 0).rotation.x = .6 }

    var vn = b.part('vents', 'Vents', 'pic', 'Site photos of 23 December 2026. Two slatted covers on the side of the cabinet away from the pickers: the upper one has the fan behind it. Rust has run down beside the upper one, and both are thick with dirt.',
      'Let cooling air in and out and keep splashes out.', 'Clean the slats and any filter behind them. Look for gaps round the edges where water gets in, starting at the rust streak.')
    var q8 = vn.piece(g, [-.6, .78, -.8], [XM, FY, Z0 - .02]), vp = own(vn, 'paint', 0xbdb9ad), VW = .19
    ;[FY, GY].forEach(function (y, n) {
      box(q8, VW, .19, .008, vp, XM, y, Z0 - .01)
      for (var k = 0; k < 13; k++) box(q8, VW, .004, .02, vp, XM, y - .084 + k * .014, Z0 - .021).rotation.x = -.6
      if (!n) box(q8, .012, .2, .002, own(vn, 'rust', 0x6b4128, .95), XM - VW / 2 - .009, y, Z0 - .0075)
    })

    /* the wiring, simplified: it follows the photos but is not a wiring diagram */
    var wr = b.part('wiring', 'Inside wiring', 'pic', PHOTO + 'Simplified: the colours and routes follow the photos, but this is not a wiring diagram. A lot of spare wire lies loose in the bottom.',
      'Joins the main switch, breakers, starters, speed drive and terminals.', 'Electrician: melted or brittle covering, loose ends, and wires lying in the dirt at the bottom. There is no wiring diagram in the photos; ask for one to be kept with the panel.')
    var q9 = inner(wr, [-.9, -.88, -.6], at(.2, .03, .06)), wc = { r: own(wr, 'red', 0xa82332), k: own(wr, 'black', 0x17181a), w: own(wr, 'white', 0xd9d3bd), g: own(wr, 'green', 0x1f6b41), y: own(wr, 'yellow', 0xd6b22e), o: own(wr, 'orange', 0xc9652a), b: own(wr, 'blue', 0x2d6fa8), h: own(wr, 'grey', 0x4a4d51) }
    /* thick supply cable from the bottom up to the switch, and from the switch to the row of breakers */
    wire(q9, .014, wc.k, [[.05, .61, .05], [.0, .55, .1], [-.004, .42, .12], [.012, .3, .12], [.012, .2, .1]])
    ;[['r', 0], ['k', .008], ['w', .016]].forEach(function (n) {
      wire(q9, .004, wc[n[0]], [[.03, .1, .09], [.0, .03, .06 + n[1]], [.05, .012, .035 + n[1]], [.2, .014, .03 + n[1]], [.39, .014, .03 + n[1]]])
    })
    for (i = 0; i < 13; i++) { var c1 = 'rkw'[(i + 2) % 3], u1 = .04 + (i + .5) * POLE; wire(q9, .0036, wc[c1], [[u1 - .012, .014, .035], [u1 - .002, .03, .055], [u1, .055, .056], [u1, .072, .05]]) }
    for (i = 0; i < 12; i++) { var u2 = .04 + (i + 1.5) * POLE, u3 = .032 + (Math.floor(i / 3) + .5) * PIT4 + (i % 3 - 1.5) * .014; wire(q9, .0032, wc['rkw'[i % 3]], [[u2, .158, .05], [u2, .178, .06], [u3, .18, .06], [u3, .196, .05]]) }
    ;[['o', .184, .078], ['w', .188, .086], ['b', .196, .082]].forEach(function (n) { wire(q9, .0028, wc[n[0]], [[.03, .3, .06], [.018, .24, .07], [.03, n[1] + .004, n[2]], [.15, n[1], n[2]], [.29, n[1] + .004, n[2]], [.305, .24, .08]]) })
    ;['y', 'o', 'k'].forEach(function (n, e) { wire(q9, .0028, wc[n], [[.04, .288 + e * .003, .075], [.15, .292 + e * .003, .08], [.3, .29 + e * .003, .075], [.318, .34, .06], [.3, .385 + e * .004, .05], [.06, .385 + e * .004, .045]]) })
    for (i = 0; i < 12; i++) {
      var m4 = Math.floor(i / 3), u4 = .032 + (m4 + .5) * PIT4 + (i % 3 - 1.5) * .014, left = m4 < 2, e4 = i * .003
      wire(q9, .0032, wc['rkw'[i % 3]], left ? [[u4, .368, .05], [u4, .395, .06], [.02 + e4, .42, .045], [.0 + e4, .5, .05], [.03 + e4, .59, .06], [.2, .61 - e4, .07], [.3 + e4, .6, .08]] : [[u4, .368, .05], [u4, .4, .06], [.21 + e4 * .6, .46, .05], [.215 + e4 * .6, .55, .05], [.27 + e4, .6, .06]])
    }
    ;['r', 'k'].forEach(function (n, e) { wire(q9, .0036, wc[n], [[.33, .285, .05], [.36, .3, .04], [.35, .37, .03], [.23, .385, .02], [.05, .4, .05], [.09 + e * .02, .385, .11], [.105 + e * .015, .425, .085]]) })
    wire(q9, .0075, wc.h, [[.07, .61, .1], [.09, .625, .13], [.17, .62, .14], [.23, .58, .11], [.215, .53, .06]])
    wire(q9, .0035, wc.g, [[.012, .1, .06], [.03, .15, .03], [.02, .3, .012], [.02, .385, .015], [.0, .5, .03], [.05, .6, .05]])
    wire(q9, .0035, wc.g, [[.372, .2, .012], [.372, .35, .012], [.35, .45, .015], [.32, .48, .03]])
    wire(q9, .003, wc.b, [[.43, .22, .1], [.445, .32, .1], [.42, .38, .09], [.3, .39, .06]])
    /* terminals to the loose heap at the bottom right */
    for (i = 0; i < 16; i++) { var tv2 = .39 + i * .0106, r2 = .5 + .5 * Math.sin(i * 7.3), r3 = .5 + .5 * Math.sin(i * 3.1 + 1); wire(q9, .0026, wc['kkhkwkkykkhkkgkr'[i]], [[.318, tv2, .05], [.345 + r2 * .02, tv2 + .01, .055], [.375 + r3 * .02, .52 + r2 * .02, .05 + r3 * .04], [.35 + r2 * .04, .59, .06 + r2 * .06], [.3 + r3 * .05, .605 - r2 * .03, .07 + r3 * .06]]) }
    for (i = 0; i < 9; i++) { var tv3 = .39 + i * .0106; wire(q9, .0026, wc['bybowyokr'[i]], [[.262, tv3, .05], [.245 - i * .001, tv3 - .012, .055], [.25, .39, .06], [.26 + i * .003, .372, .055]]) }
    for (i = 0; i < 4; i++) wire(q9, .003, wc['kwhk'[i]], [[.3, .6, .08], [.34 + i * .01, .55 - i * .008, .11], [.38 + i * .004, .57, .12], [.36, .61, .1], [.3, .615, .1 + i * .008]])

    /* ---------- what it hangs on, and the cables below ---------- */
    var LZ = B.w / 2 + .07, RX = LX - .1, R1 = .7, R2 = .275
    var rl = b.part('rails', 'Mounting rails', 'pic', 'Site photos of 23 December 2026. Two pale steel channels across the last pair of legs.',
      'Hold the cabinet and the junction box up off the floor.', 'Bolts tight at both legs, and no rust where the cabinet is fixed.')
    var rp = own(rl, 'paint', 0xa9a69c), rg = rl.piece(g, [.6, .35, -.3], [RX, R1, -.3])
    ;[R1, R2].forEach(function (y) { box(rg, .012, .045, 2 * LZ + .06, rp, RX, y, 0); SIDES.forEach(function (e) { box(rg, .03, .008, 2 * LZ + .06, rp, RX - .012, y + e * .02, 0) }) })
    outline(rg)

    var jb = b.part('junction', 'Junction box', 'pic', 'Site photos of 23 December 2026. A small steel box on the lower rail, beside the cabinet, with a lid held by four screws and two cables out of the bottom. It is shut in the photos, so what is joined inside is not known.',
      'Joins cables where one run ends and the next begins.', 'All four lid screws in and tight, and both cable entries sealed. Have it opened and labelled the next time the power is locked off.')
    var JZ = -.42, JY = .265, JS = .17, JD = .1, JX = RX - .028 - JD / 2, q10 = jb.piece(g, [0, -.5, .2], [JX - JD / 2, JY, JZ]), jm = own(jb, 'paint', 0xc2bfb5)
    box(q10, JD, JS, JS, jm, JX, JY, JZ); box(q10, .008, JS + .006, JS + .006, jm, JX - JD / 2 - .003, JY, JZ)
    SIDES.forEach(function (e) { SIDES.forEach(function (f) { rod(q10, .006, .005, jb.mat('black'), JX - JD / 2 - .009, JY + e * .07, JZ + f * .07, 10) }) })
    ;[.04, -.04].forEach(function (e) { add(q10, new THREE.CylinderGeometry(.015, .015, .03, 10), jb.mat('black'), JX, JY - JS / 2 - .015, JZ + e) })
    outline(q10)

    var mc = b.part('motorcables', 'Motor and supply cables', 'pic', 'Site photos of 23 December 2026. Black cables come out of the bottom of the cabinet, turn up beside it and run along the top rail to the far leg. One length is coiled and tied to the lower rail. Which cable goes to which motor is not marked, and the number drawn is approximate.',
      'Carry the power in, and out to each motor.', 'Cuts, rubbing on the legs and rails, and missing cable ties. The loops hang low, where trash and wet floors reach them. Label each cable at both ends.')
    var q11 = mc.piece(g, [0, -.8, .6], [XM, .05, .2]), ck = own(mc, 'black', 0x1a1b1d, .7), tie = own(mc, 'tie', 0xb9b6aa), UZ = Z0 - .055
    for (i = 0; i < 6; i++) {
      var gz = Z1 - .12 - i * .05, a6 = (i % 3 - 1) * .017, b6 = i > 2 ? .017 : 0, low = .035 + i * .006
      add(q11, new THREE.CylinderGeometry(.013, .013, .03, 8), ck, XM - .02, Y0 - .018, gz)
      tube(q11, [V(XM - .02, Y0 - .03, gz), V(XM - .02, .075, gz - .015), V(XM + a6, low, gz - .1), V(XM + a6, low + .005, Z0 + .03), V(XM + .02 + a6, .12, UZ - b6), V(XM + .03 + a6, .4, UZ - b6), V(XM + .04 + a6, .62, UZ - b6), V(RX - .035 - b6 * .6, R1 + .015 + a6 * .8, UZ - .1), V(RX - .035 - b6 * .6, R1 + a6, -.3), V(RX - .035 - b6 * .6, R1 + .01 + a6, -LZ + .1), V(LX - .1, .86 + a6, -LZ + .02)], .0085, ck, 70)
    }
    ;[[XM + .03, .2, UZ - .008], [XM + .033, .46, UZ - .008]].forEach(function (n) { box(q11, .06, .008, .045, tie, n[0], n[1], n[2]) })
    ;[-.18, -.42].forEach(function (z) { box(q11, .035, .062, .008, tie, RX - .038, R1, z) })
    /* the coil, then on to the junction box, and out of it up the far leg */
    for (i = 0; i < 4; i++) { var ring = add(q11, new THREE.TorusGeometry(.082 + (i % 2) * .012, .0095, 8, 40), ck, RX - .05 - i * .013, R2 - .105, -.165); ring.rotation.y = Math.PI / 2 }
    box(q11, .07, .03, .008, tie, RX - .055, R2 - .02, -.165)
    tube(q11, [V(RX - .05, R2 - .16, -.24), V(RX - .06, .12, -.3), V(JX, .11, JZ + .06), V(JX, JY - JS / 2 - .03, JZ + .04)], .0095, ck)
    tube(q11, [V(JX, JY - JS / 2 - .03, JZ - .04), V(JX, .1, JZ - .07), V(JX - .01, .09, -LZ), V(LX - .11, .2, -LZ - .09), V(LX - .11, .5, -LZ - .1), V(LX - .1, .8, -LZ - .08)], .012, ck, 40)

    /* the button box hangs on the side frame, its face tilted up towards the pickers */
    var BX = LX - 1.15, BW = .56, zf = B.w / 2 + .1, bx = b.part('buttonbox', 'Button box', 'pic', 'Bare steel box with a sloping face, fixed to the blue side frame of the picking belt. The records show it was cleaned at least four times between February and October 2026.',
      'Holds the start and stop buttons where the pickers can reach them.', 'Lid screws tight, no water or syrup inside, and both cable entries sealed.')
    var stl = own(bx, 'steel', 0x767a7c, .5, .1), qg = bx.piece(g, [.5, .5, .1]), sh = new THREE.Shape(), Q = [[0, 0], [.15, 0], [.15, .055], [.035, .185], [0, .185]]
    Q.forEach(function (q, n) { n ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1]) })
    /* drawn in the z-y plane, then swept along the belt */
    var bodyM = add(qg, new THREE.ExtrudeGeometry(sh, { depth: BW, bevelEnabled: false }), stl, BX + BW / 2, .875, zf); bodyM.rotation.y = -Math.PI / 2
    SIDES.forEach(function (k) { var c = add(qg, new THREE.ExtrudeGeometry(sh, { depth: .006, bevelEnabled: false }), stl, BX + k * (BW / 2 + .006) + .003, .872, zf); c.rotation.y = -Math.PI / 2; c.scale.set(1.08, 1.06, 1) })
    outline(qg)

    var bt = b.part('buttons', 'Start and stop buttons', 'pic', 'Five in a row, each with a green start half, a red stop half and a light between them. Which button runs which motor cannot be read. Failures and sticking are on record in November 2025 and February, March and October 2026.',
      'Green starts a motor, red stops it.', 'Each one presses and springs back without sticking. Look for cracked covers: on the fourth one from the hopper conveyor the red half looks grey and worn in the video.')
    var hg = bt.piece(g, [.5, .73, .26]), face = new THREE.Group(), A = Math.atan2(.13, .115)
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

    var cb = b.part('cables', 'Button cables', 'pic', 'Two pale cables leave the front of the button box, loop along the frame, go down beside the leg, hang under the cabinet and come up through its bottom.',
      'Carry the button signals to the panel.', 'Cuts, loose cable ties, cracked seals where they enter the box, and cables hanging where they can be caught.')
    var pale = own(cb, 'pale', 0xc9c4b6), brass = own(cb, 'gland', 0xa89c78, .4, .6), wg = cb.piece(g, [.2, .86, .72], [LX - .32, .87, zf + .02])
    function cable(pts) { add(wg, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]) })), 60, .011, 8, false), pale, 0, 0, 0) }
    ;[.13, -.14].forEach(function (d, n) {
      var gx = BX + d, y = .9, z = zf + .15
      round(wg, .02, .05, brass, gx, y, z + .025, 8)
      cable([[gx, y, z + .05], [gx + .02, y - .06, z + .07], [gx + .12, y - .1 + n * .02, z + .03], [LX - .62, .82 + n * .02, zf + .03], [LX - .32, .87 + n * .02, zf + .02], [LX - .13, .84, zf + .01], [LX - .1, .7, zf - .01], [LX - .1, .3, zf - .02], [LX - .15, .07, .57], [XM + .05, .025 + n * .012, .44], [XM + .05, .06, .3 - n * .03], [XM + .05, Y0 - .01, .29 - n * .03]])
    })

    return { parts: b.parts, pose: function (e) { apart = e; hang() },
      /* v: 0 shut, 1 open */
      door: function (v) { swing = v; hang() } }
  }

  window.ConveyorSections = { pit: pit, pitConveyor: pitConveyor, trommel: trommel, pickingBelt: pickingBelt, hopperConveyor: hopperConveyor, surgeHopper: surgeHopper, electrics: electrics, viewer: function (x) {
    x.list = SECTIONS; x.whole = 'Whole line'
    x.note = 'In photos: seen in the site photos and videos of 10, 22 and 23 December. Confirmed: not in a photo, but confirmed by someone on site. On record: named in your maintenance records. Earlier model: drawn by eye earlier. Assumed: please check on site. Sizes are not measured.'
    return SectionViewer(x)
  } }
})()
