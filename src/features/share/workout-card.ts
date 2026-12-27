import type { WeightComparison } from '../../domain/year/index.js';
import { DISPLAY, MONOGRAM, SANS, write } from '../../ui/canvas.js';
import { iconGrid } from '../year/geometry.js';
import { WEIGHT_SHAPES } from '../year/weight-shapes.js';
import { comparisonSentence } from '../year/year-card.js';
import type { Figure } from './figure.js';
import type { Fact, WorkoutFacts } from './workout-facts.js';

/** Quadrado, no tamanho que o Instagram e o WhatsApp mostram sem cortar. */
export const CARD_SIZE = 1080;
const S = CARD_SIZE;
const M = 76;
const W = S - 2 * M;

export const MODELS = [
  { id: 'simples', name: 'Simples' },
  { id: 'boneco', name: 'Boneco' },
  { id: 'ficha', name: 'Ficha' },
  { id: 'peso', name: 'Peso' },
  { id: 'foto', name: 'Foto' },
  { id: 'transparente', name: 'Transparente' },
  { id: 'zoeira', name: 'Zoeira' },
] as const;
export type ModelId = (typeof MODELS)[number]['id'];

export const COLORS = [
  { id: 'escuro', name: 'Escuro' },
  { id: 'claro', name: 'Claro' },
  { id: 'ocre', name: 'Ocre' },
] as const;
export type ColorId = (typeof COLORS)[number]['id'];

interface Palette {
  readonly ground: string;
  readonly text: string;
  readonly muted: string;
  readonly mark: string;
  readonly line: string;
}
const PALETTES: Record<ColorId, Palette> = {
  escuro: {
    ground: '#101417',
    text: '#f3f6f8',
    muted: '#a9b5bd',
    mark: '#f2b233',
    line: '#313b41',
  },
  claro: { ground: '#edf1f3', text: '#101417', muted: '#4a565e', mark: '#101417', line: '#c3cdd3' },
  ocre: { ground: '#f2b233', text: '#1b1408', muted: '#4d3a10', mark: '#1b1408', line: '#cf9524' },
};
const OVER_PHOTO: Palette = { ...PALETTES.escuro, muted: '#e6ebee', line: '#ffffff66' };

export interface CardInput {
  readonly facts: WorkoutFacts;
  readonly color: ColorId;
  readonly figure?: Figure | null;
  readonly figureName?: string;
  readonly thumbs?: ReadonlyMap<string, Figure>;
  readonly comparison?: WeightComparison | null;
  readonly photo?: ImageBitmap | null;
  /** A piada da IA sobre este treino. */
  readonly roast?: string;
  /** Que parte da foto aparece, de 0 (começo) a 1 (fim). */
  readonly photoAt?: number;
}

type C = CanvasRenderingContext2D;

function brand(c: C, x: number, y: number, size: number, { mark, text }: Palette): number {
  c.save();
  c.translate(x, y - size * 0.86);
  c.scale(size / 24, size / 24);
  c.fillStyle = mark;
  c.fill(new Path2D(MONOGRAM));
  c.restore();
  const gap = size * 1.2;
  return gap + write(c, 'PROJETO TITÃ', x + gap, y, { size: size * 0.9, weight: 700, color: text });
}

/** Quebra o título em até duas linhas do maior tamanho que couber. Devolve onde ele termina. */
export function titleLines(
  measure: (text: string, size: number) => number,
  title: string,
  width: number,
  largest: number,
  smallest: number,
): { lines: string[]; size: number } {
  const words = title.split(/\s+/);
  const fits = (lines: string[], size: number) =>
    lines.every((line) => measure(line, size) <= width);
  let best = { lines: [title], size: Math.min(largest, (width / measure(title, 100)) * 100) };
  for (let cut = 1; cut < words.length; cut++) {
    const lines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
    let size = largest;
    while (size > smallest && !fits(lines, size)) size -= 4;
    // Duas linhas gastam altura, então só valem quando o texto cresce de verdade.
    if (fits(lines, size) && size > best.size * 1.25) best = { lines, size };
  }
  return best;
}

