import { SQUADS, PEOPLE, CONTESTS, ROLE_LABELS } from './data.js';
import { simulate, createReservation, remainingProjects, isReserved } from './engine.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const integer = value => new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 }).format(value);
const decimal = value => new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const state = { contestId: CONTESTS[0].id, reservations: [], results: [], requestId: 0, busy: false, valid: false, worker: null, timer: null, prev: {}, flash: '' };
const getContest = () => CONTESTS.find(contest => contest.id === state.contestId);
const getMode = () => $('input[name="mode"]:checked').value;
const setStatus = message => { $('#status').textContent = message; };
const squadById = id => SQUADS.find(squad => squad.id === id);

/* ---------- Fechas ---------- */
function shortDate(date) {
  return new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`)).replace(/[.-]/g, ' ').replace(/\s+/g, ' ').trim();
}
const dateRange = stage => `${shortDate(stage.start)} – ${shortDate(stage.end)}`;
const fullRange = contest => `${shortDate(contest.stages[0].start)} – ${shortDate(contest.stages[1].end)}`;

/* ---------- Números que cuentan ---------- */
function animateNumber(element, from, to, { ms = 800, format = decimal } = {}) {
  cancelAnimationFrame(element._raf);
  if (reduceMotion.matches || from === to || !Number.isFinite(from)) { element.textContent = format(to); return; }
  const begin = performance.now();
  const step = now => {
    const t = Math.min(1, (now - begin) / ms);
    const eased = 1 - Math.pow(1 - t, 4);
    element.textContent = format(from + (to - from) * eased);
    if (t < 1) element._raf = requestAnimationFrame(step);
  };
  element._raf = requestAnimationFrame(step);
}

/* ---------- Selector propio: nunca el del sistema ---------- */
const select = { open: false, active: 0, typed: '', typedAt: 0 };
function initSelect() {
  const trigger = $('#contest-trigger');
  const list = $('#contest-list');
  list.innerHTML = CONTESTS.map(contest => `<li class="select-option" role="option" id="option-${contest.id}" data-value="${contest.id}" aria-selected="false"><strong>${esc(contest.name)}</strong><small>${esc(contest.sector)} · ${fullRange(contest)}</small></li>`).join('');
  const options = $$('.select-option');
  const selectedIndex = () => CONTESTS.findIndex(contest => contest.id === state.contestId);
  const setActive = index => {
    select.active = (index + options.length) % options.length;
    options.forEach((option, i) => option.classList.toggle('active', i === select.active));
    trigger.setAttribute('aria-activedescendant', options[select.active].id);
    options[select.active].scrollIntoView({ block: 'nearest' });
  };
  const open = () => {
    if (select.open) return;
    select.open = true;
    list.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    setActive(selectedIndex());
  };
  const close = () => {
    if (!select.open) return;
    select.open = false;
    list.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
  };
  const choose = index => {
    const contest = CONTESTS[index];
    close();
    if (contest.id !== state.contestId) selectContest(contest.id);
  };
  trigger.addEventListener('click', () => (select.open ? close() : open()));
  trigger.addEventListener('keydown', event => {
    const key = event.key;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (!select.open) open(); else setActive(select.active + (key === 'ArrowDown' ? 1 : -1));
    } else if (key === 'Home' || key === 'End') {
      if (!select.open) return;
      event.preventDefault();
      setActive(key === 'Home' ? 0 : options.length - 1);
    } else if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (select.open) choose(select.active); else open();
    } else if (key === 'Escape') {
      if (select.open) { event.preventDefault(); close(); }
    } else if (key === 'Tab') {
      close();
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Búsqueda por letras: "s" salta a Sierra Azul.
      const now = Date.now();
      select.typed = now - select.typedAt > 700 ? key.toLowerCase() : select.typed + key.toLowerCase();
      select.typedAt = now;
      const found = CONTESTS.findIndex(contest => contest.name.replace('Concurso ', '').toLowerCase().startsWith(select.typed));
      if (found >= 0) { if (!select.open) open(); setActive(found); }
    }
  });
  list.addEventListener('pointerdown', event => event.preventDefault()); // no robar el foco al botón
  list.addEventListener('click', event => {
    const option = event.target.closest('.select-option');
    if (option) choose(options.indexOf(option));
  });
  list.addEventListener('pointermove', event => {
    const option = event.target.closest('.select-option');
    if (option && event.pointerType === 'mouse') setActive(options.indexOf(option));
  });
  document.addEventListener('pointerdown', event => { if (select.open && !event.target.closest('#contest-select')) close(); });
  trigger.addEventListener('blur', () => setTimeout(() => { if (select.open && !$('#contest-select').contains(document.activeElement)) close(); }, 0));
}

function selectContest(id) {
  state.contestId = id;
  renderContest();
  run();
}

/* ---------- Pantalla: concurso, capacidad, resultados ---------- */
function renderContest() {
  const contest = getContest();
  $('#contest-value').innerHTML = `<span>${esc(contest.name)}</span>`;
  $$('.select-option').forEach(option => option.setAttribute('aria-selected', String(option.dataset.value === contest.id)));
  $('#contest-description').textContent = contest.description;
  const people = contest.requirements.reduce((sum, req) => sum + req.count, 0);
  $('#contest-summary').innerHTML = [
    ['Etapa 1 · 2027', dateRange(contest.stages[0])],
    ['Etapa 2 · 2027', dateRange(contest.stages[1])],
    ['Personas que pide', `${people} personas`],
    ['Proyectos para mostrar', `${contest.projectsNeeded}`]
  ].map(([label, value]) => `<div class="summary-line"><span>${label}</span><strong>${value}</strong></div>`).join('');
  $('#requirements-body').innerHTML = contest.requirements.map(req => `<tr><td>${ROLE_LABELS[req.role]}</td><td>${req.count}</td><td>${req.hours.join(' / ')}</td><td>${req.minExperience}</td></tr>`).join('');
  renderCapacity();
}

function renderCapacity() {
  const contest = getContest();
  $('#capacity').innerHTML = SQUADS.map(squad => {
    const people = PEOPLE.filter(person => person.squadId === squad.id);
    const free = people.filter(person => !isReserved(person.id, contest, state.reservations)).length;
    const projects = remainingProjects(squad, state.reservations);
    return `<div class="capacity-card ${squad.color}"><h3>${esc(squad.name)}</h3>
      <div><span class="capacity-stat"><strong>${free} de ${people.length}</strong> personas libres para este concurso</span><span class="meter" aria-hidden="true"><span data-w="${free / people.length}"></span></span></div>
      <div><span class="capacity-stat"><strong>${projects} de ${squad.projects}</strong> proyectos para mostrar</span><span class="meter" aria-hidden="true"><span data-w="${projects / squad.projects}"></span></span></div></div>`;
  }).join('');
  const fill = () => $$('.meter span').forEach(bar => bar.style.setProperty('--w', bar.dataset.w));
  if (reduceMotion.matches) fill(); else { $$('.meter span').forEach(bar => bar.style.setProperty('--w', 0)); requestAnimationFrame(() => requestAnimationFrame(fill)); }
}

const selectedGroup = result => (getMode() === 'target' && result.targetGroup ? result.targetGroup : result.maxGroup);
const selectedScore = result => (getMode() === 'target' && result.targetGroup ? result.minimumAtTarget : result.maximum);

function domainOf(results, target, mode) {
  let low = Infinity;
  let high = -Infinity;
  results.forEach(result => result.histogram.forEach((bin, i) => { if (bin.count) { low = Math.min(low, i); high = Math.max(high, i); } }));
  if (low === Infinity) return [0, 11];
  if (mode === 'target' && target >= 180 && target < 420) {
    const index = Math.floor((target - 180) / 20);
    low = Math.min(low, index); high = Math.max(high, index);
  }
  return [Math.max(0, low - 1), Math.min(11, high + 1)];
}

function histogramHTML(result, domain, mode, target) {
  const [from, to] = domain;
  const bins = result.histogram.slice(from, to + 1).map((bin, k) => ({ ...bin, k, index: from + k }));
  const top = Math.max(1, ...bins.map(bin => bin.count));
  const selected = Math.max(0, Math.min(11, Math.floor((selectedScore(result) - 180) / 20)));
  const start = bins[0].start;
  const span = bins.length * 20;
  const showTarget = mode === 'target' && target >= start && target <= start + span;
  const label = bins.map(bin => `${bin.start} a ${bin.start + 20} puntos: ${integer(bin.count)} grupos`).join('; ');
  return `<div class="viz" style="--bins:${bins.length}">
    <div class="block-title"><h4>Cuántos grupos hay por puntaje</h4><span>${integer(result.feasible)} grupos</span></div>
    <div class="hist" role="img" aria-label="${label}">
      ${bins.map(bin => `<div class="hist-col ${bin.index === selected ? 'on' : ''}" data-tip="${bin.start} a ${bin.start + 20} puntos · ${integer(bin.count)} grupos" style="--k:${bin.k}"><span class="hist-bar" style="height:${bin.count ? Math.max(3, bin.count / top * 100) : 0}%"></span></div>`).join('')}
      ${showTarget ? `<div class="hist-target" style="left:${(target - start) / span * 100}%"><span>Meta ${integer(target)}</span></div>` : ''}
    </div>
    <div class="hist-axis"><span>${start}</span><span>puntos</span><span>${start + span}</span></div>
    <p class="viz-legend"><i></i> El rango de tu grupo está resaltado.</p>
    <details><summary>Ver como tabla</summary><div class="table-scroll" tabindex="0" role="region" aria-label="Grupos por rango de puntaje"><table class="viz-table"><thead><tr><th scope="col">Rango de puntaje</th><th scope="col">Grupos</th></tr></thead><tbody>${bins.map(bin => `<tr><td>${bin.start} a ${bin.start + 20}</td><td>${integer(bin.count)}</td></tr>`).join('')}</tbody></table></div></details>
  </div>`;
}

function renderResults() {
  const mode = getMode();
  const target = Number($('#target').value);
  const domain = domainOf(state.results, target, mode);
  $('#results').innerHTML = state.results.map((result, n) => {
    const squad = squadById(result.squadId);
    const heading = `<div class="card-heading"><div class="team-brand"><span class="team-monogram" aria-hidden="true">${squad.shortName[0]}</span><h3 class="team-name">${esc(squad.name)}</h3></div><span class="card-badge">Ficticio</span></div>`;
    if (!result.maxGroup) {
      return `<article class="result-card panel ${squad.color}" style="--n:${n}" aria-label="Resultado de ${esc(squad.name)}">${heading}<div class="empty-result"><strong>No se puede armar un grupo</strong><p>${esc(result.reason)}</p></div><div class="count-row"><div><strong>${integer(result.theoretical)}</strong><span>combinaciones en teoría</span></div><div><strong>0</strong><span>grupos que sí cumplen</span></div></div><ul class="eligibility-list">${result.eligibleByRole.map(req => `<li>${ROLE_LABELS[req.role]}: ${req.available} disponibles de ${req.required} necesarios</li>`).join('')}</ul></article>`;
    }
    const group = selectedGroup(result);
    const score = selectedScore(result);
    const reached = mode === 'target' && result.targetGroup;
    const annotation = mode === 'target'
      ? (reached ? `Meta de ${decimal(result.target)} alcanzada · ${integer(result.atTarget)} grupos la cumplen` : `No se llega a ${decimal(result.target)} · se muestra el mejor puntaje`)
      : `El más alto entre ${integer(result.feasible)} grupos que sí cumplen`;
    return `<article class="result-card panel ${squad.color}" style="--n:${n}" aria-label="Resultado de ${esc(squad.name)}">${heading}
      <div class="score-block"><p class="score-label">${reached ? 'Puntaje más bajo que llega a la meta' : 'Mejor puntaje disponible'}</p><div class="score"><strong class="score-num" data-squad="${squad.id}" data-to="${score}">${decimal(score)}</strong><span>puntos</span></div><p class="score-annotation">${annotation}</p>${reached ? `<p class="score-baseline">El mejor puntaje posible sería ${decimal(result.maximum)}</p>` : ''}</div>
      <div class="count-row"><div><strong>${integer(result.theoretical)}</strong><span>combinaciones en teoría</span></div><div><strong>${integer(result.feasible)}</strong><span>grupos que sí cumplen</span></div></div>
      <div><div class="block-title"><h4>Grupo propuesto</h4><span>Horas de las 2 etapas</span></div>
      <div class="table-scroll" tabindex="0" role="region" aria-label="Grupo de ${esc(squad.name)}"><table class="team-table"><thead><tr><th scope="col">Cargo y persona</th><th scope="col">Horas</th><th scope="col">Puntaje</th></tr></thead><tbody>${group.map(member => `<tr><td>${ROLE_LABELS[member.role]} <span class="profile-id">· ${esc(member.name.replace('Persona ', 'P'))}</span></td><td>${member.hours.reduce((sum, h) => sum + h, 0)}</td><td>${member.role === 'especialista' ? '<span class="muted">No suma</span>' : `<span class="score-cell">${member.score}<span class="bar"><i style="--w:${member.score / 500}"></i></span></span>`}</td></tr>`).join('')}</tbody></table></div></div>
      <button type="button" class="button secondary reserve-button" data-reserve="${squad.id}" ${!state.valid || state.busy ? 'disabled' : ''}>Reservar este grupo <span aria-hidden="true">+</span></button>
      ${histogramHTML(result, domain, mode, target)}
    </article>`;
  }).join('');
  $$('.score-num').forEach(element => {
    const to = Number(element.dataset.to);
    const from = state.prev[element.dataset.squad] ?? 0;
    animateNumber(element, from, to, { ms: from ? 500 : 1000 });
    state.prev[element.dataset.squad] = to;
  });
  renderComparison();
  renderHero();
}

function renderComparison() {
  const scores = state.results.filter(result => result.maxGroup).map(result => ({ name: squadById(result.squadId).shortName, score: selectedScore(result) }));
  const comparison = $('#comparison');
  comparison.hidden = scores.length !== 2;
  if (scores.length !== 2) return;
  const delta = Math.abs(scores[0].score - scores[1].score);
  if (getMode() === 'target') comparison.textContent = `Con una meta, cada equipo busca el grupo que llega justo a ella. Una diferencia de ${decimal(delta)} puntos no dice cuál equipo es mejor.`;
  else comparison.textContent = delta < 1e-9 ? 'Los dos equipos empatan en su mejor grupo de este escenario ficticio.' : `${scores[0].score > scores[1].score ? scores[0].name : scores[1].name} saca ${decimal(delta)} puntos más con su mejor grupo. La diferencia vale solo para este escenario ficticio.`;
}

function renderReservations() {
  $('#reset-button').disabled = state.reservations.length === 0;
  $('#reservation-list').innerHTML = state.reservations.length ? state.reservations.map(reservation => {
    const squad = squadById(reservation.squadId);
    const contest = CONTESTS.find(item => item.id === reservation.contestId);
    return `<div class="reservation-row"><div><strong>${esc(squad.shortName)} → ${esc(contest.name)}</strong><p>${reservation.personIds.length} personas · ${reservation.projects} proyectos usados · puntaje ${decimal(reservation.score)}</p></div><button type="button" class="text-button" data-remove="${reservation.id}" aria-label="Deshacer la reserva de ${esc(squad.shortName)} para ${esc(contest.name)}">Deshacer</button></div>`;
  }).join('') : '<div class="reservation-empty">Todavía no hay reservas. Reserva un grupo desde los resultados para empezar.</div>';
  renderCapacity();
}

/* ---------- Héroe: las personas y el grupo elegido de cada equipo ---------- */
const centers = { aurora: { x: 185, y: 190 }, vertice: { x: 395, y: 275 } };
function buildConstellation() {
  $('#constellation').innerHTML = SQUADS.map((squad, si) => {
    const c = centers[squad.id];
    const points = PEOPLE.filter(person => person.squadId === squad.id).map((person, i) => {
      const angle = i * 2.39996323 + si * 1.3;
      const radius = 40 + 19 * Math.sqrt(i);
      return { id: person.id, x: +(c.x + Math.cos(angle) * radius * 1.12).toFixed(1), y: +(c.y + Math.sin(angle) * radius * 0.92).toFixed(1) };
    });
    return `<g class="cluster ${si ? 'b' : 'a'}">
      ${points.map(p => `<line class="link ${squad.color}" data-link="${p.id}" x1="${c.x}" y1="${c.y}" x2="${p.x}" y2="${p.y}"/>`).join('')}
      ${points.map(p => `<circle class="dot ${squad.color}" data-dot="${p.id}" cx="${p.x}" cy="${p.y}" r="7"/>`).join('')}
      <circle class="hub ${squad.color}" cx="${c.x}" cy="${c.y}" r="24"/><text class="hub-label" x="${c.x}" y="${c.y}">${squad.shortName[0]}</text></g>`;
  }).join('');
}

function renderHero() {
  const chosen = new Set();
  state.results.forEach(result => selectedGroup(result)?.forEach(member => chosen.add(member.id)));
  $$('#constellation [data-dot]').forEach(dot => dot.classList.toggle('on', chosen.has(dot.dataset.dot)));
  $$('#constellation [data-link]').forEach(link => link.classList.toggle('on', chosen.has(link.dataset.link)));
  state.results.forEach(result => {
    const chip = $(result.squadId === 'aurora' ? '#chip-a' : '#chip-b');
    if (!result.maxGroup) { chip.textContent = '—'; return; }
    const to = selectedScore(result);
    animateNumber(chip, Number(chip.dataset.v) || 0, to, { ms: 900 });
    chip.dataset.v = to;
  });
}

/* ---------- Cálculo ---------- */
function invalidate() {
  state.valid = false;
  $('#export-button').disabled = true;
  $$('[data-reserve]').forEach(button => { button.disabled = true; });
}

function showError(message) {
  $('#error-banner').hidden = false;
  $('#error-banner').textContent = message;
}

const RUN_LABEL = 'Comparar equipos <span aria-hidden="true">→</span>';

function finishRun(requestId, results, error) {
  if (requestId !== state.requestId) return;
  clearTimeout(state.timer);
  state.busy = false;
  $('#run-button').disabled = false;
  $('#run-button').innerHTML = RUN_LABEL;
  $('#results').setAttribute('aria-busy', 'false');
  if (error) {
    invalidate();
    showError(error);
    setStatus('No se pudo completar el cálculo. Puedes volver a intentarlo.');
    return;
  }
  state.results = results;
  state.valid = true;
  $('#export-button').disabled = false;
  const totalMs = results.reduce((sum, result) => sum + result.elapsedMs, 0);
  $('#result-title').textContent = getMode() === 'target' ? `Grupos para llegar a ${integer(Number($('#target').value))} puntos.` : 'Dos equipos. Un concurso.';
  setStatus(`${state.flash ? `${state.flash} ` : ''}${getContest().name} · cálculo en ${totalMs < 1 ? 'menos de 1' : integer(totalMs)} ms · ${integer(results.reduce((sum, r) => sum + r.feasible, 0))} grupos revisados. Datos ficticios.`);
  state.flash = '';
  renderResults();
}

function mainThreadRun(requestId, scenario) {
  // Alternativa para navegadores que no admiten workers de módulo.
  setTimeout(() => {
    try { finishRun(requestId, SQUADS.map(squad => simulate({ squad, ...scenario }))); }
    catch (error) { finishRun(requestId, [], error.message); }
  }, 0);
}

function currentScenario() {
  const mode = getMode();
  return { contest: getContest(), people: PEOPLE, reservations: state.reservations, target: mode === 'target' ? Number($('#target').value) : 300 };
}

function run() {
  const mode = getMode();
  const rawTarget = $('#target').value;
  const target = mode === 'target' ? Number(rawTarget) : 300;
  const badTarget = mode === 'target' && (!rawTarget.trim() || !Number.isFinite(target) || target < 0 || target > 500);
  $('#target-error').hidden = !badTarget;
  $('#target-error').textContent = badTarget ? 'Escribe un puntaje entre 0 y 500.' : '';
  $('#target').setAttribute('aria-invalid', String(badTarget));
  if (badTarget) { invalidate(); $('#target').focus(); return; }
  const requestId = ++state.requestId;
  const scenario = currentScenario();
  invalidate();
  state.busy = true;
  $('#error-banner').hidden = true;
  $('#run-button').disabled = true;
  $('#run-button').textContent = 'Revisando grupos…';
  $('#results').setAttribute('aria-busy', 'true');
  setStatus('Revisando las reglas y todos los grupos posibles del conjunto de ejemplo…');
  clearTimeout(state.timer);
  state.timer = setTimeout(() => {
    state.worker?.terminate();
    state.worker = null;
    finishRun(requestId, [], 'El cálculo tardó más de lo previsto. Vuelve a intentarlo.');
  }, 10000);
  if (state.worker) {
    try { state.worker.postMessage({ requestId, squads: SQUADS, scenario }); }
    catch { state.worker.terminate(); state.worker = null; mainThreadRun(requestId, scenario); }
  } else mainThreadRun(requestId, scenario);
}

try {
  state.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  state.worker.onmessage = ({ data }) => finishRun(data.requestId, data.results, data.error);
  state.worker.onerror = event => {
    event.preventDefault();
    state.worker?.terminate(); state.worker = null;
    if (state.busy) mainThreadRun(state.requestId, currentScenario());
  };
} catch { state.worker = null; }

/* ---------- Eventos ---------- */
$('#scenario-form').addEventListener('submit', event => { event.preventDefault(); run(); });
$$('input[name="mode"]').forEach(radio => radio.addEventListener('change', () => {
  $('#target-field').hidden = getMode() !== 'target';
  run();
}));
$('#target').addEventListener('input', () => {
  // Se descarta cualquier resultado en curso de la meta anterior para que no se pueda reservar por error.
  state.requestId += 1;
  clearTimeout(state.timer);
  state.busy = false;
  $('#run-button').disabled = false;
  $('#run-button').innerHTML = RUN_LABEL;
  $('#results').setAttribute('aria-busy', 'false');
  invalidate();
  setStatus('La meta cambió. Pulsa «Comparar equipos» para actualizar el resultado.');
});
const nudge = delta => {
  const next = Math.max(0, Math.min(500, (Number($('#target').value) || 0) + delta));
  $('#target').value = String(Math.round(next * 10) / 10);
  $('#target').dispatchEvent(new Event('input'));
};
$('#target-down').addEventListener('click', () => nudge(-10));
$('#target-up').addEventListener('click', () => nudge(10));

$('#results').addEventListener('click', event => {
  const button = event.target.closest('[data-reserve]');
  if (!button || !state.valid || state.busy) return;
  const squad = squadById(button.dataset.reserve);
  const result = state.results.find(item => item.squadId === squad.id);
  try {
    const id = crypto.randomUUID?.() ?? `r-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const reservation = createReservation({ id, squad, contest: getContest(), group: selectedGroup(result), reservations: state.reservations, people: PEOPLE });
    state.reservations.push(reservation);
    state.flash = `Reserva guardada para ${squad.shortName}.`;
    renderReservations();
    run();
  } catch (error) { showError(error.message); }
});
$('#reservation-list').addEventListener('click', event => {
  const button = event.target.closest('[data-remove]');
  if (!button) return;
  state.reservations = state.reservations.filter(r => r.id !== button.dataset.remove);
  state.flash = 'Reserva deshecha.';
  renderReservations();
  run();
});
$('#reset-button').addEventListener('click', () => {
  state.reservations = [];
  state.flash = 'Reservas borradas.';
  renderReservations();
  run();
});
$('#export-button').addEventListener('click', () => {
  if (!state.valid || state.busy) return;
  const report = {
    title: 'Simulador para ganar concursos — datos ficticios', version: '2.0.0', generatedAt: new Date().toISOString(),
    notice: 'Datos 100% ficticios. Modelo didáctico simplificado, sin validez oficial ni probabilidad de ganar.',
    formula: 'puntaje del grupo = suma(puntaje × horas) / suma(horas); los especialistas quedan fuera de ambas sumas.',
    mode: getMode(), contest: getContest(), reservations: state.reservations,
    results: state.results.map(result => ({ ...result, selectedGroup: selectedGroup(result) }))
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = 'simulador-escenario.json'; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus('Escenario ficticio descargado como archivo JSON.');
});

/* ---------- Tema ---------- */
function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const toggle = $('#theme-toggle');
  toggle.setAttribute('aria-pressed', String(dark));
  toggle.setAttribute('aria-label', dark ? 'Activar tema claro' : 'Activar tema oscuro');
  document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#0e1013' : '#f4f2ec');
}
$('#theme-toggle').addEventListener('click', () => setTheme(document.documentElement.dataset.theme !== 'dark'));
if (matchMedia('(prefers-color-scheme: dark)').matches) setTheme(true);

