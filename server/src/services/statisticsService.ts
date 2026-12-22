import { count, eq, gte, sql, desc, inArray } from "drizzle-orm";
import { db } from "../database/db.js";
import { dailyStats, emailBounce, emailQueue, emailReply, gmailImportHistory, recruiters } from "../database/schema.js";
import { getQueueSummary } from "../queue/queueService.js";
import { getSettings } from "./settingsService.js";
import { getAuthStatus } from "../auth/googleAuth.js";

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function todayKey() {
  return dateKey(new Date());
}

function formatDayRange(days: number) {
  const keys: string[] = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(today.getUTCDate() - i);
    keys.push(dateKey(d));
  }
  return { keys, startDate: new Date(today.getTime() - (days - 1) * 86400000) };
}

export async function getStatistics(requestedDays = 30) {
  const days = Math.min(90, Math.max(7, Number.isFinite(requestedDays) ? Math.floor(requestedDays) : 30));
  const { keys: dayKeys, startDate } = formatDayRange(days);
  const todayStr = todayKey();
  const yesterdayDate = new Date();
  yesterdayDate.setUTCHours(0, 0, 0, 0);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterdayStr = dateKey(yesterdayDate);

  const settings = await getSettings();
  const [today] = await db.select().from(dailyStats).where(eq(dailyStats.date, todayStr)).limit(1);
  const [yesterday] = await db.select().from(dailyStats).where(eq(dailyStats.date, yesterdayStr)).limit(1);

  const [{ value: totalRecruiters }] = await db.select({ value: count() }).from(recruiters);
  const [{ value: totalSent }] = await db
    .select({ value: count() })
    .from(recruiters)
    .where(inArray(recruiters.status, ["Sent", "ACCEPTED_BY_GMAIL", "COMPLETED", "Replied", "REPLIED"]));
  const [{ value: repliedRecruiters }] = await db
    .select({ value: count() })
    .from(recruiters)
    .where(inArray(recruiters.status, ["Replied", "REPLIED"]));
  const [{ value: pending }] = await db
    .select({ value: count() })
    .from(recruiters)
    .where(inArray(recruiters.status, ["Pending", "NEW", "QUEUED", "SENDING"]));
  const [{ value: failed }] = await db
    .select({ value: count() })
    .from(recruiters)
    .where(inArray(recruiters.status, ["Failed", "TEMPORARY_FAILURE", "INVALID_ADDRESS"]));
  const [{ value: skipped }] = await db
    .select({ value: count() })
    .from(recruiters)
    .where(inArray(recruiters.status, ["Skipped", "SKIPPED"]));
  const [{ value: retries }] = await db.select({ value: count() }).from(emailQueue).where(eq(emailQueue.state, "Retrying"));
  const [{ value: replies }] = await db.select({ value: count() }).from(emailReply);
  const [{ value: bounces }] = await db.select({ value: count() }).from(emailBounce);
  const [{ value: importedEmails }] = await db.select({ value: count() }).from(gmailImportHistory);
  const [{ value: temporaryFailures }] = await db.select({ value: count() }).from(recruiters).where(eq(recruiters.status, "TEMPORARY_FAILURE"));
  const [{ value: invalidAddresses }] = await db.select({ value: count() }).from(recruiters).where(eq(recruiters.status, "INVALID_ADDRESS"));
  const [{ value: queuedRecruiters }] = await db.select({ value: count() }).from(recruiters).where(eq(recruiters.status, "QUEUED"));

  // Historical daily stats from daily_stats table
  const statsRows = await db
    .select()
    .from(dailyStats)
    .where(gte(dailyStats.date, dayKeys[0]))
    .orderBy(dailyStats.date);

  const statsMap = new Map<string, { sent: number; failed: number; totalSendTimeMs: number }>();
  for (const row of statsRows) {
    statsMap.set(row.date, {
      sent: Math.max(0, row.sentCount),
      failed: Math.max(0, row.failedCount),
      totalSendTimeMs: Math.max(0, row.totalSendTimeMs)
    });
  }

  // Group replies by UTC date
  const replyDailyRows = await db
    .select({
      date: sql<string>`to_char(${emailReply.repliedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
      count: count()
    })
    .from(emailReply)
    .where(gte(emailReply.repliedAt, startDate))
    .groupBy(sql`to_char(${emailReply.repliedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`);

  const replyMap = new Map<string, number>();
  for (const row of replyDailyRows) {
    replyMap.set(row.date, Number(row.count));
  }

  // Group bounces by UTC date
  const bounceDailyRows = await db
    .select({
      date: sql<string>`to_char(${emailBounce.bouncedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
      count: count()
    })
    .from(emailBounce)
    .where(gte(emailBounce.bouncedAt, startDate))
    .groupBy(sql`to_char(${emailBounce.bouncedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`);

  const bounceMap = new Map<string, number>();
  for (const row of bounceDailyRows) {
    bounceMap.set(row.date, Number(row.count));
  }

  const dailyHistory = dayKeys.map((date) => {
    const stat = statsMap.get(date);
    const sent = stat?.sent ?? 0;
    const failedCount = stat?.failed ?? 0;
    const processed = sent + failedCount;
    return {
      date,
      sent,
      failed: failedCount,
      replies: replyMap.get(date) ?? 0,
      bounces: bounceMap.get(date) ?? 0,
      avgSendTimeMs: processed > 0 ? Math.round((stat?.totalSendTimeMs ?? 0) / processed) : 0
    };
  });

  // Aggregate status breakdown from recruiters table
  const rawStatusCounts = await db
    .select({
      status: recruiters.status,
      count: count()
    })
    .from(recruiters)
    .groupBy(recruiters.status);

  const statusCounts = new Map<string, number>();
  for (const row of rawStatusCounts) {
    statusCounts.set(row.status, Number(row.count));
  }
  const getStatus = (...keys: string[]) => keys.reduce((sum, key) => sum + (statusCounts.get(key) ?? 0), 0);

  const statusBreakdown = [
    { key: "sent", label: "Sent", count: getStatus("Sent", "ACCEPTED_BY_GMAIL", "COMPLETED") },
    { key: "replied", label: "Replied", count: getStatus("Replied", "REPLIED") },
    { key: "pending", label: "Pending", count: getStatus("Pending", "NEW") },
    { key: "queued", label: "Queued / Sending", count: getStatus("QUEUED", "SENDING") },
    { key: "failed", label: "Failed", count: getStatus("Failed", "TEMPORARY_FAILURE") },
    { key: "invalid", label: "Invalid Address", count: getStatus("INVALID_ADDRESS") },
    { key: "skipped", label: "Skipped", count: getStatus("Skipped", "SKIPPED") }
  ];

  // Calculate all-time totals from daily_stats for accurate historical average send time
  const [lifetimeStats] = await db
    .select({
      totalSentLog: sql<number>`coalesce(sum(greatest(${dailyStats.sentCount}, 0)), 0)`,
      totalFailedLog: sql<number>`coalesce(sum(greatest(${dailyStats.failedCount}, 0)), 0)`,
      totalTimeMs: sql<number>`coalesce(sum(greatest(${dailyStats.totalSendTimeMs}, 0)), 0)`
    })
    .from(dailyStats);

  const totalCompleted = totalSent + failed;
  const successRate = totalCompleted > 0 ? Math.round((totalSent / totalCompleted) * 100) : 0;
  const replyRate = totalSent > 0 ? Math.round((repliedRecruiters / totalSent) * 1000) / 10 : 0;
  const bounceRate = totalSent > 0 ? Math.round((bounces / totalSent) * 1000) / 10 : 0;
  const failureRate = totalCompleted > 0 ? Math.round((failed / totalCompleted) * 1000) / 10 : 0;

  const todaySent = Math.max(0, today?.sentCount ?? 0);
  const todayFailed = Math.max(0, today?.failedCount ?? 0);
  const yesterdaySent = Math.max(0, yesterday?.sentCount ?? 0);
  const yesterdayFailed = Math.max(0, yesterday?.failedCount ?? 0);

  const todayProcessed = todaySent + todayFailed;
  const lifetimeProcessed = Number(lifetimeStats?.totalSentLog ?? 0) + Number(lifetimeStats?.totalFailedLog ?? 0);
  const averageSendTimeMs =
    todayProcessed > 0
      ? Math.round((today?.totalSendTimeMs ?? 0) / todayProcessed)
      : lifetimeProcessed > 0
        ? Math.round(Number(lifetimeStats?.totalTimeMs ?? 0) / lifetimeProcessed)
        : 0;

  const daysRemaining = settings.dailyLimit > 0 ? Math.ceil(pending / settings.dailyLimit) : 0;
  const completion = new Date();
  completion.setDate(completion.getDate() + Math.max(0, daysRemaining - (todaySent < settings.dailyLimit ? 1 : 0)));

  const queueItems = await db
    .select({
      id: emailQueue.id,
      state: emailQueue.state,
      attempts: emailQueue.attempts,
      maxAttempts: emailQueue.maxAttempts,
      lastError: emailQueue.lastError,
      nextAttemptAt: emailQueue.nextAttemptAt,
      sentAt: emailQueue.sentAt,
      updatedAt: emailQueue.updatedAt,
      recruiterName: recruiters.fullName,
      recruiterCompany: recruiters.company,
      recruiterEmail: recruiters.email
    })
    .from(emailQueue)
    .leftJoin(recruiters, eq(emailQueue.recruiterId, recruiters.id))
    .orderBy(desc(emailQueue.updatedAt))
    .limit(500);

  return {
    dailyLimit: settings.dailyLimit,
    todayLimitReached: todaySent >= settings.dailyLimit,
    autoResumeOnNewDay: settings.autoResumeOnNewDay,
    todaySent,
    todayFailed,
    yesterdaySent,
    yesterdayFailed,
    totalRecruiters,
    totalSent,
    repliedRecruiters,
    pending,
    failed,
    skipped,
    retries,
    replies,
    bounces,
    importedEmails,
    temporaryFailures,
    invalidAddresses,
    queuedRecruiters,
    successRate,
    replyRate,
    bounceRate,
    failureRate,
    averageSendTimeMs,
    remainingRecruiters: pending,
    daysRemaining,
    estimatedCompletionDate: pending > 0 ? dateKey(completion) : null,
    workerStatus: settings.workerStatus,
    authStatus: await getAuthStatus(),
    queue: await getQueueSummary(),
    queueItems,
    dailyHistory,
    statusBreakdown
  };
}
