import crypto from 'crypto';

export const slugify = (text = '') =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

/**
 * "Nice" slug builder — used for the first attempt only.
 * Checks against an in-memory set (existing DB slugs + slugs already
 * used earlier in the same request/batch). This does NOT guarantee
 * uniqueness across concurrent requests — that's what the DB unique
 * index + retry logic in the caller is for.
 */
export const nextCandidateSlug = (name, usedSlugs, fallbackSeed) => {
  const base = slugify(name) || `product-${fallbackSeed}`;
  let candidate = base;
  let suffix = 1;
  while (usedSlugs.has(candidate)) candidate = `${base}-${suffix++}`;
  usedSlugs.add(candidate);
  return candidate;
};

/**
 * Used only when the DB rejects a slug because another request grabbed
 * it first. A short random suffix (not the next sequential number) —
 * if two requests collided on "-2", they'd very likely collide on "-3"
 * too, since they're racing with the same base name.
 */
export const collisionSlug = (name, seed) =>
  `${slugify(name) || `product-${seed}`}-${crypto.randomBytes(3).toString('hex')}`;

/** Returns the conflicting field name ('slug' | 'barcode' | 'sku') for a
 *  single-document E11000 error, or null if it's not a duplicate-key error. */
export const duplicateKeyField = (err) => {
  if (!err || err.code !== 11000) return null;
  const key = Object.keys(err.keyPattern || err.keyValue || {}).find(k => k !== 'shopId');
  return key || null;
};