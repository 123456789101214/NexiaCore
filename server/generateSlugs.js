// server/generateSlugs.js
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Product from './models/Product.js';
import dns from 'dns';

dotenv.config();

// Fix DNS resolution issues (common in some Sri Lankan ISPs)
if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}

// Helper function to create a clean, URL-friendly slug from the product name
const createSlug = (text) => {
    if (!text) return '';
    return text
        .toString()
        .toLowerCase()
        .trim()
        .replace(/[\s_]+/g, '-')       // Replace spaces and underscores with hyphens
        .replace(/[^\w\-]+/g, '')      // Remove all non-word characters (like symbols)
        .replace(/\-\-+/g, '-')        // Replace multiple hyphens with a single one
        .replace(/^-+/, '')            // Trim hyphen from start
        .replace(/-+$/, '');           // Trim hyphen from end
};

const generateSlugsForAllProducts = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('✅ MongoDB Connected...');

        // Fetch all products from the database
        const products = await Product.find({});
        console.log(`📦 Found ${products.length} products. Generating slugs based on names...`);

        let updatedCount = 0;

        for (const product of products) {
            // Check if the product has a name before trying to make a slug
            if (product.name) {
                const newSlug = createSlug(product.name);

                // Update the document with the exact 'slug' field (V5 compliant)
                await Product.updateOne(
                    { _id: product._id },
                    { $set: { slug: newSlug } }
                );
                
                updatedCount++;
            }
        }

        console.log(`🎉 Successfully generated and saved the 'slug' field for ${updatedCount} products!`);
        process.exit(0);
    } catch (error) {
        console.error('❌ Error updating slugs:', error);
        process.exit(1);
    }
};

generateSlugsForAllProducts();