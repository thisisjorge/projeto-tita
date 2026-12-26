// Gera src/data/catalogo.ts e src/data/detalhes-3d.ts a partir do pacote 3D e dos nomes em português.
// node scripts/exercicios-3d/gerar-catalogo.mjs --pacote <pasta com catalog.json> --nomes <catalog.json em PT> --atual <json dos 218>
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    pacote: { type: 'string' },
    nomes: { type: 'string' },
    atual: { type: 'string', default: 'scripts/exercicios-3d/exercicios-anteriores.json' },
  },
});
const here = 'scripts/exercicios-3d/';
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const lines = async (file) =>
  (await readFile(file, 'utf8'))
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split(' | '));

const pack = await json(`${values.pacote}/catalog.json`);
const names = new Map((await json(values.nomes)).exercises.map((e) => [e.motionId, e]));
const previous = await json(values.atual);
const equivalences = await lines(here + 'equivalencias.txt');
const steps = new Map(
  (await lines(here + 'instrucoes.txt')).map(([name, ...rest]) => [name, rest]),
);

const MUSCLE = {
  QUADRICEPS: 'Quadríceps', GLUTES: 'Glúteos', HAMSTRINGS: 'Posteriores de Coxa', GASTROCNEMIUS: 'Panturrilhas',
  PECTORALS: 'Peito', LATS: 'Costas', TRAPEZIUS: 'Trapézio', LOWER_BACK: 'Lombar', ADDUCTORS: 'Adutores',
  ANTERIOR_DELTOID: 'Ombros', LATERAL_DELTOID: 'Ombros', POSTERIOR_DELTOID: 'Ombros',
  BICEPS: 'Bíceps', TRICEPS: 'Tríceps', FOREARMS: 'Antebraços', RECTUS_ABDOMINIS: 'Abdômen',
}; // prettier-ignore
const EQUIPMENT = {
  BODYWEIGHT: 'Peso Corporal', DUMBBELL: 'Halteres', BARBELL: 'Barra', CABLE: 'Polia', MACHINE: 'Máquina',
  TRX: 'Fita de suspensão', KETTLEBELL: 'Kettlebell', RESISTANCE_BAND: 'Elástico', CARDIO_MACHINE: 'Aparelho de cardio',
  SMITH: 'Smith', PULL_UP_BAR: 'Barra fixa', BENCH: 'Banco', INCLINE_BENCH: 'Banco', BOX: 'Caixa', PLATE: 'Anilha',
  EZ_BAR: 'Barra W', MEDICINE_BALL: 'Medicine ball', SWISS_BALL: 'Bola suíça', FOAM_ROLLER: 'Rolo',
}; // prettier-ignore
const PART = {
  Core: 'Abdômen', Glutes: 'Glúteos', Shoulders: 'Ombros', Quads: 'Quadríceps', Hamstrings: 'Posteriores de coxa',
  Triceps: 'Tríceps', Back: 'Costas', Traps: 'Trapézio', Biceps: 'Bíceps', Calves: 'Panturrilhas', Chest: 'Peito',
  Forearms: 'Antebraços', Adductors: 'Adutores', 'Lower back': 'Lombar', 'Front delts': 'Ombro da frente',
  'Tibialis anterior': 'Tibial anterior', Neck: 'Pescoço',
}; // prettier-ignore
// Nomes que, no Titã, já eram de outro exercício.
const RENAME = {
  'dumbbell-row-unilateral': 'Remada unilateral com joelho no banco',
  'cable-overhead-tricep-press': 'Tríceps francês na polia baixa',
  'decline-crunch': 'Abdominal curto no banco declinado',
  'hill-climb-repeats': 'Bicicleta: tiros de subida',
};
const ALIAS = { 'dumbbell-single-arm-row': ['Remada serrote'] };

