/* Presentation only. No access to the encrypted payload, answer keys or learner records. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const play = byId('play'), board = byId('board'), svg = byId('svg');
  const molecule = byId('molecule'), arrows = byId('doneArrows'), dragLayer = byId('dragLayer');
  const dialog = byId('stepDialog'), compare = byId('compareStep'), tools = byId('studyTools');
  const code = byId('codeIn'), reveal = byId('revealCode');
  const tr = (ko, en) => document.documentElement.lang.startsWith('en') ? en : ko;
  const active = () => play.classList.contains('on');
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const status = byId('toast'), trace = byId('traceStep'), tip = byId('panTip');
  reveal.hidden = false;
  reveal.onclick = () => {
    const shown = code.type === 'password';
    code.type = shown ? 'text' : 'password';
    reveal.setAttribute('aria-pressed', String(shown));
    reveal.textContent = shown ? '숨김' : '표시';
    code.focus();
  };
  code.addEventListener('input', () => {
    if (!byId('codeGo').disabled) byId('lockMsg').textContent = '';
  });
  status.addEventListener('click', () => status.classList.remove('show'));
  // Tapping the already active mode used to reload a half-finished mechanism.
  document.addEventListener('click', e => {
    if (e.target.closest('#play [data-mode][aria-pressed="true"]')) e.stopPropagation();
  }, true);

  const page = document.createElement('div');
  page.className = 'compareNav';
  const previous = document.createElement('button'), next = document.createElement('button');
  const number = document.createElement('span');
  number.setAttribute('aria-live','polite');
  page.append(previous, number, next);
  dialog.append(page);
  function labels() {
    trace.textContent = tr('전자 이동 표시','Show arrows');
    tip.textContent = tr('빈 곳을 끌어 이동 · 배율을 눌러 전체 보기','Drag empty space to pan · Tap the percentage to fit');
    compare.textContent = tr('전후 비교','Compare');
    compare.title = tr('완료한 단계의 구조와 결합 변화','View completed steps');
    byId('compareTitle').textContent = tr('결합 변화','Bond changes');
    byId('closeCompare').setAttribute('aria-label',tr('닫기','Close'));
    previous.textContent = tr('‹ 이전 단계','‹ Previous');
    next.textContent = tr('다음 단계 ›','Next ›');
    byId('q').setAttribute('aria-label',tr('반응 검색','Search reactions'));
    byId('zoomOut').setAttribute('aria-label',tr('축소','Zoom out'));
    byId('zoomIn').setAttribute('aria-label',tr('확대','Zoom in'));
    byId('fitStep').setAttribute('aria-label',tr('전체 구조 맞춤','Fit to screen'));
    svg.setAttribute('aria-label',tr('전자 이동 그리기','Draw electron flow'));
    status.title = tr('눌러서 닫기','Tap to dismiss');
    updateZoom();
  }

  // The drawing engine maps pointer coordinates with getScreenCTM(). Changing only
  // the viewBox keeps its targets, lone pairs and curved arrows in the same space.
  let zoom = 1, center = null, bounds = null, pan = null, tipTimer;
  const levels = [1, 1.25, 1.5, 2, 2.5, 3];
  function updateZoom() {
    if (zoom === 1) tip.hidden = true;
    byId('zoomOut').disabled = zoom <= 1;
    byId('zoomIn').disabled = zoom >= levels[levels.length-1];
    byId('fitStep').textContent = zoom === 1 ? tr('맞춤','Fit') : Math.round(zoom*100)+'%';
    svg.classList.toggle('zoomed', zoom > 1);
  }
  function frame() {
    if (!active() || !bounds) return;
    const {x,y,width:w,height:h} = bounds;
    const W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    // Leave room for arrowheads and labels, and cap magnification on big displays.
    const scale = Math.min(W/(w+70), H/(h+70), 1.8) * zoom;
    const vw = W/scale, vh = H/scale;
    if (!center) center = [x+w/2,y+h/2];
    const limit = (v,a,size,span) => {
      const delta = Math.max(0,(size+70-span)/2), middle = a+size/2;
      return clamp(v,middle-delta,middle+delta);
    };
    center = [limit(center[0],x,w,vw), limit(center[1],y,h,vh)];
    svg.setAttribute('viewBox',[center[0]-vw/2,center[1]-vh/2,vw,vh].join(' '));
  }
  function setZoom(value) {
    if (dragLayer.childElementCount || holding) return;
    if (value > 1 && zoom === 1) {
      tip.hidden = false;
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => tip.hidden = true,2700);
    }
    zoom = value;
    if (zoom === 1) center = null;
    updateZoom();
    frame();
  }
  byId('zoomIn').onclick = () => setZoom(levels.find(v => v > zoom) || zoom);
  byId('zoomOut').onclick = () => setZoom(levels[levels.indexOf(zoom)-1] || 1);
  byId('fitStep').onclick = () => setZoom(1);
  // Only pan from unused space. The renderer gets first choice of all drag targets.
  board.addEventListener('pointerdown', e => {
    if (e.target.closest('svg') !== svg || !e.isPrimary || !center || zoom <= 1 ||
        holding || dragLayer.childElementCount || e.defaultPrevented) return;
    const scale = svg.viewBox.baseVal.width/svg.clientWidth;
    pan = {id:e.pointerId, x:e.clientX, y:e.clientY, start:center, scale};
    svg.setPointerCapture(e.pointerId);
    svg.classList.add('panning');
  });
  svg.addEventListener('pointermove', e => {
    if (!pan || pan.id !== e.pointerId) return;
    center = [pan.start[0]-(e.clientX-pan.x)*pan.scale,pan.start[1]-(e.clientY-pan.y)*pan.scale];
    frame();
  });
  function stopPan() {
    pan = null;
    svg.classList.remove('panning');
  }
  ['pointerup','pointercancel','lostpointercapture'].forEach(type => svg.addEventListener(type,e => {
    if (pan && pan.id === e.pointerId) stopPan();
  }));
  if (window.ResizeObserver) new ResizeObserver(frame).observe(svg);
  else window.addEventListener('resize',frame);

  // Snapshot only settled SVG groups. A clone never goes back into the live model.
  const steps = [];
  let current = null, index = 0, holding = null, settleTimer, pending = null;
  function copyGroup(group) {
    const copy = group.cloneNode(true);
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    copy.querySelectorAll('.halo,.vbond-glow').forEach(el => el.remove());
    copy.querySelectorAll('.on').forEach(el => el.classList.remove('on'));
    return copy;
  }
  function snapshot() {
    if (!molecule.childElementCount) return null;
    const box = molecule.getBBox();
    if (!(box.width > 0 && box.height > 0)) return null;
    const group = copyGroup(molecule), orders = new Map();
    group.querySelectorAll('[data-bond]').forEach(g => {
      orders.set(g.dataset.bond,g.querySelectorAll('.bond').length);
    });
    return {group,box,orders};
  }
  function fit(state) {
    stopPan();
    bounds = state?.box || null;
    zoom = 1;
    center = null;
    updateZoom();
    frame();
  }
  function drawComparison(slot, state, other, before) {
    const figure = dialog.querySelector(slot), drawing = figure.querySelector('svg');
    const group = copyGroup(state.group);
    let exclusive = 0, changed = 0;
    group.querySelectorAll('[data-bond]').forEach(g => {
      const id = g.dataset.bond, count = other.orders.get(id) || 0;
      if (state.orders.get(id) > count) {
        g.classList.add('changed');
        if (count) changed++;
        else exclusive++;
      }
    });
    const title = before ? tr('반응 전','Before') : tr('반응 후','After');
    const details = [];
    if (exclusive) details.push((before ? tr('끊어짐 ','Broken ') : tr('생김 ','Formed '))+exclusive);
    if (changed) details.push((before ? tr('차수 감소 ','Order ↓ ') : tr('차수 증가 ','Order ↑ '))+changed);
    const label = figure.querySelector('figcaption');
    label.textContent = title;
    const detail = document.createElement('small');
    detail.textContent = details.join(' · ');
    label.append(detail);
    drawing.setAttribute('aria-label',title+' '+detail.textContent);
    drawing.replaceChildren(group);
    if (before && trace.getAttribute('aria-pressed') === 'true') {
      drawing.append(copyGroup(steps[index][2]));
    }
    const {x,y,width:w,height:h} = state.box;
    const width = Math.max(235,w+60), height = Math.max(156,h+60);
    drawing.setAttribute('viewBox',[x+(w-width)/2,y+(h-height)/2,width,height].join(' '));
  }
  function showStep(i) {
    if (!steps[i]) return;
    index = i;
    const [before,after] = steps[i];
    drawComparison('.prior',before,after,true);
    drawComparison('.result',after,before,false);
    number.textContent = tr((i+1)+' / '+steps.length+'단계','Step '+(i+1)+' / '+steps.length);
    previous.disabled = i===0;
    next.disabled = i===steps.length-1;
    page.hidden = steps.length===1;
  }
  compare.onclick = () => {
    if (!steps.length || holding) return;
    showStep(steps.length-1);
    dialog.showModal();
  };
  trace.onclick = () => {
    trace.setAttribute('aria-pressed',String(trace.getAttribute('aria-pressed') !== 'true'));
    showStep(index);
  };
  previous.onclick = () => showStep(index-1);
  next.onclick = () => showStep(index+1);
  byId('closeCompare').onclick = () => dialog.close();
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
  };
  dialog.addEventListener('close', () => {
    dialog.querySelectorAll('svg').forEach(s => s.replaceChildren());
  });

  // Coordinates in a stage's start and end structures may exchange places.
  // Keep the accepted drawing on screen instead of showing interpolated, collapsed
  // bonds. The actual renderer still performs all chemistry, scoring and timing.
  function geometry() {
    const points = molecule.querySelectorAll('.drop-glow');
    if (points.length) return Array.from(points,
      atom => atom.getAttribute('cx') + ',' + atom.getAttribute('cy')).join(';');
    return Array.from(molecule.querySelectorAll('.bond'),
      line => ['x1','y1','x2','y2'].map(k => line.getAttribute(k)).join(',')).join(';');
  }
  function hold() {
    if (holding || !pending) return;
    tip.hidden = true;
    holding = document.createElementNS(svg.namespaceURI,'g');
    holding.setAttribute('aria-hidden','true');
    holding.classList.add('stepStill');
    holding.append(pending.arrows, pending.molecule);
    svg.append(holding);
    svg.classList.add('changing');
    compare.disabled = true;
  }
  function release() {
    clearTimeout(settleTimer);
    holding?.remove();
    holding = null;
    svg.classList.remove('changing');
  }
  function finish() {
    if (!pending) return;
    if (!active()) { reset(); return; }
    release();
    const result = snapshot();
    if (current && result) steps.push([current,result,pending.arrows]);
    current = result;
    pending = null;
    compare.disabled = !steps.length;
    fit(current);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && molecule.animate)
      molecule.animate([{opacity:.28},{opacity:1}],{duration:170,easing:'ease-out'});
  }
  function reset() {
    release();
    if (dialog.open) dialog.close();
    steps.length = 0;
    trace.setAttribute('aria-pressed','false');
    compare.disabled = true;
    pending = null;
    current = active() ? snapshot() : null;
    fit(current);
  }
  // Observe the public rendering contract, independent of the engine's scope.
  // Every accepted arrow is appended before motion. Clearing those arrows and
  // publishing the next instruction (or completion) commits a single step.
  const instruction = byId('instruction'), title = byId('rxTitle');
  const observer = new MutationObserver(records => {
    const touched = node => records.some(r => r.target === node);
    if (!active() || touched(play) || touched(title)) {
      reset();
      return;
    }
    if (!current) { current = snapshot(); fit(current); return; }
    const hasArrows = arrows.childElementCount > 0;
    if (touched(arrows) && hasArrows) {
      pending = {arrows:copyGroup(arrows),molecule:copyGroup(molecule),geometry:geometry()};
      return;
    }
    if (!pending) return;
    if (!hasArrows && touched(instruction)) { finish(); return; }
    if (!hasArrows || (touched(molecule) && !holding && pending.geometry !== geometry())) hold();
    // Some renderers update only the caption at the end. Debounce their last
    // geometry change; a route change or a reset always discards this timer.
    if (!hasArrows) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(finish,300);
    }
  });
  [molecule,arrows,instruction,title].forEach(node => observer.observe(node,{childList:true}));
  observer.observe(play,{attributes:true,attributeFilter:['class']});
  if (typeof dialog.showModal !== 'function') compare.hidden = true;
  tools.hidden = false;
  labels();
  reset();
  new MutationObserver(labels).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
})();
