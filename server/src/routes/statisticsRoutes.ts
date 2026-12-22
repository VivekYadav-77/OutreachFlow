import { Router } from "express";
import { getStatistics } from "../services/statisticsService.js";

export const statisticsRoutes = Router();

statisticsRoutes.get("/", async (req, res, next) => {
  try {
    const rawDays = typeof req.query.days === "string" ? Number(req.query.days) : 30;
    const days = Number.isFinite(rawDays) ? rawDays : 30;
    res.json({ ok: true, data: await getStatistics(days) });
  } catch (error) {
    next(error);
  }
});
