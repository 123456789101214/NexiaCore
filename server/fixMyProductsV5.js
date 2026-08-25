// server/fixMyProductsV6.js

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import dns from 'dns';
import Product from './models/Product.js';

dotenv.config();

if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}


// ---------------------------------------------------------
// SLUG GENERATOR
// ---------------------------------------------------------

const createSlug = (name) => {
    if (!name) return '';

    return name
        .toString()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}\s-]/gu, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '');
};


// ---------------------------------------------------------
// MAIN
// ---------------------------------------------------------

const fixData = async () => {

    try {

        console.log('🔄 Connecting to MongoDB...');

        await mongoose.connect(process.env.MONGO_URI);

        console.log('✅ MongoDB Connected');


        const products = await Product.find({})
            .select('_id shopId name slug status')
            .lean();

        console.log(`📦 Found ${products.length} products`);


        let updated = 0;
        let skipped = 0;
        let failed = 0;


        for (const product of products) {

            if (!product.name) {

                console.log(
                    `⚠️ SKIPPED: ${product._id} — Product has no name`
                );

                skipped++;
                continue;
            }


            const slug = createSlug(product.name);


            if (!slug) {

                console.log(
                    `⚠️ SKIPPED: "${product.name}" — Could not generate slug`
                );

                skipped++;
                continue;
            }


            try {

                await Product.updateOne(
                    { _id: product._id },

                    {
                        $set: {
                            slug: slug,
                            status: 'active'
                        }
                    }
                );


                console.log(
                    `✅ ${product.name} → ${slug}`
                );

                updated++;

            } catch (error) {

                console.error(
                    `❌ Failed: ${product.name}`,
                    error.message
                );

                failed++;
            }
        }


        console.log('\n======================================');
        console.log('🎉 PRODUCT MIGRATION COMPLETED');
        console.log('======================================');

        console.log(`📦 Total Products : ${products.length}`);
        console.log(`✅ Updated        : ${updated}`);
        console.log(`⚠️ Skipped        : ${skipped}`);
        console.log(`❌ Failed         : ${failed}`);

        console.log('======================================\n');


        // -------------------------------------------------
        // VERIFY
        // -------------------------------------------------

        console.log('🔍 Verifying database...\n');


        const verification = await Product.find({})
            .select('name slug status')
            .limit(20)
            .lean();


        verification.forEach((product) => {

            console.log({
                name: product.name,
                slug: product.slug,
                status: product.status
            });

        });


        await mongoose.disconnect();

        console.log('\n🔌 MongoDB Disconnected');

        process.exit(0);

    } catch (error) {

        console.error('\n❌ MIGRATION ERROR');
        console.error(error);

        try {
            await mongoose.disconnect();
        } catch {}

        process.exit(1);
    }
};


fixData();