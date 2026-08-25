import Product from '../models/Product.js';
import { v2 as cloudinary } from 'cloudinary';
import mongoose from 'mongoose';
import { PLAN_FEATURES, getEffectivePlan } from '../middleware/planMiddleware.js';
import * as XLSX from 'xlsx';
import AdmZip from 'adm-zip';
import { Readable } from 'stream';
import Category from '../models/Category.js';
import { fileTypeFromBuffer } from 'file-type';
import crypto from 'crypto';
import { withUniqueSlug, generateUniqueSlugForBulk } from '../utils/productSlug.js';
// FIX 3: Configure cloudinary — must be called before any cloudinary operations
// Uses same env vars as receiptUpload.js and existing cloudinary config
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

const DEFAULT_IMAGE = 'https://via.placeholder.com/150'; // FIX 2: plain URL, no markdown
const VALID_UNITS = ['pcs', 'kg', 'g', 'ltr', 'ml', 'packet', 'bottle', 'bundle'];

// ─────────────────────────────────────────────────────────────
// ADD PRODUCT
// ─────────────────────────────────────────────────────────────

export const addProduct = async (req, res) => {
    try {
        const {
            name,
            barcode,
            category,
            buyingPrice,
            price,
            stock,
            unit,
            minStockLevel,
            expiryDate,
            imageUrl
        } = req.body;

        const shopId = req.user?.shopId;

        if (!shopId) {
            return res.status(401).json({ success: false, error: 'Shop identity not found.' });
        }

        if (!name || String(name).trim().length < 2) {
            return res.status(400).json({ success: false, error: 'Valid product name is required.' });
        }

        const numericPrice = Number(price);
        if (!Number.isFinite(numericPrice) || numericPrice < 0) {
            return res.status(400).json({ success: false, error: 'Valid selling price is required.' });
        }

        const numericBuyingPrice = Number(buyingPrice);
        const safeBuyingPrice = Number.isFinite(numericBuyingPrice) && numericBuyingPrice >= 0 ? numericBuyingPrice : 0;

        const numericStock = Number(stock);
        const safeStock = Number.isFinite(numericStock) && numericStock >= 0 ? Math.floor(numericStock) : 0;

        const numericMinStock = Number(minStockLevel);
        const safeMinStock = Number.isFinite(numericMinStock) && numericMinStock >= 0 ? Math.floor(numericMinStock) : 10;

        const safeUnit = VALID_UNITS.includes(unit) ? unit : 'pcs';

        let finalImageUrl = DEFAULT_IMAGE;

        if (req.file?.path) {
            finalImageUrl = req.file.path;
        } else if (imageUrl && typeof imageUrl === 'string' && imageUrl.trim() !== '') {
            finalImageUrl = imageUrl.trim();
        }

        let safeExpiryDate = null;
        if (expiryDate) {
            const parsed = new Date(expiryDate);
            if (!isNaN(parsed.getTime())) safeExpiryDate = parsed;
        }

        const cleanName = String(name).trim();
        const finalCategoryName = category ? String(category).trim() : 'General';

        // 🌟 අලුත් ලොජික් එක: Category එක නැත්නම් Auto-Create කිරීම 🌟
        try {
            await Category.findOneAndUpdate(
                { shopId, name: finalCategoryName },
                { $setOnInsert: { shopId, name: finalCategoryName, status: 'active' } },
                { upsert: true } // මේකෙන් තමයි Find or Create කරන්නේ
            );
        } catch (catErr) {
            console.error('Category Auto-Save Error:', catErr);
            // මේක ෆේල් වුණත් Product එක සේව් වෙන එක නවත්තන්නේ නෑ
        }
        // =====================================================
        // BARCODE EXISTING PRODUCT CHECK
        // =====================================================

        if (barcode) {
            const cleanBarcode = String(barcode).trim();
            const existing = await Product.findOne({ shopId, barcode: cleanBarcode });

            if (existing) {

                // -------------------------------------------------
                // ARCHIVED -> RESTORE
                // -------------------------------------------------

                if (existing.status === 'archived') {
                    existing.name = cleanName;
                    existing.category = category ? String(category).trim() : 'General';
                    existing.buyingPrice = safeBuyingPrice;
                    existing.price = numericPrice;
                    existing.stock = safeStock;
                    existing.unit = safeUnit;
                    existing.minStockLevel = safeMinStock;
                    existing.expiryDate = safeExpiryDate;
                    existing.image = finalImageUrl;
                    existing.status = 'active';
                    existing.updatedBy = req.user._id;

                    //  Existing slug thiyenawanam eka preserve karanawa.
                    // Missing slug nam witharai generate karanne.

                    if (!existing.slug) {
                        const restored = await withUniqueSlug({
                            baseName: existing.name,
                            maxRetries: 5,
                            attemptFn: async (candidateSlug) => {
                                existing.slug = candidateSlug;
                                return existing.save();
                            }
                        });

                        return res.status(200).json({
                            success: true,
                            data: restored,
                            message: 'Archived product restored successfully!'
                        });
                    }

                    await existing.save();

                    return res.status(200).json({
                        success: true,
                        data: existing,
                        message: 'Archived product restored successfully!'
                    });
                }

                // -------------------------------------------------
                // ACTIVE PRODUCT ALREADY EXISTS
                // -------------------------------------------------

                return res.status(400).json({
                    success: false,
                    error: 'A product with this barcode already exists in your shop.'
                });
            }
        }

        // =====================================================
        // CREATE NEW PRODUCT
        // =====================================================

        const product = await withUniqueSlug({
            baseName: cleanName,
            maxRetries: 5,
            attemptFn: (candidateSlug) => Product.create({
                shopId,
                name: cleanName,
                slug: candidateSlug,
                barcode: barcode ? String(barcode).trim() : null,
                category: category ? String(category).trim() : 'General',
                buyingPrice: safeBuyingPrice,
                price: numericPrice,
                stock: safeStock,
                unit: safeUnit,
                minStockLevel: safeMinStock,
                expiryDate: safeExpiryDate,
                image: finalImageUrl,
                status: 'active',
                createdBy: req.user._id
            })
        });

        return res.status(201).json({ success: true, data: product });

    } catch (error) {
        console.error('Add Product Error:', error);

        // -----------------------------------------------------
        // OTHER DUPLICATE KEY
        // -----------------------------------------------------

        if (error.code === 11000) {
            const field = Object.keys(error.keyPattern || {})
                .filter(key => key !== 'shopId')
                .join(', ') || 'unknown field';

            return res.status(400).json({
                success: false,
                error: `Duplicate value conflict on "${field}".`
            });
        }

        return res.status(500).json({ success: false, error: 'Failed to add product.' });
    }
};
// async function saveWithSlugRetry(doc, maxRetries = 5) {
//     for (let attempt = 0; attempt <= maxRetries; attempt++) {
//         try {
//             await doc.save();
//             return;
//         } catch (err) {
//             const conflictField = duplicateKeyField(err);
//             if (conflictField === 'slug' && attempt < maxRetries) {
//                 doc.slug = collisionSlug(doc.name, doc._id);
//                 continue;
//             }
//             throw err;
//         }
//     }
// }

// ─── GET PRODUCTS ─────────────────────────────────────────────────────────────
export const getProducts = async (req, res) => {
    try {
        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(parseInt(req.query.limit) || 100, 500);
        const skip = (page - 1) * limit;

        const products = await Product.find({ shopId: req.user.shopId, status: 'active' })
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        const total = await Product.countDocuments({ shopId: req.user.shopId, status: 'active' });

        res.status(200).json({
            success: true,
            data: products,
            meta: { total, page, pages: Math.ceil(total / limit) }
        });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error while fetching products.' });
    }
};

