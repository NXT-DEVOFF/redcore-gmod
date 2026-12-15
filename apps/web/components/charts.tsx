'use client';

import * as React from 'react';
import { formatHour } from '@/lib/format';
import { cn } from './ui';

const PALETTE = ['var(--color-accent)', '#4d9fff', '#2ecc71', '#f5a524'] as const;

export interface ChartSeries<T> {
  key: keyof T & string;
  label: string;
  color?: string;
  suffix?: string;
}

function buildPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(' ');
}

/**
 * Graphique en aires multi-series. Alimente uniquement par des metriques
 * reelles ; si la serie est vide, l'appelant affiche un etat vide explicite.
 */
export function AreaChart<T extends Record<string, unknown>>({
  points,
  series,
  height = 220,
  yMax,
  showLegend = true,
  emptyLabel = 'Aucune donnee sur la periode',
}: {
  points: T[];
  series: ChartSeries<T>[];
  height?: number;
  yMax?: number;
  showLegend?: boolean;
  emptyLabel?: string;
}): React.ReactElement {
  const id = React.useId().replace(/[:]/g, '');
  const width = 800;
  const padding = { top: 14, right: 12, bottom: 22, left: 38 };

  const values = series.flatMap((entry) =>
    points
      .map((point) => Number(point[entry.key]))
      .filter((value) => Number.isFinite(value)),
  );

  const computedMax = values.length > 0 ? Math.max(...values) : 0;
  const max = Math.max(yMax ?? 0, computedMax, 1) * 1.12;
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  const xFor = (index: number): number =>
    points.length <= 1 ? padding.left + innerWidth / 2 : padding.left + (index / (points.length - 1)) * innerWidth;
  const yFor = (value: number): number =>
    padding.top + innerHeight - (Math.max(0, value) / max) * innerHeight;

  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  if (points.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line text-center"
        style={{ height }}
      >
        <p className="text-[12.5px] text-faint">{emptyLabel}</p>
      </div>
    );
  }

  const labelIndexes = [0, Math.floor((points.length - 1) / 2), points.length - 1].filter(
    (value, index, array) => array.indexOf(value) === index,
  );

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Graphique : ${series.map((entry) => entry.label).join(', ')}`}
      >
        <title>{`Graphique : ${series.map((entry) => entry.label).join(', ')}`}</title>
        <defs>
          {series.map((entry, index) => {
            const color = entry.color ?? PALETTE[index % PALETTE.length];
            return (
              <linearGradient key={entry.key} id={`${id}-grad-${index}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity="0.28" />
                <stop offset="100%" stopColor={color} stopOpacity="0.01" />
              </linearGradient>
            );
          })}
        </defs>

        {gridLines.map((ratio) => {
          const y = padding.top + innerHeight * ratio;
          const value = max * (1 - ratio);
          return (
            <g key={ratio}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                stroke="#232936"
                strokeWidth="1"
                strokeDasharray={ratio === 1 ? undefined : '3 5'}
              />
              <text x={padding.left - 8} y={y + 3} textAnchor="end" fontSize="9" fill="#6d7789">
                {value >= 1000 ? `${Math.round(value / 100) / 10}k` : Math.round(value)}
              </text>
            </g>
          );
        })}

        {series.map((entry, index) => {
          const color = entry.color ?? PALETTE[index % PALETTE.length];
          const coords = points
            .map((point, pointIndex) => {
              const value = Number(point[entry.key]);
              if (!Number.isFinite(value)) return null;
              return { x: xFor(pointIndex), y: yFor(value) };
            })
            .filter((point): point is { x: number; y: number } => point !== null);

          if (coords.length === 0) return null;

          const areaPath = `${buildPath(coords)} L ${coords[coords.length - 1]?.x ?? padding.left} ${
            padding.top + innerHeight
          } L ${coords[0]?.x ?? padding.left} ${padding.top + innerHeight} Z`;

          return (
            <g key={entry.key}>
              <path d={areaPath} fill={`url(#${id}-grad-${index})`} />
              <path
                d={buildPath(coords)}
                fill="none"
                stroke={color}
                strokeWidth="1.8"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {coords.length <= 40
                ? coords.map((point, pointIndex) => (
                    <circle key={pointIndex} cx={point.x} cy={point.y} r="2" fill={color} />
                  ))
                : null}
            </g>
          );
        })}

        {labelIndexes.map((index) => {
          const point = points[index];
          if (!point) return null;
          const at = String(point['at'] ?? '');
          return (
            <text
              key={index}
              x={xFor(index)}
              y={height - 6}
              textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
              fontSize="9"
              fill="#6d7789"
            >
              {at ? formatHour(at) : ''}
            </text>
          );
        })}
      </svg>

      {showLegend ? (
        <div className="mt-1 flex flex-wrap items-center gap-4 px-1">
          {series.map((entry, index) => (
            <span key={entry.key} className="flex items-center gap-1.5 text-[11px] text-muted">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color ?? PALETTE[index % PALETTE.length] }}
              />
              {entry.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Sparkline({
  values,
  color = 'var(--color-accent)',
  height = 34,
  className,
}: {
  values: number[];
  color?: string;
  height?: number;
  className?: string;
}): React.ReactElement {
  const width = 120;
  if (values.length < 2) {
    return <div className={cn('h-8 w-full rounded bg-line/30', className)} />;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const coords = values.map((value, index) => ({
    x: (index / (values.length - 1)) * width,
    y: height - 2 - ((value - min) / range) * (height - 4),
  }));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cn('h-8 w-full', className)}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d={buildPath(coords)} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function Donut({
  value,
  total,
  label,
  size = 96,
}: {
  value: number;
  total: number;
  label: string;
  size?: number;
}): React.ReactElement {
  const ratio = total > 0 ? Math.min(1, Math.max(0, value / total)) : 0;
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * ratio;

  return (
    <div className="flex items-center gap-4">
      <svg width={size} height={size} viewBox="0 0 96 96" role="img" aria-label={`${label} : ${value}/${total}`}>
        <circle cx="48" cy="48" r={radius} fill="none" stroke="#232936" strokeWidth="8" />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
          transform="rotate(-90 48 48)"
        />
        <text x="48" y="52" textAnchor="middle" fontSize="17" fontWeight="600" fill="#f3f5f9">
          {Math.round(ratio * 100)}%
        </text>
      </svg>
      <div>
        <p className="text-[13px] font-medium text-ink">{label}</p>
        <p className="text-[11.5px] text-faint">
          {value} / {total}
        </p>
      </div>
    </div>
  );
}
