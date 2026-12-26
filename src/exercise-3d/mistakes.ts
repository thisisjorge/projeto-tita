import type { CommonMistake } from './details.js';

export interface MistakeText {
  /** O que o modelo mostra de errado, ou onde reparar. */
  readonly wrong: string;
  /** Como corrigir. Null quando só dá para indicar a região. */
  readonly fix: string | null;
}

type Pair = readonly [wrong: string, fix: string];

const SHRUG: Pair = ['Os ombros sobem na direção das orelhas.', 'Mantenha os ombros baixos.'];
const LEAN_BACK: Pair = [
  'O tronco vai para trás e ajuda a levantar o peso.',
  'Tronco parado. Se balançar, diminua a carga.',
];
const LEAN_BACK_PULL: Pair = [
  'O tronco deita para trás para puxar o peso.',
  'Tronco firme, e a puxada sai dos braços e das costas.',
];
const FLARE: Pair = [
  'Os cotovelos abrem demais, quase na linha dos ombros.',
  'Desça com os cotovelos mais perto do tronco.',
];
const TOUCH: Pair = [
  'Os halteres encostam um no outro em cima.',
  'Pare com os halteres na linha dos ombros.',
];
const ELBOW_FORWARD: Pair = [
  'Os cotovelos vão para a frente enquanto o peso sobe.',
  'Cotovelos parados ao lado do corpo.',
];
const ROUND: Pair = ['As costas arredondam.', 'Costas retas do começo ao fim.'];
const BAR_AWAY: Pair = [
  'A barra se afasta das pernas.',
  'Desça e suba com a barra rente às pernas.',
];
const TOO_HIGH: Pair = [
  'As mãos passam da altura dos ombros.',
  'Pare quando os braços chegarem à altura dos ombros.',
];
const HALF_DOWN: Pair = ['O peso para no meio da descida.', 'Desça até os braços quase esticarem.'];
const HALF_PRESS: Pair = [
  'Os halteres param longe do peito.',
  'Desça até os halteres chegarem perto da altura do peito.',
];
const HIPS_UP: Pair = ['O quadril sai do banco.', 'Quadril apoiado no banco a série toda.'];
const SHOULDERS_OFF: Pair = [
  'Os ombros saem do banco no alto.',
  'Ombros apoiados no banco, mesmo com os braços esticados.',
];
const BEND_ELBOW: Pair = [
  'Os cotovelos dobram demais no caminho.',
  'Cotovelos um pouco dobrados, sempre no mesmo ângulo.',
];

/**
 * Textos escritos olhando o certo e o errado de cada modelo, e medindo o que muda entre os dois.
 * O mesmo id pode ser um erro diferente em outro exercício, por isso a chave é o movimento.
 * O que não ficou claro no modelo não está aqui e cai no texto geral da região.
 */