// ─── UPDATE PRODUCT ───────────────────────────────────────────────────────────
export const updateProduct = async (req, res) => {
    try {
        console.log("=== UPDATE PRODUCT DEBUG ===");
        console.log("req.file:", req.file); // මේක undefined ද බලන්න
        console.log("req.body:", req.body);
        console.log("============================");
        const { id } = req.params;
        const shopId = req.user.shopId;

        //  ARCHITECT FIX 2: Data Sanitization
        const updateData = { ...req.body, updatedBy: req.user._id };
        const providedImageUrl = req.body.imageUrl; // Frontend එකෙන් එවන පරණ URL එක

        // Mongoose Crash එක නවත්තන්න, raw body එකෙන් එන අවුල්සහගත image objects අයින් කරනවා
        delete updateData.image;
        delete updateData.imageUrl;

        //  ARCHITECT FIX 3: Strict Image Resolution
        if (req.file && req.file.path) {
            // අලුතෙන් ෆොටෝ එකක් අප්ලෝඩ් කරලා නම් ඒක ගන්නවා
            updateData.image = req.file.path;
        } else if (providedImageUrl && typeof providedImageUrl === 'string' && providedImageUrl.trim() !== '') {
            // අලුත් ෆොටෝ එකක් නැත්නම්, Frontend එකෙන් ආපු පරණ URL එකම (String එකක් නම් විතරක්) ගන්නවා
            updateData.image = providedImageUrl;
        }

        const existing = await Product.findById(id);
        if (!existing) {
            return res.status(404).json({ success: false, message: "Product not found" });
        }
        if (existing.shopId.toString() !== shopId.toString()) {
            return res.status(403).json({ success: false, message: "Unauthorized to edit this product" });
        }

        const product = await Product.findOneAndUpdate(
            { _id: id, shopId },
            { $set: updateData },
            //  FIX 3: Mongoose 9 Architect Standard - 'new: true' වෙනුවට මේක දාන්න
            { returnDocument: 'after', runValidators: true }
        );

        res.status(200).json({ success: true, data: product });
    } catch (error) {
        console.error("Update Product Error:", error);
        res.status(400).json({ success: false, error: error.message || 'Failed to update product.' });
    }
};

