// server/addSlug.js
//
// Generates a URL-safe `slug` for every Product that doesn't already
// have one, from its `name`. `slug` is a real schema field (unlike the
// removed ecommerce* fields), so this uses the normal Mongoose model —
// no strict-mode bypass needed here.
//
// Slugs are kept unique per SHOP, not globally — storefront routing is
// /[shopSlug]/products/[productSlug], so only same-shop collisions
// actually matter. Products that already have a slug are left untouched.

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Product from './models/Product.js';
import dns from 'dns';

dotenv.config();

// Fix DNS resolution issues (common in some Sri Lankan ISPs)
if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const slugify = (name) =>
    name
        .toString()
        .toLowerCase()
        .trim()
        .replace(/[\s_]+/g, '-')
        .replace(/[^\w\-]+/g, '')
        .replace(/\-\-+/g, '-');

const addProductSlugs = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('✅ MongoDB Connected...');

        const products = await Product.find({
            $or: [{ slug: { $exists: false } }, { slug: "" }, { slug: null }],
        }).lean();

        console.log(`📦 Found ${products.length} products missing a slug.`);

        let updatedCount = 0;

        for (const product of products) {
            const baseSlug = slugify(product.name || `product-${product._id}`);
            let finalSlug = baseSlug;
            let suffix = 2;

            // Uniqueness check scoped to the SAME shop only
            while (
                await Product.exists({
                    shopId: product.shopId,
                    slug: finalSlug,
                    _id: { $ne: product._id },
                })
            ) {
                finalSlug = `${baseSlug}-${suffix}`;
                suffix++;
            }

            await Product.updateOne({ _id: product._id }, { $set: { slug: finalSlug } });
            updatedCount++;
        }

        console.log(`🎉 Assigned slugs to ${updatedCount} products.`);
        process.exit(0);
    } catch (error) {
        console.error('❌ Error adding slugs:', error);
        process.exit(1);
    }
};

addProductSlugs();