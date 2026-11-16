// Cenário real da Promed (e de uma segunda empresa) usado pelos testes ponta a ponta.
// Os valores esperados são calculados AQUI, de forma independente do sistema,
// direto das fórmulas de docs/OTZ_CALCULO.md — se o sistema divergir, o teste acusa.

export const OTZ = { hoursPerTask: 0.5, overloadAbove: 1.0, idleBelow: 0.7 }

export const PROMED = {
  name: 'Promed',
  client_type: 'b2b',
  manager: { full_name: 'Paula Gestora', email: 'paula@promed.test', password: 'Promed#2026' },
  activeConveniadas: 555, // os 555 contratos ativos permanentes
  inactiveConveniadas: 12, // encerrados: NÃO contam (RS-08)
  // horas = capacidade produtiva diária do setor (equipe × 7 h), tarefas por colaborador
  sectors: [
    { name: 'Medicina do Trabalho', hours: 36, tasks: [14, 13, 15, 12, 14, 16], pops: 9 },
    { name: 'SST / e-Social', hours: 21, tasks: [18, 17, 19], pops: 7 },
    { name: 'Administrativo', hours: 28, tasks: [8, 9, 7, 8], pops: 3 },
    { name: 'Faturamento', hours: 14, tasks: [11, 12], pops: 4 },
    { name: 'Agendamento', hours: 21, tasks: [10, 9, 10], pops: 2 },
    { name: 'Laudos', hours: 7, tasks: [6], pops: 0 }, // sem POPs: não pode ser calculado
  ],
}

export const VIDA = {
  name: 'Clínica Vida',
  client_type: 'b2c',
  manager: { full_name: 'Vitor Gestor', email: 'vitor@vida.test', password: 'Vida#2026' },
  activeConveniadas: 40,
  inactiveConveniadas: 0,
  sectors: [
    { name: 'Recepção', hours: 14, tasks: [9, 9], pops: 2 },
    { name: 'Enfermagem', hours: 21, tasks: [12, 11, 13], pops: 5 },
  ],
}

const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d

/** Indicadores esperados por setor (independente do SQL e do mock). */
export function expected(company) {
  return company.sectors.map((s) => {
    const missing = []
    if (company.activeConveniadas === 0) missing.push('conveniadas ativas')
    if (s.tasks.length === 0) missing.push('colaboradores')
    if (s.tasks.length > 0 && s.tasks.reduce((a, b) => a + b, 0) === 0) missing.push('tarefas dos colaboradores')
    if (s.pops === 0) missing.push('POPs')
    if (!(s.hours > 0)) missing.push('horas produtivas')
    if (missing.length) return { name: s.name, missing }
    const load = s.tasks.reduce((a, b) => a + b, 0)
    const occupancy = (load * OTZ.hoursPerTask) / s.hours
    return {
      name: s.name,
      missing,
      clients_per_employee: round(company.activeConveniadas / s.tasks.length, 2),
      operational_load: load,
      documental_complexity: s.pops,
      available_productive_hours: s.hours,
      occupancy_index: round(occupancy, 4),
      status: occupancy > OTZ.overloadAbove ? 'overload' : occupancy < OTZ.idleBelow ? 'idle' : 'balanced',
      slack_hours: round(s.hours - load * OTZ.hoursPerTask, 2),
    }
  })
}
