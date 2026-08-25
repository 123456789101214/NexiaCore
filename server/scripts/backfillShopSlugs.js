// scripts/backfillShopSlugs.js
//
// One-time migration — run this BEFORE deploying the updated Shop model
// to any environment that already has shop documents.
//
// Why this is necessary: the new `slug` field has a unique index. If two
// or more existing shops are missing a slug, MongoDB treats both as
// `null` for indexing purposes, and building a unique index over
// duplicate nulls fails outright — the app won't start (or the index
// silently fails to build, depending on your Mongo version/settings).
// This script gives every existing shop a real slug first, so the
// index builds cleanly.
//
// Usage: node scripts/backfillShopSlugs.js

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Shop from '../models/Shop.js';
import dns from 'dns';

dotenv.config();

// Fix DNS resolution issues (common in some Sri Lankan ISPs)
if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}


async function run() {
    await mongoose.connect(process.env.MONGO_URI);

    const shopsMissingSlug = await Shop.find({
        $or: [{ slug: { $exists: false } }, { slug: null }, { slug: '' }]
    });

    console.log(`Found ${shopsMissingSlug.length} shop(s) without a slug.`);

    for (const shop of shopsMissingSlug) {
        shop.slug = await Shop.generateUniqueSlug(shop.name);
        await shop.save();
        console.log(`  ${shop._id}  "${shop.name}"  ->  ${shop.slug}`);
    }

    console.log('Done.');
    await mongoose.disconnect();
}

run().catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
});