const TEXTS: Readonly<Record<string, Readonly<Record<string, Pair>>>> = {
  'barbell-bench-press': {
    flare: FLARE,
    wrist: ['Os punhos dobram para trás com a barra.', 'Punhos retos, na linha do antebraço.'],
    chest: ['A barra para antes de chegar ao peito.', 'Desça até a barra chegar ao peito.'],
    hips: HIPS_UP,
    heels: ['Os calcanhares saem do chão.', 'Pés inteiros no chão.'],
  },
  'barbell-incline-bench-press': {
    flare: FLARE,
    hips: HIPS_UP,
    chest: ['A barra para antes de chegar ao peito.', 'Desça até a barra chegar à parte alta do peito.'],
  },
  'dumbbell-incline-bench-press': {
    flare: FLARE,
    range: HALF_PRESS,
    spread: ['Os halteres sobem abertos, longe um do outro.', 'Termine com os halteres em cima dos ombros.'],
  },
  'dumbbell-bench-press': {
    flare: FLARE,
    collision: TOUCH,
    shoulder: SHOULDERS_OFF,
    range: HALF_PRESS,
  },
  'neutral-grip-dumbbell-bench-press': {
    flare: FLARE,
    collision: TOUCH,
    lockout: ['Os cotovelos travam esticados em cima.', 'Pare com os cotovelos ainda um pouco dobrados.'],
  },
  'dumbbell-incline-chest-fly': {
    flare: ['Os cotovelos dobram demais e o movimento vira supino.', 'Abra os braços com os cotovelos só um pouco dobrados.'],
    collision: TOUCH,
    shoulder: SHOULDERS_OFF,
  },
  'machine-pec-fly': {
    elbow: BEND_ELBOW,
    shoulder: ['Os ombros vão para a frente.', 'Ombros para trás, encostados no apoio.'],
    range: ['Os braços abrem pouco na volta.', 'Volte até os braços abrirem quase na linha do corpo.'],
  },
  'cable-high-to-low-fly': {
    elbow: BEND_ELBOW,
    back: ['O tronco cai para a frente para empurrar o cabo.', 'Tronco firme, e só os braços se movem.'],
  },
  'push-up': {
    hips: ['O quadril cai e a lombar afunda.', 'Corpo em linha reta, dos ombros aos pés.'],
    elbow: ['Os cotovelos abrem para os lados.', 'Cotovelos mais perto do tronco.'],
    range: ['O corpo faz só uma parte da descida e da subida.', 'Desça mais e termine com os braços esticados.'],
    neck: ['A cabeça cai na direção do chão.', 'Pescoço na linha das costas.'],
  },
  'lat-pulldown': {
    back: LEAN_BACK_PULL,
    shoulder: SHRUG,
    neck: ['A barra desce por trás da cabeça.', 'Puxe a barra pela frente, na direção do peito.'],
  },
  'neutral-grip-lat-pulldown': {
    back: LEAN_BACK_PULL,
    shoulder: SHRUG,
    elbow: ['Os cotovelos param à frente do corpo.', 'Leve os cotovelos para baixo, até o lado do tronco.'],
    range: ['Os braços não esticam na volta.', 'Deixe os braços quase esticarem em cima.'],
  },
  'narrow-pulldown': {
    back: LEAN_BACK_PULL,
    range: ['Os braços não esticam na volta.', 'Deixe os braços quase esticarem em cima.'],
  },
  'machine-seated-cable-row': {
    back: LEAN_BACK_PULL,
    wrist: ['As mãos puxam alto, na direção do rosto.', 'Puxe na direção da barriga.'],
    shoulder: SHRUG,
  },
  'machine-neutral-row': { back: LEAN_BACK_PULL, shoulder: SHRUG },
  'reverse-pec-deck': {
    neck: ['A cabeça vai para a frente.', 'Pescoço na linha das costas.'],
    elbow: ['Os cotovelos dobram e o movimento vira remada.', 'Cotovelos um pouco dobrados, sempre no mesmo ângulo.'],
    back: ['O tronco sai do apoio e vai para trás.', 'Peito encostado no apoio.'],
  },
  'pull-ups': {
    hips: ['O quadril dobra e as pernas vão para a frente.', 'Corpo alongado e pernas paradas.'],
    range: ['O corpo não desce até o fim.', 'Desça até os braços quase esticarem.'],
    neck: ['O pescoço estica para alcançar a barra.', 'Suba com o pescoço parado, na linha das costas.'],
  },
  'barbell-bent-over-row': {
    back: ['O tronco fica em pé demais.', 'Incline o tronco e mantenha a inclinação.'],
    back2: ROUND,
    wrist: ['Os punhos dobram para terminar a puxada.', 'Punhos retos, e os cotovelos é que puxam.'],
    back3: ['O tronco balança para levantar a barra.', 'Tronco parado. Se balançar, diminua a carga.'],
  },
  'dumbbell-single-arm-row': {
    back: ['O tronco gira junto com o halter.', 'Ombros e quadril parados, virados para o chão.'],
    elbow: ['O cotovelo abre para o lado.', 'Puxe com o cotovelo perto do tronco.'],
    back2: ROUND,
    range: ['O braço não estica embaixo.', 'Desça até o braço quase esticar.'],
  },
  'barbell-deadlift': {
    back: ROUND,
    wrist: BAR_AWAY,
    back2: ['O tronco deita para trás no fim da subida.', 'Termine em pé, com o tronco reto.'],
  },
  'barbell-romanian-deadlift': {
    back: ROUND,
    knee: ['Os joelhos dobram demais e vira agachamento.', 'Leve o quadril para trás, com os joelhos quase parados.'],
    wrist: BAR_AWAY,
    neck: ['O pescoço sai da linha das costas.', 'Pescoço na linha das costas.'],
  },
  'barbell-stiff-leg-deadlifts': {
    knee: ['Os joelhos travam esticados.', 'Joelhos levemente dobrados, sem travar.'],
    back: ROUND,
    wrist: BAR_AWAY,
    knee2: ['Os joelhos dobram demais e vira agachamento.', 'Leve o quadril para trás, com os joelhos quase parados.'],
  },
  'dumbbell-lateral-raise': {
    back: LEAN_BACK,
    wrist: TOO_HIGH,
    elbow: BEND_ELBOW,
    shoulder: SHRUG,
  },
  'cable-low-single-arm-lateral-raise': {
    back: ['O tronco inclina para o lado oposto ao braço.', 'Tronco reto, e só o braço se move.'],
    shoulder: SHRUG,
    wrist: ['A mão passa da altura do ombro.', 'Pare quando o braço chegar à altura do ombro.'],
  },
  'cable-front-raise': { back: LEAN_BACK, wrist: TOO_HIGH },
  'selectorized-overhead-press-machine': {
    range: ['Os braços param no meio da subida.', 'Suba até os braços quase esticarem.'],
  },
  'barbell-overhead-press': {
    wrist: ['A barra sobe longe do corpo.', 'Suba com a barra perto do rosto.'],
    back: ['O tronco deita para trás.', 'Tronco reto, com a barriga firme.'],
    back2: ['A lombar arqueia quando a barra sobe.', 'Barriga firme, sem arquear a lombar.'],
    knee: ['Os joelhos dobram e dão impulso.', 'Pernas paradas do começo ao fim.'],
  },
  'barbell-upright-row': {
    elbow: ['Os cotovelos passam da altura dos ombros.', 'Pare quando os cotovelos chegarem à altura dos ombros.'],
    wrist: ['As mãos ficam juntas demais na barra.', 'Abra a pegada, perto da largura dos ombros.'],
    back: LEAN_BACK,
    wrist2: ['A barra sobe longe do corpo.', 'Suba com a barra rente ao corpo.'],
  },
  'dumbbell-shrug': {
    shoulder: ['Os ombros vão para a frente.', 'Suba e desça os ombros em linha reta.'],
    elbow: ['Os braços dobram para ajudar a subir.', 'Braços esticados, e só os ombros sobem.'],
    wrist: ['Os ombros quase não sobem.', 'Suba os ombros o máximo que conseguir.'],
  },
  'barbell-curl': {
    back: LEAN_BACK,
    elbow: ELBOW_FORWARD,
    range: HALF_DOWN,
    wrist: ['As mãos ficam abertas demais na barra.', 'Segure a barra perto da largura dos ombros.'],
  },
  'dumbbell-hammer-curl': {
    back: LEAN_BACK,
    elbow: ELBOW_FORWARD,
    range: ['Os halteres param no meio da subida.', 'Suba até os halteres chegarem perto dos ombros.'],
  },
  'ez-bar-preacher-curl': {
    elbow: ['Os cotovelos saem do apoio.', 'Braços encostados no apoio a série toda.'],
    back: ['O tronco vai para trás para puxar o peso.', 'Peito perto do apoio, sem recuar.'],
    range: HALF_DOWN,
  },
  'dumbbell-concentration-curl': {
    elbow: ['O cotovelo sai da coxa e sobe junto.', 'Cotovelo apoiado na coxa, parado.'],
    back: ROUND,
    range: ['O halter para no meio da descida.', 'Desça até o braço quase esticar.'],
  },
  'reverse-grip-barbell-curl': {
    wrist: ['Com carga demais, a barra não sobe inteira.', 'Use um peso que deixe subir até o fim.'],
    wrist2: ['Os punhos dobram com o peso da barra.', 'Punhos retos, na linha do antebraço.'],
    elbow: ELBOW_FORWARD,
    back: LEAN_BACK,
  },
  'cable-rope-pushdown': {
    elbow: ['Os cotovelos vão para a frente na volta.', 'Cotovelos parados ao lado do corpo.'],
    back: ['O tronco cai para a frente para empurrar.', 'Tronco firme, e só os antebraços se movem.'],
    wrist: ['As mãos terminam juntas.', 'Abra as pontas da corda no fim da descida.'],
  },
  'cable-rope-overhead-tricep-extension': {
    elbow: ['Os cotovelos abrem para os lados.', 'Cotovelos apontados para a frente, perto da cabeça.'],
    back: ['A lombar arqueia.', 'Barriga firme, sem arquear a lombar.'],
    wrist: ['Os punhos dobram no fim da extensão.', 'Punhos retos até o fim.'],
  },
  'bench-dips': {
    elbow: ['Os cotovelos abrem para os lados.', 'Cotovelos apontados para trás.'],
    shoulder: ['O corpo afunda entre os ombros.', 'Ombros longe das orelhas, mesmo embaixo.'],
    range: ['O corpo desce pouco.', 'Desça mais, até onde o ombro ficar confortável.'],
    heel: ['Com as pernas dobradas, os pés ajudam a empurrar.', 'Afaste os pés e empurre com os braços.'],
  },
  'barbell-squat': {
    knee: ['Os joelhos caem para dentro.', 'Joelhos na direção das pontas dos pés.'],
    range: ['O agachamento para no meio da descida.', 'Desça mais, até onde conseguir manter as costas retas.'],
    back: ['As costas arredondam embaixo.', 'Peito aberto e costas retas.'],
    heel: ['Os calcanhares saem do chão.', 'Pés inteiros no chão.'],
  },
  'machine-leg-press': {
    back: ['O quadril e a lombar saem do encosto.', 'Desça só até onde a lombar continua apoiada.'],
    knee: ['Os joelhos travam esticados.', 'Pare com os joelhos ainda um pouco dobrados.'],
    knee2: ['Os joelhos caem para dentro.', 'Joelhos na direção das pontas dos pés.'],
    range: ['A plataforma quase não desce.', 'Desça mais, com a lombar apoiada.'],
  },
  'machine-leg-extension': {
    knee: ['O corpo fica recuado e o joelho sai da linha do eixo da máquina.', 'Ajuste o encosto até o joelho alinhar com o eixo.'],
    hips: ['O quadril sai do banco.', 'Quadril apoiado no banco. Segure nas alças.'],
    range: ['O peso não volta até embaixo.', 'Volte até os joelhos dobrarem bem.'],
  },
  'lying-leg-curl': {
    hips: ['O quadril sobe do banco.', 'Quadril encostado no banco a série toda.'],
    heel: ['Os calcanhares param antes do fim da subida.', 'Leve os calcanhares na direção dos glúteos.'],
    back: ['O peito sai do banco e a lombar arqueia.', 'Tronco apoiado no banco.'],
  },
  'seated-leg-curl': { hips: ['O quadril sai do banco.', 'Quadril apoiado no fundo do banco.'] },
  'machine-hip-abduction': {
    back: ['A lombar sai do encosto.', 'Costas inteiras apoiadas no encosto.'],
    hips: ['O tronco balança para os lados.', 'Tronco parado, e só as pernas abrem.'],
  },
  'lunge-walking': {
    heel: ['O passo é curto demais.', 'Dê um passo mais longo.'],
    back: ['O tronco inclina para o lado.', 'Tronco reto, com os ombros nivelados.'],
  },
  'dumbbell-bulgarian-split-squat': {
    heel: ['O calcanhar da frente sai do chão.', 'Pé da frente inteiro no chão.'],
    knee: ['O joelho da frente cai para dentro.', 'Joelho na direção da ponta do pé.'],
    back: ['O tronco cai para a frente.', 'Tronco firme, sem desabar sobre a perna.'],
  },
  'barbell-hip-thrust': {
    back: ['A lombar arqueia no alto.', 'Pare quando o tronco ficar reto.'],
    heel: ['Os pés ficam longe demais do banco.', 'Aproxime os pés até a canela ficar em pé no alto.'],
    range: ['O quadril não sobe até o fim.', 'Suba até o tronco ficar reto.'],
  },
  'standing-calf-raise-machine': {
    knee: ['Os joelhos dobram para ajudar a subir.', 'Joelhos parados, quase esticados.'],
    range: ['Os calcanhares sobem pouco.', 'Suba o máximo que conseguir na ponta dos pés.'],
  },
}; // prettier-ignore

