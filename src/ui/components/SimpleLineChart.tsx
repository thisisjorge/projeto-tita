import React, { useEffect, useRef, useState } from 'react';

export interface ChartDataPoint {
  readonly label: string;
  readonly value: number;
  readonly date?: string;
  readonly isPR?: boolean;
}

export interface SimpleLineChartProps {
  readonly data: readonly ChartDataPoint[];
  readonly unit?: string;
  readonly height?: number;
  readonly ariaLabel?: string;
}

const LEFT = 44;
const RIGHT = 14;
const TOP = 14;
const BOTTOM = 28;

/** Passos redondos, para a escala mostrar números que existem na academia. */
function ticks(min: number, max: number): number[] {
  const rough = (max - min) / 3 || Math.max(1, max / 4);
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * base).find((n) => n >= rough) ?? rough;
  const start = Math.max(0, Math.floor(min / step - 0.2) * step);
  const values: number[] = [];
  for (let value = start; value < max + step; value += step)
    values.push(Math.round(value * 100) / 100);
  return values;
}

const kg = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

export const SimpleLineChart: React.FC<SimpleLineChartProps> = ({
  data,
  unit = 'kg',
  height = 220,
  ariaLabel = 'Gráfico de evolução',
}) => {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  if (data.length === 0) return <p>Sem registros para mostrar.</p>;

  const values = data.map(({ value }) => value);
  const scale = ticks(Math.min(...values), Math.max(...values));
  const low = scale[0]!;
  const high = scale.at(-1)!;
  const x = (index: number) =>
    data.length === 1
      ? (LEFT + width - RIGHT) / 2
      : LEFT + (index / (data.length - 1)) * (width - LEFT - RIGHT);
  const y = (value: number) =>
    TOP + (1 - (value - low) / (high - low || 1)) * (height - TOP - BOTTOM);
  const shown = Math.min(active ?? data.length - 1, data.length - 1);
  const point = data[shown]!;
  const follow = (event: React.PointerEvent<SVGSVGElement>) => {
    const { left } = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - left - LEFT) / (width - LEFT - RIGHT);
    setActive(Math.min(data.length - 1, Math.max(0, Math.round(ratio * (data.length - 1)))));
  };

  return (
    <div ref={box} className="tita-chart">
      <p>
        <strong>
          {kg(point.value)} {unit}
        </strong>{' '}
        em {point.label}
        {point.isPR && ', sua melhor marca'}
      </p>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`${ariaLabel}. De ${kg(values[0]!)} a ${kg(values.at(-1)!)} ${unit}.`}
        onPointerDown={follow}
        onPointerMove={follow}
      >
        {scale.map((value) => (
          <g key={value}>
            <line x1={LEFT} x2={width - RIGHT} y1={y(value)} y2={y(value)} />
            <text x={LEFT - 10} y={y(value) + 4} textAnchor="end">
              {kg(value)}
            </text>
          </g>
        ))}
        {data.length > 1 && (
          <path d={data.map((item, i) => `${i ? 'L' : 'M'}${x(i)},${y(item.value)}`).join('')} />
        )}
        {(data.length <= 24 ? data : []).map((item, i) => (
          <circle key={i} cx={x(i)} cy={y(item.value)} r={3} />
        ))}
        <circle className="tita-chart__active" cx={x(shown)} cy={y(point.value)} r={6} />
        <text x={x(0)} y={height - 6} textAnchor={data.length === 1 ? 'middle' : 'start'}>
          {data[0]!.label}
        </text>
        {data.length > 1 && (
          <text x={width - RIGHT} y={height - 6} textAnchor="end">
            {data.at(-1)!.label}
          </text>
        )}
      </svg>
    </div>
  );
};
