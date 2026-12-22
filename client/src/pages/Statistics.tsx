import React from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  Gauge,
  Mail,
  MailWarning,
  MessageSquareReply,
  PieChart as PieChartIcon,
  RefreshCw,
  ShieldCheck,
  XCircle
} from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { useApi } from "../api/client";
import { Page } from "../components/Page";
import { StatCard, type StatTrend } from "../components/StatCard";
import { StatisticsChart } from "../components/StatisticsChart";
import type { Stats, StatusBreakdownItem } from "../types";

type RangeDays = 7 | 14 | 30;

const STATUS_COLORS: Record<string, string> = {
  sent: "#10b981",
  replied: "#6366f1",
  pending: "#f59e0b",
  queued: "#0ea5e9",
  failed: "#ef4444",
  invalid: "#f43f5e",
  skipped: "#94a3b8"
};

function formatAvgSendTime(ms: number) {
  if (!ms || ms <= 0) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function formatCompletionDate(isoDate: string | null | undefined, pending: number, daysRemaining?: number) {
  if (pending <= 0 || !isoDate) return { value: "Done", subtitle: "Queue clear" };
  const today = new Date().toISOString().slice(0, 10);
  if (isoDate === today || daysRemaining === 0) return { value: "Today", subtitle: `${pending} remaining` };
  const parts = isoDate.split("-");
  const date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  const formatted = date.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  const days = daysRemaining ?? 1;
  return {
    value: formatted,
    subtitle: `${days} day${days === 1 ? "" : "s"} left`
  };
}

function computeDailyDeltaTrend(today: number, yesterday: number): StatTrend {
  if (today === 0 && yesterday === 0) {
    return { value: "0 today", direction: "flat", tone: "neutral" };
  }
  if (yesterday === 0) {
    return { value: `${today} today`, direction: "up", tone: "positive" };
  }
  const diffPct = Math.round(((today - yesterday) / yesterday) * 100);
  if (diffPct === 0) {
    return { value: "Same as yesterday", direction: "flat", tone: "neutral" };
  }
  return {
    value: `${Math.abs(diffPct)}% vs yday`,
    direction: diffPct > 0 ? "up" : "down",
    tone: diffPct > 0 ? "positive" : "negative"
  };
}

function DonutTooltip({
  active,
  payload
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; payload?: StatusBreakdownItem & { color: string; pct: number } }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-row">
        <span className="chart-tooltip-name">
          <span className="chart-metric-dot" style={{ backgroundColor: item.payload?.color }} />
          {item.name}
        </span>
        <span className="chart-tooltip-val">
          {item.value ?? 0} ({item.payload?.pct ?? 0}%)
        </span>
      </div>
    </div>
  );
}

