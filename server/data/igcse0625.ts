/* CIE IGCSE Physics 0625 syllabus (2026–2028) and the imported papers. */

export interface PhysicsSubtopic { code: string; title: string }
export interface PhysicsTopic { n: number; title: string; subtopics: PhysicsSubtopic[] }
export interface PhysicsPaper { id: string; year: number; session: string; paper: string }

export const IGCSE0625_TOPICS: PhysicsTopic[] = [
  {
    n: 1,
    title: 'Motion, forces and energy',
    subtopics: [
      { code: '1.1', title: 'Physical quantities and measurement techniques' },
      { code: '1.2', title: 'Motion' },
      { code: '1.3', title: 'Mass and weight' },
      { code: '1.4', title: 'Density' },
      { code: '1.5', title: 'Forces' },
      { code: '1.6', title: 'Momentum' },
      { code: '1.7', title: 'Energy, work and power' },
      { code: '1.8', title: 'Pressure' }
    ]
  },
  {
    n: 2,
    title: 'Thermal physics',
    subtopics: [
      { code: '2.1', title: 'Kinetic particle model of matter' },
      { code: '2.2', title: 'Thermal properties and temperature' },
      { code: '2.3', title: 'Transfer of thermal energy' }
    ]
  },
  {
    n: 3,
    title: 'Waves',
    subtopics: [
      { code: '3.1', title: 'General properties of waves' },
      { code: '3.2', title: 'Light' },
      { code: '3.3', title: 'Electromagnetic spectrum' },
      { code: '3.4', title: 'Sound' }
    ]
  },
  {
    n: 4,
    title: 'Electricity and magnetism',
    subtopics: [
      { code: '4.1', title: 'Simple phenomena of magnetism' },
      { code: '4.2', title: 'Electrical quantities' },
      { code: '4.3', title: 'Electric circuits' },
      { code: '4.4', title: 'Electrical safety' },
      { code: '4.5', title: 'Electromagnetic effects' }
    ]
  },
  {
    n: 5,
    title: 'Nuclear physics',
    subtopics: [
      { code: '5.1', title: 'The nuclear model of the atom' },
      { code: '5.2', title: 'Radioactivity' }
    ]
  },
  {
    n: 6,
    title: 'Space physics',
    subtopics: [
      { code: '6.1', title: 'The Earth and the Solar System' },
      { code: '6.2', title: 'Stars and the Universe' }
    ]
  }
]

/** Papers already converted into interactive, graded web versions. */
export const IGCSE0625_PAPERS: PhysicsPaper[] = [
  { id: '0625_m26_12', year: 2026, session: 'March', paper: '12' },
  { id: '0625_m26_22', year: 2026, session: 'March', paper: '22' },
  { id: '0625_s26_11', year: 2026, session: 'June', paper: '11' },
  { id: '0625_s26_12', year: 2026, session: 'June', paper: '12' },
  { id: '0625_s26_13', year: 2026, session: 'June', paper: '13' },
  { id: '0625_s26_21', year: 2026, session: 'June', paper: '21' },
  { id: '0625_s26_22', year: 2026, session: 'June', paper: '22' },
  { id: '0625_s26_23', year: 2026, session: 'June', paper: '23' },
  { id: '0625_m25_12', year: 2025, session: 'March', paper: '12' },
  { id: '0625_m25_22', year: 2025, session: 'March', paper: '22' },
  { id: '0625_s25_11', year: 2025, session: 'June', paper: '11' },
  { id: '0625_s25_12', year: 2025, session: 'June', paper: '12' },
  { id: '0625_s25_13', year: 2025, session: 'June', paper: '13' },
  { id: '0625_s25_21', year: 2025, session: 'June', paper: '21' },
  { id: '0625_s25_22', year: 2025, session: 'June', paper: '22' },
  { id: '0625_s25_23', year: 2025, session: 'June', paper: '23' },
  { id: '0625_w25_11', year: 2025, session: 'November', paper: '11' },
  { id: '0625_w25_12', year: 2025, session: 'November', paper: '12' },
  { id: '0625_w25_13', year: 2025, session: 'November', paper: '13' },
  { id: '0625_w25_21', year: 2025, session: 'November', paper: '21' },
  { id: '0625_w25_22', year: 2025, session: 'November', paper: '22' },
  { id: '0625_w25_23', year: 2025, session: 'November', paper: '23' },
  { id: '0625_m24_12', year: 2024, session: 'March', paper: '12' },
  { id: '0625_m24_22', year: 2024, session: 'March', paper: '22' },
  { id: '0625_s24_11', year: 2024, session: 'June', paper: '11' },
  { id: '0625_s24_12', year: 2024, session: 'June', paper: '12' },
  { id: '0625_s24_13', year: 2024, session: 'June', paper: '13' },
  { id: '0625_s24_21', year: 2024, session: 'June', paper: '21' },
  { id: '0625_s24_22', year: 2024, session: 'June', paper: '22' },
  { id: '0625_s24_23', year: 2024, session: 'June', paper: '23' },
  { id: '0625_w24_11', year: 2024, session: 'November', paper: '11' },
  { id: '0625_w24_12', year: 2024, session: 'November', paper: '12' },
  { id: '0625_w24_13', year: 2024, session: 'November', paper: '13' },
  { id: '0625_w24_21', year: 2024, session: 'November', paper: '21' },
  { id: '0625_w24_22', year: 2024, session: 'November', paper: '22' },
  { id: '0625_w24_23', year: 2024, session: 'November', paper: '23' }
]