/** "Repare ..." para o que não tem texto próprio. */
const PLACES: Readonly<Record<string, string>> = {
  Amplitude: 'até onde o movimento vai',
  Tronco: 'no tronco',
  Cotovelos: 'nos cotovelos',
  Joelhos: 'nos joelhos',
  Ombros: 'nos ombros',
  Quadril: 'no quadril',
  Pescoço: 'no pescoço',
  Punhos: 'nos punhos',
  Punho: 'no punho',
  Calcanhares: 'nos calcanhares',
  Calcanhar: 'no calcanhar',
  Costas: 'nas costas',
  Lombar: 'na lombar',
  Peito: 'no peito',
  Antebraços: 'nos antebraços',
  Tornozelo: 'no tornozelo',
  Dedos: 'nos dedos',
  Carga: 'na carga',
  Pegada: 'na pegada',
  'Largura da pegada': 'na largura da pegada',
  'Inclinação do tronco': 'na inclinação do tronco',
  'Alinhamento dos joelhos': 'no alinhamento dos joelhos',
  'Joelho de trás': 'no joelho de trás',
  'Queda do quadril': 'na queda do quadril',
  'Altura do quadril': 'na altura do quadril',
};

export function mistakeText(motion: string, mistake: CommonMistake): MistakeText {
  const own = TEXTS[motion]?.[mistake.id];
  if (own) return { wrong: own[0], fix: own[1] };
  if (mistake.label === 'Rápido demais')
    return { wrong: 'O movimento passa rápido demais.', fix: 'Faça mais devagar, com controle.' };
  const place = PLACES[mistake.label] ?? `neste ponto: ${mistake.label.toLocaleLowerCase('pt-BR')}`;
  return { wrong: `Repare ${place} e compare Errado e Certo.`, fix: null };
}

/** Movimentos com texto próprio, para o teste conferir se cada chave ainda existe no pacote. */
export const MISTAKE_TEXTS = TEXTS;
