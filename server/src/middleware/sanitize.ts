/**
 * Request body and query sanitization middleware.
 * Strips null bytes, non-printable control characters, and prototype-pollution keys.
 */
import type { NextFunction, Request, Response } from 'express';

function cleanString(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    // Keep printable chars plus tab (9) and LF (10); drop null bytes and control chars
    if ((code >= 32 && code !== 127) || code === 9 || code === 10) {
      out += value[i];
    }
  }
  return out.trim();
}

function sanitizeValue(val: unknown): unknown {
  if (typeof val === 'string') {
    return cleanString(val);
  }
  if (Array.isArray(val)) {
    return val.map(sanitizeValue);
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = sanitizeValue(v);
    }
    return out;
  }
  return val;
}

export function sanitizeInputs(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    for (const [key, value] of Object.entries(req.query)) {
      if (typeof value === 'string') {
        req.query[key] = cleanString(value);
      }
    }
  }
  next();
}
