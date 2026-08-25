// server/fixSlugs.js
//
// ⚠️ RUN A DB BACKUP BEFORE EXECUTING THIS. It permanently deletes the
// legacy ecommerce* fields via $unset — irreversible without a backup.
// Strongly recommend testing on one shop first (e.g. temporarily change
// Product.find({}) to Product.find({ shopId: <test-shop-id> }) below,
// verify the result in Compass, then run it for real).

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Product from './models/Product.js';
import dns from 'dns';

dotenv.config();

// Fix DNS resolution issues (common in some Sri Lankan ISPs)
if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const fixProductSlugsV5 = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('✅ MongoDB Connected...');

        // Use .lean() to bypass strict schema and read legacy fields like 'ecommerceSlug'
        const products = await Product.find({}).lean();
        console.log(`📦 Found ${products.length} products. Migrating to strict V5 schema...`);

        let updatedCount = 0;

        for (const product of products) {
            // 1. Slug — prioritize legacy ecommerceSlug, fallback to existing
            //    slug, fallback to generating one from the name
            let finalSlug = product.ecommerceSlug || product.slug;
            if (!finalSlug && product.name) {
                finalSlug = product.name.toString().toLowerCase().trim().replace(/[\s_]+/g, '-').replace(/[^\w\-]+/g, '').replace(/\-\-+/g, '-');
            }

            // 2. Description — prioritize legacy ecommerceDesc
            let finalDesc = product.ecommerceDesc || product.description || "";

            // 3. Images — ⚠️ FIX: the original script deleted ecommerceImages
            //    without migrating it first. Same pattern as slug — if the
            //    real data lives there, this carries it over before removal.
            let finalImages = product.ecommerceImages || product.images;
            if (!Array.isArray(finalImages)) {
                finalImages = finalImages ? [finalImages] : [];
            }
            let finalImage = product.image || finalImages[0] || "";

            // 4. Price — ⚠️ FIX: same issue as images. Uses ?? (not ||) so a
            //    genuinely-zero price is never mistaken for "missing".
            let finalPrice = product.ecommercePrice ?? product.price ?? 0;

            // 5. Update: SET the canonical fields first, THEN unset the
            //    legacy ones — only now that their data has actually moved
            await Product.updateOne(
                { _id: product._id },
                {
                    $set: {
                        slug: finalSlug,
                        description: finalDesc,
                        images: finalImages,
                        image: finalImage,
                        price: finalPrice,
                    },
                    $unset: {
                        ecommerceSlug: "",
                        ecommerceDesc: "",
                        ecommerceImages: "",
                        ecommercePrice: "",
                        isPublished: "",         // leftover per your screenshot, cleaned up
                        isStorefrontVisible: "", // never used per storefront master prompt
                    }
                }
            );

            updatedCount++;
        }

        console.log(`🎉 Successfully migrated ${updatedCount} products to strict V5 schema!`);
        console.log(`🧹 Legacy 'ecommerce*', 'isPublished' and 'isStorefrontVisible' fields permanently removed.`);
        process.exit(0);
    } catch (error) {
        console.error('❌ Error updating slugs:', error);
        process.exit(1);
    }
};

fixProductSlugsV5();