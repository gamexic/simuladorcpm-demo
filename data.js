// Datos ficticios y originales. Nada se importa, extrae ni transforma desde datos privados.
export const ROLE_LABELS = {
  lider: 'Líder', coordinador: 'Coordinador', analista: 'Analista',
  asistente: 'Asistente', especialista: 'Especialista'
};

export const SQUADS = [
  { id: 'aurora', name: 'Equipo Aurora', shortName: 'Aurora', color: 'blue', projects: 12 },
  { id: 'vertice', name: 'Equipo Vértice', shortName: 'Vértice', color: 'orange', projects: 11 }
];

function makePeople(squadId, offset) {
  const groups = [
    ['lider', 3, 300], ['coordinador', 4, 280], ['analista', 6, 245],
    ['asistente', 4, 215], ['especialista', 2, 0]
  ];
  let index = 0;
  return groups.flatMap(([role, count, base]) => Array.from({ length: count }, (_, k) => {
    index += 1;
    return {
      id: `${squadId}-${String(index).padStart(2, '0')}`,
      name: `Persona ${String(index).padStart(2, '0')}`,
      squadId,
      // Algunos analistas también pueden ser asistentes: el motor impide que ocupen dos cargos a la vez.
      roles: role === 'analista' && k < 2 ? [role, 'asistente'] : [role],
      score: role === 'especialista' ? 0 : base + ((k * 37 + offset * 13) % 132),
      experience: 2 + ((k * 3 + index + offset) % 10),
      capacity: [k === 0 && role !== 'especialista' ? 72 : 100 + (k % 3) * 20, 150 + (k % 3) * 20]
    };
  }));
}

export const PEOPLE = [...makePeople('aurora', 1), ...makePeople('vertice', 4)];

export const CONTESTS = [
  {
    id: 'puerto', name: 'Concurso Puerto Claro', sector: 'Infraestructura', projectsNeeded: 4,
    description: 'Un grupo equilibrado para ver la diferencia entre buscar el mejor puntaje y alcanzar una meta.',
    stages: [
      { start: '2027-01-04', end: '2027-01-15' },
      { start: '2027-02-01', end: '2027-02-19' }
    ],
    requirements: [
      { role: 'lider', count: 1, hours: [40, 60], minExperience: 4 },
      { role: 'coordinador', count: 1, hours: [80, 120], minExperience: 4 },
      { role: 'analista', count: 2, hours: [80, 120], minExperience: 3 },
      { role: 'asistente', count: 1, hours: [40, 60], minExperience: 2 },
      { role: 'especialista', count: 1, hours: [16, 24], minExperience: 3 }
    ]
  },
  {
    id: 'sierra', name: 'Concurso Sierra Azul', sector: 'Servicios', projectsNeeded: 3,
    description: 'Coincide en fechas con Puerto Claro: si reservas uno, al otro le quedan menos opciones.',
    stages: [
      { start: '2027-01-11', end: '2027-01-22' },
      { start: '2027-02-08', end: '2027-02-26' }
    ],
    requirements: [
      { role: 'lider', count: 1, hours: [32, 48], minExperience: 4 },
      { role: 'coordinador', count: 1, hours: [64, 96], minExperience: 3 },
      { role: 'analista', count: 1, hours: [64, 96], minExperience: 3 },
      { role: 'asistente', count: 1, hours: [32, 48], minExperience: 2 },
      { role: 'especialista', count: 1, hours: [12, 18], minExperience: 3 }
    ]
  },
  {
    id: 'valle', name: 'Concurso Valle Norte', sector: 'Tecnología', projectsNeeded: 5,
    description: 'Fechas más adelante: las mismas personas pueden volver a participar, si al equipo le quedan proyectos por mostrar.',
    stages: [
      { start: '2027-03-01', end: '2027-03-12' },
      { start: '2027-04-05', end: '2027-04-23' }
    ],
    requirements: [
      { role: 'lider', count: 1, hours: [48, 72], minExperience: 5 },
      { role: 'coordinador', count: 1, hours: [80, 120], minExperience: 5 },
      { role: 'analista', count: 2, hours: [80, 120], minExperience: 4 },
      { role: 'asistente', count: 1, hours: [48, 72], minExperience: 3 },
      { role: 'especialista', count: 1, hours: [16, 24], minExperience: 4 }
    ]
  }
];