// =========================================================================
//  ARCHITECT HELPER: Extract EXACT Public ID from ANY Cloudinary URL
// මේකෙන් Version Tags, Sub-folders ඔක්කොම මඟහැරලා හරිම ID එක ගන්නවා
// =========================================================================
const getCloudinaryPublicId = (url) => {
    if (!url || !url.includes('cloudinary.com')) return null;
    try {
        const parts = url.split('/upload/');
        if (parts.length < 2) return null;

        let path = parts[1];
        // Remove version tag if exists (e.g., v1712345678/)
        if (path.match(/^v\d+\//)) {
            path = path.replace(/^v\d+\//, '');
        }
        // Remove file extension (.jpg, .png)
        return path.substring(0, path.lastIndexOf('.'));
    } catch (error) {
        return null;
    }
};

// ─── DELETE PRODUCT (Soft Delete) ────────────────────────────────────────────
export const deleteProduct = async (req, res) => {
    try {
        const { id } = req.params;
        const shopId = req.user.shopId;
        const product = await Product.findOne({ _id: id, shopId });

        if (!product) {
            return res.status(404).json({ success: false, message: "Product not found or unauthorized" });
        }

        //  FIX 1: Safely delete from Cloudinary using new Helper
        const publicId = getCloudinaryPublicId(product.image);
        if (publicId) {
            try {
                await cloudinary.uploader.destroy(publicId);
                console.log(`✅ Cloudinary Image Deleted: ${publicId}`);
            } catch (cloudErr) {
                console.error(`⚠️ Cloudinary Delete Failed:`, cloudErr.message);
            }
        }

        product.status = 'archived';
        await product.save();

        res.status(200).json({ success: true, message: "Product archived successfully" });
    } catch (error) {
        console.error("Delete Error:", error);
        res.status(500).json({ success: false, error: "Server error during deletion" });
    }
};

// ─── BULK ARCHIVE ─────────────────────────────────────────────────────────────
export const bulkArchiveProducts = async (req, res) => {
    try {
        const shopId = req.user.shopId;
        const products = await Product.find({ shopId, status: 'active' });

        if (products.length === 0) {
            return res.status(404).json({ success: false, message: "No active products to archive" });
        }

        //  FIX 2: Parallel image deletion (ගොඩක් බඩු තියෙද්දී වේගවත් කරන්න)
        const deletePromises = products.map(async (product) => {
            const publicId = getCloudinaryPublicId(product.image);
            if (publicId) {
                try {
                    await cloudinary.uploader.destroy(publicId);
                } catch (err) {
                    console.error(`⚠️ Cloudinary bulk delete failed for ${publicId}:`, err.message);
                }
            }
        });
        await Promise.all(deletePromises); // ඔක්කොම images එකපාර මකනවා

        const DEFAULT_IMAGE = 'https://placehold.co/150?text=No+Image';
        await Product.updateMany(
            { shopId, status: 'active' },
            { $set: { status: 'archived', image: DEFAULT_IMAGE } }
        );

        res.status(200).json({ success: true, message: `All ${products.length} products archived!` });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};

// ─── BULK UPLOAD (ZIP Images + Excel) ─────────────────────────────────────────
export const bulkUploadProducts = async (req, res) => {
    try {
        if (!req.files || !req.files.excel) {
            return res.status(400).json({ success: false, message: "Excel file is required" });
        }

        const shopId = req.user.shopId;
        const updatedBy = req.user._id;

        const DEFAULT_IMAGE = 'https://placehold.co/150?text=No+Image';

        // 1. Parse Excel from Buffer
        const workbook = xlsx.read(req.files.excel[0].buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const products = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

        if (!products || products.length === 0) {
            return res.status(400).json({ success: false, message: "Excel file is empty" });
        }

        //  NEW ARCHITECT LOGIC: Pre-fetch Slugs to avoid duplication
        const existingProductsForSlugs = await Product.find({ shopId }).select('slug');
        const existingSlugs = new Set(existingProductsForSlugs.map(p => p.slug).filter(Boolean));

        // ━━━ 🛡️ SMART PLAN LIMIT CHECK ━━━
        const currentCount = await Product.countDocuments({
            shopId: shopId,
            status: { $ne: 'archived' }
        });

        const effectivePlan = await getEffectivePlan(shopId);
        const limit = PLAN_FEATURES[effectivePlan]?.maxProducts || 500;

        if (limit !== Infinity) {
            const incomingBarcodes = products.map(rawProduct => {
                const cleanP = Object.keys(rawProduct).reduce((acc, key) => {
                    acc[key.toLowerCase().trim().replace(/\s+/g, '')] = rawProduct[key];
                    return acc;
                }, {});
                return cleanP['barcode'] ? String(cleanP['barcode']).trim() : null;
            }).filter(Boolean);

            const existingProducts = await Product.find({
                shopId: shopId,
                barcode: { $in: incomingBarcodes },
                status: { $ne: 'archived' }
            }).select('barcode');

            const existingBarcodeSet = new Set(existingProducts.map(p => p.barcode));

            let newInsertsCount = 0;
            products.forEach(rawProduct => {
                const cleanP = Object.keys(rawProduct).reduce((acc, key) => {
                    acc[key.toLowerCase().trim().replace(/\s+/g, '')] = rawProduct[key];
                    return acc;
                }, {});
                const barcodeVal = cleanP['barcode'] ? String(cleanP['barcode']).trim() : null;

                if (!barcodeVal || !existingBarcodeSet.has(barcodeVal)) {
                    newInsertsCount++;
                }
            });

            if ((currentCount + newInsertsCount) > limit) {
                return res.status(403).json({
                    success: false,
                    error: `Bulk upload blocked. Your plan allows max ${limit} active products. You have ${currentCount}. Excel contains ${newInsertsCount} new items.`
                });
            }
        }

        // ━━━ 🖼️ PROCESS ZIP IMAGES ━━━
        const imageMap = {};
        if (req.files.images) {
            try {
                const zip = new AdmZip(req.files.images[0].buffer);
                const zipEntries = zip.getEntries();
                zipEntries.forEach((entry) => {
                    if (!entry.isDirectory && !entry.entryName.includes('__MACOSX') && !entry.entryName.includes('.DS_Store')) {
                        const ext = entry.entryName.split('.').pop().toLowerCase();
                        if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
                            const fileName = entry.entryName.split('/').pop();
                            imageMap[fileName] = entry.getData();
                        }
                    }
                });
            } catch (error) {
                return res.status(400).json({ success: false, message: "Invalid ZIP format" });
            }
        }

        // ━━━ 🏷️ DYNAMIC CATEGORY SYNC ━━━
        const uniqueCategories = [...new Set(products.map(rawProduct => {
            const cleanP = Object.keys(rawProduct).reduce((acc, key) => {
                acc[key.toLowerCase().trim().replace(/\s+/g, '')] = rawProduct[key];
                return acc;
            }, {});
            return cleanP['category'] ? String(cleanP['category']).trim() : 'General';
        }))];

        try {
            const existingCategories = await Category.find({ shopId }).select('name');
            const existingCategoryNames = new Set(existingCategories.map(c => c.name.toLowerCase()));

            const newCategoriesToInsert = uniqueCategories
                .filter(cat => !existingCategoryNames.has(cat.toLowerCase()))
                .map(cat => ({
                    shopId,
                    name: cat,
                    status: 'active',
                    createdBy: updatedBy
                }));

            if (newCategoriesToInsert.length > 0) {
                await Category.insertMany(newCategoriesToInsert, { ordered: false });
                console.log(`✅ ${newCategoriesToInsert.length} new categories dynamically synced!`);
            }
        } catch (catError) {
            console.warn("⚠️ Category sync issue (Skipping to products):", catError.message);
        }

        // ━━━ 📑 BULK WRITE OPERATIONS ━━━
        const operations = [];
        const errorRows = [];
        let uploadedImageCount = 0;

        for (let i = 0; i < products.length; i++) {
            const rawProduct = products[i];
            const cleanP = Object.keys(rawProduct).reduce((acc, key) => {
                acc[key.toLowerCase().trim().replace(/\s+/g, '')] = rawProduct[key];
                return acc;
            }, {});

            if (!cleanP['name'] || cleanP['price'] === undefined) {
                errorRows.push({ row: i + 2, name: cleanP['name'] || 'Unknown', reason: 'Missing name or price' });
                continue;
            }

            //  SLUG UPGRADE: Safely Generate Unique Slug
            const rawName = cleanP['name'];
            const baseSlug = generateSafeSlug(rawName, `product-${Date.now()}-${i}`);
            let finalSlug = baseSlug;
            let suffix = 1;
            while (existingSlugs.has(finalSlug)) {
                finalSlug = `${baseSlug}-${suffix}`;
                suffix++;
            }
            existingSlugs.add(finalSlug);

            // ━━━ 🖼️ SMART IMAGE MATCHING ENGINE ━━━
            let imageUrl = cleanP['image'] || DEFAULT_IMAGE;
            let matchedBuffer = null;
            let matchedFileName = null;

            const exactImgName = cleanP['imagefilename'];
            const barcodeVal = cleanP['barcode'] ? String(cleanP['barcode']).trim() : null;
            const barcodeJpg = barcodeVal ? `${barcodeVal}.jpg` : null;
            const barcodePng = barcodeVal ? `${barcodeVal}.png` : null;

            const skuVal = cleanP['sku'] ? String(cleanP['sku']).trim() : null;
            const skuJpg = skuVal ? `${skuVal}.jpg` : null;
            const skuPng = skuVal ? `${skuVal}.png` : null;

            const normalizedProductName = cleanP['name']
                ? cleanP['name'].toLowerCase().replace(/[^a-z0-9]/g, '')
                : null;

            if (exactImgName && imageMap[exactImgName]) {
                matchedBuffer = imageMap[exactImgName];
                matchedFileName = exactImgName;
            } else if (barcodeVal && imageMap[barcodeJpg]) {
                matchedBuffer = imageMap[barcodeJpg];
                matchedFileName = barcodeJpg;
            } else if (barcodeVal && imageMap[barcodePng]) {
                matchedBuffer = imageMap[barcodePng];
                matchedFileName = barcodePng;
            } else if (skuVal && imageMap[skuJpg]) {
                matchedBuffer = imageMap[skuJpg];
                matchedFileName = skuJpg;
            } else if (skuVal && imageMap[skuPng]) {
                matchedBuffer = imageMap[skuPng];
                matchedFileName = skuPng;
            } else if (normalizedProductName) {
                const zipFileNames = Object.keys(imageMap);
                const fuzzyMatch = zipFileNames.find(file => {
                    const normalizedFile = file.split('.')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
                    return normalizedFile === normalizedProductName;
                });

                if (fuzzyMatch) {
                    matchedBuffer = imageMap[fuzzyMatch];
                    matchedFileName = fuzzyMatch;
                }
            }

            if (matchedBuffer) {
                try {
                    imageUrl = await uploadBufferToCloudinary(matchedBuffer, matchedFileName);
                    uploadedImageCount++;
                    delete imageMap[matchedFileName];
                } catch (imgError) {
                    console.error(`Failed to upload ${matchedFileName}`);
                }
            }

            const filter = barcodeVal
                ? { shopId, barcode: barcodeVal }
                : { _id: new mongoose.Types.ObjectId() };

            operations.push({
                updateOne: {
                    filter,
                    update: {
                        $set: {
                            shopId,
                            name: cleanP['name'],
                            barcode: barcodeVal,
                            sku: cleanP['sku'] ? String(cleanP['sku']) : undefined,
                            category: cleanP['category'] || 'General',
                            buyingPrice: Number(cleanP['buyingprice']) || 0,
                            price: Number(cleanP['price']) || 0,
                            stock: Number(cleanP['stock']) || 0,
                            minStockLevel: Number(cleanP['minstocklevel']) || 5,
                            image: imageUrl,
                            status: 'active',
                            unit: cleanP['unit'] || 'pcs',
                            updatedBy
                        },
                        $setOnInsert: {
                            slug: finalSlug // 👈 ASSIGN SLUG ONLY ON INSERT
                        }
                    },
                    upsert: true
                }
            });
        }

        const result = await Product.bulkWrite(operations, { ordered: false });

        res.status(200).json({
            success: true,
            message: `${operations.length} products processed.`,
            inserted: result.upsertedCount,
            updated: result.modifiedCount,
            imagesUploaded: uploadedImageCount,
            errors: errorRows
        });

    } catch (error) {
        console.error("Bulk Upload Error:", error);
        if (error.code === 11000) {
            return res.status(400).json({ success: false, error: "Duplicate barcode found." });
        }
        res.status(500).json({ success: false, error: 'Upload failed. Check server logs.' });
    }
};
// Cloudinary Stream Helper (මෙතනින් තමයි ZIP එකේ තියෙන ෆොටෝ කෙලින්ම Cloud එකට යන්නේ)
const uploadBufferToCloudinary = (buffer, filename) => {
    return new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
            { folder: 'nexiacore_products', public_id: filename.split('.')[0] },
            (error, result) => {
                if (result) resolve(result.secure_url);
                else reject(error);
            }
        );
        Readable.from(buffer).pipe(uploadStream);
    });
};

