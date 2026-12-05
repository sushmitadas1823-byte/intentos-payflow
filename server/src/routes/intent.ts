import { Router } from 'express';
import { ParseIntentRequestSchema, stripWrappingQuotes } from '@intentos/shared';
import { intentRateLimiter } from '../middleware/rateLimit.js';
import { parseIntentWithFallback } from '../services/geminiParser.js';

export const intentRouter = Router();

intentRouter.post('/parse', intentRateLimiter, async (req, res, next) => {
  try {
    const parsed = ParseIntentRequestSchema.parse(req.body);
    const cleanedText = stripWrappingQuotes(parsed.text);
    const result = await parseIntentWithFallback({
      text: cleanedText,
      currentPage: parsed.currentPage,
      forceFallback: parsed.forceFallback,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});
