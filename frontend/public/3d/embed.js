/* Joins a 3D model to Maintenance Manager.
   - Keeps the model in the app's light or dark mode (live inside the app, the saved setting in its own tab).
   - Inside the app, the page sends the machine, its open downtime and the stock levels, and the model:
     opens Troubleshoot on the matching problem when the machine is down,
     offers "Raise a work order" on a fault that is found,
     and shows stock for a part in its details. */
(function () {
  var root = document.documentElement
  var host = null
  try { if (window.parent !== window) host = window.parent.document.documentElement } catch (e) { host = null }
  root.classList.add('mm')
  if (host) root.classList.add('mm-embedded')

  /* ---------- light and dark ---------- */
  var dark = window.matchMedia('(prefers-color-scheme: dark)')
  function appTheme() {
    if (host) return host.classList.contains('dark') ? 'dark' : 'light'
    var saved = null
    try { saved = localStorage.getItem('nuxt-color-mode') } catch (e) {}
    if (saved === 'dark' || saved === 'light') return saved
    return dark.matches ? 'dark' : 'light'
  }
  function applyTheme() {
    var t = appTheme()
    // The baler models restore their theme from this key when they start
    try { localStorage.setItem('baler-theme', t) } catch (e) {}
    if (root.getAttribute('data-theme') !== t) root.setAttribute('data-theme', t)
  }
  applyTheme()
  if (host) {
    new MutationObserver(applyTheme).observe(host, { attributes: true, attributeFilter: ['class'] })
  } else {
    window.addEventListener('storage', function (e) { if (e.key === 'nuxt-color-mode') applyTheme() })
    dark.addEventListener('change', applyTheme)
  }

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id) }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
  function send(msg) { if (host) { msg.mm = true; window.parent.postMessage(msg, location.origin) } }
  function words(s) {
    var stop = { baler: 1, the: 1, and: 1, from: 1, not: 1, wa: 1, due: 1, but: 1, fail: 1, with: 1, could: 1, despite: 1, when: 1, doe: 1, after: 1, for: 1, more: 1, one: 1, into: 1, then: 1, will: 1, wont: 1, line: 1, machine: 1 }
    return (String(s || '').toLowerCase().match(/[a-z]+/g) || [])
      .map(function (w) { return w.replace(/(ing|ed|es|s|e)$/, '') })
      .filter(function (w) { return w.length > 2 && !stop[w] })
  }
  function overlap(want, have) {
    return want.filter(function (x) {
      return have.some(function (y) { return x === y || (x.length > 3 && y.length > 3 && (x.indexOf(y) === 0 || y.indexOf(x) === 0)) })
    }).length
  }
  function sameName(a, b) {
    var n = function (s) { return String(s || '').toLowerCase().replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1').replace(/s$/, '') }
    return n(a) && n(a) === n(b)
  }

  var ctx = null            // { asset, siteId, downtime, stock, model } from the app page
  var openedFor = null      // the machine Troubleshoot was already opened for
  var raised = {}           // work orders raised this visit, by description

  /* ---------- Troubleshoot on the problem that matches the open downtime ---------- */
  function troubleshootDowntime() {
    if (!ctx || !ctx.asset || !ctx.downtime || openedFor === ctx.asset.id) return
    openedFor = ctx.asset.id
    var sel = $('tsSel'), tab = document.querySelector('.tabs [data-tab="ts"]')
    if (!sel || !tab) return
    var d = ctx.downtime, have = words([d.details, d.component, d.cause].join(' '))
    var scored = Array.prototype.filter.call(sel.options, function (o) { return o.value !== '' }).map(function (o) {
      var w = words(o.textContent), hit = overlap(w, have)
      return { o: o, score: w.length ? hit / Math.sqrt(w.length) : 0 }
    }).sort(function (a, b) { return b.score - a.score })
    tab.click()
    if (scored[0] && scored[0].score > 0 && (!scored[1] || scored[0].score > scored[1].score)) {
      sel.value = scored[0].o.value
      sel.dispatchEvent(new Event('change'))
    }
  }

  /* ---------- "Raise a work order" on a fault ---------- */
  function woButton(description, notes) {
    var done = raised[description]
    var b = el('button', 'mm-wo' + (done ? ' done' : ''), done ? 'Work order ' + done + ' raised' : (ctx.asset ? 'Raise a work order for ' + ctx.asset.name : 'Raise a work order'))
    b.type = 'button'
    if (!done) b.addEventListener('click', function () { send({ type: 'raise-wo', description: description, notes: notes }) })
    return b
  }
  function text(n) { return n ? n.textContent.trim() : '' }
  function decorateTroubleshoot() {
    var out = $('tsOut')
    if (!ctx || !out) return
    // Balers: a cause marked "Fault found"
    out.querySelectorAll('.cause.bad').forEach(function (card) {
      if (card.querySelector('.mm-wo')) return
      var problem = text(out.querySelector('.tshead strong')).replace(/^\d+\.\s*/, '')
      var cause = text(card.querySelector('.ctext'))
      var parts = Array.prototype.map.call(card.querySelectorAll('.chips .chip'), text)
      var ok = Array.prototype.map.call(out.querySelectorAll('.cause.ok .ctext'), text)
      var notes = 'Found with the ' + ctx.model + ' 3D model’s Troubleshoot checklist.'
      if (parts.length) notes += '\nParts to look at: ' + parts.join(', ') + '.'
      if (ok.length) notes += '\nAlready checked and OK: ' + ok.join('; ') + '.'
      card.appendChild(woButton(problem + ': ' + cause.charAt(0).toLowerCase() + cause.slice(1), notes))
    })
    // Sorting line: a symptom with its list of typical causes
    var list = out.querySelector('ol'), sel = $('tsSel')
    if (list && sel && !out.querySelector('.mm-wo') && !out.querySelector('.cause')) {
      var symptom = text(sel.options[sel.selectedIndex])
      var causes = Array.prototype.map.call(list.querySelectorAll('li'), function (li) { return li.firstChild ? li.firstChild.textContent.trim() : '' })
      out.appendChild(woButton(symptom, 'Found with the ' + ctx.model + ' 3D model’s Troubleshoot list.\nCauses to check: ' + causes.join('; ') + '.'))
    }
  }

  /* ---------- stock for the part being shown ---------- */
  function stockText(p) {
    var here = p.levels.filter(function (l) { return l.qty > 0 })
    if (!here.length) return { t: 'None in stock', cls: 'out' }
    here.sort(function (a, b) { return (b.siteId === ctx.siteId) - (a.siteId === ctx.siteId) || b.qty - a.qty })
    var t = here.map(function (l) { return l.qty + ' at ' + l.site }).join(', ')
    var total = here.reduce(function (n, l) { return n + l.qty }, 0)
    return total <= p.min ? { t: t + ', minimum ' + p.min, cls: 'low' } : { t: t, cls: '' }
  }
  function decorateInfo() {
    var info = $('info')
    if (!info || info.hidden) return
    // Lists in the part details read with commas, not middle dots
    info.querySelectorAll('.ipn p, .ih small').forEach(function (n) {
      if (/\u00b7/.test(n.textContent)) n.textContent = n.textContent.replace(/\s*\u00b7\s*/g, ', ')
    })
    if (!ctx || info.querySelector('.istock')) return
    // Each piece of text on its own, or a part number at the end of one runs into the next word and is missed
    var body = '', name = text(info.querySelector('h3')), walk = document.createTreeWalker(info, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) body += walk.currentNode.nodeValue + ' '
    var hits = ctx.stock.filter(function (p) {
      if (/[a-z]/i.test(p.no) && p.no.length >= 4) {
        var re = new RegExp('(^|[^\\w-])' + p.no.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^\\w-])', 'i')
        if (re.test(body)) return true
      }
      return sameName(p.name, name)
    }).slice(0, 4)
    if (!hits.length) return
    var box = el('div', 'istock')
    box.appendChild(el('b', null, 'In your stores'))
    hits.forEach(function (p) {
      var s = stockText(p), row = el('div', 'srow')
      row.appendChild(el('span', null, p.name + ', ' + p.no))
      row.appendChild(el('strong', s.cls, s.t))
      box.appendChild(row)
    })
    hits.forEach(function (p) {
      var b = el('button', null, hits.length > 1 ? 'Open ' + p.no + ' in Parts' : 'Open in Parts'); b.type = 'button'
      b.addEventListener('click', function () { send({ type: 'open', path: '/inventory?open=' + encodeURIComponent(p.no) }) })
      box.appendChild(b)
    })
    var before = info.querySelector('.irel, .isrc, .iact')
    if (before) info.insertBefore(box, before); else info.appendChild(box)
  }

  /* ---------- find the part an open issue is about ---------- */
  function partButtons() {
    return Array.prototype.slice.call(document.querySelectorAll('#partList .part')).map(function (b) {
      // The name without its list number or drawing code (the "V2" in "V2Eject hoses")
      var name = Array.prototype.filter.call(b.childNodes, function (n) { return !(n.classList && (n.classList.contains('num') || n.tagName === 'I')) })
        .map(function (n) { return n.textContent }).join('').trim()
        .replace(/^(?:[A-Z]{1,2}\d*|\d+)(?=[A-Z])/, '').replace(/^\d+\s*/, '')
      return { b: b, name: name }
    })
  }
  function partFor(description) {
    var have = words(description)
    var scored = partButtons().map(function (p) {
      var w = words(p.name), hit = overlap(w, have)
      return { p: p, hit: hit, score: w.length ? hit / Math.sqrt(w.length) : 0 }
    }).sort(function (a, b) { return b.score - a.score })
    var best = scored[0]
    if (!best || best.hit < 1 || (scored[1] && scored[1].score === best.score)) return null
    return best.p
  }
  function locateIssues() {
    if (!ctx || !ctx.issues || !document.querySelector('#partList .part')) return
    var found = {}
    ctx.issues.forEach(function (i) { var p = partFor(i.description); if (p) found[i.id] = p.name })
    send({ type: 'issue-parts', parts: found })
  }
  function showIssuePart(id) {
    var i = ctx && ctx.issues && ctx.issues.filter(function (x) { return x.id === id })[0]
    var p = i && partFor(i.description)
    if (!p) return
    var tab = document.querySelector('.tabs [data-tab="parts"]'); if (tab) tab.click()
    p.b.click()
  }

  /* ---------- messages from the app page ---------- */
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || e.source !== window.parent || !e.data || !e.data.mm) return
    var m = e.data
    if (m.type === 'context') {
      ctx = m
      document.querySelectorAll('.mm-wo').forEach(function (b) { b.remove() })
      decorateTroubleshoot()
      var old = document.querySelector('.istock'); if (old) old.remove()
      decorateInfo()
      troubleshootDowntime()
      locateIssues()
    } else if (m.type === 'show-part') {
      showIssuePart(m.issueId)
    } else if (m.type === 'wo-raised') {
      raised[m.description] = m.id
      document.querySelectorAll('.mm-wo').forEach(function (b) { b.remove() })
      decorateTroubleshoot()
    }
  })

  document.addEventListener('DOMContentLoaded', function () {
    // Plain wording for the hint under the model, hidden once the model has been touched
    var touch = window.matchMedia('(pointer: coarse)').matches
    document.querySelectorAll('.hint').forEach(function (h) {
      var pan = /pan/.test(h.textContent)
      h.textContent = touch ? 'Drag to turn, pinch to zoom' : 'Drag to turn, ' + (pan ? 'right-drag to move, ' : '') + 'scroll to zoom, click a part'
    })
    var stage = $('stage')
    if (stage) stage.addEventListener('pointerdown', function () { stage.classList.add('touched') }, { once: true })

    // Part group counts: "4 · manual pp.34" reads as "4 parts, manual pp.34"
    document.querySelectorAll('#partList summary small').forEach(function (s) {
      s.textContent = s.textContent
        .replace(/^(\d+)(\s*·\s*|$)/, function (m, n, sep) { return n + (n === '1' ? ' part' : ' parts') + (sep ? ', ' : '') })
        .replace(/\s*·\s*/g, ', ')
    })

    var out = $('tsOut'), info = $('info')
    if (out) new MutationObserver(decorateTroubleshoot).observe(out, { childList: true, subtree: true })
    if (info) new MutationObserver(decorateInfo).observe(info, { childList: true, attributes: true, attributeFilter: ['hidden'] })
    send({ type: 'ready' })
    locateIssues()
  })
})()