export const bulkUploadWithImages = async (req, res) => {
    try {
        if (!req.files || !req.files.excel) {
            return res.status(400).json({ success: false, message: "Excel file is required" });
        }

        const shopId = req.user.shopId;
        const updatedBy = req.user._id;

        // 1. Parse Excel from Buffer
        const workbook = xlsx.read(req.files.excel[0].buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const products = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

        if (!products || products.length === 0) {
            return res.status(400).json({ success: false, message: "Excel file is empty" });
        }

        // ━━━ 🛡️ SMART PLAN LIMIT CHECK (ඔයාගේ පරණ ලොජික් එක එහෙම්මම) ━━━
        const currentCount = await Product.countDocuments({
            $or: [{ shop: shopId }, { shopId: shopId }],
            status: { $ne: 'archived' }
        });

        // getEffectivePlan function එක උඩින් import කරලා තියෙන්න ඕනේ
        const effectivePlan = await getEffectivePlan(shopId);
        const limit = PLAN_FEATURES[effectivePlan]?.maxProducts || 500;

        if (limit !== Infinity) {
            const incomingBarcodes = products.map(rawProduct => {
                const cleanP = Object.keys(rawProduct).reduce((acc, key) => {
                    acc[key.toLowerCase().trim()] = rawProduct[key];
                    return acc;
                }, {});
                return cleanP['barcode'] ? String(cleanP['barcode']).trim() : null;
            }).filter(Boolean);

            const existingProducts = await Product.find({
                $or: [{ shop: shopId }, { shopId: shopId }],
                barcode: { $in: incomingBarcodes },
                status: { $ne: 'archived' }
            }).select('barcode');

            const existingBarcodeSet = new Set(existingProducts.map(p => p.barcode));

            let newInsertsCount = 0;
            products.forEach(rawProduct => {
                const cleanP = Object.keys(rawProduct).reduce((acc, key) => {
                    acc[key.toLowerCase().trim()] = rawProduct[key];
                    return acc;
                }, {});
                const barcodeVal = cleanP['barcode'] ? String(cleanP['barcode']).trim() : null;

                if (!barcodeVal || !existingBarcodeSet.has(barcodeVal)) {
                    newInsertsCount++;
                }
            });

            if ((currentCount + newInsertsCount) > limit) {
                return res.status(403).json({
                    success: false,
                    error: `Bulk upload blocked. Your plan allows max ${limit} active products. You have ${currentCount}. Excel contains ${newInsertsCount} new items.`
                });
            }
        }

        // ━━━ 🖼️ PROCESS ZIP IMAGES ━━━
        const imageMap = {};
        if (req.files.images) {
            try {
                const zip = new AdmZip(req.files.images[0].buffer);
                const zipEntries = zip.getEntries();
                zipEntries.forEach((entry) => {
                    if (!entry.isDirectory && !entry.entryName.includes('__MACOSX') && !entry.entryName.includes('.DS_Store')) {
                        const ext = entry.entryName.split('.').pop().toLowerCase();
                        if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
                            const fileName = entry.entryName.split('/').pop();
                            imageMap[fileName] = entry.getData();
                        }
                    }
                });
            } catch (error) {
                return res.status(400).json({ success: false, message: "Invalid ZIP format" });
            }
        }

        // ━━━ 🏷️ DYNAMIC CATEGORY SYNC ━━━
        // 1. Excel එකෙන් එන ඔක්කොම Categories වලින් Unique ඒවා විතරක් පෙරලා ගන්නවා
        const uniqueCategories = [...new Set(products.map(rawProduct => {
            const cleanP = Object.keys(rawProduct).reduce((acc, key) => {
                acc[key.toLowerCase().trim()] = rawProduct[key];
                return acc;
            }, {});
            return cleanP['category'] ? String(cleanP['category']).trim() : 'General';
        }))];

        try {
            // 2. දැනට DB එකේ මේ Shop එකට අදාළව තියෙන Categories ටික අරගන්නවා
            const existingCategories = await Category.find({ shopId }).select('name');
            const existingCategoryNames = new Set(existingCategories.map(c => c.name.toLowerCase()));

            // 3. දැනට නැති, අලුතෙන්ම ආපු Categories ටික වෙනම අරගන්නවා
            const newCategoriesToInsert = uniqueCategories
                .filter(cat => !existingCategoryNames.has(cat.toLowerCase()))
                .map(cat => ({
                    shopId,
                    name: cat,
                    status: 'active',
                    createdBy: updatedBy
                }));

            // 4. අලුත් ඒවා තියෙනවා නම් විතරක් එකපාර DB එකට Insert කරනවා (ordered: false නිසා Crash වෙන්නේ නෑ)
            if (newCategoriesToInsert.length > 0) {
                await Category.insertMany(newCategoriesToInsert, { ordered: false });
                console.log(`✅ ${newCategoriesToInsert.length} new categories dynamically synced!`);
            }
        } catch (catError) {
            // ⚠️ Exception Handling: Category Sync එකේ මොනවා හරි අවුලක් ගියත් Product Upload එක නවතින්නේ නෑ!
            console.warn("⚠️ Category sync issue (Skipping to products):", catError.message);
        }

        // ━━━ 📑 BULK WRITE OPERATIONS ━━━
        const operations = [];
        const errorRows = [];
        let uploadedImageCount = 0;

        for (let i = 0; i < products.length; i++) {
            const rawProduct = products[i];
            const cleanP = Object.keys(rawProduct).reduce((acc, key) => {
                acc[key.toLowerCase().trim()] = rawProduct[key];
                return acc;
            }, {});

            if (!cleanP['name'] || cleanP['price'] === undefined) {
                errorRows.push({ row: i + 2, name: cleanP['name'] || 'Unknown', reason: 'Missing name or price' });
                continue;
            }

            // ━━━ 🖼️ SMART IMAGE MATCHING ENGINE ━━━
            let imageUrl = cleanP['image'] || 'https://placehold.co/150?text=No+Image';
            let matchedBuffer = null;
            let matchedFileName = null;

            // 1. Exact Match (Excel එකේ නම දීලා තියෙනවා නම්)
            const exactImgName = cleanP['imagefilename'];

            // 2. Barcode Match (බාර්කෝඩ් එකෙන් ෆොටෝ එක නම් කරලා නම් - 479123.jpg)
            const barcodeVal = cleanP['barcode'] ? String(cleanP['barcode']).trim() : null;
            const barcodeJpg = barcodeVal ? `${barcodeVal}.jpg` : null;
            const barcodePng = barcodeVal ? `${barcodeVal}.png` : null;

            // 3. SKU Match (SKU-1001.jpg)
            const skuVal = cleanP['sku'] ? String(cleanP['sku']).trim() : null;
            const skuJpg = skuVal ? `${skuVal}.jpg` : null;
            const skuPng = skuVal ? `${skuVal}.png` : null;

            // 4. Normalized Name Match (coca-cola.jpg == Coca Cola)
            const normalizedProductName = cleanP['name']
                ? cleanP['name'].toLowerCase().replace(/[^a-z0-9]/g, '')
                : null;

            // Smart Search Logic
            if (exactImgName && imageMap[exactImgName]) {
                matchedBuffer = imageMap[exactImgName];
                matchedFileName = exactImgName;
            } else if (barcodeVal && imageMap[barcodeJpg]) {
                matchedBuffer = imageMap[barcodeJpg];
                matchedFileName = barcodeJpg;
            } else if (barcodeVal && imageMap[barcodePng]) {
                matchedBuffer = imageMap[barcodePng];
                matchedFileName = barcodePng;
            } else if (skuVal && imageMap[skuJpg]) {
                matchedBuffer = imageMap[skuJpg];
                matchedFileName = skuJpg;
            } else if (skuVal && imageMap[skuPng]) {
                matchedBuffer = imageMap[skuPng];
                matchedFileName = skuPng;
            } else if (normalizedProductName) {
                // Fuzzy Name Match: Check if any file in ZIP matches the normalized name
                const zipFileNames = Object.keys(imageMap);
                const fuzzyMatch = zipFileNames.find(file => {
                    const normalizedFile = file.split('.')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
                    return normalizedFile === normalizedProductName;
                });

                if (fuzzyMatch) {
                    matchedBuffer = imageMap[fuzzyMatch];
                    matchedFileName = fuzzyMatch;
                }
            }

            // අදාළ ෆොටෝ එකක් හම්බුණොත් Cloudinary යවනවා
            if (matchedBuffer) {
                try {
                    imageUrl = await uploadBufferToCloudinary(matchedBuffer, matchedFileName);
                    uploadedImageCount++;
                    // Memory එක ඉතුරු කරන්න අප්ලෝඩ් වුණු එක Map එකෙන් අයින් කරනවා
                    delete imageMap[matchedFileName];
                } catch (imgError) {
                    console.error(`Failed to upload ${matchedFileName}`);
                }
            }

            // const barcodeVal = cleanP['barcode'] ? String(cleanP['barcode']).trim() : null;
            const filter = barcodeVal
                ? { shopId, barcode: barcodeVal }
                : { _id: new mongoose.Types.ObjectId() };

            operations.push({
                updateOne: {
                    filter,
                    update: {
                        $set: {
                            shopId,
                            name: cleanP['name'],
                            barcode: barcodeVal,
                            sku: cleanP['sku'] ? String(cleanP['sku']) : undefined,
                            category: cleanP['category'] || 'General',
                            buyingPrice: Number(cleanP['buyingprice']) || 0,
                            price: Number(cleanP['price']) || 0,
                            stock: Number(cleanP['stock']) || 0,
                            minStockLevel: Number(cleanP['minstocklevel']) || 5,
                            image: imageUrl,
                            status: 'active',
                            unit: cleanP['unit'] || 'pcs',
                            updatedBy
                        }
                    },
                    upsert: true
                }
            });
        }

        const result = await Product.bulkWrite(operations, { ordered: false });

        res.status(200).json({
            success: true,
            message: `${operations.length} products processed.`,
            inserted: result.upsertedCount,
            updated: result.modifiedCount,
            imagesUploaded: uploadedImageCount,
            errors: errorRows
        });

    } catch (error) {
        console.error("Bulk Upload Error:", error);
        if (error.code === 11000) {
            return res.status(400).json({ success: false, error: "Duplicate barcode found." });
        }
        res.status(500).json({ success: false, error: 'Upload failed. Check server logs.' });
    }
};

