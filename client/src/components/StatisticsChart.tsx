import React from "react";
import { Activity, BarChart3 } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import type { DailyHistoryPoint } from "../types";

type RangeDays = 7 | 14 | 30;
type MetricKey = "sent" | "replies" | "failed" | "bounces";

const SERIES_CONFIG: Array<{
  key: MetricKey;
  label: string;
  color: string;
  gradientId: string;
}> = [
  { key: "sent", label: "Sent", color: "var(--chart-sent)", gradientId: "ofGradSent" },
  { key: "replies", label: "Replies", color: "var(--chart-replied)", gradientId: "ofGradReplies" },
  { key: "failed", label: "Failed", color: "var(--chart-failed)", gradientId: "ofGradFailed" },
  { key: "bounces", label: "Bounces", color: "var(--chart-bounces)", gradientId: "ofGradBounces" }
];

function formatShortDate(isoDate: string) {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

function CustomActivityTooltip({
  active,
  payload,
  label
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: string; name?: string; value?: number; color?: string }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-label">{label}</div>
      {payload.map((entry) => (
        <div key={entry.dataKey ?? entry.name} className="chart-tooltip-row">
          <span className="chart-tooltip-name">
            <span className="chart-metric-dot" style={{ backgroundColor: entry.color }} />
            {entry.name}
          </span>
          <span className="chart-tooltip-val">{entry.value ?? 0}</span>
        </div>
      ))}
    </div>
  );
}

export function StatisticsChart({
  history = [],
  range,
  onRangeChange,
  loading = false
}: {
  history?: DailyHistoryPoint[];
  range: RangeDays;
  onRangeChange: (next: RangeDays) => void;
  loading?: boolean;
}) {
  const [activeMetrics, setActiveMetrics] = React.useState<Record<MetricKey, boolean>>({
    sent: true,
    replies: true,
    failed: true,
    bounces: false
  });

  const slicedData = React.useMemo(() => {
    const windowRows = history.slice(-range);
    return windowRows.map((point) => ({
      ...point,
      label: formatShortDate(point.date)
    }));
  }, [history, range]);

  const hasAnyActivity = React.useMemo(
    () => slicedData.some((d) => d.sent > 0 || d.failed > 0 || d.replies > 0 || d.bounces > 0),
    [slicedData]
  );

  const rangeTotals = React.useMemo(
    () =>
      slicedData.reduce(
        (acc, d) => ({
          sent: acc.sent + d.sent,
          replies: acc.replies + d.replies,
          failed: acc.failed + d.failed,
          bounces: acc.bounces + d.bounces
        }),
        { sent: 0, replies: 0, failed: 0, bounces: 0 }
      ),
    [slicedData]
  );

  const toggleMetric = (key: MetricKey) => {
    setActiveMetrics((current) => {
      const enabledCount = Object.values(current).filter(Boolean).length;
      if (current[key] && enabledCount === 1) return current;
      return { ...current, [key]: !current[key] };
    });
  };

  return (
    <section className="chart-panel">
      <div className="chart-panel-header">
        <div>
          <h2>
            <Activity size={18} style={{ color: "var(--primary-dark)" }} />
            Outreach Activity
          </h2>
          <p className="chart-panel-subtitle">
            {rangeTotals.sent} sent · {rangeTotals.replies} replies · {rangeTotals.failed} failed · {rangeTotals.bounces} bounces over the last {range} days
          </p>
        </div>

        <div className="stats-toolbar-actions">
          <div className="chart-metric-toggles" role="group" aria-label="Toggle chart series">
            {SERIES_CONFIG.map((series) => {
              const active = activeMetrics[series.key];
              return (
                <button
                  key={series.key}
                  type="button"
                  className={`chart-metric-chip ${active ? "active" : ""}`}
                  style={{ ["--chip-color" as string]: series.color }}
                  onClick={() => toggleMetric(series.key)}
                  aria-pressed={active}
                >
                  <span
                    className="chart-metric-dot"
                    style={{ backgroundColor: series.color, opacity: active ? 1 : 0.4 }}
                  />
                  {series.label}
                </button>
              );
            })}
          </div>

          <div className="chart-range-tabs" role="tablist" aria-label="Activity date range">
            {([7, 14, 30] as RangeDays[]).map((days) => (
              <button
                key={days}
                type="button"
                role="tab"
                aria-selected={range === days}
                className={range === days ? "active" : ""}
                onClick={() => onRangeChange(days)}
              >
                {days}D
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading && slicedData.length === 0 ? (
        <div className="stats-skeleton" style={{ height: 320, width: "100%" }} />
      ) : !hasAnyActivity ? (
        <div className="stats-empty-state" style={{ minHeight: 280 }}>
          <BarChart3 size={38} style={{ opacity: 0.45, color: "var(--primary)" }} />
          <strong>No outreach activity in the last {range} days</strong>
          <span>
            Once emails are sent, replies arrive, or bounces are detected, your daily trends will appear here automatically.
          </span>
        </div>
      ) : (
        <div className="chart-container">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={slicedData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <defs>
                {SERIES_CONFIG.map((series) => (
                  <linearGradient key={series.gradientId} id={series.gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={series.color} stopOpacity={0.32} />
                    <stop offset="95%" stopColor={series.color} stopOpacity={0.0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="var(--chart-grid)" />
              <XAxis
                dataKey="label"
                stroke="var(--text-muted)"
                tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                minTickGap={16}
              />
              <YAxis
                stroke="var(--text-muted)"
                tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                content={<CustomActivityTooltip />}
                cursor={{ stroke: "var(--border)", strokeDasharray: "4 4" }}
              />
              {SERIES_CONFIG.filter((s) => activeMetrics[s.key]).map((series) => (
                <Area
                  key={series.key}
                  type="monotone"
                  dataKey={series.key}
                  name={series.label}
                  stroke={series.color}
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill={`url(#${series.gradientId})`}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--bg-panel-solid)" }}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
