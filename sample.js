import { emptyState } from './model.js'
import { add, monday, days } from './public/calendar.js'

// Isključivo ogledni kontakti. Brojevi nisu namijenjeni stvarnim pozivima.
export function sample(now) {
  const people = [
    ['Marko Horvat', 'worker', 'Elektromonter'],
    ['Ivan Kovač', 'lead', 'Voditelj gradilišta'],
    ['Petra Marić', 'director', 'Direktorica'],
    ['Luka Novak', 'worker', 'Električar'],
    ['Ana Jurić', 'lead', 'Voditeljica gradilišta'],
    ['Filip Babić', 'worker', 'Instalater'],
    ['Dario Kralj', 'worker', 'Električar'],
    ['Nikola Božić', 'worker', 'Elektromonter'],
  ].map(([name, role, job], i) => ({
    id: 'p' + i,
    name,
    role,
    job,
    phone: '+385 00 000 00 0' + (i + 1),
    email: name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(' ', '.') + '@spl.example',
  }))
  const sites = [
    {
      id: 's0',
      name: 'Poslovni centar Sava',
      address: 'Savska cesta 120, Zagreb',
      lead: 'p1',
      phase: 'Grubi radovi',
      note: 'Ulaz za radnike je s dvorišne strane. Okupljanje kod glavnog kontejnera.',
    },
    {
      id: 's1',
      name: 'Residence Maksimir',
      address: 'Maksimirska cesta 86, Zagreb',
      lead: 'p1',
      phase: 'Završni radovi',
      note: 'Ulaz B, okupljanje u prizemlju.',
    },
    {
      id: 's2',
      name: 'Škola Trešnjevka',
      address: 'Ozaljska ulica 32, Zagreb',
      lead: 'p4',
      phase: 'Obnova',
      note: 'Ulaz sa zapadne strane.',
    },
  ]
  sites[0].team = ['p0', 'p3', 'p5']
  sites[1].team = ['p0', 'p3', 'p5']
  sites[2].team = ['p6', 'p7']
  const vehicles = [
    {
      id: 'v0',
      model: 'Volkswagen Transporter',
      plate: 'ZG 4821 TM',
      driver: 'p1',
      year: 2022,
      km: 86420,
      service: add(now, 12),
      nextKm: 90000,
      registration: add(now, 130),
    },
    {
      id: 'v1',
      model: 'Ford Transit',
      plate: 'ZG 2483 KL',
      driver: 'p4',
      year: 2021,
      km: 116510,
      service: add(now, 30),
      nextKm: 120000,
      registration: add(now, 99),
    },
  ]
  const shifts = []
  const first = add(monday(now), -42)
  for (const [index, day] of days(first, 70).entries()) {
    const weekday = index % 7
    if (weekday >= 5 && day !== now) continue
    for (const p of people) {
      if (p.role === 'director' || (p.id === 'p5' && day === now)) continue
      const other = ['p4', 'p6', 'p7'].includes(p.id)
      const second = (weekday === 2 || weekday === 3) && day !== now
      const site = other ? 's2' : second || p.id === 'p5' ? 's1' : 's0'
      const start = site === 's1' ? '08:00' : '07:00'
      const end = weekday === 5 ? '13:00' : site === 's1' ? '16:00' : '15:00'
      shifts.push({
        day,
        person: p.id,
        site,
        start,
        end,
        worked: day < now ? (weekday === 5 ? 360 : 480) : null,
      })
    }
  }
  return { ...emptyState(), people, sites, vehicles, shifts, sample: true }
}
