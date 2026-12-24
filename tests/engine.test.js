import test from 'node:test';
import assert from 'node:assert/strict';
import { choose, overlaps, isReserved, scoreGroup, simulate, createReservation, remainingProjects } from '../engine.js';
import { SQUADS, PEOPLE, CONTESTS } from '../data.js';

const squad = { id: 'test', projects: 8 };
const person = (id, roles, score, capacity = [100, 150], experience = 9) => ({ id, name: id, squadId: 'test', roles, score, capacity, experience });
const contest = {
  id: 'test-contest', projectsNeeded: 2,
  stages: [{ start: '2027-01-01', end: '2027-01-05' }, { start: '2027-02-01', end: '2027-02-05' }],
  requirements: [{ role: 'coordinador', count: 1, hours: [40, 60], minExperience: 4 }, { role: 'analista', count: 2, hours: [40, 60], minExperience: 3 }, { role: 'especialista', count: 1, hours: [8, 12], minExperience: 3 }]
};
const people = [person('e1', ['coordinador'], 350), person('e2', ['coordinador'], 280), person('a1', ['analista'], 320), person('a2', ['analista'], 290), person('a3', ['analista'], 260), person('x1', ['especialista'], 999)];
const run = (overrides = {}) => simulate({ squad, contest, people, target: 300, ...overrides });

test('combinaciones sin duplicar permutaciones de un cargo', () => {
  assert.equal(choose(6, 2), 15);
  assert.equal(choose(3, 0), 1);
  assert.equal(choose(2, 3), 0);
  assert.equal(run().theoretical, 6);
  assert.equal(run().feasible, 6);
});

test('El puntaje excluye a los especialistas tanto del numerador como del denominador', () => {
  assert.equal(scoreGroup([{ role: 'coordinador', score: 300, hours: [40, 60] }, { role: 'especialista', score: 999, hours: [100, 200] }]), 300);
  assert.equal(scoreGroup([]), 0);
  assert.equal(scoreGroup([{ role: 'coordinador', score: 400, hours: [20, 30] }, { role: 'analista', score: 200, hours: [40, 60] }]), 800 / 3);
});

test('máximo y meta coinciden con un oráculo independiente de seis equipos', () => {
  const scores = people.slice(0, 2).flatMap(head => [[2, 3], [2, 4], [3, 4]].map(pair => (head.score + people[pair[0]].score + people[pair[1]].score) / 3));
  const result = run();
  assert.equal(result.maximum, Math.max(...scores));
  assert.equal(result.minimumAtTarget, Math.min(...scores.filter(score => score >= 300)));
  assert.equal(result.atTarget, scores.filter(score => score >= 300).length);
  assert.equal(result.histogram.reduce((sum, bin) => sum + bin.count, 0), result.feasible);
});

test('meta inalcanzable conserva el máximo y no fabrica un equipo de meta', () => {
  const result = run({ target: 450 });
  assert.equal(result.targetGroup, null);
  assert.equal(result.minimumAtTarget, null);
  assert.equal(result.atTarget, 0);
  assert.ok(result.maxGroup);
});

test('horas y experiencia filtran personas antes de asignarlas', () => {
  const result = run({ people: [...people, person('bad-hours', ['coordinador'], 500, [39, 150]), person('bad-experience', ['analista'], 500, [100, 150], 2)] });
  assert.equal(result.feasible, 6);
  assert.ok(result.theoretical > result.feasible);
  assert.equal(result.maximum, run().maximum);
});

test('una identidad nunca puede ocupar dos cargos', () => {
  const crossPeople = [person('same', ['coordinador', 'analista'], 400), person('a1', ['analista'], 300), person('x1', ['especialista'], 0)];
  const result = run({ people: crossPeople });
  assert.equal(result.theoretical, 1);
  assert.equal(result.feasible, 0);
});

test('si al equipo no le quedan proyectos suficientes, no hay grupos', () => {
  const result = run({ squad: { ...squad, projects: 1 } });
  assert.equal(result.feasible, 0);
  assert.match(result.reason, /proyectos/);
});

test('reservas impiden cruce de etapas inclusive en fechas límite', () => {
  assert.equal(overlaps({ start: '2027-01-01', end: '2027-01-05' }, { start: '2027-01-05', end: '2027-01-06' }), true);
  const reservations = [{ personIds: ['a1'], squadId: squad.id, contestId: 'other', stages: [contest.stages[0]], projects: 2 }];
  assert.equal(isReserved('a1', contest, reservations), true);
  assert.equal(run({ reservations }).feasible, 2);
  assert.equal(remainingProjects(squad, reservations), 6);
});