/* ---------- Información al pasar el puntero por las barras ---------- */
const tip = $('#tooltip');
function showTip(text, x, y) {
  tip.textContent = text;
  tip.hidden = false;
  const left = Math.min(Math.max(8, x - tip.offsetWidth / 2), innerWidth - tip.offsetWidth - 8);
  tip.style.transform = `translate(${left}px, ${Math.max(8, y - 52)}px)`;
}
const hideTip = () => { tip.hidden = true; };
$('#results').addEventListener('pointermove', event => {
  const column = event.target.closest('.hist-col');
  if (!column) return hideTip();
  const box = column.getBoundingClientRect();
  showTip(column.dataset.tip, box.left + box.width / 2, box.top + box.height * .35);
});
$('#results').addEventListener('pointerleave', hideTip);
addEventListener('scroll', hideTip, { passive: true });

/* ---------- Vida: aparición, cifras, cinta y paralaje ---------- */
function initMotion() {
  const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    entry.target.classList.add('is-in');
    reveal.unobserve(entry.target);
  }), { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  $$('[data-reveal]').forEach(element => reveal.observe(element));

  const counters = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    const element = entry.target;
    counters.unobserve(element);
    animateNumber(element, 0, Number(element.dataset.count), { ms: 1300, format: integer });
  }), { threshold: .6 });
  $$('[data-count]').forEach(element => {
    if (!reduceMotion.matches) element.textContent = '0';
    counters.observe(element);
  });

  const track = $('#ribbon-track');
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) track.removeAttribute('data-paused'); else track.setAttribute('data-paused', '');
  }).observe(track.parentElement);

  // Paralaje suave: solo transform, solo con el héroe a la vista y sin movimiento reducido.
  const stage = $('#hero-stage');
  const layers = $$('#hero-stage [data-depth]');
  let visible = true;
  let queued = false;
  const paint = () => {
    queued = false;
    const y = Math.min(scrollY, 900);
    layers.forEach(layer => { layer.style.transform = `translate3d(0, ${(-y * Number(layer.dataset.depth)).toFixed(1)}px, 0)`; });
  };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(stage);
  addEventListener('scroll', () => {
    if (reduceMotion.matches || !visible || queued) return;
    queued = true;
    requestAnimationFrame(paint);
  }, { passive: true });
}

/* ---------- Arranque ---------- */
initSelect();
buildConstellation();
renderContest();
renderReservations();
initMotion();
run();
