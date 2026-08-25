// server/slugremove.js
//
// Removes the legacy `ecommerceSlug` and `ecommerceDesc` fields from
// every Product document. Pure removal — nothing is copied anywhere
// first. After this runs, `slug`/`description` are NOT populated from
// this data; that's a deliberate separate step, done later on request.
//
// ⚠️ RUN A DB BACKUP FIRST — $unset is irreversible.

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Product from './models/Product.js';
import dns from 'dns';

dotenv.config();

// Fix DNS resolution issues (common in some Sri Lankan ISPs)
if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const removeLegacyEcommerceFields = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('✅ MongoDB Connected...');

        // ⚠️ FIX: Product.updateMany() goes through Mongoose's strict-mode
        // schema casting, which silently strips $set/$unset on any field
        // not defined in the schema. ecommerceSlug/ecommerceDesc are
        // legacy fields — not in the schema — so the $unset below never
        // actually reached MongoDB even though the script "succeeded."
        // Product.collection.updateMany() uses the native MongoDB driver
        // directly, bypassing Mongoose's schema layer entirely.
        const result = await Product.collection.updateMany(
            {},
            {
                $unset: {
                    ecommerceSlug: "",
                    ecommerceDesc: "",
                }
            }
        );

        console.log(`🧹 Matched ${result.matchedCount} products, modified ${result.modifiedCount}.`);
        console.log('🧹 ecommerceSlug/ecommerceDesc removed where present.');
        process.exit(0);
    } catch (error) {
        console.error('❌ Error removing legacy fields:', error);
        process.exit(1);
    }
};

removeLegacyEcommerceFields();