function title(
  c: C,
  text: string,
  x: number,
  top: number,
  options: { width: number; largest: number; color: string; align?: CanvasTextAlign },
): number {
  const measure = (line: string, size: number) => {
    c.font = `800 ${size}px ${DISPLAY}, sans-serif`;
    return c.measureText(line).width;
  };
  const { lines, size } = titleLines(
    measure,
    text.toUpperCase(),
    options.width,
    options.largest,
    64,
  );
  lines.forEach((line, index) =>
    write(c, line, x, top + size * (0.76 + index), {
      size,
      color: options.color,
      align: options.align,
      maxWidth: options.width,
    }),
  );
  return top + size * (0.76 + lines.length - 1);
}

function fact(c: C, item: Fact, x: number, y: number, size: number, width: number, p: Palette) {
  c.font = `700 ${size * 0.42}px ${DISPLAY}, sans-serif`;
  const unit = item.unit ? c.measureText(item.unit).width + size * 0.1 : 0;
  const used = write(c, item.value, x, y, { size, color: p.text, maxWidth: width - unit });
  if (item.unit)
    write(c, item.unit, x + used + size * 0.1, y, {
      size: size * 0.42,
      weight: 700,
      color: p.text,
    });
  write(c, item.label, x, y + size * 0.36, {
    size: Math.max(26, size * 0.23),
    weight: 500,
    font: SANS,
    color: p.muted,
    maxWidth: width,
  });
}

/** Os três números lado a lado. A carga, que é a mais comprida, ganha mais espaço. */
function factRow(c: C, items: readonly Fact[], y: number, size: number, p: Palette) {
  const shares = items.map(({ value, unit }) => Math.max(3, value.length + unit.length * 0.6));
  const total = shares.reduce((sum, share) => sum + share, 0);
  let x = M;
  items.forEach((item, index) => {
    const width = (W * shares[index]!) / total;
    fact(c, item, x, y, size, width - 28, p);
    x += width;
  });
}

function ground(c: C, { ground: color }: Palette) {
  c.fillStyle = color;
  c.fillRect(0, 0, S, S);
}

function rule(c: C, y: number, { line }: Palette) {
  c.fillStyle = line;
  c.fillRect(M, y, W, 3);
}

const dateStyle = (p: Palette) => ({ size: 34, weight: 500, font: SANS, color: p.muted });

function simple(c: C, { facts }: CardInput, p: Palette) {
  // Uma moldura larga de verdade, como a de um quadro, com o treino no meio.
  c.fillStyle = p.mark;
  c.fillRect(0, 0, S, S);
  c.fillStyle = p.ground;
  c.beginPath();
  c.roundRect(30, 30, S - 60, S - 60, 30);
  c.fill();
  brand(c, M, 148, 54, p);
  const at = { width: W, largest: 230, color: p.text };
  const height = title(c, facts.title, M, 0, { ...at, color: 'transparent' });
  title(c, facts.title, M - 4, 640 - height, at);
  write(c, facts.date, M, 706, { ...dateStyle(p), size: 38, maxWidth: W });
  rule(c, 770, p);
  factRow(c, facts.facts, 906, 132, p);
}

function contain(
  c: C,
  body: Figure,
  box: { x: number; y: number; width: number; height: number },
  vertical = 1,
) {
  const scale = Math.min(box.width / body.width, box.height / body.height);
  const x = box.x + (box.width - body.width * scale) / 2;
  const y = box.y + (box.height - body.height * scale) * vertical;
  c.imageSmoothingQuality = 'high';
  c.drawImage(
    body.image,
    x - body.x * scale,
    y - body.y * scale,
    body.image.width * scale,
    body.image.height * scale,
  );
}

function figure(c: C, { facts, figure: body, figureName }: CardInput, p: Palette) {
  ground(c, p);
  brand(c, M, 126, 46, p);
  const end = title(c, facts.title, M - 4, 190, { width: W, largest: 170, color: p.text });
  write(c, facts.date, M, end + 54, { ...dateStyle(p), maxWidth: W });
  const top = end + 96;
  if (body) contain(c, body, { x: 420, y: top, width: S - 420 - 44, height: S - 104 - top });
  if (figureName)
    write(c, figureName, S - M, S - 50, {
      size: 30,
      weight: 500,
      font: SANS,
      color: p.muted,
      align: 'right',
      maxWidth: 560,
    });
  const step = (S - 60 - top) / facts.facts.length;
  facts.facts.forEach((item, index) =>
    fact(c, item, M, top + step * index + step * 0.62, 124, 340, p),
  );
}

export const SHEET_LINES = 7;