// ─── EXPIRY ALERTS ────────────────────────────────────────────────────────────
export const getExpiryAlerts = async (req, res) => {
    try {
        const nextWeek = new Date();
        nextWeek.setDate(nextWeek.getDate() + 7);

        const expiringProducts = await Product.find({
            shopId: req.user.shopId,
            status: 'active',
            expiryDate: { $lte: nextWeek, $ne: null }
        }).sort({ expiryDate: 1 }).lean();

        res.status(200).json({ success: true, data: expiringProducts });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Failed to fetch expiry alerts.' });
    }
};

// ─── APPLY DISCOUNT (YELLOW STICKER / AUTO-SPLIT SYSTEM) ─────────────────────
export const applyDiscount = async (req, res) => {
    // 🚀 PRO FIX: Start MongoDB Transaction for Data Integrity
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const { id } = req.params;
        const { percentage } = req.body;
        const shopId = req.user.shopId;

        if (percentage === undefined || percentage < 0 || percentage > 100) {
            return res.status(400).json({ success: false, error: 'Invalid discount percentage.' });
        }

        const product = await Product.findOne({ _id: id, shopId }).session(session);
        if (!product) {
            return res.status(404).json({ success: false, error: 'Product not found.' });
        }

        // Handle Discount Removal / Reset
        if (percentage === 0) {
            product.discount = { isActive: false, percentage: 0, discountedPrice: 0 };
            product.expiryDiscountApplied = false;
            await product.save({ session });
            await session.commitTransaction();
            session.endSession();
            return res.status(200).json({ success: true, data: product });
        }

        const discountedPrice = Math.round(product.price - (product.price * (percentage / 100)));

        if (discountedPrice < product.buyingPrice) {
            return res.status(400).json({
                success: false,
                error: `Blocked: Discounted price (Rs.${discountedPrice}) is below buying cost (Rs.${product.buyingPrice}). Reduce the discount.`
            });
        }

        // 🚀 PRO FIX: Prevent infinite clearance loops
        // If the product is ALREADY a clearance item, just update its discount
        if (product.name.startsWith('[CLEARANCE]')) {
            product.discount = { isActive: true, percentage, discountedPrice };
            product.expiryDiscountApplied = true;
            product.updatedBy = req.user._id;
            await product.save({ session });

            await session.commitTransaction();
            session.endSession();
            return res.status(200).json({ success: true, data: product });
        }

        // ─────────────────────────────────────────────────────────────
        // 🛠️ THE YELLOW STICKER SYSTEM: SPLIT THE PRODUCT
        // ─────────────────────────────────────────────────────────────

        // 1. Create the New Clearance Product Clone
        const clearanceProduct = new Product({
            shopId: product.shopId,
            name: `[CLEARANCE] ${product.name}`,
            sku: product.sku ? `CLR-${product.sku}` : `CLR-${product._id.toString().substring(0, 8)}`,
            barcode: product.barcode ? `CLR-${product.barcode}` : `CLR-${product._id.toString().substring(0, 8)}`,
            category: product.category,
            buyingPrice: product.buyingPrice,
            price: product.price,
            discount: {
                isActive: true,
                percentage,
                discountedPrice
            },
            expiryDiscountApplied: true,
            stock: product.stock, // Move ALL current expiring stock to this new item
            unit: product.unit,
            minStockLevel: 0, // No low stock alerts for clearance items!
            expiryDate: product.expiryDate, // Keep the expiry date here
            expiryThreshold: product.expiryThreshold,
            status: 'active',
            image: product.image,
            createdBy: req.user._id,
            updatedBy: req.user._id
        });

        await clearanceProduct.save({ session });

        // 2. Clean up the Original Product for the next GRN
        product.stock = 0; // Stock has been moved to clearance
        product.expiryDate = null; // Remove expiry so it disappears from alerts
        product.expiryDiscountApplied = false; // Reset state
        product.discount = { isActive: false, percentage: 0, discountedPrice: 0 };
        product.updatedBy = req.user._id;

        await product.save({ session });

        // Commit both changes together
        await session.commitTransaction();
        session.endSession();

        res.status(200).json({
            success: true,
            message: 'Clearance batch created successfully!',
            data: clearanceProduct
        });

    } catch (error) {
        // Rollback all changes if anything fails
        await session.abortTransaction();
        session.endSession();

        console.error("Apply Discount Error:", error);

        // Handle unique constraint error (e.g., CLR- barcode already exists)
        if (error.code === 11000) {
            return res.status(400).json({
                success: false,
                error: 'A clearance batch for this product already exists. Please sell or clear it first.'
            });
        }

        res.status(500).json({ success: false, error: 'Server error while generating clearance batch.' });
    }
};