const muscleOf = (e) => {
  const id = e.motionId;
  if (/^neck|chin-tuck|neck-flexion/.test(id)) return 'Pescoço';
  if (/tibialis/.test(id)) return 'Panturrilhas';
  const all = [...e.primaryMuscles, ...e.secondaryMuscles].map((m) => MUSCLE[m]);
  if (e.category === 'CHEST') return id.includes('close-grip-bench') ? 'Tríceps' : 'Peito';
  if (e.category === 'SHOULDERS') return 'Ombros';
  if (e.category === 'ABS') return 'Abdômen';
  if (e.category === 'CALVES') return 'Panturrilhas';
  if (e.category === 'LEGS') return all.find((m) => m !== 'Abdômen');
  if (e.category === 'BACK') {
    if (/shrug|high-pull|snatch-pull|prone-y/.test(id)) return 'Trapézio';
    if (/back-extension|superman|jefferson/.test(id)) return 'Lombar';
    return 'Costas';
  }
  return all[0];
};
const roleOf = (e, muscle) => {
  const id = e.motionId;
  if (['CARDIO', 'MOBILITY'].includes(e.category)) return '';
  if (muscle === 'Abdômen') return 'CORE';
  if (/abduction|adduction|clamshell|monster-walk|fire-hydrant|shrug|wrist|rotation|halo|dislocate|carry|front-raise|balance$|balance-reach|jump|bound|hop|landing|adductor|copenhagen|frog-rock|^neck|neck-flex|pinch|hang$|roller$|pronation|support-hold|overhead-hold|side-plank-lateral/.test(id))
    return /^bodyweight-jump|jump-squat/.test(id) ? 'SQUAT_PATTERN' : '';
  if (muscle === 'Panturrilhas') return /tibialis|walks/.test(id) ? '' : 'CALF';
  if (muscle === 'Trapézio' || muscle === 'Pescoço') return '';
  if (/leg-curl|hamstring-curl|nordic/.test(id)) return 'KNEE_FLEXION';
  if (muscle === 'Peito') return 'HORIZONTAL_PRESS';
  if (muscle === 'Bíceps' || (muscle === 'Antebraços' && /curl/.test(id))) return 'ELBOW_FLEXION';
  if (muscle === 'Tríceps') return 'ELBOW_EXTENSION';
  if (muscle === 'Ombros') {
    if (/upright-row/.test(id)) return 'VERTICAL_PULL';
    if (/face-pull|rear-delt|reverse-fly|scarecrow|t-fly|w-fly|i-raise|y-raise|rear-lateral/.test(id)) return 'HORIZONTAL_PULL';
    return /lateral-raise/.test(id) ? 'LATERAL_RAISE' : 'VERTICAL_PRESS';
  }
  if (muscle === 'Costas') return /pull-?up|pulldown|pullover|muscle-up/.test(id) ? 'VERTICAL_PULL' : 'HORIZONTAL_PULL';
  if (muscle === 'Lombar') return 'HIP_HINGE';
  if (/deadlift|hinge|good-morning|hip-thrust|pull-through|kickback|hip-press|bridge|snatch|clean|swing/.test(id)) return 'HIP_HINGE';
  return 'SQUAT_PATTERN';
}; // prettier-ignore
const TIMED =
  /plank|hold|hang$|wall-sit|carry|body-saw|bear-crawl|stretch|mobil|circles|swings|walk(s|ing-knee)|test$|balance$|isometric|squat-to-stand|cat-camel|mermaid|rock|hip-switches|rotation$|pass-throughs|opener|tilt|foam-roller|chin-tuck|sweeps|drill|rolls|battle|rope$|dislocates|sled/;
const timedOf = (e) =>
  e.category === 'CARDIO'
    ? !/burpee/.test(e.motionId)
    : TIMED.test(e.motionId) &&
      !/lateral-raise|external-rotation|hinge-drill|resisted-rotation|open-book|thoracic-rotation/.test(
        e.motionId,
      );

const key = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const taken = new Set(previous.map((e) => key(e.name)));
const exact = new Set(equivalences.filter((row) => row[1] === '=').map((row) => row[2]));
const byId = new Map(equivalences.map((row) => [row[0], row]));
const tables = { muscles: [], equipment: [], categories: [], roles: [] };
const index = (table, value) => {
  const at = tables[table].indexOf(value);
  return at >= 0 ? at : tables[table].push(value) - 1;
};
const row = (e) => [
  e.id, e.name, e.aliases, index('muscles', e.muscle), e.secondary.map((m) => index('muscles', m)),
  index('equipment', e.equipment), index('categories', e.category), e.role ? index('roles', e.role) : -1, e.rest, e.steps ?? [],
]; // prettier-ignore