function sheet(c: C, { facts, thumbs }: CardInput, p: Palette) {
  ground(c, p);
  brand(c, M, 112, 42, p);
  write(c, facts.date, S - M, 110, { ...dateStyle(p), size: 30, align: 'right', maxWidth: 420 });
  const end = title(c, facts.title, M - 3, 160, { width: W, largest: 132, color: p.text });
  const shown =
    facts.lines.length > SHEET_LINES ? facts.lines.slice(0, SHEET_LINES - 1) : facts.lines;
  const rest = facts.lines.length - shown.length;
  const top = end + 40;
  const bottom = 900;
  const height = Math.min(124, (bottom - top) / (shown.length + (rest ? 0.6 : 0)));
  shown.forEach((line, index) => {
    const y = top + index * height;
    rule(c, y, p);
    const middle = y + height / 2;
    const thumb = thumbs?.get(line.exerciseId);
    const left = M + height * 1.12;
    if (thumb)
      contain(c, thumb, { x: M, y: y + 9, width: height * 0.98, height: height - 14 }, 0.5);
    const used = write(c, line.best, S - M, middle + 14, {
      size: 48,
      weight: 700,
      color: p.text,
      align: 'right',
      maxWidth: 300,
    });
    const room = S - M - used - 30 - left;
    write(c, line.name, left, middle - 2, {
      size: 38,
      weight: 600,
      font: SANS,
      color: p.text,
      maxWidth: room,
    });
    write(c, line.sets, left, middle + 34, {
      size: 28,
      weight: 500,
      font: SANS,
      color: p.muted,
      maxWidth: room,
    });
  });
  if (rest) {
    const y = top + shown.length * height;
    rule(c, y, p);
    write(c, `e mais ${rest} exercícios`, M, y + height * 0.42, {
      size: 32,
      weight: 500,
      font: SANS,
      color: p.muted,
    });
  }
  rule(c, bottom, p);
  factRow(c, facts.facts, 990, 78, p);
}

function weight(c: C, { facts, comparison }: CardInput, p: Palette) {
  ground(c, p);
  brand(c, M, 126, 46, p);
  write(c, `${facts.title}, ${facts.date}`, M, 196, { ...dateStyle(p), maxWidth: W });
  const kg = facts.volumeKg.toLocaleString('pt-BR');
  write(c, `${kg} kg`, M - 6, 440, { size: 270, color: p.text, maxWidth: W });
  write(
    c,
    comparison ? `É o peso de ${comparisonSentence(comparison)}` : 'levantados no treino',
    M,
    536,
    {
      size: 42,
      weight: 600,
      font: SANS,
      color: p.text,
      maxWidth: W,
    },
  );
  if (!comparison) return;
  const shape = WEIGHT_SHAPES[comparison.reference.id];
  const box = { top: 596, height: S - 596 - 70 };
  const grid = iconGrid(comparison.count, shape.width / shape.height, W, box.height, 18);
  const used = grid.items.at(-1)!.y + grid.height;
  const path = new Path2D(shape.path);
  for (const item of grid.items) {
    c.save();
    c.translate(M + item.x, box.top + (box.height - used) / 2 + item.y);
    c.scale(grid.width / shape.width, grid.height / shape.height);
    c.fillStyle = p.mark;
    if (item.fill < 1) {
      c.globalAlpha = 0.22;
      c.fill(path, 'evenodd');
      c.globalAlpha = 1;
      c.beginPath();
      c.rect(0, 0, shape.width * item.fill, shape.height);
      c.clip();
    }
    c.fill(path, 'evenodd');
    c.restore();
  }
}

function shade(c: C, from: number, to: number, strength: number) {
  const gradient = c.createLinearGradient(0, from, 0, to);
  gradient.addColorStop(0, 'rgba(10, 13, 15, 0)');
  gradient.addColorStop(1, `rgba(10, 13, 15, ${strength})`);
  c.fillStyle = gradient;
  c.fillRect(0, Math.min(from, to), S, Math.abs(to - from));
}