// =========================================================================
// 🔍 SMART BARCODE LOOKUP (OPEN FOOD FACTS API)
// =========================================================================
export const lookupBarcode = async (req, res) => {
    try {
        const { barcode } = req.params;
        const shopId = req.user.shopId;

        // 1. Validate barcode (Basic check for 8-14 digit formats like EAN-8, EAN-13, UPC)
        const cleanBarcode = barcode?.trim().replace(/\D/g, '');
        if (!cleanBarcode || cleanBarcode.length < 8 || cleanBarcode.length > 14) {
            return res.status(400).json({ success: false, message: "Invalid barcode format" });
        }

        // 2. Check if already exists in THIS shop's inventory
        const existing = await Product.findOne({
            shopId: shopId,
            barcode: cleanBarcode
        }).select('name category price image status');

        if (existing && existing.status === 'active') {
            return res.status(200).json({
                success: true,
                source: 'existing',
                alreadyExists: true,
                product: { name: existing.name, category: existing.category },
                message: 'This product already exists in your inventory'
            });
        }

        // 3. Fetch from Open Food Facts API
        const apiUrl = `https://world.openfoodfacts.org/api/v2/product/${cleanBarcode}.json`;
        let offData = null;

        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 5000); // 5s timeout

            const response = await fetch(apiUrl, {
                signal: controller.signal,
                headers: {
                    'User-Agent': 'NexiaCore-POS/1.0 (nexiacore.lk contact@nexiacore.lk)'
                }
            });
            clearTimeout(timeout);

            const data = await response.json();
            if (data.status === 1 && data.product) {
                offData = data.product;
            }
        } catch (fetchError) {
            console.log(`OFF API timeout or error for barcode: ${cleanBarcode}`);
        }

        // 4. Parse and normalize the response if found
        if (offData) {
            const rawName = offData.product_name || offData.product_name_en || offData.product_name_fr || null;
            const brand = offData.brands?.split(',')[0]?.trim() || null;

            let displayName = rawName || '';
            if (brand && rawName && !rawName.toLowerCase().includes(brand.toLowerCase())) {
                displayName = `${brand} ${rawName}`;
            }
            if (offData.quantity) {
                displayName = `${displayName} ${offData.quantity}`.trim();
            }

            // =========================================================================
            //  NEXIACORE GLOBAL CATEGORY MAPPING ENGINE (SRI LANKAN MARKET)
            // =========================================================================
            const categoryMap = {
                // 🛒 1. SUPERMARKET & GROCERY
                'instant-noodles': 'Instant Food', 'noodles': 'Instant Food', 'pasta': 'Instant Food', 'macaroni': 'Instant Food',
                'biscuits': 'Snacks & Biscuits', 'chocolates': 'Snacks & Biscuits', 'snacks': 'Snacks & Biscuits', 'chips': 'Snacks & Biscuits', 'candy': 'Snacks & Biscuits', 'sweets': 'Snacks & Biscuits',
                'beverages': 'Beverages', 'soft-drinks': 'Beverages', 'juices': 'Beverages', 'waters': 'Beverages', 'energy-drinks': 'Beverages', 'cordials': 'Beverages',
                'coffees': 'Tea & Coffee', 'teas': 'Tea & Coffee',
                'milk': 'Dairy & Eggs', 'dairy': 'Dairy & Eggs', 'cheeses': 'Dairy & Eggs', 'yogurts': 'Dairy & Eggs', 'butter': 'Dairy & Eggs', 'margarine': 'Dairy & Eggs',
                'rice': 'Rice & Grains', 'cereals': 'Rice & Grains', 'grains': 'Rice & Grains', 'dhal': 'Rice & Grains', 'lentils': 'Rice & Grains',
                'flour': 'Baking & Cooking', 'baking': 'Baking & Cooking', 'sugar': 'Baking & Cooking',
                'breads': 'Bakery', 'cakes': 'Bakery', 'pastries': 'Bakery', 'buns': 'Bakery',
                'soaps': 'Personal Care', 'toothpastes': 'Personal Care', 'shampoos': 'Personal Care', 'cosmetics': 'Personal Care', 'deodorants': 'Personal Care', 'hair-care': 'Personal Care', 'perfumes': 'Personal Care',
                'detergents': 'Household & Cleaning', 'cleaning': 'Household & Cleaning', 'dishwashing': 'Household & Cleaning', 'air-fresheners': 'Household & Cleaning', 'tissues': 'Household & Cleaning',
                'baby-foods': 'Baby Products', 'diapers': 'Baby Products', 'baby-care': 'Baby Products',
                'cooking-oils': 'Condiments & Spices', 'condiments': 'Condiments & Spices', 'spices': 'Condiments & Spices', 'sauces': 'Condiments & Spices', 'salt': 'Condiments & Spices', 'vinegar': 'Condiments & Spices',
                'frozen': 'Frozen Foods', 'ice-cream': 'Frozen Foods', 'frozen-meat': 'Frozen Foods',
                'meat': 'Meat & Fish', 'fish': 'Meat & Fish', 'seafood': 'Meat & Fish', 'poultry': 'Meat & Fish', 'chicken': 'Meat & Fish',
                'canned': 'Canned Foods', 'preserves': 'Canned Foods', 'jam': 'Canned Foods',
                'pet-food': 'Pet Care', 'dog-food': 'Pet Care', 'cat-food': 'Pet Care',
                'fruits': 'Fruits & Vegetables', 'vegetables': 'Fruits & Vegetables',

                // 💊 2. PHARMACY & HEALTHCARE
                'medicines': 'OTC Medicines', 'painkillers': 'OTC Medicines', 'syrup': 'OTC Medicines', 'tablets': 'OTC Medicines', 'capsules': 'OTC Medicines',
                'vitamins': 'Vitamins & Supplements', 'supplements': 'Vitamins & Supplements', 'protein': 'Vitamins & Supplements', 'nutrition': 'Vitamins & Supplements',
                'first-aid': 'First Aid', 'bandages': 'First Aid', 'plasters': 'First Aid', 'antiseptic': 'First Aid',
                'medical-devices': 'Medical Devices', 'thermometers': 'Medical Devices', 'meters': 'Medical Devices',
                'skincare': 'Skincare & Dermatology', 'sunscreen': 'Skincare & Dermatology', 'lotion': 'Skincare & Dermatology', 'ointments': 'Skincare & Dermatology',

                // 💻 3. ELECTRONICS & IT
                'mobile': 'Mobile Phones & Tabs', 'phone': 'Mobile Phones & Tabs', 'tablet': 'Mobile Phones & Tabs', 'smartphone': 'Mobile Phones & Tabs',
                'laptop': 'Computers & Laptops', 'computer': 'Computers & Laptops', 'desktop': 'Computers & Laptops',
                'accessories': 'Tech Accessories', 'charger': 'Tech Accessories', 'cable': 'Tech Accessories', 'earphones': 'Tech Accessories', 'headphones': 'Tech Accessories', 'powerbank': 'Tech Accessories', 'pendrive': 'Tech Accessories',
                'appliance': 'Home Appliances', 'tv': 'Home Appliances', 'television': 'Home Appliances', 'fridge': 'Home Appliances', 'fan': 'Home Appliances', 'blender': 'Home Appliances', 'washing-machine': 'Home Appliances',
                'audio': 'Audio & Video', 'speaker': 'Audio & Video',
                'gaming': 'Gaming', 'console': 'Gaming',
                'networking': 'Networking', 'router': 'Networking',

                // 👗 4. CLOTHING & FASHION
                'mens-wear': 'Men\'s Wear', 'shirt': 'Men\'s Wear', 't-shirt': 'Men\'s Wear', 'trousers': 'Men\'s Wear', 'denim': 'Men\'s Wear',
                'womens-wear': 'Women\'s Wear', 'dress': 'Women\'s Wear', 'skirt': 'Women\'s Wear', 'saree': 'Women\'s Wear', 'blouse': 'Women\'s Wear',
                'kids-wear': 'Kids\' Wear', 'baby-clothes': 'Kids\' Wear',
                'shoes': 'Footwear', 'footwear': 'Footwear', 'slippers': 'Footwear', 'sneakers': 'Footwear', 'sandals': 'Footwear',
                'bags': 'Bags & Wallets', 'wallet': 'Bags & Wallets', 'backpack': 'Bags & Wallets',
                'jewelry': 'Jewelry & Watches', 'watch': 'Jewelry & Watches',
                'activewear': 'Activewear', 'gym-wear': 'Activewear',

                // 🍔 5. RESTAURANT & CAFE (For Excel imports / POS Menus)
                'appetizers': 'Appetizers', 'snacks-food': 'Appetizers',
                'main-course': 'Main Course', 'rice-curry': 'Main Course', 'fried-rice': 'Main Course', 'kottu': 'Main Course', 'noodles-dish': 'Main Course',
                'fast-food': 'Fast Food', 'burger': 'Fast Food', 'pizza': 'Fast Food', 'sandwiches': 'Fast Food', 'submarine': 'Fast Food',
                'desserts': 'Desserts', 'pudding': 'Desserts', 'watalappan': 'Desserts',
                'hot-beverage': 'Hot Beverages', 'coffee-drink': 'Hot Beverages', 'tea-drink': 'Hot Beverages',
                'cold-beverage': 'Cold Beverages', 'mocktails': 'Cold Beverages', 'milkshake': 'Cold Beverages'
            };

            let mappedCategory = 'General';
            const tags = offData.categories_tags || [];
            for (const tag of tags) {
                const key = tag.replace('en:', '').toLowerCase();
                for (const [pattern, category] of Object.entries(categoryMap)) {
                    if (key.includes(pattern)) {
                        mappedCategory = category;
                        break;
                    }
                }
                if (mappedCategory !== 'General') break;
            }

            const imageUrl = offData.image_front_small_url || offData.image_front_url || null;

            return res.status(200).json({
                success: true,
                source: 'openfoodfacts',
                alreadyExists: false,
                product: {
                    name: displayName || `Product ${cleanBarcode}`,
                    brand: brand || '',
                    category: mappedCategory,
                    image: imageUrl,
                    barcode: cleanBarcode,
                    quantity: offData.quantity || ''
                },
                message: 'Product found'
            });
        }

        // 5. Not found in database
        return res.status(200).json({
            success: true,
            source: 'not_found',
            alreadyExists: false,
            product: {
                name: '', brand: '', category: 'General', image: null, barcode: cleanBarcode
            },
            message: 'Product not found in database. Please enter details manually.'
        });

    } catch (error) {
        console.error("Barcode Lookup Error:", error);
        res.status(500).json({ success: false, message: 'Server error during lookup' });
    }
};

// =========================================================================
// 🛠️ INTERNAL HELPERS FOR GOOGLE DRIVE URL CONVERSION & UPLOAD
// =========================================================================

// =========================================================================
// 🚀 URL CONVERTER & UPLOADER HELPERS (Fixed Missing Fallback)
// =========================================================================

