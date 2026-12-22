import { and, count, desc, eq, gte, ilike, lte, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database/db.js";
import { sendLogs } from "../database/schema.js";
import { ValidationError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";

export type LogLevel = "info" | "warn" | "error";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^\d{2}:\d{2}$/;

function emptyToUndefined(value: unknown) {
  if (typeof value === "string" && value.trim() === "") return undefined;
  return value;
}

const optionalDateSchema = z.preprocess(emptyToUndefined, z.string().regex(DATE_REGEX, "Date must use YYYY-MM-DD format").optional());
const optionalTimeSchema = z.preprocess(emptyToUndefined, z.string().regex(TIME_REGEX, "Time must use HH:mm format").optional());
const optionalLevelSchema = z.preprocess(emptyToUndefined, z.enum(["info", "warn", "error"]).optional());
const optionalTextSchema = z.preprocess(emptyToUndefined, z.string().trim().max(200).optional());

function parseCalendarDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

function parseClockTime(value: string) {
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export function buildLogDateRange(input: {
  fromDate?: string;
  toDate?: string;
  fromTime?: string;
  toTime?: string;
}) {
  if (input.fromTime && !input.fromDate) {
    throw new ValidationError("From date is required when from time is provided");
  }
  if (input.toTime && !input.toDate) {
    throw new ValidationError("To date is required when to time is provided");
  }

  const range: { from?: Date; to?: Date } = {};

  if (input.fromDate) {
    const date = parseCalendarDate(input.fromDate);
    if (!date) throw new ValidationError("From date must be a valid calendar date");
    const time = input.fromTime ? parseClockTime(input.fromTime) : { hour: 0, minute: 0 };
    if (!time) throw new ValidationError("From time must use valid 24-hour HH:mm format");
    range.from = new Date(date.year, date.month, date.day, time.hour, time.minute, 0, 0);
  }

  if (input.toDate) {
    const date = parseCalendarDate(input.toDate);
    if (!date) throw new ValidationError("To date must be a valid calendar date");
    const time = input.toTime ? parseClockTime(input.toTime) : { hour: 23, minute: 59 };
    if (!time) throw new ValidationError("To time must use valid 24-hour HH:mm format");
    range.to = new Date(date.year, date.month, date.day, time.hour, time.minute, 59, 999);
  }

  if (range.from && range.to && range.from > range.to) {
    throw new ValidationError("From date/time cannot be after to date/time");
  }

  return range;
}

function refineDateTimeFields(
  value: {
    fromDate?: string;
    toDate?: string;
    fromTime?: string;
    toTime?: string;
  },
  ctx: z.RefinementCtx
) {
  if (value.fromTime && !value.fromDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["fromDate"],
      message: "From date is required when from time is provided"
    });
  }
  if (value.toTime && !value.toDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["toDate"],
      message: "To date is required when to time is provided"
    });
  }
  if (value.fromDate && !parseCalendarDate(value.fromDate)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["fromDate"],
      message: "Invalid calendar date"
    });
  }
  if (value.toDate && !parseCalendarDate(value.toDate)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["toDate"],
      message: "Invalid calendar date"
    });
  }
  if (value.fromTime && !parseClockTime(value.fromTime)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["fromTime"],
      message: "Invalid time (use 00:00–23:59)"
    });
  }
  if (value.toTime && !parseClockTime(value.toTime)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["toTime"],
      message: "Invalid time (use 00:00–23:59)"
    });
  }

  const fromValid = value.fromDate && parseCalendarDate(value.fromDate) && (!value.fromTime || parseClockTime(value.fromTime));
  const toValid = value.toDate && parseCalendarDate(value.toDate) && (!value.toTime || parseClockTime(value.toTime));
  if (fromValid && toValid) {
    try {
      buildLogDateRange(value);
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["toDate"],
        message: error instanceof Error ? error.message : "Invalid date/time range"
      });
    }
  }
}

export const logQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(500).default(25),
    level: optionalLevelSchema,
    event: optionalTextSchema,
    search: optionalTextSchema,
    fromDate: optionalDateSchema,
    toDate: optionalDateSchema,
    fromTime: optionalTimeSchema,
    toTime: optionalTimeSchema
  })
  .superRefine(refineDateTimeFields);

