// server/clearProducts.js
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Product from './models/Product.js';
import dns from 'dns';
dotenv.config();

// Fix DNS resolution issues (common in some Sri Lankan ISPs)
if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}


const clearAllProducts = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('✅ MongoDB Connected...');

        // Completely delete all documents in the Products collection
        const result = await Product.deleteMany({});
        
        console.log(`🧹 BOOM! Deleted ${result.deletedCount} products from the database.`);
        console.log('🎉 Products collection is now completely empty and 100% clean!');
        
        process.exit(0);
    } catch (error) {
        console.error('❌ Error clearing products:', error);
        process.exit(1);
    }
};

clearAllProducts();