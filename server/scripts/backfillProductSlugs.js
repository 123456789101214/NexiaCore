/**
 * One-time backfill: assign a slug to every existing product that doesn't
 * have one yet (or that has a falsy/empty slug from an earlier partial
 * migration). Safe to run before OR after the {shopId, slug} unique+sparse
 * index is created — it works product-by-product per shop and re-checks the
 * database on every assignment via generateUniqueProductSlug, so it never
 * hands out two products in the same shop the same slug, even mid-run.
 *
 * Usage:
 *   node scripts/backfillProductSlugs.js
 *
 * Safe to re-run: any product that already has a non-empty slug is skipped.
 */

import mongoose from 'mongoose';
import Product from '../models/Product.model.js';
import { generateUniqueProductSlug } from '../utils/productSlug.js';

const MONGO_URI = process.env.MONGO_URI;

async function run() {
    if (!MONGO_URI) {
        console.error('MONGO_URI is not set.');
        process.exit(1);
    }

    await mongoose.connect(MONGO_URI);
    console.log('Connected. Starting slug backfill...');

    const shopIds = await Product.distinct('shopId', {
        $or: [{ slug: { $exists: false } }, { slug: null }, { slug: '' }]
    });

    let totalUpdated = 0;

    for (const shopId of shopIds) {
        // Oldest first, so results are stable and deterministic across reruns.
        const products = await Product.find({
            shopId,
            $or: [{ slug: { $exists: false } }, { slug: null }, { slug: '' }]
        }).sort({ createdAt: 1 });

        for (const product of products) {
            const slug = await generateUniqueProductSlug({
                shopId,
                name: product.name,
                excludeId: product._id
            });

            product.slug = slug;
            await product.save();
            totalUpdated++;
        }

        console.log(`Shop ${shopId}: backfilled ${products.length} product(s).`);
    }

    console.log(`Done. ${totalUpdated} product(s) backfilled across ${shopIds.length} shop(s).`);
    await mongoose.disconnect();
    process.exit(0);
}

run().catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
});