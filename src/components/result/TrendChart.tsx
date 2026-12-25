"use client";

import { useId } from "react";

import type { ProjectionPoint } from "@/domain/types";

type TrendChartProps = {
  points: ProjectionPoint[];
};

const WIDTH = 760;
const HEIGHT = 300;
const MARGIN = { top: 28, right: 34, bottom: 42, left: 48 };

function roundTick(value: number): number {
  return Math.round(value * 10) / 10;
}

export function TrendChart({ points }: TrendChartProps) {
  const gradientId = `trend-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  if (points.length === 0) {
    return (
      <div className="chart-empty">
        目前没有可以展示的趋势数据。
      </div>
    );
  }

  const weights = points.map((point) => point.weightKg);
  const firstWeight = weights[0] ?? 0;
  const lastWeight = weights[weights.length - 1] ?? firstWeight;
  const minWeight = Math.min(...weights);
  const maxWeight = Math.max(...weights);
  const rawRange = maxWeight - minWeight;
  const padding = Math.max(0.8, rawRange * 0.28);
  const yMin = Math.floor((minWeight - padding) * 2) / 2;
  const yMax = Math.ceil((maxWeight + padding) * 2) / 2;
  const lastWeek = points[points.length - 1]?.week ?? 0;
  const maxWeek = Math.max(1, lastWeek);

  const plotWidth = WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const xFor = (week: number) =>
    MARGIN.left + (week / maxWeek) * plotWidth;
  const yFor = (weight: number) =>
    MARGIN.top + ((yMax - weight) / (yMax - yMin)) * plotHeight;

  const coords = points.map((point) => ({
    ...point,
    x: xFor(point.week),
    y: yFor(point.weightKg),
  }));
  const linePath = coords
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1]?.x.toFixed(2)} ${MARGIN.top + plotHeight} L ${coords[0]?.x.toFixed(2)} ${MARGIN.top + plotHeight} Z`;

  const yTickCount = 3;
  const yTicks = Array.from({ length: yTickCount }, (_, index) => {
    const weight = yMin + ((yMax - yMin) * index) / (yTickCount - 1);
    return { weight, y: yFor(weight) };
  });

  const wantedWeeks = [0, Math.round(maxWeek / 2), maxWeek];
  const xTicks = Array.from(new Set(wantedWeeks)).filter(
    (week) => week >= 0 && week <= lastWeek,
  );
  const lastPoint = coords[coords.length - 1];
  const trendFlat = Math.abs(lastWeight - firstWeight) < 0.05;
  const trendLabel = trendFlat
    ? "保持当前体重"
    : lastWeight > firstWeight
      ? `累计 +${(lastWeight - firstWeight).toFixed(1)} kg`
      : `累计 ${(lastWeight - firstWeight).toFixed(1)} kg`;

  return (
    <div className="trend-chart" data-testid="trend-chart">
      <div className="trend-chart-meta">
        <span>{trendFlat ? "维持在" : "从"} {firstWeight.toFixed(1)} kg</span>
        <span>{trendLabel}</span>
      </div>
      <span className="mobile-chart-hint">左右滑动查看完整曲线</span>
      <div
        className="trend-chart-scroll"
        role="group"
        aria-label="体重趋势图，可横向滚动查看"
        tabIndex={0}
      >
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`体重趋势图，从 ${firstWeight.toFixed(1)} 公斤到 ${lastWeight.toFixed(1)} 公斤，共 ${lastWeek} 周`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#173F35" stopOpacity="0.30" />
            <stop offset="85%" stopColor="#173F35" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#173F35" stopOpacity="0" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => (
          <g key={`y-${tick.weight}`}>
            <line
              x1={MARGIN.left}
              x2={WIDTH - MARGIN.right}
              y1={tick.y}
              y2={tick.y}
              className="chart-grid-line"
            />
            <text
              x={MARGIN.left - 14}
              y={tick.y + 4}
              textAnchor="end"
              className="chart-axis-text"
            >
              {roundTick(tick.weight)} kg
            </text>
          </g>
        ))}

        {xTicks.map((week) => (
          <g key={`x-${week}`}>
            <line
              x1={xFor(week)}
              x2={xFor(week)}
              y1={MARGIN.top + plotHeight}
              y2={MARGIN.top + plotHeight + 6}
              className="chart-axis-line"
            />
            <text
              x={xFor(week)}
              y={HEIGHT - 14}
              textAnchor={
                week === 0 ? "start" : week === lastWeek ? "end" : "middle"
              }
              className="chart-axis-text"
            >
              {week === 0 ? "现在" : `第 ${week} 周`}
            </text>
          </g>
        ))}

        <path d={areaPath} fill={`url(#${gradientId})`} stroke="none" />
        <path d={linePath} className="chart-line" />

        {coords.map((point) => (
          <circle
            key={point.week}
            cx={point.x}
            cy={point.y}
            r="3.2"
            className="chart-point"
          />
        ))}

        {lastPoint ? (
          <g className="chart-callout">
            <circle
              cx={lastPoint.x}
              cy={lastPoint.y}
              r="7"
              className="chart-point-halo"
            />
            <circle
              cx={lastPoint.x}
              cy={lastPoint.y}
              r="4.2"
              className="chart-point chart-point-last"
            />
            <rect
              x={Math.min(lastPoint.x - 54, WIDTH - MARGIN.right - 110)}
              y={Math.max(MARGIN.top - 2, lastPoint.y - 42)}
              width="108"
              height="28"
              rx="14"
              className="chart-callout-bg"
            />
            <text
              x={Math.min(lastPoint.x - 54, WIDTH - MARGIN.right - 110) + 54}
              y={Math.max(MARGIN.top - 2, lastPoint.y - 42) + 19}
              textAnchor="middle"
              className="chart-callout-text"
            >
              {lastPoint.weightKg.toFixed(1)} kg
            </text>
          </g>
        ) : null}
      </svg>
      </div>
    </div>
  );
}
