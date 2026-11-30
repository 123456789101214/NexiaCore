import mongoose from 'mongoose';
import Shop from '../models/Shop.js';
import Product from '../models/Product.js'; // CRITICAL: Must import
import User from '../models/User.js';       // CRITICAL: Must import
import { PLAN_FEATURES, getEffectivePlan } from '../middleware/planMiddleware.js';

const MAX_REGISTRATION_ATTEMPTS = 3;

// @desc  Register a new Shop + Owner (SaaS Entry Point)
export const registerShop = async (req, res) => {
    const { shopName, ownerName, email, password, phone, planName } = req.body;

    if (!shopName?.trim()) {
        return res.status(400).json({ success: false, error: 'Shop name is required' });
    }

    const SELF_SERVE_PLANS = ['free', 'starter', 'pro'];
    const requestedPlan = planName ? String(planName).toLowerCase() : null;

    if (requestedPlan && !SELF_SERVE_PLANS.includes(requestedPlan)) {
        return res.status(400).json({ success: false, error: 'Invalid plan selected' });
    }

    let lastError;

    for (let attempt = 1; attempt <= MAX_REGISTRATION_ATTEMPTS; attempt++) {
        // Pick a slug candidate BEFORE opening the transaction — it's a
        // plain read with no locks held, so redoing it on retry is cheap.
        const slug = await Shop.generateUniqueSlug(shopName);

        const session = await mongoose.startSession();
        session.startTransaction();

        try {
            // 1. Check if email already exists
            const userExists = await User.findOne({ email }).session(session);
            if (userExists) {
                await session.abortTransaction();
                session.endSession();
                return res.status(400).json({ success: false, error: 'Email already registered' });
            }

            // 2. Create the Shop (Tenant) first.
            // subscriptionPlan/planStatus fall back to the schema defaults
            // ('free' / 'trial') unless a valid plan was requested; an
            // invalid planName is rejected by the enum validator and
            // surfaces as a normal validation error below.
            const [shop] = await Shop.create([{
                name: shopName,
                phone,
                slug,
                ...(requestedPlan && { subscriptionPlan: requestedPlan })
            }], { session });

            // 3. Create the Owner User linked to this Shop
            const [user] = await User.create([{
                name: ownerName,
                email,
                password, // hashed via User model pre-save hook
                role: 'owner', // First user is ALWAYS the Owner
                shopId: shop._id
            }], { session });

            await session.commitTransaction();
            session.endSession();

            return res.status(201).json({
                success: true,
                message: 'SaaS Onboarding Complete!',
                shopId: shop._id,
                slug: shop.slug,
                owner: { id: user._id, name: user.name, email: user.email }
            });

        } catch (error) {
            await session.abortTransaction().catch(() => {});
            session.endSession();
            lastError = error;

            // MongoDB aborts the *whole transaction* on a duplicate-key
            // error, so we can't catch-and-retry inside the same session —
            // a fresh transaction with a freshly picked slug is required.
            // This branch only fires if two shops with the exact same name
            // register in the same instant: rare, but now handled instead
            // of surfacing a raw duplicate-key crash to the client.
            const isSlugCollision = error?.code === 11000 && error?.keyPattern?.slug;
            if (isSlugCollision && attempt < MAX_REGISTRATION_ATTEMPTS) {
                continue;
            }

            const status = error?.name === 'ValidationError' ? 400 : 500;
            return res.status(status).json({ success: false, error: error.message });
        }
    }

    return res.status(500).json({ success: false, error: lastError?.message || 'Shop registration failed' });
};

// 💡 PRO FIX: Hardcode limits to match planMiddleware.js for consistency
const PLAN_LIMITS = {
    free: { maxProducts: 500, maxUsers: 2 },
    pro: { maxProducts: 5000, maxUsers: 10 },
    enterprise: { maxProducts: Infinity, maxUsers: Infinity }
};

/**
 * @desc  Get current shop details & usage stats for the logged-in tenant
 * @route GET /api/shops/me
 * @access Private (Owner/Admin)
 */
export const getMyShop = async (req, res) => {
    try {
        // Find shop and ensure it exists
        const shop = await Shop.findById(req.user.shopId);
        if (!shop) {
            return res.status(404).json({ success: false, error: 'Shop not found' });
        }

        // Calculate REAL-TIME Usage Stats
        // Every query filters by req.user.shopId (Tenant Isolation)
        const [productCount, userCount] = await Promise.all([
            Product.countDocuments({
            $or: [{ shop: req.user.shopId }, { shopId: req.user.shopId }],
            status: { $ne: 'archived' }
        }),
            User.countDocuments({ shopId: req.user.shopId })
        ]);

        // Determine limits based on the current plan
        const plan = await getEffectivePlan(req.user.shopId);
        const limits = PLAN_FEATURES[plan] || PLAN_FEATURES.free;

        res.status(200).json({
            success: true,
            data: {
                shop,
                usage: {
                    products: productCount,
                    users: userCount,
                    productLimit: limits.maxProducts,
                    userLimit: limits.maxUsers
                }
            }
        });
    } catch (error) {
        // Log the actual error to the terminal for the developer
        console.error('GET_MY_SHOP_ERROR:', error.message);
        res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
};

/**
 * @desc  Update shop localization and identity details
 * @route PUT /api/shops/me
 */
export const updateShop = async (req, res) => {
    try {
        // 1. Destructure deliveryFee along with other fields
        const { name, address, phone, currency, taxRate, billPrefix, timezone, deliveryFee } = req.body;

        // 2. Safely parse the fee (fallback to 0 if undefined or negative)
        const parsedDeliveryFee = deliveryFee !== undefined ? Math.max(0, Number(deliveryFee)) : undefined;

        // 3. Build the update object dynamically
        const updateData = { name, address, phone, currency, taxRate, billPrefix, timezone };
        if (parsedDeliveryFee !== undefined) {
            updateData.deliveryFee = parsedDeliveryFee;
        }

        // 4. Update using the new Mongoose syntax to avoid the deprecation warning
        const shop = await Shop.findOneAndUpdate(
            { _id: req.user.shopId },
            updateData,
            { returnDocument: 'after', runValidators: true } // 👈 FIXED WARNING HERE
        );

        if (!shop) return res.status(404).json({ success: false, error: 'Shop not found' });

        res.status(200).json({ success: true, data: shop });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
};