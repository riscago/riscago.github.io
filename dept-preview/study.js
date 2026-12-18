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

/* Post-unlock navigation. Read the chapter catalogue and existing completion
   records only after the app has rendered. Never persist question contents. */
(() => {
  'use strict';
  const get = id => document.getElementById(id);
  const home = get('homeList'), list = get('chList'), playView = get('play');
  const ko = (a,b) => document.documentElement.lang.startsWith('en') ? b : a;
  const make = (tag, cls, text) => {
    const node = document.createElement(tag);
    node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const button = (cls,text,action) => {
    const node = make('button',cls,text);
    node.type = 'button';
    node.onclick = action;
    return node;
  };
  const available = () => typeof BOOK !== 'undefined' && Array.isArray(BOOK) &&
    typeof EXTRA !== 'undefined' && typeof marks === 'function' && typeof quizProgress === 'function';
  const sections = new Map();
  const routeTo = (n, section) => {
    sections.set(n,section);
    goGated('ch/'+n);
  };
  function dashboard() {
    if (!available()) return;
    const query = get('q');
    query.placeholder = ko('반응명, 시약, 유형 검색','Search reactions, reagents or types');
    const searching = !!query.value.trim();
    const intro = document.querySelector('#home .intro');
    if (intro) intro.hidden = true;
    if (searching) {
      home.classList.remove('catalogue');
      home.parentElement.scrollTop = 0;
      return;
    }
    if (home.querySelector('.studyHero') || !home.querySelector('.chap')) return;
    const ids = ORDER.filter(id => !unitLocked(id));
    if (!ids.length) return;
    const count = ids.filter(id => marks(id)).length;
    let last;
    try { last = localStorage.getItem(STORE+'.last'); } catch {}
    const revisit = ids.includes(last) && !marks(last);
    const id = revisit ? last : (ids.find(id => !marks(id)) || ids[0]);
    const n = chapOf(id).n;
    const hero = make('section','studyHero');
    const copy = make('div','studyCopy');
    const action = count === ids.length ? ko('다시 풀기','Review') :
      revisit ? ko('다시 열기','Reopen') : ko('그리기 시작','Start drawing');
    const lead = revisit ? ko('마지막으로 본 반응','Last viewed') : count === ids.length ?
      ko('메커니즘 복습','Review') : ko('다음 메커니즘','Up next');
    copy.append(make('small','',lead+' · '+ko(n+'장','Ch. '+n)),
      make('h2','',tx(RX[id].name)),
      button('startDrawing',action+'  →',()=>goGated('rx/'+id)));
    const meter = make('div','courseMeter');
    meter.style.setProperty('--pct', 100*count/ids.length+'%');
    meter.append(make('b','',count+' / '+ids.length),make('span','',ko('반응 완료','completed')));
    hero.append(copy,meter);
    const out = [hero, make('h2','courseHeading',ko('단원별 학습','Chapters'))];
    for (const c of BOOK) {
      const reactions = c.rows.filter(r=>RX[r.id]);
      const done = reactions.filter(r=>marks(r.id)).length;
      const card = make('article','chapterCard');
      const title = button('courseTitle',null,()=>routeTo(c.n,'mech'));
      title.append(make('span','unitNumber',ko(c.n+'장','Ch. '+c.n)),make('span','',tx(c.title)));
      const links = make('div','courseActions');
      const add = (key,name,value,total) => {
        if (!total) return;
        const item = button('courseLink',null,()=>routeTo(c.n,key));
        const track=make('span','miniTrack');
        track.style.setProperty('--pct',100*value/total+'%');
        item.append(make('span','',name),make('strong','',value+'/'+total),track);
        links.append(item);
      };
      add('mech',ko('메커니즘','Drawing'),done,reactions.length);
      let qCount=0, qDone=0;
      for (const [kind] of QKINDS) {
        const [d,all]=quizProgress(c.n,kind);
        qCount+=all; qDone+=d;
      }
      add('quiz',ko('문제','Quiz'),qDone,qCount);
      card.append(title,links);
      out.push(card);
    }
    home.classList.add('catalogue');
    home.replaceChildren(...out);
  }
  // Split the original rows into views, keeping each original click target intact.
  function chapter() {
    if (!available()) return;
    const match = location.hash.match(/^#\/?ch\/(\d+)$/);
    if (!match || list.querySelector('.sectionPicker')) return;
    const n = Number(match[1]);
    const labels = {
      mech:ko('메커니즘','Drawing'), quiz:ko('문제','Quiz'),
      principles:ko('원리','Principles'), med:ko('약화학','Med chem')
    };
    const groups = {mech:[],quiz:[],principles:[],med:[]};
    let section = 'mech';
    const headings = new Map(Object.keys(groups).map(k=>[t('sec_'+k),k]));
    const original = Array.from(list.children);
    if (!original.length || original.some(node=>node.classList.contains('sec')&&!headings.has(node.textContent))) return;
    for (const node of original) {
      if (node.classList.contains('sec')) { section=headings.get(node.textContent); continue; }
      if (node.matches('details.pr')) {groups.principles.push(...node.querySelectorAll('.pcard')); continue;}
      if (node.matches('details.res')) {groups.mech.push(node); continue;}
      groups[section].push(node);
    }
    const keys = Object.keys(groups).filter(k=>groups[k].length);
    if (!keys.length) return;
    const nav = make('div','sectionPicker');
    nav.setAttribute('role','group');
    nav.setAttribute('aria-label',ko('학습 유형','Study activity'));
    const controls = new Map();
    function select(key) {
      sections.set(n,key);
      for (const [k,control] of controls) {
        control.setAttribute('aria-pressed',String(k===key));
        for (const row of groups[k]) row.hidden = k!==key;
      }
      list.parentElement.scrollTop = 0;
    }
    for (const key of keys) {
      const control=button('',labels[key],()=>select(key));
      nav.append(control);
      controls.set(key,control);
    }
    for (const item of groups.quiz) {
      const meter=item.querySelector('.pr');
      if (meter) item.append(make('span','answeredCount',meter.getAttribute('aria-label')));
    }
    list.replaceChildren(nav,...keys.flatMap(k=>groups[k]));
    select(keys.includes(sections.get(n)) ? sections.get(n) : keys[0]);
  }
  // Observe only direct children. Replacing the lists queues a second callback
  // which exits on the existing hero/picker and never touches the reaction engine.
  new MutationObserver(dashboard).observe(home,{childList:true});
  new MutationObserver(chapter).observe(list,{childList:true});
  function rememberSection() {
    if (!available()) return;
    const parts=location.hash.replace(/^#\/?/,'').split('/');
    if (parts[0]==='quiz') sections.set(Number(parts[1]),'quiz');
    if (parts[0]==='rx' && RX[parts[1]]) sections.set(chapOf(parts[1]).n,'mech');
  }
  window.addEventListener('hashchange',rememberSection);
  rememberSection();
  dashboard();
  chapter();

  const focus = button('focusControl','',()=>{
    const on = focus.getAttribute('aria-pressed') !== 'true';
    focus.setAttribute('aria-pressed',String(on));
    playView.toggleAttribute('data-focus',on);
    updateFocus();
  });
  function updateFocus() {
    const on = playView.hasAttribute('data-focus');
    focus.textContent = on ? ko('설명 열기','Guide') : ko('집중','Focus');
    focus.title = on ? ko('풀이 안내 다시 보기','Restore instructions') : ko('풀이 안내를 접고 구조식 크게 보기','Expand drawing area');
    focus.setAttribute('aria-pressed',String(on));
  }
  const tools = get('studyTools');
  tools.insertBefore(focus,get('zoomTools'));
  updateFocus();
  new MutationObserver(()=>{
    playView.removeAttribute('data-focus');
    updateFocus();
  }).observe(get('rxTitle'),{childList:true});
  new MutationObserver(()=>{
    if (!get('instruction').querySelector('.count')) {
      playView.removeAttribute('data-focus');
      updateFocus();
    }
    get('instruction').scrollTop = 0;
  }).observe(get('instruction'),{childList:true});
  get('hintBtn').addEventListener('click',()=>{
    playView.removeAttribute('data-focus');
    updateFocus();
  });
  const feedback = get('qfb');
  feedback.setAttribute('aria-live','polite');
  new MutationObserver(()=>{feedback.scrollTop=0;}).observe(feedback,{childList:true});
  get('qhtml').addEventListener('keydown',e=>{
    if (e.target.id==='flip' && (e.key==='Enter'||e.key===' ')) {
      e.preventDefault();
      e.target.click();
    }
  });
})();
