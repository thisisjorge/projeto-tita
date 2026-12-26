import { yearCalendar, type WeightComparison, type YearReview } from '../../domain/year/index.js';
import { builtinExerciseName } from '../../data/builtin-display.js';
import { MONTHS, durationParts, number, plural } from './format.js';
import { BAR_HEIGHT, BAR_WIDTH, COLLAR, barPlates, iconGrid, monthTicks } from './geometry.js';
import { WEIGHT_SHAPES } from './weight-shapes.js';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1920;
const MARGIN = 72;
const INNER = CARD_WIDTH - 2 * MARGIN;

const INK = '#060709';
const TEXT = '#f8fafc';
const MUTED = '#94a3b8';
const STEEL = '#303947';
const GREEN = '#10b981';
const DISPLAY = '"Barlow Condensed"';
const SANS = 'Inter';

const MONOGRAM =
  'M2 4C2 3.44772 2.44772 3 3 3H21C21.5523 3 22 3.44772 22 4V7C22 7.55228 21.5523 8 21 8H14.5V19.5C14.5 20.3284 13.8284 21 13 21H11C10.1716 21 9.5 20.3284 9.5 19.5V8H3C2.44772 8 2 7.55228 2 7V4Z';

interface TextStyle {
  size: number;
  weight?: number;
  font?: string;
  color?: string;
  align?: CanvasTextAlign;
  maxWidth?: number;
}

/** Writes one line, shrinking it when it does not fit. Returns the width used. */
function write(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  { size, weight = 800, font = DISPLAY, color = TEXT, align = 'left', maxWidth = INNER }: TextStyle,
): number {
  const setFont = (px: number) => {
    c.font = `${weight} ${px}px ${font}, sans-serif`;
  };
  setFont(size);
  const measured = c.measureText(text).width;
  if (measured > maxWidth) setFont(size * (maxWidth / measured));
  c.fillStyle = color;
  c.textAlign = align;
  c.fillText(text, x, y);
  return Math.min(measured, maxWidth);
}

export function comparisonSentence({ count, reference }: WeightComparison): string {
  return `cerca de ${number(count, 1)} ${count >= 2 ? reference.many : reference.one}`;
}

function drawBar(c: CanvasRenderingContext2D, review: YearReview, y: number, height: number) {
  const scaleX = INNER / BAR_WIDTH;
  const scaleY = height / BAR_HEIGHT;
  c.fillStyle = STEEL;
  c.fillRect(MARGIN, y + height / 2 - 6, INNER, 12);
  for (const x of [MARGIN, MARGIN + (BAR_WIDTH - COLLAR.width) * scaleX]) {
    c.fillRect(
      x,
      y + ((BAR_HEIGHT - COLLAR.height) / 2) * scaleY,
      COLLAR.width * scaleX,
      COLLAR.height * scaleY,
    );
  }
  c.fillStyle = GREEN;
  for (const plate of barPlates(review.weeks)) {
    c.beginPath();
    c.roundRect(
      MARGIN + plate.x * scaleX,
      y + plate.y * scaleY,
      plate.width * scaleX,
      plate.height * scaleY,
      3,
    );
    c.fill();
  }
  for (const { month, x } of monthTicks(yearCalendar(review.year))) {
    write(c, MONTHS[month]![0]!.toUpperCase(), MARGIN + x * scaleX, y + height + 40, {
      size: 26,
      weight: 600,
      font: SANS,
      color: MUTED,
    });
  }
}

