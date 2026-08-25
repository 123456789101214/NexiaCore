// utils/productSlug.js

import crypto from 'crypto';

/**
 * Converts arbitrary input into a clean, URL-safe, lowercase slug.
 * Never throws and never returns an empty string — falls back to 'product'
 * for inputs that are empty, non-string, or contain no slug-safe characters
 * (e.g. an emoji-only or purely symbolic product name).
 */
export const slugify = (input, { maxLength = 80 } = {}) => {
    if (!input || typeof input !== 'string') return 'product';

    let slug = input
        .normalize('NFKD')                 // split accented chars from their diacritics
        .replace(/[\u0300-\u036f]/g, '')   // strip the diacritics
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')       // strip everything not alphanumeric/space/hyphen
        .replace(/[\s_-]+/g, '-')           // collapse whitespace/underscores/hyphens
        .replace(/^-+|-+$/g, '');           // trim leading/trailing hyphens

    if (!slug) slug = 'product';

    if (slug.length > maxLength) {
        slug = slug.slice(0, maxLength).replace(/-+$/g, '') || 'product';
    }

    return slug;
};

/** Short cryptographically-random suffix used to break slug collisions. */
export const generateSlugSuffix = (length = 5) =>
    crypto.randomBytes(6).toString('hex').slice(0, length);

/**
 * Builds a candidate slug for a given retry attempt.
 * Attempt 0 is the clean slug; every later attempt appends a fresh random suffix.
 */
export const buildSlugCandidate = (baseName, attempt = 0) => {
    const base = slugify(baseName);
    return attempt === 0 ? base : `${base}-${generateSlugSuffix()}`;
};

/** True only for a MongoDB duplicate-key error on the slug index specifically. */
export const isDuplicateSlugError = (error) =>
    !!error &&
    error.code === 11000 &&
    !!error.keyPattern &&
    Object.prototype.hasOwnProperty.call(error.keyPattern, 'slug');

/**
 * Generic "generate → attempt write → retry on slug collision" engine.
 * Guarantees a unique slug against the real database constraint (the
 * partial unique index on { shopId, slug }), rather than trusting an
 * in-memory check that could race with a concurrent request.
 *
 * @param {string} baseName - product name to derive the slug from
 * @param {number} maxRetries - number of randomized-suffix retries before falling back
 * @param {(candidateSlug: string) => Promise<any>} attemptFn - performs the actual DB write
 *        using the given candidate slug; must reject with the raw Mongo error on failure
 */
export const withUniqueSlug = async ({ baseName, maxRetries = 5, attemptFn }) => {
    if (typeof attemptFn !== 'function') {
        throw new Error('withUniqueSlug: attemptFn is required.');
    }

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const candidateSlug = buildSlugCandidate(baseName, attempt);
        try {
            return await attemptFn(candidateSlug);
        } catch (error) {
            if (!isDuplicateSlugError(error)) throw error;
            // else: slug collision — loop and try the next candidate
        }
    }

    // Last-resort fallback: timestamp + random suffix. A collision here would
    // require a simultaneous match down to the millisecond, which the unique
    // index still protects against — we simply stop retrying and surface it.
    const fallbackSlug = `${slugify(baseName)}-${Date.now().toString(36)}-${generateSlugSuffix(4)}`;
    try {
        return await attemptFn(fallbackSlug);
    } catch (error) {
        if (isDuplicateSlugError(error)) {
            throw new Error('Unable to generate a unique product slug after multiple attempts. Please try again.');
        }
        throw error;
    }
};

/**
 * Synchronous slug generator for bulk operations, de-duplicated against an
 * in-memory Set of slugs already used in this request (existing DB slugs +
 * everything assigned earlier in the same batch). Avoids a DB round-trip per row.
 * A true DB-level race (extremely rare) is still caught later by
 * Product.bulkWriteWithSlugRetry, which is the actual uniqueness guarantee.
 */
export const generateUniqueSlugForBulk = (name, usedSlugs) => {
    const base = slugify(name);
    let candidate = base;
    let counter = 1;

    while (usedSlugs.has(candidate)) {
        candidate = `${base}-${counter}`;
        counter++;

        if (counter > 500) {
            // Pathological case: 500+ identically-named rows in one batch.
            candidate = `${base}-${generateSlugSuffix()}`;
            break;
        }
    }

    usedSlugs.add(candidate);
    return candidate;
};