const convertToDirectUrl = (url) => {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();

    // Google Drive URL Formats
    const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (driveMatch) return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;

    const driveOpen = trimmed.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
    if (driveOpen) return `https://drive.google.com/uc?export=download&id=${driveOpen[1]}`;

    // Dropbox URL Format
    if (trimmed.includes('dropbox.com')) {
        try {
            const dbUrl = new URL(trimmed);
            dbUrl.hostname = 'dl.dropboxusercontent.com';
            dbUrl.searchParams.set('dl', '1');
            return dbUrl.toString();
        } catch (error) {
            return null;
        }
    }

    //  FIX 3: THE MISSING FALLBACK! 
    // සාමාන්‍ය ලින්ක් එකක් (උදා: https://image.com/pic.jpg) ආවොත් ඒක ඒ විදිහටම Return කරන්න ඕනේ!
    if (trimmed.startsWith('http')) return trimmed;

    return null;
};

const downloadAndUploadToCloudinary = (url, productName, shopId) => {
    return new Promise((resolve) => {
        try {
            const directUrl = convertToDirectUrl(url);
            if (!directUrl) { resolve(null); return; }

            // 🛡️ SECURITY FIX 1: Exact or valid subdomain SSRF check (Domain-boundary awareness)
            try {
                const ALLOWED_HOSTS = [
                    'drive.google.com', 'dropbox.com', 'dl.dropboxusercontent.com',
                    'res.cloudinary.com', 'images.unsplash.com', 'firebasestorage.googleapis.com'
                ];
                const parsed = new URL(directUrl);

                const isAllowedHost = (hostname, allowedHosts) =>
                    allowedHosts.some(h => hostname === h || hostname.endsWith(`.${h}`));

                if (!isAllowedHost(parsed.hostname, ALLOWED_HOSTS)) {
                    console.warn(`[Security Alert] Blocked unauthorized URL fetch attempt for host: ${parsed.hostname}`);
                    return resolve(null);
                }
            } catch (err) {
                return resolve(null);
            }

            cloudinary.uploader.upload(directUrl, {
                folder: `smart-pos-products/${shopId}`,
                public_id: `${Date.now()}_${productName.replace(/\s+/g, '_').slice(0, 30)}`,
                resource_type: 'image',
                timeout: 60000,
                transformation: [
                    { width: 500, height: 500, crop: 'limit' },
                    { quality: 'auto', fetch_format: 'auto' }
                ]
            }, (error, result) => {
                if (error) {
                    console.warn(`[Cloudinary URL Upload] Failed for "${productName}":`, error.message);
                    resolve(null);
                } else {
                    resolve(result.secure_url);
                }
            });
        } catch (error) {
            console.warn(`[Image Fetch] Failed for "${productName}":`, error.message);
            resolve(null);
        }
    });
};

// =========================================================================
// 🚀 MAIN EXCEL BULK UPLOAD CONTROLLER
// =========================================================================