/** The poster. Only totals: no name, no body data, no routine names. */
export function drawYearCard(
  c: CanvasRenderingContext2D,
  review: YearReview,
  comparison: WeightComparison | null,
): void {
  c.textBaseline = 'alphabetic';
  c.fillStyle = INK;
  c.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  c.save();
  c.translate(MARGIN - 6, 66);
  c.scale(2.7, 2.7);
  c.fillStyle = GREEN;
  c.fill(new Path2D(MONOGRAM));
  c.restore();
  write(c, 'PROJETO TITÃ', MARGIN + 78, 114, { size: 46, weight: 700 });
  write(c, review.ongoing ? 'MEU ANO ATÉ AQUI' : 'MEU ANO DE TREINO', CARD_WIDTH - MARGIN, 114, {
    size: 46,
    weight: 700,
    color: MUTED,
    align: 'right',
  });

  write(c, String(review.year), CARD_WIDTH / 2, 520, { size: 520, align: 'center' });
  drawBar(c, review, 570, 200);

  const duration = durationParts(review.durationMs);
  const stats = [
    { value: number(review.workouts), label: review.workouts === 1 ? 'treino' : 'treinos' },
    ...(duration ? [{ value: duration.value, label: duration.unit }] : []),
    {
      value: number(review.workingSets),
      label: review.workingSets === 1 ? 'série' : 'séries',
    },
  ];
  stats.forEach(({ value, label }, index) => {
    const x = MARGIN + (INNER / 3) * index;
    write(c, value, x, 990, { size: 136, maxWidth: INNER / 3 - 24 });
    write(c, label, x, 1036, { size: 32, weight: 500, font: SANS, color: MUTED });
  });

  const lifts = review.topLifts.slice(0, 3);
  const listTop = CARD_HEIGHT - 110 - (lifts.length ? 70 + lifts.length * 66 : 0);
  const panelTop = 1092;
  const panelBottom = lifts.length ? listTop - 30 : CARD_HEIGHT - 120;

  c.fillStyle = GREEN;
  c.fillRect(0, panelTop, CARD_WIDTH, panelBottom - panelTop);
  if (review.volumeKg > 0) {
    write(c, `${number(review.volumeKg)} kg`, MARGIN, panelTop + 146, { size: 160, color: INK });
    write(
      c,
      comparison ? `levantados: ${comparisonSentence(comparison)}` : 'levantados no ano',
      MARGIN,
      panelTop + 226,
      { size: 36, weight: 600, font: SANS, color: INK },
    );
    if (comparison) {
      const shape = WEIGHT_SHAPES[comparison.reference.id];
      const top = panelTop + 256;
      const room = panelBottom - 36 - top;
      const grid = iconGrid(comparison.count, shape.width / shape.height, INNER, room, 14);
      const used = grid.items.at(-1)!.y + grid.height;
      const offset = Math.min(24, (room - used) / 2);
      const path = new Path2D(shape.path);
      for (const item of grid.items) {
        c.save();
        c.translate(MARGIN + item.x, top + offset + item.y);
        c.scale(grid.width / shape.width, grid.height / shape.height);
        c.fillStyle = INK;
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
  } else {
    // Without loads there is nothing to compare, so the repetitions fill the panel.
    const middle = (panelTop + panelBottom) / 2;
    write(c, number(review.reps), MARGIN, middle + 110, { size: 400, color: INK });
    write(c, review.reps === 1 ? 'repetição' : 'repetições', MARGIN, middle + 190, {
      size: 52,
      weight: 600,
      font: SANS,
      color: INK,
    });
  }

  if (lifts.length) {
    write(
      c,
      plural(review.loadRecords, 'recorde de carga', 'recordes de carga'),
      MARGIN,
      listTop + 40,
      {
        size: 32,
        weight: 600,
        font: SANS,
        color: MUTED,
      },
    );
    lifts.forEach((lift, index) => {
      const y = listTop + 106 + index * 66;
      const result = `${number(lift.fromKg, 2)} → ${number(lift.toKg, 2)} kg`;
      const used = write(c, result, CARD_WIDTH - MARGIN, y, {
        size: 54,
        weight: 700,
        color: GREEN,
        align: 'right',
      });
      write(c, builtinExerciseName(lift.exerciseId, lift.exerciseName), MARGIN, y, {
        size: 54,
        weight: 700,
        maxWidth: INNER - used - 32,
      });
    });
  }
  write(c, 'tita.jorgetavares.dev', MARGIN, CARD_HEIGHT - 46, {
    size: 28,
    weight: 500,
    font: SANS,
    color: MUTED,
  });
}

/** Same drawing for the preview and for the file: what you see is what is saved. */
export async function renderYearCard(
  review: YearReview,
  comparison: WeightComparison | null,
): Promise<Blob> {
  await Promise.all([
    ...[700, 800].map((weight) => document.fonts.load(`${weight} 80px ${DISPLAY}`, 'Ã→')),
    ...[500, 600].map((weight) => document.fonts.load(`${weight} 32px ${SANS}`, 'ã')),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas indisponível');
  drawYearCard(context, review, comparison);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Imagem não gerada'))),
      'image/png',
    ),
  );
}
