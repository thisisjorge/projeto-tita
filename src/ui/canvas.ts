/** Peças comuns das imagens que o app gera: o cartaz do ano e os cartões de treino. */
export const DISPLAY = '"Barlow Condensed"';
export const SANS = 'Barlow';

export const MONOGRAM =
  'M1.4 6.1H22.6V9.5H1.4zM3 2.6H7.2V13H3zM16.8 2.6H21V13H16.8zM9.3 6.1H14.7V21.7H9.3z';

export interface TextStyle {
  size: number;
  weight?: number;
  font?: string;
  color?: string;
  align?: CanvasTextAlign;
  maxWidth?: number;
}

/** Writes one line, shrinking it when it does not fit. Returns the width used. */
export function write(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  {
    size,
    weight = 800,
    font = DISPLAY,
    color = '#f3f6f8',
    align = 'left',
    maxWidth = Infinity,
  }: TextStyle,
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

export function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Imagem não gerada'))),
      'image/png',
    ),
  );
}
