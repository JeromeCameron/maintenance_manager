/* The section by section exploded view, shared by the sorting line and the T60XDRC baler.
   Only one section is drawn at a time, with numbered names and a line to each part, a slider, and the section's own parts list.

   x: { list: [{ id, title, view: { th, ph } }], whole: the way-out button, note: what the source tags mean, more(p, info, el)?, side: room kept for names each side?,
        scene, camera, rootG, stage, cvs, showTab, setGoal({ t, r, th, ph }), home, clear, ray(e),
        sections: { id: { root, parts, conveyor?, level?, pose(e)? } } }   pose is told how far apart the section is, 0 to 1
   A part: { id, num, name, src, how, desc, check, pn?, mats, pieces: [{ g, off, at? }] } */
(function () {
  var SOURCE = { pic: 'In photos', man: 'In manual', con: 'Confirmed', rec: 'On record', mod: 'Earlier model', asm: 'Assumed' }

  window.SectionViewer = function (x) {
    var list0 = x.list
    var $ = function (id) { return document.getElementById(id) }
    function el(tag, cls, text, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e }
    var still = window.matchMedia('(prefers-reduced-motion: reduce)')
    var cur = null, sel = null, hidden = [], ex = 0, exT = 0, labels = [], v = new THREE.Vector3()

    list0.forEach(function (s) {
      var d = x.sections[s.id]
      if (!d) return
      s.root = d.root; s.parts = d.parts; s.conveyor = d.conveyor; s.level = d.level; s.pose = d.pose
      if (s.pose) s.pose(0)
      s.root.updateMatrixWorld(true)
      s.parts.forEach(function (p) {
        p.pieces.forEach(function (q) {
          q.g.traverse(function (o) { o.userData.sub = p.id })
          q.box = new THREE.Box3()
          /* the piece's box in its parent's space; instanced pieces (cleats, staples) sit inside the box of the rest */
          var inv = q.g.parent.matrixWorld.clone().invert(), m4 = new THREE.Matrix4(), mids = []
          q.g.traverse(function (o) {
            if (!o.isMesh || o.isInstancedMesh) return
            o.geometry.computeBoundingBox()
            var bx = o.geometry.boundingBox.clone().applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld))
            q.box.union(bx); mids.push(bx.getCenter(new THREE.Vector3()))
          })
          /* the label points at the solid nearest the middle, so never at the gap between two rollers */
          var mid = q.box.getCenter(new THREE.Vector3())
          if (!q.at) q.at = mids.sort(function (a, b) { return a.distanceTo(mid) - b.distanceTo(mid) })[0]
        })
      })
    })

    /* on the stage: a way in, and a bar with the slider and the way out */
    var enterBtn = el('button', 'btn xenter', 'Exploded view', x.stage); enterBtn.type = 'button'
    var bar = el('div', 'xbar', null, x.stage); bar.hidden = true
    var back = el('button', 'btn', x.whole, bar); back.type = 'button'
    var lab = el('label', null, null, bar)
    var labText = el('span', null, 'Exploded view', lab)
    var slider = el('input', null, null, lab)
    slider.type = 'range'; slider.min = 0; slider.max = 100; slider.value = 0
    var title = el('div', 'xtitle', '', x.stage); title.hidden = true
    var layer = el('div', 'xlabels', null, x.stage); layer.hidden = true
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg')
    svg.setAttribute('aria-hidden', 'true'); layer.appendChild(svg)

    /* in the Parts tab: the section picker, then the section's own parts */
    var pane = document.querySelector('[data-pane="parts"]'), whole = $('partList')
    var pick = el('div', 'xpick'); pane.insertBefore(pick, whole)
    el('h3', null, 'Take a section apart', pick)
    var btns = el('div', 'btns', null, pick)
    list0.forEach(function (s) {
      var b = el('button', 'btn', s.title, btns); b.type = 'button'; b.setAttribute('aria-pressed', 'false')
      s.btn = b
      if (s.parts) b.onclick = function () { cur === s ? exit() : enter(s.id) }
      else b.disabled = true
    })
    if (list0.some(function (s) { return !s.parts })) el('p', 'note', 'The greyed-out sections are not drawn in detail yet.', pick)
    var list = el('div', 'xlist', null, pane); list.hidden = true
    var info = el('div', 'xinfo')

    /* light a part up, the way the baler models do */
    function light(p, on) {
      Object.keys(p.mats).forEach(function (k) {
        var m = p.mats[k]
        if (m.userData.c0 == null) m.userData.c0 = m.color.getHex()
        m.color.setHex(on ? 0xffb000 : m.userData.c0)
        if (m.emissive) m.emissive.setHex(on ? 0x5a3a00 : 0)
      })
    }
    function hover(p, on) { if (p !== sel) light(p, on); if (p.lab) p.lab.classList.toggle('hot', on) }

    function choose(p, scroll) {
      if (sel) { light(sel, false); sel.lab.classList.remove('on'); sel.row.setAttribute('aria-pressed', 'false'); sel.row.setAttribute('aria-expanded', 'false') }
      if (p === sel) p = null
      sel = p
      info.remove()
      if (!p) return
      light(p, true); p.lab.classList.remove('hot'); p.lab.classList.add('on')
      p.row.setAttribute('aria-pressed', 'true'); p.row.setAttribute('aria-expanded', 'true')
      info.textContent = ''
      el('p', null, p.desc, info)
      el('b', null, 'What to check', info); el('p', null, p.check, info)
      if (p.pn) { el('b', null, 'Part numbers', info); el('p', null, p.pn + '. Check against the manual before you order.', info) }
      el('b', null, 'How we know', info); el('p', null, p.how, info)
      if (x.more) x.more(p, info, el)
      p.row.after(info)
      x.showTab('parts')
      /* Stacked on a phone, the list is under the model: leave the model in view */
      if (scroll && pane.getBoundingClientRect().left > x.stage.getBoundingClientRect().right - 5) p.row.scrollIntoView({ block: 'nearest', behavior: still.matches ? 'auto' : 'smooth' })
      title.textContent = p.num + '  ' + p.name
    }

    function fill(s) {
      list.textContent = ''; labels.forEach(function (l) { l.d.remove(); l.line.remove(); l.dot.remove() }); labels = []
      el('h3', null, s.title + ', ' + s.parts.length + ' parts', list)
      s.parts.forEach(function (p) {
        var r = p.row = el('button', 'part', null, list); r.type = 'button'
        r.setAttribute('aria-pressed', 'false'); r.setAttribute('aria-expanded', 'false')
        el('span', 'num', p.num, r); el('span', 'xname', p.name, r); el('span', 'xs ' + p.src, SOURCE[p.src], r)
        var d = p.lab = el('button', 'xlab', null, layer); d.type = 'button'; d.tabIndex = -1
        d.setAttribute('aria-label', p.name)
        el('b', null, p.num, d); el('span', null, p.name, d)
        ;[r, d].forEach(function (n) {
          n.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') hover(p, true) })
          n.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hover(p, false) })
        })
        r.onclick = function () { choose(p); if (sel !== p) title.textContent = s.title }
        d.onclick = function () { choose(p, true); if (sel !== p) title.textContent = s.title }
        var line = document.createElementNS(NS, 'line'), dot = document.createElementNS(NS, 'circle')
        dot.setAttribute('r', 2.5); svg.appendChild(line); svg.appendChild(dot)
        labels.push({ p: p, d: d, line: line, dot: dot, x: 0, y: 0 })
      })
      el('p', 'note', x.note, list)
    }

    /* ---------- camera: fit the parts between the label columns ---------- */
    var OPEN = 48, FOOT = 74
    function names() { return x.stage.clientWidth >= 780 }
    function fit(amount) {
      var w = x.stage.clientWidth, h = x.stage.clientHeight, pts = [], whole = new THREE.Box3()
      cur.parts.forEach(function (p) {
        p.pieces.forEach(function (q) {
          var b = q.box
          for (var i = 0; i < 8; i++) {
            var c = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).addScaledVector(q.off, amount).applyMatrix4(q.g.parent.matrixWorld)
            pts.push(c); whole.expandByPoint(c)
          }
        })
      })
      var th = cur.view.th, ph = cur.view.ph, t = whole.getCenter(new THREE.Vector3()), cam = x.camera.clone()
      cam.aspect = w / h; cam.updateProjectionMatrix()
      var lx = 1 - 2 * (names() ? x.side || 196 : 40) / w, ly = 1 - (OPEN + FOOT) / h, r, k, lo, hi, best = { r: 150, t: t.clone() }
      for (r = 150; r >= 2; r -= r > 80 ? 1 : r > 6 ? .25 : .1) {
        /* come closer until it no longer fits, keeping what is on screen in the middle */
        for (k = 0; k < 2; k++) {
          cam.position.set(t.x + r * Math.sin(ph) * Math.sin(th), t.y + r * Math.cos(ph), t.z + r * Math.sin(ph) * Math.cos(th))
          cam.lookAt(t); cam.updateMatrixWorld(true)
          lo = new THREE.Vector2(9, 9); hi = new THREE.Vector2(-9, -9)
          pts.forEach(function (c) { v.copy(c).project(cam); lo.x = Math.min(lo.x, v.x); lo.y = Math.min(lo.y, v.y); hi.x = Math.max(hi.x, v.x); hi.y = Math.max(hi.y, v.y) })
          var half = r * Math.tan(cam.fov * Math.PI / 360)
          t.addScaledVector(v.setFromMatrixColumn(cam.matrix, 0), (lo.x + hi.x) / 2 * half * cam.aspect)
          t.addScaledVector(v.setFromMatrixColumn(cam.matrix, 1), ((lo.y + hi.y) / 2 - (FOOT - OPEN) / h) * half)
        }
        if ((hi.x - lo.x) / 2 > lx || (hi.y - lo.y) / 2 > ly) break
        best = { r: r, t: t.clone() }
      }
      x.setGoal({ t: best.t, r: best.r, th: th, ph: ph })
    }

    /* ---------- labels: two columns with a line to each part, so names never sit on each other ---------- */
    function put(col, left, w, h) {
      var rowH = 27, top = OPEN + 14, bottom = h - FOOT - 18, i
      col.sort(function (a, b) { return a.y - b.y })
      rowH = Math.min(rowH, (bottom - top) / Math.max(1, col.length - 1))
      col.forEach(function (l, i) { l.ly = Math.max(l.y, i ? col[i - 1].ly + rowH : top) })
      for (i = col.length - 1; i >= 0; i--) col[i].ly = Math.min(col[i].ly, i === col.length - 1 ? bottom : col[i + 1].ly - rowH)
      col.forEach(function (l) {
        var wd = l.w || (l.w = l.d.offsetWidth), lx = left ? 8 : w - 8 - wd
        l.d.style.transform = 'translate(' + lx.toFixed(1) + 'px,' + l.ly.toFixed(1) + 'px) translateY(-50%)'
        l.line.setAttribute('x1', (left ? lx + wd : lx).toFixed(1)); l.line.setAttribute('y1', l.ly.toFixed(1))
        l.line.setAttribute('x2', l.x.toFixed(1)); l.line.setAttribute('y2', l.y.toFixed(1))
        l.dot.setAttribute('cx', l.x.toFixed(1)); l.dot.setAttribute('cy', l.y.toFixed(1))
      })
    }
    /* fit the section again when a phone is turned or the window changes width */
    var lastW = 0
    window.addEventListener('resize', function () { var w = x.stage.clientWidth; if (cur && w && w !== lastW) fit(1); lastW = w })

    var wide = null
    function drawLabels() {
      var w = x.stage.clientWidth, h = x.stage.clientHeight
      if (wide !== names()) { wide = names(); layer.classList.toggle('short', !wide); labels.forEach(function (l) { l.w = 0 }) }
      var show = []
      labels.forEach(function (l) {
        var q = l.p.pieces[0]
        v.copy(q.at).add(q.g.position).applyMatrix4(q.g.parent.matrixWorld).project(x.camera)
        l.x = (v.x + 1) / 2 * w; l.y = (1 - v.y) / 2 * h
        var on = v.z < 1 && l.x > 0 && l.x < w && l.y > 0 && l.y < h
        if (l.on !== on) { l.on = on; l.d.style.visibility = on ? '' : 'hidden'; l.line.style.display = l.dot.style.display = on ? '' : 'none' }
        if (on) show.push(l)
      })
      /* the left half of the parts on the left, the right half on the right */
      show.sort(function (a, b) { return a.x - b.x })
      var half = Math.ceil(show.length / 2)
      put(show.slice(0, half), true, w, h); put(show.slice(half), false, w, h)
    }

    function setExplode(t) { exT = t; slider.value = Math.round(t * 100); labText.textContent = 'Exploded view ' + slider.value + '%' }
    function pose() {
      var e = ex * ex * (3 - 2 * ex)
      cur.parts.forEach(function (p) { p.pieces.forEach(function (q) { q.g.position.copy(q.off).multiplyScalar(e) }) })
      if (cur.pose) cur.pose(e)
      if (cur.conveyor) { var apart = ex > .001; if (apart && !cur.conveyor.hold) cur.conveyor.park(); cur.conveyor.hold = apart }
    }

    function enter(id) {
      var s = list0.filter(function (n) { return n.id === id })[0]
      if (!s || !s.parts) return
      if (cur) exit(true)
      x.clear()
      cur = s; ex = 0
      if (s.level) s.level() /* turning parts go upright first, so they move apart straight and the camera fits them */
      /* only this section is drawn */
      hidden = x.rootG.children.filter(function (o) { return o !== s.root && o.visible })
      hidden.forEach(function (o) { o.visible = false })
      fill(s)
      x.stage.classList.add('apart')
      bar.hidden = layer.hidden = title.hidden = list.hidden = false
      enterBtn.hidden = whole.hidden = true
      title.textContent = s.title
      list0.forEach(function (n) { n.btn.setAttribute('aria-pressed', String(n === s)) })
      x.showTab('parts')
      setExplode(1)
      if (still.matches) ex = 1
      lastW = x.stage.clientWidth
      pose(); fit(1)
    }
    /* quiet: something else is about to move the camera */
    function exit(quiet) {
      if (!cur) return
      if (sel) choose(null)
      ex = 0; setExplode(0); pose()
      hidden.forEach(function (o) { o.visible = true }); hidden = []
      cur.btn.setAttribute('aria-pressed', 'false')
      cur = null
      x.stage.classList.remove('apart')
      bar.hidden = layer.hidden = title.hidden = list.hidden = true
      enterBtn.hidden = whole.hidden = false
      if (quiet !== true) x.home()
    }
    enterBtn.onclick = function () { enter(list0.filter(function (s) { return s.parts })[0].id) }
    back.onclick = function () { exit() }
    slider.oninput = function () { setExplode(slider.value / 100) }

    /* name on hover */
    var hot = null
    x.cvs.addEventListener('pointermove', function (e) {
      if (!cur || e.pointerType !== 'mouse' || e.buttons) return
      var p = at(x.ray(e))
      if (p === hot) return
      if (hot) hover(hot, false)
      hot = p
      if (hot) hover(hot, true)
      x.cvs.style.cursor = hot ? 'pointer' : ''
    })
    x.cvs.addEventListener('pointerleave', function () { if (hot) hover(hot, false); hot = null; x.cvs.style.cursor = '' })
    function at(ray) {
      var hits = ray.intersectObject(cur.root, true)
      for (var i = 0; i < hits.length; i++) {
        var o = hits[i].object
        if (o.userData.sub && !(o.material.userData && o.material.userData.cage)) return cur.parts.filter(function (p) { return p.id === o.userData.sub })[0]
      }
      return null
    }

    return {
      has: function (id) { return !!x.sections[id] },
      on: function () { return !!cur },
      enter: enter,
      exit: exit,
      pick: function (ray) { var p = at(ray); if (p) choose(p === sel ? null : p, true); else choose(null); if (!sel) title.textContent = cur.title },
      step: function (dt) {
        if (Math.abs(exT - ex) > .0005) { ex = still.matches ? exT : ex + (exT - ex) * (1 - Math.pow(.004, dt)); if (Math.abs(exT - ex) < .002) ex = exT; pose() }
      },
      labels: drawLabels,
    }
  }
})()
