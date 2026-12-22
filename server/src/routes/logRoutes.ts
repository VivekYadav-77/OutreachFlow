import { Router } from "express";
import { validate } from "../middleware/validate.js";
import {
  countLogsForDeletion,
  deleteLogs,
  deleteLogsSchema,
  listLogs,
  logQuerySchema
} from "../services/logService.js";

export const logRoutes = Router();

logRoutes.get("/", validate("query", logQuerySchema), async (req, res, next) => {
  try {
    res.json({ ok: true, data: await listLogs(req.query as never) });
  } catch (error) {
    next(error);
  }
});

logRoutes.get("/delete-preview", validate("query", deleteLogsSchema), async (req, res, next) => {
  try {
    res.json({ ok: true, data: await countLogsForDeletion(req.query as never) });
  } catch (error) {
    next(error);
  }
});

logRoutes.delete("/", validate("body", deleteLogsSchema), async (req, res, next) => {
  try {
    res.json({ ok: true, data: await deleteLogs(req.body) });
  } catch (error) {
    next(error);
  }
});
