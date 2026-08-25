// server/fixData.js
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Shop from './models/Shop.js';
import Product from './models/Product.js';
import Category from './models/Category.js';
import dns from 'dns';

dotenv.config();

// Fix DNS resolution issues (common in some Sri Lankan ISPs)
if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}


const fixDatabaseV4 = async () => {
    try {
        // Connect to MongoDB using your existing .env URI
        await mongoose.connect(process.env.MONGO_URI);
        console.log('✅ MongoDB Connected...');

        // 1. V4 RULE: Completely remove legacy storefrontEnabled & storefrontSettings from all Shops
        const shopResult = await Shop.updateMany(
            {}, 
            { $unset: { storefrontEnabled: "", storefrontSettings: "" } }
        );
        console.log(`✅ Shops cleaned (legacy fields removed): ${shopResult.modifiedCount} documents modified.`);

        // 2. Ensure all products have isActive: true for storefront visibility
        const productResult = await Product.updateMany({}, { $set: { isActive: true } });
        console.log(`✅ Products updated (isActive: true): ${productResult.modifiedCount} documents modified.`);

        // 3. Ensure all categories have status: 'Active'
        const categoryResult = await Category.updateMany({}, { $set: { status: 'Active' } });
        console.log(`✅ Categories updated (status: Active): ${categoryResult.modifiedCount} documents modified.`);

        console.log('🎉 Database is now 100% V4 compliant and clean!');
        process.exit(0); // Exit script successfully
    } catch (error) {
        console.error('❌ Error fixing database:', error);
        process.exit(1);
    }
};

fixDatabaseV4();