export const deleteLogsSchema = z
  .object({
    mode: z.enum(["all", "range"]),
    level: optionalLevelSchema,
    event: optionalTextSchema,
    search: optionalTextSchema,
    fromDate: optionalDateSchema,
    toDate: optionalDateSchema,
    fromTime: optionalTimeSchema,
    toTime: optionalTimeSchema
  })
  .superRefine((value, ctx) => {
    if (value.mode === "range") {
      if (!value.fromDate && !value.toDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fromDate"],
          message: "Select at least a From date or a To date for range deletion"
        });
      }
      refineDateTimeFields(value, ctx);
    }
  });

export type LogFilterOptions = {
  level?: LogLevel;
  event?: string;
  search?: string;
  fromDate?: string;
  toDate?: string;
  fromTime?: string;
  toTime?: string;
};

export type DeleteLogsInput = z.infer<typeof deleteLogsSchema>;

function buildLogFilters(options: LogFilterOptions) {
  const filters = [];
  if (options.level) {
    filters.push(eq(sendLogs.level, options.level));
  }
  if (options.event) {
    filters.push(eq(sendLogs.event, options.event));
  }
  if (options.search) {
    const term = `%${options.search}%`;
    filters.push(
      or(
        ilike(sendLogs.event, term),
        ilike(sendLogs.message, term)
      )
    );
  }
  const range = buildLogDateRange(options);
  if (range.from) {
    filters.push(gte(sendLogs.createdAt, range.from));
  }
  if (range.to) {
    filters.push(lte(sendLogs.createdAt, range.to));
  }

  return filters.length > 0 ? and(...filters) : undefined;
}

function buildLogDeleteFilters(input: DeleteLogsInput) {
  if (input.mode === "all") {
    return buildLogFilters({
      level: input.level,
      event: input.event,
      search: input.search
    });
  }
  return buildLogFilters({
    level: input.level,
    event: input.event,
    search: input.search,
    fromDate: input.fromDate,
    toDate: input.toDate,
    fromTime: input.fromTime,
    toTime: input.toTime
  });
}

export async function createLog(input: {
  level?: LogLevel;
  event: string;
  message: string;
  recruiterId?: number;
  queueId?: number;
  metadata?: Record<string, unknown>;
}) {
  const level = input.level ?? "info";
  logger[level]({ event: input.event, metadata: input.metadata }, input.message);
  await db.insert(sendLogs).values({
    level,
    event: input.event,
    message: input.message,
    recruiterId: input.recruiterId,
    queueId: input.queueId,
    metadata: input.metadata ?? {}
  });
}

export async function listLogs(
  options: LogFilterOptions & {
    page?: number;
    limit?: number;
  }
) {
  const page = options.page ?? 1;
  const limit = options.limit ?? 50;
  const offset = (page - 1) * limit;
  const where = buildLogFilters(options);

  // Get total matching count
  const [{ value: total }] = await db
    .select({ value: count() })
    .from(sendLogs)
    .where(where);

  // Get current page rows
  const rows = await db
    .select()
    .from(sendLogs)
    .where(where)
    .orderBy(desc(sendLogs.createdAt))
    .limit(limit)
    .offset(offset);

  const totalPages = Math.ceil(total / limit);

  return {
    rows,
    total,
    page,
    limit,
    totalPages
  };
}

export async function countLogsForDeletion(input: DeleteLogsInput) {
  const where = buildLogDeleteFilters(input);
  const [{ value }] = await db
    .select({ value: count() })
    .from(sendLogs)
    .where(where);

  return { count: value };
}

export async function deleteLogs(input: DeleteLogsInput) {
  const where = buildLogDeleteFilters(input);
  const deleted = await db
    .delete(sendLogs)
    .where(where)
    .returning({ id: sendLogs.id });

  logger.info(
    {
      mode: input.mode,
      deletedCount: deleted.length,
      level: input.level,
      fromDate: input.mode === "range" ? input.fromDate : undefined,
      fromTime: input.mode === "range" ? input.fromTime : undefined,
      toDate: input.mode === "range" ? input.toDate : undefined,
      toTime: input.mode === "range" ? input.toTime : undefined
    },
    "Deleted send logs"
  );

  return {
    deletedCount: deleted.length,
    mode: input.mode
  };
}