export function Statistics() {
  const [range, setRange] = React.useState<RangeDays>(7);
  const { data, error, loading, mutate } = useApi<Stats>("/api/statistics?days=30");
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [lastUpdated, setLastUpdated] = React.useState<Date | null>(null);

  React.useEffect(() => {
    if (data) setLastUpdated(new Date());
  }, [data]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await mutate();
    } catch {
      // Error state is handled by useApi
    } finally {
      setTimeout(() => setIsRefreshing(false), 350);
    }
  };

  const totalSent = data?.totalSent ?? 0;
  const pending = data?.pending ?? 0;
  const failed = data?.failed ?? 0;
  const retries = data?.retries ?? 0;
  const replies = data?.replies ?? 0;
  const bounces = data?.bounces ?? 0;
  const todaySent = data?.todaySent ?? 0;
  const yesterdaySent = data?.yesterdaySent ?? 0;
  const dailyLimit = Math.max(1, data?.dailyLimit ?? 50);
  const quotaPct = Math.min(100, Math.round((todaySent / dailyLimit) * 100));
  const quotaTone = quotaPct >= 100 ? "danger" : quotaPct >= 80 ? "warning" : "";
  const remainingQuota = Math.max(0, dailyLimit - todaySent);

  const successRate = data?.successRate ?? 0;
  const replyRate = data?.replyRate ?? 0;
  const bounceRate = data?.bounceRate ?? 0;
  const failureRate = data?.failureRate ?? 0;
  const completion = formatCompletionDate(data?.estimatedCompletionDate, pending, data?.daysRemaining);

  const breakdown = React.useMemo(() => {
    const items = data?.statusBreakdown ?? [];
    const total = items.reduce((sum, item) => sum + item.count, 0);
    return {
      total,
      items: items.map((item) => ({
        ...item,
        color: STATUS_COLORS[item.key] ?? "#94a3b8",
        pct: total > 0 ? Math.round((item.count / total) * 100) : 0
      }))
    };
  }, [data?.statusBreakdown]);

  const nonZeroBreakdown = React.useMemo(() => breakdown.items.filter((item) => item.count > 0), [breakdown.items]);

  return (
    <Page
      title="Statistics"
      actions={
        <div className="stats-toolbar-actions">
          {lastUpdated && (
            <span className="dashboard-refresh-status">
              Updated {lastUpdated.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </span>
          )}
          <button type="button" className="button secondary" onClick={handleRefresh} disabled={isRefreshing || loading}>
            <RefreshCw size={15} className={isRefreshing || loading ? "refresh-spin" : ""} />
            Refresh Data
          </button>
        </div>
      }
    >
      {error && (
        <div className="auth-required-banner" role="alert">
          <AlertTriangle size={20} />
          <div className="auth-required-content">
            <strong>Failed to load statistics</strong>
            <span>{error}</span>
          </div>
          <button type="button" className="button secondary" onClick={handleRefresh}>
            Try again
          </button>
        </div>
      )}

      {/* Primary KPI Row */}
      <div className="stats-grid">
        <StatCard
          label="Total Sent"
          value={loading && !data ? "—" : totalSent}
          icon={<Mail size={18} />}
          variant="primary"
          subtitle={`${data?.totalRecruiters ?? 0} total contacts`}
          trend={data ? computeDailyDeltaTrend(todaySent, yesterdaySent) : undefined}
        />
        <StatCard
          label="Success Rate"
          value={loading && !data ? "—" : `${successRate}%`}
          icon={<CheckCircle2 size={18} />}
          variant="success"
          subtitle={`${totalSent + failed} completed`}
          trend={
            data
              ? successRate >= 90
                ? { value: "Healthy", direction: "flat", tone: "positive" }
                : successRate >= 70
                  ? { value: "Moderate", direction: "flat", tone: "neutral" }
                  : totalSent + failed === 0
                    ? { value: "No sends yet", direction: "flat", tone: "neutral" }
                    : { value: "Needs review", direction: "down", tone: "negative" }
              : undefined
          }
        />
        <StatCard
          label="Reply Rate"
          value={loading && !data ? "—" : `${replyRate}%`}
          icon={<MessageSquareReply size={18} />}
          variant="accent"
          subtitle={`${replies} total replies`}
          trend={
            data
              ? replies > 0
                ? { value: `${data.repliedRecruiters ?? 0} contacts`, direction: "up", tone: "positive" }
                : { value: "Awaiting", direction: "flat", tone: "neutral" }
              : undefined
          }
        />
        <StatCard
          label="Est. Completion"
          value={loading && !data ? "—" : completion.value}
          icon={<CalendarClock size={18} />}
          variant="info"
          subtitle={completion.subtitle}
        />
      </div>

      {/* Secondary Operational KPI Row */}
      <div className="stats-grid">
        <StatCard
          label="Pending"
          value={loading && !data ? "—" : pending}
          icon={<Clock size={18} />}
          variant="warning"
          subtitle={`${data?.queuedRecruiters ?? 0} queued`}
        />
        <StatCard
          label="Failed"
          value={loading && !data ? "—" : failed}
          icon={<XCircle size={18} />}
          variant="error"
          subtitle={`${data?.temporaryFailures ?? 0} temporary`}
        />
        <StatCard
          label="Bounces"
          value={loading && !data ? "—" : bounces}
          icon={<MailWarning size={18} />}
          variant="error"
          subtitle={`${data?.invalidAddresses ?? 0} invalid addr`}
        />
        <StatCard
          label="Retries"
          value={loading && !data ? "—" : retries}
          icon={<ArrowRightLeft size={18} />}
          variant="info"
          subtitle={`Avg ${formatAvgSendTime(data?.averageSendTimeMs ?? 0)}`}
        />
      </div>

      {/* Interactive Activity Area Chart */}
      <StatisticsChart
        history={data?.dailyHistory ?? []}
        range={range}
        onRangeChange={setRange}
        loading={loading}
      />

      {/* Quota + Deliverability + Status Breakdown */}
      <div className="stats-layout-grid">
        <div className="stack">
          {/* Today's Quota Card */}
          <section className="panel quota-card" style={{ marginBottom: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <h2 style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
                <Gauge size={18} style={{ color: "var(--primary-dark)" }} />
                Today&apos;s Daily Quota
              </h2>
              <span className={`badge ${quotaPct >= 100 ? "error" : quotaPct >= 80 ? "warn" : "success"}`}>
                {quotaPct}% Used
              </span>
            </div>

            <div className="quota-top-row">
              <div className="quota-numbers">
                <strong>{todaySent}</strong>
                <span>/ {dailyLimit} emails sent</span>
              </div>
              <span className="stat-subtitle">
                {remainingQuota > 0 ? `${remainingQuota} remaining today` : "Daily cap reached"}
              </span>
            </div>

            <div className="quota-bar-track" aria-label={`Daily quota usage ${quotaPct}%`}>
              <div className={`quota-bar-fill ${quotaTone}`} style={{ width: `${quotaPct}%` }} />
            </div>

            <div className="quota-meta-grid">
              <div className="quota-meta-item">
                <span>Yesterday</span>
                <strong>{yesterdaySent} sent</strong>
              </div>
              <div className="quota-meta-item">
                <span>Avg Speed</span>
                <strong>{formatAvgSendTime(data?.averageSendTimeMs ?? 0)}</strong>
              </div>
              <div className="quota-meta-item">
                <span>On Limit Hit</span>
                <strong>{data?.autoResumeOnNewDay ? "Auto-Resume" : "Manual Stop"}</strong>
              </div>
            </div>
          </section>

          {/* Deliverability Health Card */}
          <section className="panel" style={{ marginBottom: 0 }}>
            <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldCheck size={18} style={{ color: "var(--success-text)" }} />
              Deliverability &amp; Engagement
            </h2>

            <div className="deliverability-list">
              <div className="deliverability-row">
                <div className="deliverability-row-head">
                  <span>Delivery Success Rate</span>
                  <strong className="success-text">{successRate}%</strong>
                </div>
                <div className="deliverability-bar-track">
                  <div
                    className="deliverability-bar-fill"
                    style={{ width: `${Math.min(100, successRate)}%`, background: "var(--progress-success)" }}
                  />
                </div>
              </div>

              <div className="deliverability-row">
                <div className="deliverability-row-head">
                  <span>Reply Rate ({data?.repliedRecruiters ?? 0} of {totalSent})</span>
                  <strong style={{ color: "var(--brand-indigo)" }}>{replyRate}%</strong>
                </div>
                <div className="deliverability-bar-track">
                  <div
                    className="deliverability-bar-fill"
                    style={{ width: `${Math.min(100, replyRate)}%`, background: "var(--chart-replied)" }}
                  />
                </div>
              </div>

              <div className="deliverability-row">
                <div className="deliverability-row-head">
                  <span>Bounce Rate ({bounces} recorded)</span>
                  <strong className="warning-text">{bounceRate}%</strong>
                </div>
                <div className="deliverability-bar-track">
                  <div
                    className="deliverability-bar-fill"
                    style={{ width: `${Math.min(100, bounceRate)}%`, background: "var(--progress-warning)" }}
                  />
                </div>
              </div>

              <div className="deliverability-row">
                <div className="deliverability-row-head">
                  <span>Failure Rate ({failed} failed)</span>
                  <strong className="error-text">{failureRate}%</strong>
                </div>
                <div className="deliverability-bar-track">
                  <div
                    className="deliverability-bar-fill"
                    style={{ width: `${Math.min(100, failureRate)}%`, background: "var(--progress-error)" }}
                  />
                </div>
              </div>
            </div>

            <div className="quota-meta-grid" style={{ marginTop: 16 }}>
              <div className="quota-meta-item">
                <span>Imported Sent</span>
                <strong>{data?.importedEmails ?? 0}</strong>
              </div>
              <div className="quota-meta-item">
                <span>Skipped</span>
                <strong>{data?.skipped ?? 0}</strong>
              </div>
              <div className="quota-meta-item">
                <span>Worker</span>
                <strong style={{ textTransform: "capitalize" }}>
                  {(data?.workerStatus ?? "stopped").replace(/_/g, " ")}
                </strong>
              </div>
            </div>
          </section>
        </div>

        {/* Recruiter Status Distribution Donut */}
        <section className="panel" style={{ marginBottom: 0, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <h2 style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
              <PieChartIcon size={18} style={{ color: "var(--brand-indigo)" }} />
              Pipeline Breakdown
            </h2>
            <span className="badge info">{breakdown.total} contacts</span>
          </div>

          {breakdown.total === 0 ? (
            <div className="stats-empty-state" style={{ flex: 1 }}>
              <PieChartIcon size={36} style={{ opacity: 0.45, color: "var(--brand-indigo)" }} />
              <strong>No recruiters yet</strong>
              <span>Add or import recruiters to visualize your outreach pipeline distribution.</span>
            </div>
          ) : (
            <div className="status-donut-layout" style={{ flex: 1 }}>
              <div style={{ width: 200, height: 220, position: "relative" }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={nonZeroBreakdown}
                      dataKey="count"
                      nameKey="label"
                      innerRadius={58}
                      outerRadius={88}
                      paddingAngle={3}
                      stroke="transparent"
                    >
                      {nonZeroBreakdown.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<DonutTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    pointerEvents: "none"
                  }}
                >
                  <strong style={{ fontSize: 24, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>
                    {breakdown.total}
                  </strong>
                  <span style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>
                    Total
                  </span>
                </div>
              </div>

              <div className="status-breakdown-list">
                {breakdown.items.map((item) => (
                  <div key={item.key} className="status-breakdown-row">
                    <span className="status-breakdown-label">
                      <span className="status-dot" style={{ backgroundColor: item.color }} />
                      {item.label}
                    </span>
                    <span className="status-breakdown-values">
                      <strong>{item.count}</strong>
                      <span>{item.pct}%</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </Page>
  );
}