export const bulkUploadFromExcel = async (req, res) => {
    try {
        // 🛡️ Strict auth check for shopId
        if (!req.user || !req.user.shopId) {
            return res.status(401).json({ success: false, error: 'Unauthorized access: Shop identity verification failed.' });
        }

        // STEP 1: Validate file
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({ success: false, error: 'Please upload an Excel file (.xlsx or .csv)' });
        }

        // 🛡️ Magic-bytes validation to block disguised malware
        const type = await fileTypeFromBuffer(req.file.buffer);
        if (type && !['xlsx', 'xls', 'zip'].includes(type.ext)) {
            console.warn(`[Security Alert] Malicious file detected. Fake extension used by user: ${req.user._id}`);
            return res.status(400).json({ success: false, error: 'Invalid binary file detected. Security restriction applied.' });
        }

        // STEP 2: Parse Excel
        let rawRows = [];
        try {
            const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
            const sheetName = workbook.SheetNames[0];
            if (!sheetName) throw new Error('No sheets found in workbook.');
            rawRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' });
        } catch (error) {
            console.error('Excel Parse Error:', error);
            return res.status(400).json({ success: false, error: 'Invalid Excel file format. Please use the exact template provided.' });
        }

        if (rawRows.length === 0) return res.status(400).json({ success: false, error: 'Excel file is empty.' });
        if (rawRows.length > 1000) return res.status(400).json({ success: false, error: 'Max 1000 products per upload.' });

        // STEP 3: Normalize columns
        const rows = rawRows.map(row => {
            const n = {};
            for (const [key, val] of Object.entries(row)) {
                n[key.toLowerCase().trim().replace(/\s+/g, '')] = val;
            }
            return n;
        });

        //  Preload existing products: needed for barcode auto-fill, slug preservation,
        // and slug uniqueness across the whole shop (not just this batch).
        const existingProducts = await Product.find({ shopId: req.user.shopId }).select('name barcode slug');

        const nameToBarcodeMap = new Map();
        const barcodeToSlugMap = new Map(); // barcode -> existing slug ('' / null if not yet set)
        const usedSlugs = new Set();

        existingProducts.forEach(p => {
            if (p.name && p.barcode) {
                nameToBarcodeMap.set(p.name.toLowerCase().trim(), p.barcode);
            }
            if (p.barcode) {
                barcodeToSlugMap.set(p.barcode, p.slug || null);
            }
            if (p.slug) {
                usedSlugs.add(p.slug);
            }
        });

        // STEP 4: Validate rows, auto-generate barcodes, resolve slugs
        const validRows = [];
        const errorRows = [];

        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const rowNum = i + 2;

            if (!row.name || String(row.name).trim().length < 2) {
                errorRows.push({ row: rowNum, name: row.name || '(empty)', error: 'Name is required' });
                continue;
            }

            const price = parseFloat(row.price);
            if (isNaN(price) || price <= 0) {
                errorRows.push({ row: rowNum, name: row.name, error: 'Valid selling price required' });
                continue;
            }

            const buyingPrice = parseFloat(row.buyingprice || 0);

            // Smart Excel serial-date converter
            let parsedDate = null;
            if (row.expirydate) {
                const dateVal = row.expirydate;
                if (!isNaN(dateVal) && Number(dateVal) > 20000) {
                    const excelDays = Number(dateVal);
                    parsedDate = new Date(Math.round((excelDays - 25569) * 86400 * 1000));
                } else {
                    parsedDate = new Date(dateVal);
                }
            }
            const validExpiryDate = (parsedDate && !isNaN(parsedDate.getTime())) ? parsedDate : null;

            let finalBarcode = row.barcode ? String(row.barcode).trim() : null;

            if (!finalBarcode) {
                const cleanNameForLookup = String(row.name).trim().toLowerCase();
                if (nameToBarcodeMap.has(cleanNameForLookup)) {
                    finalBarcode = nameToBarcodeMap.get(cleanNameForLookup);
                } else {
                    const uniqueId = crypto.randomUUID().split('-')[0].toUpperCase();
                    finalBarcode = `840-${uniqueId}-${String(i).padStart(4, '0')}`;
                }
            }

            const cleanName = String(row.name).trim();

            //  Slug resolution: preserve an existing slug, backfill a missing one,
            // or generate fresh for a brand-new product — never overwrite blindly.
            let resolvedSlug;
            if (barcodeToSlugMap.has(finalBarcode)) {
                const existingSlug = barcodeToSlugMap.get(finalBarcode);
                resolvedSlug = existingSlug || generateUniqueSlugForBulk(cleanName, usedSlugs);
            } else {
                resolvedSlug = generateUniqueSlugForBulk(cleanName, usedSlugs);
            }

            validRows.push({
                rowNum,
                name: cleanName,
                barcode: finalBarcode,
                sku: row.sku ? String(row.sku).trim() : null,
                category: row.category ? String(row.category).trim() : 'General',
                buyingPrice: isNaN(buyingPrice) ? 0 : buyingPrice,
                price,
                stock: Math.max(0, parseInt(row.stock) || 0),
                unit: VALID_UNITS.includes(row.unit) ? row.unit : 'pcs',
                minStockLevel: parseInt(row.minstocklevel || row.minstock || 10) || 10,
                expiryDate: validExpiryDate,
                imageUrl: row.imageurl || row.image || null,
                slug: resolvedSlug
            });
        }

        if (validRows.length === 0) {
            return res.status(400).json({ success: false, error: 'No valid products found to process.', errorRows });
        }

        const uniqueCategories = [...new Set(validRows.map(r => r.category))];
        
        if (uniqueCategories.length > 0) {
            try {
                const categoryOps = uniqueCategories.map(catName => ({
                    updateOne: {
                        filter: { shopId: req.user.shopId, name: catName },
                        update: { $setOnInsert: { shopId: req.user.shopId, name: catName, status: 'active' } },
                        upsert: true
                    }
                }));
                // එක පාර DB එකට ගහනවා (Ordered: false නිසා එකක් අවුල් ගියත් අනිත් ඒවා සේව් වෙනවා)
                await Category.bulkWrite(categoryOps, { ordered: false });
                console.log(`[Bulk Upload] Successfully verified/upserted ${uniqueCategories.length} categories.`);
            } catch (catErr) {
                console.error('[Bulk Upload] Category BulkWrite Error:', catErr);
            }
        }

        //  Subscription plan limit check
        const currentCount = await Product.countDocuments({
            shopId: req.user.shopId,
            status: { $ne: 'archived' }
        });

        const effectivePlan = await getEffectivePlan(req.user.shopId);
        const limit = PLAN_FEATURES[effectivePlan]?.maxProducts || 500;

        if (limit !== Infinity) {
            const incomingBarcodes = validRows.map(r => r.barcode).filter(Boolean);
            const existingActiveProducts = await Product.find({
                shopId: req.user.shopId,
                barcode: { $in: incomingBarcodes },
                status: { $ne: 'archived' }
            }).select('barcode');

            const existingBarcodeSet = new Set(existingActiveProducts.map(p => p.barcode));
            let newInsertsCount = 0;

            validRows.forEach(row => {
                if (!row.barcode || !existingBarcodeSet.has(row.barcode)) {
                    newInsertsCount++;
                }
            });

            if ((currentCount + newInsertsCount) > limit) {
                return res.status(403).json({
                    success: false,
                    error: `Bulk upload blocked. Your plan allows max ${limit} active products. You have ${currentCount}. Excel contains ${newInsertsCount} new items.`
                });
            }
        }

        // STEP 5: Process images in parallel with SMART CACHE & Timeout Guard
        const CONCURRENCY = 5; // Speed එක ටිකක් වැඩි කරමු (3 ඉඳන් 5ට)
        const rowsWithImages = [...validRows];
        const MAX_PROCESSING_TIME = 50 * 1000;
        const startTime = Date.now();
        let timeLimitReached = false;

        // 🌟 ARCHITECT FIX: Image Promise Cache
        // එකම URL එක දෙපාරක් ආවොත්, ආයෙත් Upload කරන්නේ නැතුව කලින් එකේම Result එක ගන්නවා
        const imageUploadCache = new Map();

        for (let i = 0; i < rowsWithImages.length; i += CONCURRENCY) {
            if (Date.now() - startTime > MAX_PROCESSING_TIME) {
                console.warn('[Bulk Upload] Time limit reached. Skipping remaining images to prevent timeout.');
                timeLimitReached = true;
                break;
            }

            const batch = rowsWithImages.slice(i, i + CONCURRENCY);
            
            await Promise.all(
                batch.map(async (row) => {
                    if (row.imageUrl) {
                        try {
                            // URL එක කලින් ඇවිත් තියෙනවද බලනවා (Cache Hit)
                            if (imageUploadCache.has(row.imageUrl)) {
                                // කලින් Upload වුණු එකේ Cloudinary ලින්ක් එක කෙලින්ම අරගන්නවා
                                row.processedImageUrl = await imageUploadCache.get(row.imageUrl);
                            } else {
                                // අලුත් URL එකක් නම්, Upload වෙන්න දාලා ඒ Promise එක Cache එකේ සේව් කරනවා
                                const uploadPromise = downloadAndUploadToCloudinary(
                                    row.imageUrl,
                                    row.name,
                                    req.user.shopId.toString()
                                );
                                
                                imageUploadCache.set(row.imageUrl, uploadPromise);
                                row.processedImageUrl = await uploadPromise;
                            }
                        } catch (imgError) {
                            console.error(`[Bulk Upload] Image upload failed for "${row.name}":`, imgError.message);
                            row.processedImageUrl = null;
                            // Error එකක් ආවොත් Cache එකෙන් අයින් කරනවා, එතකොට ඊළඟ වාරේ ආයෙත් Try කරන්න පුළුවන්
                            imageUploadCache.delete(row.imageUrl);
                        }
                    }
                })
            );
        }

        // STEP 6: Build MongoDB bulkWrite operations
        const operations = rowsWithImages.map(row => {
            const updateDoc = {
                $set: {
                    shopId: req.user.shopId,
                    name: row.name,
                    barcode: row.barcode,
                    category: row.category,
                    buyingPrice: row.buyingPrice,
                    price: row.price,
                    stock: row.stock,
                    unit: row.unit,
                    minStockLevel: row.minStockLevel,
                    expiryDate: row.expiryDate,
                    status: 'active',
                    updatedBy: req.user._id
                },
                $setOnInsert: {}
            };

            if (row.sku) {
                updateDoc.$set.sku = row.sku;
            } else {
                updateDoc.$unset = { sku: '' }; // truly omit the field
            }

            if (row.processedImageUrl) {
                updateDoc.$set.image = row.processedImageUrl;
            } else {
                updateDoc.$setOnInsert.image = DEFAULT_IMAGE;
            }

            //  Slug placement: backfill via $set only when the matched product exists
            // but has no slug yet; otherwise assign via $setOnInsert so a brand-new
            // upsert gets one but an existing product's slug is never overwritten.
            const existingSlugForBarcode = barcodeToSlugMap.get(row.barcode);
            if (barcodeToSlugMap.has(row.barcode)) {
                if (!existingSlugForBarcode) {
                    updateDoc.$set.slug = row.slug;
                }
            } else {
                updateDoc.$setOnInsert.slug = row.slug;
            }

            if (Object.keys(updateDoc.$setOnInsert).length === 0) {
                delete updateDoc.$setOnInsert;
            }

            return {
                updateOne: {
                    filter: { shopId: req.user.shopId, barcode: row.barcode },
                    update: updateDoc,
                    upsert: true
                }
            };
        });

        // STEP 7: Execute with automatic slug-conflict self-healing.
        // See Product.bulkWriteWithSlugRetry for why this replaces a plain bulkWrite() call —
        // it recovers partial success instead of discarding the whole batch on one bad row.
        const { upsertedCount, modifiedCount, unresolvedErrors } =
            await Product.bulkWriteWithSlugRetry(operations, rowsWithImages, usedSlugs, 3);

        unresolvedErrors.forEach(err => {
            const row = rowsWithImages[err.rowIndex];
            errorRows.push({
                row: row?.rowNum ?? '(unknown)',
                name: row?.name ?? '(unknown)',
                error: err.code === 11000
                    ? 'Duplicate value conflict (barcode/SKU) — skipped.'
                    : err.message
            });
        });

        return res.status(200).json({
            success: true,
            message: `${validRows.length - unresolvedErrors.length} products processed.`,
            results: {
                total: rawRows.length,
                processed: validRows.length,
                inserted: upsertedCount,
                updated: modifiedCount,
                imagesUploaded: rowsWithImages.filter(r => r.processedImageUrl).length,
                imagesFailed: rowsWithImages.filter(r => r.imageUrl && !r.processedImageUrl).length,
                timeLimitReached, //  Exporting flag to frontend
                skipped: errorRows.length,
                errorRows: errorRows.slice(0, 20)
            }
        });

    } catch (error) {
        console.error('Bulk Upload Error:', error);
        if (error.code === 11000) {
            const field = Object.keys(error.keyPattern || {}).filter(k => k !== 'shopId').join(', ') || 'unknown field';
            return res.status(400).json({
                success: false,
                error: `Duplicate value conflict on "${field}". Check your Excel for repeated entries in that column.`
            });
        }
        res.status(500).json({ success: false, error: 'Server error during upload.' });
    }
};