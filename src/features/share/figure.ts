import { motionDetails } from '../../exercise-3d/details.js';
import { MEDIA_BASE, thumbnailUrl, type Body } from '../../exercise-3d/media.js';
import { fetch3D } from '../../exercise-3d/store.js';

const SIZE = 1200;

export interface Figure {
  readonly image: HTMLCanvasElement;
  /** Onde o corpo está na imagem. O resto é sombra e sobra transparente. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Acha o corpo, para ele ocupar o cartão inteiro sem cortar a sombra no chão. */
function measure(source: CanvasImageSource, width: number, height: number): Figure {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(source, 0, 0, width, height);
  const { data } = c.getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      // A sombra no chão é quase transparente e não conta como corpo.
      if (data[(y * width + x) * 4 + 3]! < 150) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  if (right <= left || bottom <= top) return { image: canvas, x: 0, y: 0, width, height };
  return { image: canvas, x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image);
}

/** A miniatura, que já está no aparelho. Serve de base até o modelo grande ficar pronto. */
export async function figureThumb(motion: string, body: Body): Promise<Figure> {
  const image = await loadImage(thumbnailUrl(motion, body));
  return measure(image, image.naturalWidth, image.naturalHeight);
}

/** O mesmo boneco tirado do modelo 3D, sem perder nitidez. Falha sem rede ou sem WebGL. */
export async function figurePhoto(motion: string, body: Body): Promise<Figure> {
  const { ExercisePlayer, Library } = await import('../../exercise-3d/player/index.js');
  const player = new ExercisePlayer(document.createElement('canvas'), {
    library: new Library(MEDIA_BASE, fetch3D),
  });
  try {
    const shares = motionDetails(motion).muscles.map((item) => item.share / 100);
    if (!(await player.load(motion, body, shares))) throw new Error('Modelo não carregado');
    return measure(player.photo(SIZE, SIZE), SIZE, SIZE);
  } finally {
    player.dispose();
  }
}
