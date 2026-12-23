/* The exploded view of the M30HD baler, one section at a time (section-viewer.js draws it).
   Most shapes are copied from the whole model at rest, so a change to the model shows here too. Feet; +z front, +x right.
   src: pic = in the photos, man = in the manual, asm = assumed */
(function () {
  var PI = Math.PI
  var LIST = [
    { id: 'all', title: 'The whole baler', view: { th: .75, ph: 1.15 } },
    { id: 'body', title: 'Frame and chamber', view: { th: .7, ph: 1.12 } },
    { id: 'load', title: 'Loading door', view: { th: .6, ph: 1.2 } },
    { id: 'unload', title: 'Unloading door', view: { th: .55, ph: 1.2 } },
    { id: 'latch', title: 'Door latch and turnbuckle', view: { th: 1.05, ph: 1.15 } },
    { id: 'platen', title: 'Platen', view: { th: .5, ph: 1.02 } },
    { id: 'cyl', title: 'Cylinder and rod', view: { th: -.7, ph: 1.3 } },
    { id: 'eject', title: 'Bale ejector', view: { th: .75, ph: 1.1 } },
    { id: 'motor', title: 'Motor and pump', view: { th: 2.75, ph: 1.2 } },
    { id: 'tank', title: 'Oil tank', view: { th: 2.65, ph: 1.12 } },
    { id: 'valve', title: 'Control valve', view: { th: 2.6, ph: 1.08 } },
    { id: 'box', title: 'Control box', view: { th: 1.12, ph: 1.2 } },
    { id: 'sw', title: 'Switches and cables', view: { th: .6, ph: 1.15 } },
  ]

  function mesh(g, geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = m.receiveShadow = true; g.add(m); return m }
  function box(g, w, h, d, mat, x, y, z) { return mesh(g, new THREE.BoxGeometry(w, h, d), mat, x, y, z) }
  /* ax: the way the round part points, 'x', 'y' or 'z' */
  function rod(g, r, len, mat, x, y, z, ax, seg) {
    var m = mesh(g, new THREE.CylinderGeometry(r, r, len, seg || 24), mat, x, y, z)
    if (ax === 'x') m.rotation.z = PI / 2; else if (ax === 'z') m.rotation.x = PI / 2
    return m
  }
  /* bolt with a hex head at the top (up: 1) or the bottom (up: -1) */
  function bolt(g, r, len, mat, x, y, z, up) { rod(g, r, len, mat, x, y, z); rod(g, r * 1.8, r * 1.3, mat, x, y + up * len / 2, z, 'y', 6) }

  /* c: { parts: the whole model's parts, r: named shapes inside them } */
  function build(c, rootG) {
    var OUT = {}, r = c.r, cur, p
    function open(id) { cur = { root: new THREE.Group(), parts: [] }; rootG.add(cur.root); OUT[id] = cur }

    /* a part of the open section. `like` takes the words and part numbers from the whole model's part */
    function part(id, name, src, how, like, desc, check, pn) {
      var b = like ? c.parts[like] : null
      var p = { id: id, num: cur.parts.length + 1, name: name || b.name, src: src, how: how, desc: desc || b.desc, check: check || b.check, pn: pn === undefined ? (b && b.pn) : pn, whole: like, mats: {}, pieces: [] }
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
      /* copies shapes out of the whole model. from: part ids or shapes; ok(shape, middle, size) picks which ones */
      p.copy = function (off, from, ok) {
        var g = p.piece(off)
        ;[].concat(from).forEach(function (f) {
          var top = typeof f === 'string' ? c.parts[f].group : f
          top.updateWorldMatrix(true, true)
          top.traverseVisible(function (o) {
            var line = o.isLineSegments, m = line ? o.parent : o
            if (!(o.isMesh || line) || m === r.tankOil || r.oils.indexOf(m) >= 0) return
            if (typeof f === 'string' && m.userData.part !== f) return   /* a shape that belongs to a smaller part of its own */
            if (ok) {
              m.geometry.computeBoundingBox()
              var bx = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)
              if (!ok(m, bx.getCenter(new THREE.Vector3()), bx.getSize(new THREE.Vector3()))) return
            }
            var n
            if (line) n = new THREE.LineSegments(o.geometry, o.material)
            else {
              var k = 'c' + (o.material.map ? o.material.map.uuid : '') + '_' + o.material.color.getHex() + '_' + o.material.roughness + '_' + o.material.metalness
              if (!p.mats[k]) {
                var mt = p.mats[k] = o.material.clone()
                mt.transparent = false; mt.opacity = 1; mt.depthWrite = true; mt.emissive.setHex(0)
              }
              n = new THREE.Mesh(o.geometry, p.mats[k]); n.castShadow = n.receiveShadow = true
            }
            n.matrixAutoUpdate = false; n.matrix.copy(o.matrixWorld); g.add(n)
          })
        })
        if (!g.children.length) console.warn('m30-sections: nothing to copy for ' + id)
        return g
      }
      cur.parts.push(p)
      return p
    }
    /* the label points at a spot on the cable or conduit itself, t along it, not at the middle of its bend */
    function onCable(p, t) {
      p.pieces[0].g.children.some(function (n) {
        var path = n.geometry && n.geometry.parameters && n.geometry.parameters.path
        if (path) p.pieces[0].at = path.getPoint(t).applyMatrix4(n.matrix)
        return !!path
      })
    }
    function under(top) { return function (o) { for (; o; o = o.parent) if (o === top) return true; return false } }
    function not(f) { return function (a, b, d) { return !f(a, b, d) } }
    function pic(what, pg) { return 'In your photos' + (what ? ' (' + what + ')' : '') + (pg ? ', and on manual page ' + pg : '') + '.' }
    function man(pg, item) { return (item ? 'Item ' + item + ' on' : 'On') + ' manual page ' + pg + '. No photo shows it clearly, so its exact shape and place are approximate.' }
    var inDoor = under(r.encDoor), inFloor = under(r.floorG), onPlaten = function (o) { return o.parent === r.platen }

    /* ===== the whole baler: each section stays in one piece, and its panel opens that section ===== */
    open('all')
    function main(id, name, desc, check, how) { p = part('w_' + id, name, 'pic', how || pic(''), null, desc, check, null); p.section = id }
    main('body', 'Frame and chamber', 'The welded steel body that everything else bolts to. The bottles are pressed inside it.', 'Look for cracked welds, bent posts and bulging walls.')
    p.copy([0, 0, 0], ['frame', 'chamber'])
    main('load', 'Loading door', 'The upper front door, where the bottles go in.', 'Check the hinges, the latch and the red half of the safety switch.')
    p.copy([-.4, .7, 2.6], ['load_door', 'balefull'], function (o) { return !under(r.platen)(o) })
    main('unload', 'Unloading door', 'The lower front door. It opens to let the finished bale out.', 'Look for bent hinges and cracked welds.')
    p.copy([-.4, -.3, 3.4], 'unload_door')
    main('latch', 'Door latch and turnbuckle', 'The steel angle that holds the unloading door shut, and the turnbuckle with the red hand wheel that clamps it.', 'Grease the threads and check the pins.')
    p.copy([2.2, -.3, 1.6], ['doorlatch', 'latch'])
    main('platen', 'Platen', 'The heavy frame that presses the bottles. It is moved to the side here. In the baler it hangs from the rod.', 'Look for a platen that is not level, and for worn or missing wear pads.')
    p.copy([-3.6, -.6, 0], 'platen'); p.copy([-3.6, -.6, 0], 'wearpads')
    main('cyl', 'Cylinder and rod', 'The hydraulic cylinder on top that pushes the platen down.', 'Look for oil at the cap, the fittings and the welds.')
    p.copy([0, 1.9, 0], ['cylinder', 'rod'])
    main('eject', 'Bale ejector', 'The strap, hook and slide that tip the finished bale out.', 'Look for a frayed strap and a bent hook.', 'Part of it shows in your photos. The hook and the retainer are from manual page 34.')
    p.copy([-3.4, -.4, 2.4], ['ej_plate', 'strap_ret', 'ej_hook'])
    main('motor', 'Motor and pump', 'The electric motor and the pump under it.', 'Listen for a noisy pump. Look for leaks and loose bolts.')
    p.copy([2.6, .4, -1.8], ['motor', 'motor_trip', 'padapt', 'pump', 'fit_pump'])
    main('tank', 'Oil tank', 'The black oil tank on the back.', 'Check the oil level with the ram up.')
    p.copy([.2, -.1, -3.4], ['tank', 'sight', 'endcover', 'breather', 'suction_fit'])
    main('valve', 'Control valve', 'The valve block on top of the tank. It sends oil to push the platen down or bring it up.', 'Look for oil under the block.')
    p.copy([.2, 1.1, -3.4], ['manifold', 'dirvalve', 'relief', 'gauge_port', 'fit_cyl', 'fit_in', 'plugs', 'valve_screws'])
    main('box', 'Control box', 'The grey box on the right side with the key switch and the buttons.', 'Lock out the power before opening it.')
    p.copy([2.4, .6, .6], ['encl', 'keysw', 'upbtn', 'downbtn', 'estop'])
    main('sw', 'Switches and cables', 'The upper limit switch, the loading door switch and their conduit.', 'Check that each switch works before a shift.')
    p.copy([.6, 1.5, 1.2], ['splice', 'ls1', 'ls2'], function (o) { return !under(r.platen)(o) && !under(r.ldPivot)(o) })

    /* ===== frame and chamber ===== */
    open('body')
    function fr(id, name, off, ok, desc, check, how) { p = part(id, name, 'pic', how || pic('', '33'), null, desc, check, 'Chamber weldment M30HD-1050-STRAP (item 5): it is one welded piece and does not come apart'); p.whole = 'frame'; p.copy(off, 'frame', ok) }
    fr('b_base', 'Base', [0, -1.2, 0], function (o, m) { return m.y < .4 }, 'The heavy base the baler stands on, with the two bent wire guides on the front.', 'The baler must stand level. Look for rust and cracked welds where the oil and water collect.')
    fr('b_front', 'Front posts', [0, 0, 1.6], function (o, m) { return m.z > 1.1 && m.y > .4 && m.y < 4.6 }, 'The two front posts carry the door hinges on the left and the latch on the right.', 'Look for bent posts and cracked hinge welds.')
    fr('b_side', 'Side posts and rails', [1.3, 0, 0], function (o, m) { return m.z < 1.1 && m.y > .4 && m.y < 4.6 && m.x > 0 && m.x < 1.6 }, 'The two heavy side posts hold the top beam down against the press force. The rails tie them to the front posts, and two straps on the right carry the control box.', 'Look for cracked welds where the posts meet the beam and the base.')
    p.copy([-1.3, 0, 0], 'frame', function (o, m) { return m.z < 1.1 && m.y > .4 && m.y < 4.6 && m.x < 0 })
    fr('b_arm', 'Turnbuckle arm', [2.3, 0, 0], function (o, m) { return m.x > 1.6 && m.y < 2 }, 'The fixed arm near the back that the turnbuckle is pinned to.', 'Look for a bent arm, a worn pin hole and cracked welds.')
    fr('b_top', 'Top beam and lifting eyes', [0, 1.5, 0], function (o, m) { return m.y > 4.6 }, 'The beam across the top carries the cylinder. It is narrower than the body and sits between a front deck and a rear deck. The plates at its ends have holes for lifting the baler.', 'Look for a bowed beam and cracked welds round the cylinder. Use both lifting eyes together.')
    p = part('b_wall', 'Side walls', 'pic', pic(''), 'chamber', 'The two side walls of the chamber. The wear pads on the platen slide against them.', 'Look for bulging and deep scrape marks.')
    p.copy([0, 0, 0], 'chamber', function (o, m, s) { return m.x < -1.2 && s.z > 2 }); p.copy([0, 0, 0], 'chamber', function (o, m, s) { return m.x > 1.2 && s.z > 2 })
    p = part('b_back', 'Back wall', 'pic', pic('the light shows through the gaps'), 'chamber', 'The back wall is made of upright slats with gaps between them, so the tie wire can run down behind the bale. The strap for the ejector runs up the middle.', 'Keep the gaps clear of packed plastic. Look for bent slats.')
    p.copy([0, 0, -1.7], 'chamber', function (o, m) { return m.z < -1 && !inFloor(o) })
    p = part('b_floor', 'Chamber floor', 'pic', pic(''), 'chamber', 'The floor the bale sits on, with raised bars so the wire can pass under the bale.', 'Look for a bent floor and bars that have come loose.')
    p.copy([0, -.35, 2.6], r.floorG)

    /* ===== doors ===== */
    open('load')
    p = part('l_door', 'Loading door', 'pic', pic('', '33'), 'load_door'); p.copy([0, 0, 0], 'load_door', function (o, m, s) { return !(s.y < .25 && m.x > .9 && m.z > 1.36 && m.y < 3.2) })
    p = part('l_pin', 'Hinge rod', 'man', man(33, 45), 'hinges', 'One long rod runs down through all the hinge knuckles. A small pin at each end keeps it in.', 'Look for a bent or worn rod. Grease the knuckles.', 'Hinge rod M30STD-7115 (item 45) · tension pins 5/32 x 3/4 1613 (item 20, two)')
    p.copy([-.5, 1.6, 0], 'hinges', function (o, m) { return m.y > 3 })
    p = part('l_latch', 'Loading door latch', 'pic', pic('', '33'), 'load_door', 'The small lever on the bottom right corner. Lift it to open the door.', 'Check it drops in fully and the bolt is not loose.', 'Latch M30STD-7200 (item 50) · screw 3/8-16 x 1 1/4 9230 (item D) · nut 9143 (item C)')
    p.copy([.7, 0, .8], 'load_door', function (o, m, s) { return s.y < .25 && m.x > .9 && m.z > 1.36 && m.y < 3.2 })
    p = part('l_bf', 'Bale full window', 'pic', pic('the block of holes with the arrow', '14'), 'balefull'); p.copy([.1, -.3, 1.1], r.bfMeshes.slice(0, 2))
    p = part('l_mag', 'Door half of the safety switch', 'pic', pic('the red block on the inside of the door', '35'), 'ls2', 'The red block on the inside of the door. When the door shuts, it comes next to the switch and tells the controller the door is closed.', 'Check it is tight and clean, and lines up with the switch.', 'Safety switch N60STD-9011 (item 7)')
    p.copy([.2, .5, -1.1], r.ldMag)

    open('unload')
    p = part('u_door', 'Unloading door', 'pic', pic('', '33'), 'unload_door'); p.copy([0, 0, 0], 'unload_door')
    p = part('u_pin', 'Hinge pin', 'pic', pic('the round pin head on top of the hinge', '33'), 'hinges', 'The long pin the door hangs on. It drops down through the knuckles on the door and the baler.', 'Grease the hinge. A door that sags or drags usually has a worn pin.', 'Hinge pin assembly M48MP-5010 (item 30)')
    p.copy([0, 2.0, 0], 'hinges', function (o, m) { return m.y < 3 })
    p = part('u_kn', 'Hinge knuckles on the post', 'pic', pic('', '33'), 'frame', 'The short tubes welded to the left front post. The knuckles on the door sit between them.', 'Look for cracked welds and egg-shaped holes.', null)
    p.copy([-.9, 0, 0], 'frame', function (o, m, s) { return m.x < -1.25 && m.y < 2.6 && s.y < .4 && m.z > 1.1 && m.y > .42 })

    open('latch')
    p = part('t_latch', 'Unloading door latch', 'pic', pic('', '33'), 'doorlatch'); p.copy([0, 0, 0], 'doorlatch', function (o, m, s) { return s.x > .1 || s.z > .13 })
    p = part('t_pin', 'Latch hinge pin', 'man', man(33, 30), 'doorlatch', 'The pin the latch swings on. It is the same as the pin in the door hinge.', 'Grease it, and look for wear.', 'Hinge pin assembly M48MP-5010 (item 30)')
    p.copy([0, 1.9, 0], 'doorlatch', function (o, m, s) { return s.x < .1 && s.y > 2 && s.z < .13 })
    p = part('t_tb', 'Turnbuckle and hand wheel', 'pic', pic('the right side', '33'), 'latch'); p.copy([1.0, 0, -.2], 'latch', function (o, m, s) { return !(s.y > .25 && s.y < .35 && s.x < .1) && !(Math.abs(m.y - 1.49) < .03 && s.x < .16) })
    p = part('t_clv', 'Fork pins', 'pic', pic('', '33'), 'latch', 'The two pins that join the forks to the latch arm and to the arm near the back.', 'Look for worn pins and missing keeper pins.', 'Part of turnbuckle M30HD-1310 (item 10)')
    p.copy([1.0, .7, -.2], 'latch', function (o, m, s) { return (s.y > .25 && s.y < .35 && s.x < .1) || (Math.abs(m.y - 1.49) < .03 && s.x < .16) })
    p = part('t_arm', 'Arm on the baler', 'pic', pic('the right side', '33'), 'frame', 'The fixed arm welded to the side of the baler. The back end of the turnbuckle pins to it.', 'Look for a bent arm and cracked welds.', null)
    p.copy([.2, -.2, -.6], 'frame', function (o, m) { return m.x > 1.6 && m.y < 2 })

    /* ===== platen ===== */
    open('platen')
    var small = function (o) { return o.geometry.type === 'PlaneGeometry' }
    function sleeve(o, m, s) { return onPlaten(o) && Math.abs(m.x + .68) < .02 && s.x > .2 && s.x < .26 && s.y > .3 }
    p = part('p_frame', 'Platen', 'pic', pic('', '34'), 'platen'); p.copy([0, 0, 0], 'platen', function (o, m, s) { return onPlaten(o) && !small(o) && !sleeve(o, m, s) })
    p = part('p_large', 'Wear pads, large', 'pic', pic('the white plates on both sides', '34'), 'wearpads', '', '', 'Wear pad large M30HD-3016 (item 15, two) · pop rivets 9137 (item B)')
    p.copy([-.8, .2, 0], r.wpads[0].m); p.copy([.8, .2, 0], r.wpads[1].m)
    p = part('p_small', 'Wear pads, small', 'man', man(34, 10), 'wearpads', '', '', 'Wear pad small M30HD-3014 (item 10, two) · pop rivets 9137 (item B)')
    p.copy([.2, .5, -.8], r.wpads[2].m); p.copy([.2, .5, -.8], r.wpads[3].m)
    p = part('p_mag', 'Limit switch magnet', 'pic', pic('the round disc on the front tube', '25'), 'ls1', 'The round magnet that tells the upper limit switch the platen is at the top. It sits on a sleeve on the front tube, with a slot so it can be moved up or down.', 'Check it is tight and clean. If it is loose or missing, the power unit keeps running with the platen up.', 'Magnet SC45-8610 (item 5)')
    p.copy([-.25, 0, 1.0], r.ls1Mag); p.copy([-.25, 0, .55], 'platen', sleeve)
    p = part('p_dec', 'Stickers', 'pic', pic('the yellow and the red stickers on the front tube'), 'platen', 'ENGAGE EJECTOR shows which way the ejector slide moves. The red one is a safety warning.', 'Replace them when they can no longer be read.', null)
    p.copy([.1, .05, .75], 'platen', small)
    p = part('p_ptr', 'Bale full pointer', 'pic', pic('the small bracket on the front right corner') + ' The arrow on it is from manual page 14, no photo shows it.', 'balefull', 'The small bracket with the inside arrow. When you can see it through the holes in the loading door, the bale is full.', 'Check it is not bent and the arrow can be read.')
    p.copy([.5, -.15, .6], r.bfMeshes.slice(2))
    p = part('p_slide', 'Ejector slide and handle', 'pic', pic('the bar in the middle gap', '34') + ' The handle is from the manual. In your photo the front end of the bar shows two empty slots and no handle.', 'ej_slide'); p.copy([0, -.75, .7], 'ej_slide')

    /* ===== cylinder ===== */
    open('cyl')
    var fitting = function (o, m, s) { return m.x < -.26 && m.y > 5.5 }
    var nut = function (o, m, s) { return s.y < .065 && Math.abs(m.y - 5.45) < .02 }
    p = part('c_barrel', 'Cylinder', 'pic', pic('', '40'), 'cylinder', '', '', 'Complete cylinder M30HD-8200 (item 10)'); p.copy([0, 1.6, 0], 'cylinder', function (o, m, s) { return !fitting(o, m, s) && !nut(o, m, s) })
    p = part('c_fit', 'Hose fittings and return pipe', 'pic', pic('the two connections at the top left', '40'), 'cylinder', 'The top fitting feeds the space above the piston and pushes the platen down. The block below it feeds the steel pipe that runs down to the rod end and brings the platen up.', 'Look for oil at both connections and at the bottom of the pipe.', '90° fittings 8MB-6FPX M42-8722 (item 5, two)')
    p.copy([-.8, 1.6, 0], 'cylinder', fitting)
    p = part('c_nut', 'Cylinder nuts and bolts', 'man', man(40, '20 and 30'), 'cylinder', 'Four bolts with lock nuts hold the cylinder to the top beam.', 'Check that all four are tight.', 'Bolts 1/2 x 2 1/2 9259 (item 30, four) · nylock nuts 1/2 in 9229 (item 20, four)')
    p.copy([0, 2.3, 0], 'cylinder', nut)
    p.piece([0, .75, 0], function (g) { [[-.29, .29], [.29, .29], [-.29, -.5], [.29, -.5]].forEach(function (q) { bolt(g, .035, .22, p.M(0x8c949b, { metalness: .6 }), q[0], 5.3, q[1], -1) }) })
    p = part('c_pist', 'Piston', 'asm', 'Inside the cylinder, so no photo or drawing shows it. Its shape and seals are assumed.', 'rod', 'The round piston on the end of the rod. Its seals stop oil leaking from one side to the other.', 'If the platen drifts down or presses weakly with good pump pressure, the seals may be worn.', null)
    p.copy([0, -2.05, 0], r.piston)
    p = part('c_rod', 'Rod and end plate', 'pic', pic('the chrome rod and its square plate', '40'), 'rod', '', '', null)
    p.copy([0, -2.6, 0], r.rod); p.copy([0, -2.6, 0], 'platen', function (o, m, s) { return onPlaten(o) && Math.abs(s.x - .62) < .01 && Math.abs(s.z - .62) < .01 })
    p = part('c_bolt', 'Platen bolts', 'pic', pic('the four bolt heads round the rod', '40'), 'rod', 'Four bolts hold the end of the rod to the platen.', 'Check that all four are tight. A knock at the start of the stroke can mean a loose bolt.', 'Bolts 1/2 x 2 9258 (item 25, four) · split lock washers 1/2 in 9212 (item 15, four)')
    p.piece([0, -2.15, 0], function (g) { [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (q) { bolt(g, .035, .18, p.M(0x8c949b, { metalness: .6 }), q[0] * .24, 4.45, q[1] * .24, 1) }) })

    /* ===== ejector ===== */
    open('eject')
    p = part('e_strap', 'Ejector strap', 'pic', pic('the dark strap on the chamber floor', '34') + ' It is drawn yellow as in the manual.', 'ej_plate'); p.copy([0, 0, 0], 'ej_plate')
    p = part('e_hook', 'Ejector hook', 'man', man(34, 40), 'ej_hook', '', '', 'Ejector hook M42BC-60-115116 (item 40)'); p.copy([0, 1.1, 0], 'ej_hook', function (o, m, s) { return s.x > .06 && s.x < .5 && s.y > .2 || s.x > .5 && s.y > .08 })
    p = part('e_bump', 'Bumpers and nuts', 'man', man(34, 50), 'ej_hook', 'Two small bumpers inside the hook that cushion the slide.', 'Check both are there and tight.', 'Bumpers M60CB-6101 (item 50, two) · nylock nuts 1/4 9133 (item A, two)')
    p.copy([0, .75, .7], 'ej_hook', function (o, m, s) { return s.x < .1 && s.y < .1 })
    p = part('e_pin', 'Strap pins', 'man', man(34, 35), 'ej_hook', 'A pin holds the strap at each end: one in the hook, one at the front of the floor.', 'Look for worn or bent pins.', 'Pin M30HD-6055-E (item 35, two)')
    p.copy([0, .55, -.5], 'ej_hook', function (o, m, s) { return s.x > .5 && s.y < .08 }); p.copy([0, 0, .8], 'strap_ret', function (o, m, s) { return s.x > .4 && s.x < .5 })
    p = part('e_ret', 'Strap retainer', 'man', man(34, 20), 'strap_ret', '', '', 'Strap retainer M30HD-60-115519 (item 20)'); p.copy([0, .5, .3], 'strap_ret', function (o, m, s) { return s.x > .5 })
    p = part('e_scr', 'Retainer screws', 'man', man(34, 'D and E'), 'strap_ret', 'Two screws with split washers clamp the retainer over the strap.', 'Check both are tight.', 'Screws 5/16-18 x 1 9042 (item D, two) · split lock washers 9038 (item E, two)')
    p.copy([0, .95, .3], 'strap_ret', function (o, m, s) { return s.x < .1 })
    p = part('e_slide', 'Ejector slide', 'pic', pic('the bar in the middle of the platen', '34'), 'ej_slide', '', '', 'Ejector slide M30HD-6050-E (item 30)'); p.copy([0, 0, 1.2], 'ej_slide', function (o, m) { return m.z < 1.03 || m.z > 1.14 })
    p = part('e_hand', 'Slide handle', 'man', 'Item 25 on manual page 34. In your photo the front end of the slide shows two empty slots and no handle.', 'ej_slide', 'The black handle on the front of the slide. Pull it up, then push the slide back into the hook.', 'If the handle is missing, the slide is hard to push back safely.', 'Handle M48MP-6023 (item 25) · screws 1/4-20 x 1 3/4 9190 (item C, two) · nuts 9133 (item A)')
    p.copy([0, .5, 1.6], 'ej_slide', function (o, m) { return m.z > 1.03 && m.z < 1.14 })
    p = part('e_twine', 'Twine hook', 'man', man(34, 55), 'twine_hook'); p.copy([-.4, 0, 0], 'twine_hook')

    /* ===== motor and pump, stacked as they come apart ===== */
    open('motor')
    p = part('m_mot', 'Motor', 'pic', pic('the motor on the bench', '36'), 'motor', '', '', 'Motor 2 HP single phase M42-8712 (item 90)'); p.copy([0, 1.5, 0], 'motor')
    p = part('m_trip', 'Reset button', 'pic', pic('the red button under the terminal box'), 'motor_trip', '', '', null); p.copy([.5, 1.15, 0], 'motor_trip')
    p = part('m_cap', 'Capacitors', 'pic', pic('the open motor: two silver ones and one black one') + ' The values are hard to read, so check the labels.', 'motor', 'They sit under the three covers on the side of the motor. The black one gives the motor its push to start. The two silver ones stay in use while it runs.', 'Lock out and discharge them first. Look for a swollen or leaking can. A motor that hums and does not start often has a bad capacitor.', null)
    p.piece([-1.0, 1.5, -.5], function (g) {
      ;[-.24, 0, .24].forEach(function (d, i) {
        var run = i < 2, m = run ? p.M(0xc6cbce, { metalness: .7, roughness: .3 }) : p.M(0x1b1d20)
        rod(g, .085, run ? .4 : .32, m, .65 + d, 4.5, -2.1); rod(g, .09, .02, p.M(0x8c949b), .65 + d, run ? 4.7 : 4.66, -2.1)
        ;[-.03, .03].forEach(function (e) { box(g, .012, .06, .03, p.M(0xd6a516, { metalness: .6 }), .65 + d + e, run ? 4.74 : 4.7, -2.1) })
      })
    })
    p = part('m_mc', 'Motor coupler', 'man', man(36, 100), 'mcoupler'); p.copy([0, .98, 0], 'mcoupler')
    p = part('m_sp', 'Rubber spider', 'man', man(36, 85), 'spider'); p.copy([0, .78, 0], 'spider')
    p = part('m_pc', 'Pump coupler', 'man', man(36, 75), 'pcoupler'); p.copy([0, .58, 0], 'pcoupler')
    p = part('m_ad', 'Pump adaptor', 'pic', pic('the grey bell between the motor and the pump', '36'), 'padapt'); p.copy([0, -.1, 0], 'padapt')
    p = part('m_pump', 'Pump', 'pic', 'In your photo of the pump, and on manual page 36. The yellow and green caps in the photo are shipping caps, so they are left out.', 'pump', '', '', 'Pump hi-lo M60-8404 (item 25) · marked Concentric 4F663A'); p.copy([0, -.65, 0], 'pump')
    p.piece([0, -.65, 0], function (g) { rod(g, .045, .22, p.M(0x8c949b, { metalness: .6 }), .65, 3.68, -1.8) })
    p = part('m_fit', 'Pump outlet fitting', 'pic', pic('', '36'), 'fit_pump'); p.copy([.5, -.65, 0], 'fit_pump')
    p = part('m_suc', 'Suction hose and clamps', 'man', 'Items 5 and 55 on manual page 36, and the photo on page 24.', 'clamps', 'The thick grey hose that brings oil from the bottom of the tank to the pump, with a clamp at each end.', '', 'Suction hose 22 in 1826 (item 5) · hose clamps M60HP-8479 (item 55, two)')
    p.copy([-.5, -.75, 0], 'clamps'); p.copy([-.5, -.75, 0], 'hoses', function (o, m) { return m.y < 3.4 && o.geometry.type === 'TubeGeometry' })

    /* ===== oil tank: the round cover comes off a real hole ===== */
    open('tank')
    p = part('k_tank', 'Oil tank', 'pic', pic('the black tank on the back', '36'), 'tank'); p.copy([0, 0, 0], 'tank')
    p = part('k_cov', 'Clean-out cover', 'man', 'Item 10 on manual page 36, and the photo on page 24.', 'endcover'); p.copy([0, 0, -1.3], 'endcover')
    p = part('k_str', 'Suction strainer', 'man', man(36, 65), 'strainer'); p.copy([1.35, .3, 0], 'strainer')
    p = part('k_mag', 'Tank magnet', 'man', man(36, 87), 'magnet'); p.copy([1.0, -.2, 0], 'magnet')
    p = part('k_br', 'Breather cap', 'man', 'Item 40 on manual page 36, and the photo on page 24.', 'breather'); p.copy([0, .6, 0], 'breather')
    p = part('k_sight', 'Sight screw', 'man', man(24, 2), 'sight'); p.copy([-.6, 0, 0], 'sight')
    p = part('k_nip', 'Return pipe', 'man', man(36, 20), 'pnipple'); p.copy([0, 1.3, 0], 'pnipple')
    p = part('k_fit', 'Suction fitting', 'man', 'Items 42 and 125 on manual page 36, and the photo on page 24.', 'suction_fit'); p.copy([0, -.6, 0], 'suction_fit')

    /* ===== valve ===== */
    open('valve')
    p = part('v_man', 'Manifold', 'pic', pic('the block on top of the tank', '24'), 'manifold', '', '', 'Manifold M42-8720 (item 105)'); p.copy([0, 0, 0], 'manifold')
    p = part('v_gas', 'Gasket', 'man', man(36, 35), 'mgasket'); p.copy([0, -.3, 0], 'mgasket')
    var vPic = 'In your two photos of the valve.', loose = function (o) { return [r.dvCover].concat(r.dvCoils, r.dvNuts).some(function (t) { return under(t)(o) }) }
    p = part('v_dir', 'Directional valve', 'pic', vPic + ' Item 80 on manual page 36.', 'dirvalve'); p.copy([0, .4, 0], 'dirvalve', not(loose))
    p = part('v_cov', 'Wiring box cover', 'pic', vPic, 'dirvalve', 'The red plate held by four small screws. The coil wires join under it. It carries the valve number, the flow symbol and the pressure limits: 350 bar on P, A and B, and 210 bar on T.', 'Lock out first. Look for loose or burnt wires and for oil or water inside.', 'Marked RPEW4-063C11/12060EW1R51T1, 20908600'); p.copy([0, .75, 0], r.dvCover)
    p = part('v_coil', 'Coils', 'pic', vPic, 'dirvalve', 'The two silver coils, marked a and b on the cover. The PLC powers one to send the platen down and the other to bring it up.', 'Lock out first. Measure the resistance of both coils. They should read about the same. Look for a coil that is burnt or loose.', null)
    p.copy([-.42, .4, 0], r.dvCoils[0]); p.copy([.42, .4, 0], r.dvCoils[1])
    p = part('v_nut', 'Coil nuts', 'pic', vPic, 'dirvalve', 'The black ribbed nuts that hold the coils on. Undo one and its coil slides off.', 'Hand tight is enough. A loose nut lets the coil move and rattle.', null)
    p.copy([-.68, .4, 0], r.dvNuts[0]); p.copy([.68, .4, 0], r.dvNuts[1])
    p = part('v_scr', 'Valve screws', 'pic', 'Two of the four are in your photos of the valve. Item 160 on manual page 36.', 'valve_screws'); p.copy([0, 1.35, 0], 'valve_screws')
    p = part('v_rel', 'Relief valve', 'pic', 'In the picture you sent. Item 4 on manual page 24 and item 110 on page 36.', 'relief'); p.copy([0, 0, -.5], 'relief')
    p = part('v_gp', 'Pressure gauge port', 'man', 'Item 5 on manual page 24.', 'gauge_port'); p.copy([0, -.12, -.4], 'gauge_port')
    p = part('v_fc', 'Cylinder hose fittings', 'pic', pic('', '36'), 'fit_cyl'); p.copy([0, .05, .45], 'fit_cyl')
    p = part('v_fi', 'Pump hose fitting', 'pic', pic('', '36'), 'fit_in'); p.copy([.5, 0, 0], 'fit_in')
    p = part('v_pl', 'Plugs', 'man', man(36, 15), 'plugs'); p.copy([-.45, 0, 0], 'plugs')

    /* ===== control box ===== */
    open('box')
    p = part('x_box', 'Control box', 'pic', pic('', '35'), 'encl', '', '', 'Enclosure 12x12x6 M60EB-90-119312 (item 130)'); p.copy([0, 0, 0], 'encl', function (o) { return !inDoor(o) && !under(r.inner)(o) })
    p = part('x_door', 'Door', 'pic', pic('the open door and its labels'), 'encl', 'The door faces out to the right and is hinged along the front edge. Two latches on the back edge hold it shut. The labels inside give the supply and the serial number.', 'Keep it shut so dust and water stay out. Check both latches.', null); p.copy([.5, -1.2, 0], 'encl', inDoor)
    p = part('x_pan', 'Back panel', 'pic', pic('', '35'), 'encl', 'The steel plate that the controller, the starter and the terminals are mounted on.', 'Check the ground wire at the bottom is tight.', 'Panel 10.75 x 10.88 M60EB-90-119313 (item 140) · DIN rail N60STD-9465 (item 55)'); p.copy([.4, 0, 0], 'encl', under(r.inner))
    ;[['plc', '45', 1.1, 0], ['fuses', '50 to 52', 1.2, .3], ['terms', '12 to 30', 1.0, .3], ['starter', '40', 1.2, -.3], ['overload', '42', 1.0, -.3]].forEach(function (q) {
      p = part('x_' + q[0], '', 'pic', (q[0] === 'starter' || q[0] === 'overload' ? 'In your close-up photo' : 'In your photos') + ', the labelled photo on manual page 26, and item ' + q[1] + ' on page 35.', q[0]); p.copy([.4, q[2], q[3]], q[0])
    })
    ;[['keysw', 'Key switch', .42], ['upbtn', 'Up button (yellow)', .14], ['downbtn', 'Down button (green)', -.14], ['estop', 'Emergency stop', -.42]].forEach(function (q) {
      p = part('x_' + q[0], q[1], 'pic', pic('the front of the box', '35'), q[0])
      var front = function (o, m) { return m.z > 1.04 }
      p.copy([0, q[2] * .4, .75], q[0], front); p.copy([0, q[2] * .4, .4], q[0], not(front))
    })

    /* ===== switches and cables ===== */
    open('sw')
    p = part('s_ls1', 'Upper limit switch (LS1)', 'pic', pic('the small switch under the front edge, on the left', '25'), 'ls1', '', '', 'Magnetic switch SC45-9103 (item 10)'); p.copy([.5, -.45, 0], 'ls1', function (o) { return o !== r.ls1Mag })
    p = part('s_mag', 'Limit switch magnet', 'pic', pic('the round disc on the platen', '25'), 'ls1', 'The round magnet on the front tube of the platen. The switch turns on when the magnet comes level with it.', 'Check it is tight and clean.', 'Magnet SC45-8610 (item 5)'); p.copy([.2, -.7, 0], r.ls1Mag)
    p = part('s_ls2', 'Loading door switch (LS2)', 'pic', pic('the red switch under the front edge, on the right', '25'), 'ls2', '', '', 'Safety switch N60STD-9011 (item 7) · mount PP200-7006 (item 2)'); p.copy([0, -.5, 0], 'ls2', function (o) { return o !== r.ldMag })
    p = part('s_mag2', 'Door half of LS2', 'pic', pic('the red block on the inside of the door'), 'ls2', 'The red block on the inside of the loading door. It must come next to the switch for the baler to run.', 'Check it lines up when the door is shut.', 'Comes with safety switch N60STD-9011 (item 7)'); p.copy([0, -.5, .6], r.ldMag)
    p = part('s_spl', 'Splice boxes and conduit', 'pic', pic('the grey fittings and the bent conduit', '35'), 'splice'); p.copy([0, .3, 0], 'splice')
    p = part('s_mot', 'Motor power cable', 'pic', pic('the grey conduit on the right side'), 'motor_wire'); p.copy([.4, 0, 0], 'motor_wire'); onCable(p, .5)
    p = part('s_val', 'Valve cable', 'pic', pic('the black cable from the upper back edge of the box') + ' Where it enters the valve is approximate.', 'valve_wire'); p.copy([.2, .4, 0], 'valve_wire'); onCable(p, .5)
    p = part('s_cord', 'Power cord', 'pic', pic('the black cable under the control box', '35') + ' Where it runs after that is assumed.', 'cord'); p.copy([.6, 0, 0], 'cord'); onCable(p, .5)
    /* a faint outline of the baler, so it is clear where the switches sit */
    var ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(3.1, 4.8, 2.9)), new THREE.LineBasicMaterial({ color: 0x8a8f94, transparent: true, opacity: .5 }))
    ghost.position.set(0, 2.4, -.1); cur.root.add(ghost)

    return OUT
  }

  window.M30Sections = {
    LIST: LIST, build: build,
    NOTE: 'In photos: seen in your photos of the balers. In manual: from the manual’s photos and drawings, with no clear photo of yours, so the shape or place is approximate. Assumed: no photo or drawing shows it. Sizes are not measured.',
  }
})()