function photo(c: C, { facts, photo: picture, photoAt = 0.5 }: CardInput) {
  const p = OVER_PHOTO;
  ground(c, PALETTES.escuro);
  if (picture) {
    const scale = Math.max(S / picture.width, S / picture.height);
    const [width, height] = [picture.width * scale, picture.height * scale];
    c.imageSmoothingQuality = 'high';
    c.drawImage(picture, (S - width) * photoAt, (S - height) * photoAt, width, height);
    shade(c, 250, 0, 0.7);
    shade(c, 430, S, 0.92);
  }
  brand(c, M, 126, 46, p);
  const end = title(c, facts.title, M - 4, 0, { width: W, largest: 150, color: 'transparent' });
  title(c, facts.title, M - 4, 736 - end, { width: W, largest: 150, color: p.text });
  write(c, facts.date, M, 792, { ...dateStyle(p), maxWidth: W });
  factRow(c, facts.facts, 936, 116, p);
}

/** Só as letras, para a pessoa colar por cima da própria foto ou vídeo no story. */
function sticker(c: C, { facts }: CardInput) {
  const p = OVER_PHOTO;
  c.save();
  c.shadowColor = 'rgba(0, 0, 0, 0.55)';
  c.shadowBlur = 22;
  c.shadowOffsetY = 3;
  const end = title(c, facts.title, S / 2, 90, {
    width: W,
    largest: 190,
    color: p.text,
    align: 'center',
  });
  write(c, facts.date, S / 2, end + 62, {
    ...dateStyle(p),
    size: 38,
    align: 'center',
    maxWidth: W,
  });
  const step = 176;
  const top = end + 230;
  facts.facts.forEach((item, index) => {
    const y = top + index * step;
    const text = item.unit ? `${item.value} ${item.unit}` : item.value;
    write(c, text, S / 2, y, { size: 128, color: p.text, align: 'center', maxWidth: W });
    write(c, item.label, S / 2, y + 40, {
      size: 32,
      weight: 600,
      font: SANS,
      color: p.muted,
      align: 'center',
    });
  });
  c.save();
  c.globalAlpha = 0;
  const width = brand(c, 0, 0, 54, p);
  c.restore();
  brand(c, (S - width) / 2, S - 70, 54, p);
  c.restore();
}

/** Quebra um texto corrido na largura dada. */
export function wrap(measure: (text: string) => number, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = lines.at(-1);
    if (last !== undefined && measure(`${last} ${word}`) <= width)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

function roast(c: C, { facts, roast: joke = '' }: CardInput, p: Palette) {
  ground(c, p);
  brand(c, M, 126, 46, p);
  write(c, `${facts.title}, ${facts.date}`, M, 196, { ...dateStyle(p), maxWidth: W });
  const [top, bottom] = [250, 800];
  let size = 124;
  let lines: string[] = [];
  for (; size > 48; size -= 4) {
    c.font = `800 ${size}px ${DISPLAY}, sans-serif`;
    lines = wrap((text) => c.measureText(text).width, joke, W);
    if (lines.length * size <= bottom - top) break;
  }
  const start = top + (bottom - top - lines.length * size) / 2 + size * 0.8;
  lines.forEach((line, index) =>
    write(c, line, M - 3, start + index * size, { size, color: p.text, maxWidth: W }),
  );
  rule(c, 846, p);
  factRow(c, facts.facts, 950, 88, p);
  write(c, 'Zoeira feita por IA', S - M, 126, {
    size: 28,
    weight: 500,
    font: SANS,
    color: p.muted,
    align: 'right',
  });
}

export function drawWorkoutCard(c: C, model: ModelId, input: CardInput): void {
  c.textBaseline = 'alphabetic';
  const p = PALETTES[input.color];
  c.clearRect(0, 0, S, S);
  if (model === 'simples') simple(c, input, p);
  else if (model === 'boneco') figure(c, input, p);
  else if (model === 'ficha') sheet(c, input, p);
  else if (model === 'peso') weight(c, input, p);
  else if (model === 'foto') photo(c, input);
  else if (model === 'zoeira') roast(c, input, p);
  else sticker(c, input);
}

let fonts: Promise<unknown> | null = null;

export async function renderWorkoutCard(model: ModelId, input: CardInput) {
  fonts ??= Promise.all([
    ...[700, 800].map((weight) => document.fonts.load(`${weight} 80px ${DISPLAY}`, 'Ãç×')),
    ...[500, 600].map((weight) => document.fonts.load(`${weight} 32px ${SANS}`, 'ãç×')),
  ]).catch(() => (fonts = null));
  await fonts;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas indisponível');
  drawWorkoutCard(context, model, input);
  return canvas;
}
