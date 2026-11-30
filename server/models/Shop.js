import mongoose from 'mongoose';
import crypto from 'crypto';

const SLUG_MAX_LENGTH = 60;

/**
 * @description Converts a shop name into a URL-safe slug.
 * Never throws — falls back to a random token if the name yields
 * no usable characters (e.g. all emoji/unicode punctuation).
 */
function slugifyName(name) {
    const base = String(name || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')   // strip anything that isn't alphanumeric/space/hyphen
        .replace(/[\s_]+/g, '-')        // spaces/underscores -> hyphen
        .replace(/-+/g, '-')            // collapse repeated hyphens
        .replace(/^-+|-+$/g, '')        // trim leading/trailing hyphens
        .slice(0, SLUG_MAX_LENGTH)
        .replace(/-+$/g, '');           // re-trim in case slice cut mid-hyphen

    return base || `shop-${crypto.randomBytes(3).toString('hex')}`;
}

/**
 * @description Shop model representing a Tenant in the Multi-tenant SaaS.
 * This schema defines the business rules, localization, and subscription status.
 */
const ShopSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'Shop name is required'],
        trim: true,
        maxlength: [100, 'Shop name cannot exceed 100 characters']
    },

    // 🔗 SLUG — auto-generated from `name` at creation time, then stable
    // (renaming a shop later does NOT reslug it, so any links/QR codes
    // built on the slug keep working). Uniqueness has two layers:
    //   1. generateUniqueSlug() picks a free, human-readable slug before insert
    //   2. the `unique: true` index below is the actual race-proof guarantee
    // Callers should go through generateUniqueSlug() + retry-on-E11000
    // rather than trusting step 1 alone — see registerShop() in
    // shopController.js for the reference pattern and why it matters.
    slug: {
        type: String,
        unique: true,
        lowercase: true,
        trim: true
    },

    address: {
        type: String,
        trim: true
    },
    phone: {
        type: String,
        trim: true
    },

    // 🌍 LOCALIZATION & BILLING CONFIG
    currency: {
        type: String,
        default: 'LKR',
        uppercase: true,
        trim: true
    },
    taxRate: {
        type: Number,
        default: 0,
        min: [0, 'Tax rate cannot be negative'],
        max: [100, 'Tax rate cannot exceed 100%']
    },
    billPrefix: {
        type: String,
        default: 'INV',
        trim: true,
        uppercase: true
    },
    timezone: {
        type: String,
        default: 'Asia/Colombo'
    },

    // 🚀 SAAS SUBSCRIPTION LIFECYCLE (FLATTENED FOR STABILITY)
    // 💡 BUG FIX: Removed nested 'subscription' object to prevent Settings.jsx crashes
    subscriptionPlan: {
        type: String,
        enum: ['free', 'starter', 'pro', 'enterprise'],
        default: 'free'
    },
    planStatus: {
        type: String,
        enum: ['trial', 'active', 'expired', 'cancelled', 'pending_verification'],
        default: 'trial'
    },
    trialEndsAt: {
        type: Date,
        // Default: 7 days from registration (Updated from 14 for urgency)
        default: () => new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
    },
    planStartedAt: {
        type: Date, 
        default: null
    },
    planExpiresAt: {
        type: Date,
        default: null
    },
    planAutoRenew: {
        type: Boolean,
        default: true
    },

    // Status flag for disabling a tenant (SaaS Management)
    isActive: {
        type: Boolean,
        default: true
    },
    deliveryFee: { 
    type: Number, 
    default: 0, 
    min: 0 
},
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Index for performance
ShopSchema.index({ name: 'text' });

// Fallback only — covers any Shop.create()/save() that bypasses
// generateUniqueSlug() (e.g. a seed script). Not collision-checked
// itself; the unique index above is what actually stops a duplicate
// from ever being persisted.
ShopSchema.pre('validate', async function () {
    if (!this.slug) {
        this.slug = slugifyName(this.name);
    }
    // next() eka methanata onima naha
});
/**
 * @description Finds the next available slug for a given name
 * ("my-shop", "my-shop-2", "my-shop-3", ...). This is a best-effort
 * pick, not an atomic reservation — under two concurrent inserts of
 * the exact same shop name, both could still compute the same
 * candidate. That race is what the unique index + retry-on-E11000
 * pattern in registerShop() actually closes; this just keeps the
 * common case human-readable instead of every shop getting a random
 * suffix.
 */
ShopSchema.statics.generateUniqueSlug = async function (name) {
    const base = slugifyName(name);
    let slug = base;
    let suffix = 1;

    while (await this.exists({ slug })) {
        suffix += 1;
        slug = `${base}-${suffix}`;
    }

    return slug;
};

export default mongoose.model('Shop', ShopSchema);