test('personal se reutiliza en fechas posteriores; presupuesto sigue reservado', () => {
  const reservations = [{ personIds: ['a1'], squadId: squad.id, contestId: 'other', stages: [{ start: '2026-01-01', end: '2026-01-05' }], projects: 2 }];
  assert.equal(isReserved('a1', contest, reservations), false);
  assert.equal(run({ reservations }).feasible, 6);
  assert.equal(run({ reservations }).projectsLeft, 6);
});

test('no duplicar un concurso del mismo equipo', () => {
  const result = run();
  const reservation = createReservation({ id: 'r1', squad, contest, people, group: result.maxGroup, reservations: [] });
  assert.equal(run({ reservations: [reservation] }).feasible, 0);
  assert.throws(() => createReservation({ id: 'r2', squad, contest, people, group: result.maxGroup, reservations: [reservation] }), /ya está reservado/);
});

test('validación de reservas rechaza estado obsoleto y personas ajenas', () => {
  const result = run();
  const reservations = [{ personIds: [result.maxGroup[0].id], squadId: squad.id, contestId: 'other', stages: [contest.stages[0]], projects: 2 }];
  assert.throws(() => createReservation({ id: 'r1', squad, contest, people, group: result.maxGroup, reservations }), /ya están reservadas/);
  const tampered = structuredClone(result.maxGroup);
  tampered[0].id = 'outsider';
  assert.throws(() => createReservation({ id: 'r1', squad, contest, people, group: tampered, reservations: [] }), /no cumple/);
});

test('validación de reservas rechaza duplicación, horas y puntajes alterados', () => {
  const result = run();
  const duplicate = [...result.maxGroup, result.maxGroup[0]];
  assert.throws(() => createReservation({ id: 'r1', squad, contest, people, group: duplicate, reservations: [] }), /dos cargos/);
  for (const property of ['hours', 'score']) {
    const tampered = structuredClone(result.maxGroup);
    tampered[0][property] = property === 'hours' ? [1000, 1000] : 999;
    assert.throws(() => createReservation({ id: 'r1', squad, contest, people, group: tampered, reservations: [] }), /no cumple/);
  }
});

test('validación de meta numérica', () => {
  for (const target of [NaN, Infinity, -1, 501]) assert.throws(() => run({ target }), /entre 0 y 500/);
});

test('todos los escenarios originales son deterministas, viables y pequeños', () => {
  for (const squad of SQUADS) for (const contest of CONTESTS) {
    const result = simulate({ squad, contest, people: PEOPLE });
    assert.ok(result.feasible > 0, `${squad.id}/${contest.id} viable`);
    assert.ok(result.theoretical < 10000, 'conjunto público acotado');
    assert.ok(result.maximum > 300 && result.maximum < 500);
    assert.ok(result.minimumAtTarget >= 300);
    assert.deepEqual(result.maxGroup, simulate({ squad, contest, people: PEOPLE }).maxGroup);
    assert.equal(new Set(result.maxGroup.map(p => p.id)).size, result.maxGroup.length);
    createReservation({ id: 'r1', squad, contest, people: PEOPLE, group: result.maxGroup, reservations: [] });
  }
});

test('reserva y liberación restablecen el escenario original', () => {
  const original = simulate({ squad: SQUADS[0], contest: CONTESTS[0], people: PEOPLE });
  const reservation = createReservation({ id: 'r1', squad: SQUADS[0], contest: CONTESTS[0], people: PEOPLE, group: original.maxGroup, reservations: [] });
  const next = simulate({ squad: SQUADS[0], contest: CONTESTS[1], people: PEOPLE, reservations: [reservation] });
  const unreserved = simulate({ squad: SQUADS[0], contest: CONTESTS[1], people: PEOPLE });
  assert.ok(next.feasible < unreserved.feasible);
  assert.equal(next.projectsLeft, SQUADS[0].projects - CONTESTS[0].projectsNeeded);
  assert.equal(simulate({ squad: SQUADS[0], contest: CONTESTS[0], people: PEOPLE, reservations: [] }).maximum, original.maximum);
});
