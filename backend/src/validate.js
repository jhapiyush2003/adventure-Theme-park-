import { z } from 'zod';
import { badRequest } from './errors.js';

/** Parse with a zod schema; throws a 400 AppError with field messages. */
export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const fields = {};
    for (const issue of result.error.issues) {
      fields[issue.path.join('.') || '_'] = issue.message;
    }
    throw badRequest('VALIDATION', 'Please check the highlighted fields.', fields);
  }
  return result.data;
}

export const emailField = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);
export const nameField = z.string().trim().min(2, 'Enter your full name.').max(80);
export const phoneField = z.string().trim().regex(/^\+?[0-9 ()-]{7,18}$/, 'Enter a valid phone number.');
export const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s),
    'Enter a real calendar date.');
// bcrypt only uses the first 72 bytes, so cap there.
export const passwordField = z.string().min(8, 'Use at least 8 characters.').max(72, 'Use at most 72 characters.');

export function todayInPark(tz) {
  return new Date().toLocaleDateString('en-CA', { timeZone: tz });
}

/** 'YYYY-MM-DD' -> true if Saturday or Sunday (calendar date, timezone independent). */
export function isWeekend(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
  return d === 0 || d === 6;
}

export function slugify(s) {
  return s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 80);
}
