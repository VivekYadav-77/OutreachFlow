import React from "react";

export type StatVariant = "primary" | "success" | "warning" | "error" | "info" | "accent";

export type StatTrend = {
  value: string;
  direction?: "up" | "down" | "flat";
  tone?: "positive" | "negative" | "neutral";
  /** Backwards-compatible shorthand used by older call sites */
  isPositive?: boolean;
};

export function StatCard({
  label,
  value,
  icon,
  variant = "primary",
  subtitle,
  trend
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  variant?: StatVariant;
  subtitle?: React.ReactNode;
  trend?: StatTrend;
}) {
  const trendTone = trend
    ? trend.tone ?? (trend.isPositive === true ? "positive" : trend.isPositive === false ? "negative" : "neutral")
    : "neutral";

  const arrow = trend
    ? trend.direction === "up"
      ? "↑"
      : trend.direction === "down"
        ? "↓"
        : trend.direction === "flat"
          ? "→"
          : trend.isPositive === true
            ? "↑"
            : trend.isPositive === false
              ? "↓"
              : ""
    : "";

  return (
    <section className="stat">
      <div className="stat-header">
        <div className="stat-label-container">
          {icon && <div className={`stat-icon stat-icon--${variant}`}>{icon}</div>}
          <span>{label}</span>
        </div>
        {trend && (
          <div className={`stat-trend ${trendTone}`}>
            {arrow && <span>{arrow}</span>}
            <span>{trend.value}</span>
          </div>
        )}
      </div>
      <div className="stat-value-row">
        <strong>{value}</strong>
        {subtitle && <span className="stat-subtitle">{subtitle}</span>}
      </div>
    </section>
  );
}
