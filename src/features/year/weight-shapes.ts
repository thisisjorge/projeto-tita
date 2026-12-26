import type { WeightReferenceId } from '../../domain/year/index.js';

export interface WeightShape {
  readonly width: number;
  readonly height: number;
  /** One path with even-odd holes, shared by the SVG on screen and by the saved image. */
  readonly path: string;
}

const wheel = (x: number, y: number) =>
  `M${x - 12} ${y}a12 12 0 1 0 24 0a12 12 0 1 0 -24 0Z` +
  `M${x - 5} ${y}a5 5 0 1 0 10 0a5 5 0 1 0 -10 0Z`;

const planeWindows = Array.from({ length: 17 }, (_, i) => `M${52 + i * 7} 30h3v4h-3Z`).join('');

export const WEIGHT_SHAPES: Record<WeightReferenceId, WeightShape> = {
  gas: {
    width: 60,
    height: 84,
    path:
      'M6 31C6 21 14 17 17 17V4Q17 1 20 1H40Q43 1 43 4V17C46 17 54 21 54 31V66' +
      'C54 73 50 76 46 77V83H14V77C10 76 6 73 6 66ZM23 6V14H37V6ZM6 46H54V49H6Z',
  },
  fusca: {
    width: 164,
    height: 66,
    path:
      'M4 50C2 40 8 32 20 29C30 14 48 3 76 3C94 3 106 11 114 26C134 25 150 32 157 44' +
      'Q161 45 160 52H143A17 17 0 0 0 109 52H55A17 17 0 0 0 21 52H6Q4 52 4 50Z' +
      'M41 26H72V10C58 10 47 16 41 26ZM78 10V26H105C100 15 92 10 78 10Z' +
      wheel(38, 53) +
      wheel(126, 53),
  },
  elephant: {
    width: 128,
    height: 92,
    path:
      'M10 40C12 20 30 10 52 11C62 11 68 14 74 13C80 5 94 3 103 9C112 14 114 24 115 34' +
      'C116 46 116 58 119 66C120 70 124 70 124 66H128C129 76 118 80 113 72C108 63 108 54 105 48' +
      'C102 52 98 53 95 53C93 58 92 62 92 68V90H76V68C68 71 54 71 46 68V90H30V66' +
      'C24 62 18 56 16 48C14 54 14 60 14 66L9 68C7 58 8 48 10 40Z' +
      'M79 18C74 26 74 38 80 45C88 46 93 38 93 28C92 21 86 17 79 18ZM82 21C87 21 90 24 90 29' +
      'C90 36 87 41 82 42C77 36 77 27 82 21ZM101 25a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0Z',
  },
  plane: {
    width: 200,
    height: 64,
    path:
      'M4 3H19L43 24H168C182 24 192 30 196 36C194 41 184 44 172 44H128L82 60H70L98 44H60' +
      'C40 43 24 36 14 27ZM176 28L172 33H186C184 30 181 28 176 28Z' +
      planeWindows +
      'M118 44H130L128 47H134Q139 47 139 51.5T134 56H113Q109 51 113 47H118Z',
  },
  whale: {
    width: 200,
    height: 66,
    path:
      'M2 6C10 4 18 8 22 15C27 9 35 8 42 11C40 19 34 24 27 26C36 32 46 32 58 26' +
      'C82 13 118 8 150 12C178 15 196 26 198 38C198 50 176 57 148 57C140 57 132 57 124 56' +
      'C121 62 112 66 102 66C104 61 105 57 106 53C78 49 46 43 26 34C16 29 10 18 2 6Z' +
      'M198 39C186 45 168 47 150 45C168 44 184 41 198 36Z' +
      'M160 32a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0Z',
  },
};
