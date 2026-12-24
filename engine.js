/** Revisa todos los grupos posibles de un conjunto pequeño de personas inventadas. Es un ejemplo, sin reglas reales. */
export function choose(n, k) {
  if (!Number.isInteger(n) || !Number.isInteger(k) || k < 0 || n < k) return 0;
  let value = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) value = value * (n - i + 1) / i;
  return Math.round(value);
}

export function overlaps(a, b) {
  return a.start <= b.end && b.start <= a.end;
}

export function isReserved(personId, contest, reservations) {
  return reservations.some(reservation => reservation.personIds.includes(personId)
    && reservation.stages.some(a => contest.stages.some(b => overlaps(a, b))));
}

export function remainingProjects(squad, reservations) {
  return squad.projects - reservations.filter(r => r.squadId === squad.id).reduce((sum, r) => sum + r.projects, 0);
}

export function scoreGroup(group) {
  const scoring = group.filter(member => member.role !== 'especialista');
  const hours = scoring.reduce((sum, member) => sum + member.hours.reduce((a, b) => a + b, 0), 0);
  const weighted = scoring.reduce((sum, member) => sum + member.score * member.hours.reduce((a, b) => a + b, 0), 0);
  return hours ? weighted / hours : 0;
}

function* combinations(items, count, start = 0, prefix = []) {
  if (count === 0) { yield prefix; return; }
  for (let i = start; i <= items.length - count; i++) {
    yield* combinations(items, count - 1, i + 1, [...prefix, items[i]]);
  }
}

function groupKey(group) { return group.map(member => `${member.role}:${member.id}`).join('|'); }

export function simulate({ squad, contest, people, reservations = [], target = 300 }) {
  const started = performance.now();
  if (!Number.isFinite(target) || target < 0 || target > 500) throw new Error('La meta debe estar entre 0 y 500.');
  const squadPeople = people.filter(person => person.squadId === squad.id);
  const theoretical = contest.requirements.reduce((n, req) => n * choose(squadPeople.filter(p => p.roles.includes(req.role)).length, req.count), 1);
  const projectsLeft = remainingProjects(squad, reservations);
  const alreadyReserved = reservations.some(r => r.squadId === squad.id && r.contestId === contest.id);
  const pools = contest.requirements.map(req => ({ ...req, candidates: squadPeople.filter(p =>
    p.roles.includes(req.role) && p.experience >= req.minExperience
    && req.hours.every((hours, stage) => p.capacity[stage] >= hours)
    && !isReserved(p.id, contest, reservations)
  ) }));
  let feasible = 0;
  let atTarget = 0;
  let maxGroup = null;
  let targetGroup = null;
  let maximum = -Infinity;
  let minimumAtTarget = Infinity;
  const histogram = Array.from({ length: 12 }, (_, index) => ({ start: 180 + index * 20, count: 0 }));

  function visit(poolIndex, selected, usedIds) {
    if (poolIndex === pools.length) {
      const score = scoreGroup(selected);
      feasible += 1;
      const bucket = Math.max(0, Math.min(histogram.length - 1, Math.floor((score - 180) / 20)));
      histogram[bucket].count += 1;
      if (score > maximum + 1e-9 || (Math.abs(score - maximum) < 1e-9 && groupKey(selected) < groupKey(maxGroup))) {
        maximum = score;
        maxGroup = selected;
      }
      if (score + 1e-9 >= target) {
        atTarget += 1;
        if (score < minimumAtTarget - 1e-9 || (Math.abs(score - minimumAtTarget) < 1e-9 && groupKey(selected) < groupKey(targetGroup))) {
          minimumAtTarget = score;
          targetGroup = selected;
        }
      }
      return;
    }
    const req = pools[poolIndex];
    for (const members of combinations(req.candidates.filter(person => !usedIds.has(person.id)), req.count)) {
      const nextGroup = members.map(person => ({ id: person.id, name: person.name, role: req.role, hours: req.hours, score: person.score, experience: person.experience }));
      visit(poolIndex + 1, [...selected, ...nextGroup], new Set([...usedIds, ...members.map(person => person.id)]));
    }
  }

  if (!alreadyReserved && projectsLeft >= contest.projectsNeeded) visit(0, [], new Set());
  const reason = alreadyReserved ? 'Este equipo ya tiene un grupo reservado para este concurso.'
    : projectsLeft < contest.projectsNeeded ? `Este concurso pide mostrar ${contest.projectsNeeded} proyectos; al equipo le quedan ${projectsLeft}.`
    : !feasible ? 'No hay suficientes personas disponibles que cumplan cargo, horas y experiencia.' : null;
  return {
    squadId: squad.id, contestId: contest.id, target, theoretical, feasible, atTarget,
    maximum: maxGroup ? maximum : null, minimumAtTarget: targetGroup ? minimumAtTarget : null,
    maxGroup, targetGroup, histogram, projectsLeft, reason,
    eligibleByRole: pools.map(p => ({ role: p.role, available: p.candidates.length, required: p.count })),
    elapsedMs: performance.now() - started
  };
}

export function createReservation({ id, squad, contest, group, reservations, people }) {
  if (!group?.length) throw new Error('Primero calcula un grupo válido.');
  // Se valida con el estado actual: nunca se confía en un resultado que ya quedó viejo en pantalla.
  if (reservations.some(r => r.squadId === squad.id && r.contestId === contest.id)) throw new Error('Este concurso ya está reservado para el equipo.');
  if (remainingProjects(squad, reservations) < contest.projectsNeeded) throw new Error('No quedan proyectos suficientes para mostrar.');
  const selectedIds = group.map(p => p.id);
  if (new Set(selectedIds).size !== selectedIds.length) throw new Error('Una persona no puede ocupar dos cargos.');
  if (selectedIds.some(personId => isReserved(personId, contest, reservations))) throw new Error('El grupo contiene personas que ya están reservadas.');
  for (const req of contest.requirements) {
    const members = group.filter(member => member.role === req.role);
    if (members.length !== req.count) throw new Error('La cantidad por cargo no es válida.');
    for (const member of members) {
      const person = people.find(p => p.id === member.id && p.squadId === squad.id);
      if (!person || !person.roles.includes(req.role) || person.experience < req.minExperience
        || req.hours.some((hours, stage) => person.capacity[stage] < hours)
        || req.hours.some((hours, stage) => member.hours[stage] !== hours)
        || member.score !== person.score) throw new Error('La persona no cumple los requisitos del concurso.');
    }
  }
  if (group.length !== contest.requirements.reduce((sum, req) => sum + req.count, 0)) throw new Error('El grupo incluye cargos adicionales.');
  return { id, squadId: squad.id, contestId: contest.id, personIds: selectedIds, stages: contest.stages, projects: contest.projectsNeeded, score: scoreGroup(group) };
}