const rows = [];
const motions = {};
const near = {};
const timed = [];
for (const [index_, e] of previous.entries()) {
  const [, relation, motion] = byId.get(e.id);
  if (relation !== '-') {
    if (!names.has(motion)) throw new Error(`Movimento inexistente: ${motion}`);
    motions[e.id] = motion;
    if (relation === '~') near[e.id] = names.get(motion).name;
    if (relation === '=' && timedOf(names.get(motion))) timed.push(e.id);
  }
  // Os 42 primeiros e o último vivem em seed-exercises.ts, com texto próprio.
  if (index_ < 42 || index_ === previous.length - 1) continue;
  if (relation !== '=' && !steps.has(e.name)) throw new Error(`Sem instrução: ${e.name}`);
  rows.push(row({
    id: e.id, name: e.name, aliases: e.aliases, muscle: e.primaryMuscle, secondary: e.secondaryMuscles,
    equipment: /smith/i.test(e.name) ? 'Smith' : /barra W/i.test(e.name) ? 'Barra W' : e.equipment,
    category: e.category, role: e.roles[0], rest: e.defaultRestSeconds, steps: steps.get(e.name),
  })); // prettier-ignore
}
let added = 0;
for (const item of pack) {
  if (exact.has(item.id)) continue;
  const e = names.get(item.id);
  if (!e) throw new Error(`Sem nome em português: ${item.id}`);
  const name = RENAME[item.id] ?? e.name;
  if (taken.has(key(name))) throw new Error(`Nome repetido: ${item.id} ${name}`);
  taken.add(key(name));
  const muscle = muscleOf(e);
  if (!muscle) throw new Error(`Sem músculo: ${item.id}`);
  const gear = e.equipment.find((x) => !['BENCH', 'INCLINE_BENCH'].includes(x)) ?? e.equipment[0];
  const category =
    e.category === 'CARDIO' ? 'Cardio' : e.category === 'MOBILITY' ? 'Mobilidade' : 'Força';
  const id = `3d-${item.id}`;
  motions[id] = item.id;
  if (timedOf(e)) timed.push(id);
  rows.push(row({
    id, name, aliases: [e.nameEn, ...(ALIAS[item.id] ?? [])], muscle,
    secondary: [...new Set([...e.primaryMuscles, ...e.secondaryMuscles].map((m) => MUSCLE[m]))].filter((m) => m !== muscle),
    equipment: item.id.startsWith('trap-bar') ? 'Barra hexagonal' : EQUIPMENT[gear], category,
    role: roleOf(e, muscle),
    rest: category !== 'Força' ? 45 : /squat|deadlift|clean|snatch|jerk/.test(item.id) && gear === 'BARBELL' ? 120
      : ['ARMS', 'ABS', 'CALVES'].includes(e.category) || /raise|fly/.test(item.id) ? 60 : 90,
  })); // prettier-ignore
  added++;
}
const labels = await json(here + 'erros-pt.json');
const parts = [...new Set(Object.values(PART))];
const mistakes = [
  ...new Set(
    pack.flatMap((e) =>
      e.mistakes.map((m) => `${m.id}|${m.region}|${labels[m.label] ?? fail(m.label)}`),
    ),
  ),
];
function fail(label) { throw new Error(`Erro sem tradução: ${label}`); } // prettier-ignore
const details = Object.fromEntries(
  pack.map((e) => [e.id, [
    e.muscles.map((m) => [parts.indexOf(PART[m.name] ?? fail(m.name)), Math.round(m.share * 100)]),
    e.mistakes.map((m) => mistakes.indexOf(`${m.id}|${m.region}|${labels[m.label]}`)),
  ]]),
); // prettier-ignore

const head = '// Gerado por scripts/exercicios-3d/gerar-catalogo.mjs. Não edite à mão.\n';
const list = (items) => '[\n' + items.map((item) => JSON.stringify(item)).join(',\n') + '\n]';
await writeFile(
  'src/data/catalogo.ts',
  `${head}export type LinhaDoCatalogo = readonly [id: string, name: string, aliases: readonly string[], muscle: number, secondary: readonly number[], equipment: number, category: number, role: number, rest: number, steps: readonly string[]];
export const TABELAS = ${JSON.stringify(tables)};
export const LINHAS: readonly LinhaDoCatalogo[] = ${list(rows)};
/** Exercício do Titã e o movimento 3D dele. */
export const MOVIMENTOS: Readonly<Record<string, string>> = ${JSON.stringify(motions)};
/** O modelo mostra uma variação próxima, com este nome. */
export const VARIACOES: Readonly<Record<string, string>> = ${JSON.stringify(near)};
/** Exercícios medidos em tempo, não em repetições. */
export const POR_TEMPO: readonly string[] = ${JSON.stringify(timed)};
`,
);
await writeFile(
  'src/data/detalhes-3d.ts',
  `${head}export const PARTES: readonly string[] = ${JSON.stringify(parts)};
export const ERROS: readonly string[] = ${JSON.stringify(mistakes)};
/** movimento: [[parte, participação em %], erros] */
export const DETALHES: Readonly<Record<string, readonly [readonly (readonly [number, number])[], readonly number[]]>> = ${JSON.stringify(details)};
`,
);
console.log({ pacote: pack.length, iguais: exact.size, acrescentados: added, total: previous.length + added, proximos: Object.keys(near).length, porTempo: timed.length, tables }); // prettier-ignore
