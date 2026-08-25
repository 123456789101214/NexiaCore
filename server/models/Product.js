// models/Product.js

import mongoose from 'mongoose';
import { generateUniqueSlugForBulk } from '../utils/productSlug.js';

const ProductSchema = new mongoose.Schema({
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true, index: true },
    name: { type: String, required: [true, 'Product name is required'], trim: true },
    slug: { type: String, trim: true, lowercase: true, maxlength: 120 }, // no default — generated in code
    sku: { type: String, trim: true },
    barcode: { type: String, trim: true, default: null },
    category: { type: String, required: [true, 'Category is required'], default: 'General' },
    buyingPrice: { type: Number, required: true, min: 0, default: 0 },
    price: { type: Number, required: true, min: 0 },
    discount: {
        isActive: { type: Boolean, default: false },
        percentage: { type: Number, default: 0, min: 0, max: 100 },
        discountedPrice: { type: Number, default: 0 }
    },
    expiryDiscountApplied: { type: Boolean, default: false },
    stock: { type: Number, default: 0 },
    unit: { type: String, enum: ['pcs', 'kg', 'g', 'ltr', 'ml', 'packet', 'bottle', 'bundle'], default: 'pcs' },
    minStockLevel: { type: Number, default: 10 },
    expiryDate: { type: Date },
    expiryThreshold: { type: Number, default: 30 },
    salesVelocity: { type: Number, default: 0 },
    lastPurchasedAt: { type: Date },
    lastSoldAt: { type: Date },
    status: { type: String, enum: ['active', 'archived'], default: 'active' },
    image: { type: String, default: 'https://via.placeholder.com/150' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

// ── Indexes (unchanged from your existing setup) ─────────────────────────

ProductSchema.index({ shopId: 1, barcode: 1 }, {
    unique: true,
    partialFilterExpression: { barcode: { $type: 'string', $gt: '' } },
    name: 'shopId_1_barcode_1'
});

ProductSchema.index({ shopId: 1, slug: 1 }, {
    unique: true,
    partialFilterExpression: { slug: { $type: 'string', $gt: '' } },
    name: 'shopId_1_slug_1'
});

ProductSchema.index({ shopId: 1, sku: 1 }, { unique: true, sparse: true, name: 'shopId_1_sku_1' });

ProductSchema.index({ shopId: 1, status: 1 });
ProductSchema.index({ shopId: 1, category: 1 });
ProductSchema.index({ shopId: 1, name: 'text', barcode: 'text', sku: 'text' });

// ── Statics ────────────────────────────────────────────────────────────

/**
 * Executes a bulkWrite where some operations carry a freshly-generated slug,
 * and automatically self-heals any slug collisions instead of letting a
 * single bad row poison the whole batch's reported result.
 *
 * WHY THIS EXISTS: mongoose/mongodb reject the whole bulkWrite() promise the
 * moment ANY operation fails — even with { ordered: false } — even though
 * most operations in the batch usually already succeeded. Naively catching
 * that and returning a generic 500 would silently discard a partially
 * successful upload. This method recovers the partial result, retries only
 * the slug conflicts with a new candidate slug (bounded by maxRounds), and
 * reports anything still unresolved (e.g. a genuine duplicate barcode in the
 * sheet) as a per-row error instead of failing the entire request.
 *
 * @param {Array} operations - bulkWrite operations, index-aligned with rowsByIndex
 * @param {Array<{name: string}>} rowsByIndex - row metadata used to rebuild a slug on retry
 * @param {Set<string>} usedSlugs - shared in-memory set of slugs already claimed this request
 * @param {number} maxRounds - max self-heal rounds for slug conflicts only
 * @returns {{ upsertedCount: number, modifiedCount: number, unresolvedErrors: Array }}
 */
ProductSchema.statics.bulkWriteWithSlugRetry = async function (operations, rowsByIndex, usedSlugs, maxRounds = 3) {
    const Model = this;
    let currentOps = operations;
    let currentIndexMap = operations.map((_, i) => i); // position in currentOps -> original row index
    let upsertedCount = 0;
    let modifiedCount = 0;
    const unresolvedErrors = [];

    for (let round = 0; round <= maxRounds; round++) {
        if (currentOps.length === 0) break;

        let writeErrors = [];

        try {
            const result = await Model.bulkWrite(currentOps, { ordered: false });
            upsertedCount += result.upsertedCount || 0;
            modifiedCount += result.modifiedCount || 0;
            currentOps = [];
            break; // everything in this round succeeded
        } catch (bulkError) {
            // Defensive extraction — property shape can vary slightly across
            // mongodb driver versions, so check every known location.
            const errResult = bulkError?.result || {};
            upsertedCount += bulkError?.result?.upsertedCount ?? errResult?.result?.upsertedCount ?? 0;
            modifiedCount += bulkError?.result?.modifiedCount ?? errResult?.result?.modifiedCount ?? 0;
            writeErrors = bulkError?.writeErrors || errResult?.writeErrors || errResult?.result?.writeErrors || [];

            if (!writeErrors || writeErrors.length === 0) {
                // Not a recoverable per-operation error (e.g. connection dropped) — bubble up.
                throw bulkError;
            }
        }

        const retryOps = [];
        const retryIndexMap = [];

        for (const err of writeErrors) {
            const originalIndex = currentIndexMap[err.index];
            const errMessage = err.errmsg || err.err?.errmsg || 'Unknown write error';
            const isSlugConflict = err.code === 11000 && /slug/i.test(errMessage);

            if (isSlugConflict && round < maxRounds) {
                const op = currentOps[err.index];
                const rowMeta = rowsByIndex[originalIndex];
                const newSlug = generateUniqueSlugForBulk(rowMeta?.name || 'product', usedSlugs);

                if (op.updateOne.update.$set) {
                    op.updateOne.update.$set = { ...op.updateOne.update.$set, slug: newSlug };
                }
                if (op.updateOne.update.$setOnInsert && 'slug' in op.updateOne.update.$setOnInsert) {
                    op.updateOne.update.$setOnInsert = { ...op.updateOne.update.$setOnInsert, slug: newSlug };
                }

                retryOps.push(op);
                retryIndexMap.push(originalIndex);
            } else {
                unresolvedErrors.push({
                    rowIndex: originalIndex,
                    code: err.code,
                    message: errMessage
                });
            }
        }

        currentOps = retryOps;
        currentIndexMap = retryIndexMap;
    }

    return { upsertedCount, modifiedCount, unresolvedErrors };
};

const Product = mongoose.model('Product', ProductSchema);
export default Product;