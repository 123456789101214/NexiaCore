import express from 'express';
import Plan from '../models/Plan.js';
import { PLAN_PRICES, SELF_SERVE_PLANS } from '../config/plans.js';
import { PLAN_FEATURES } from '../middleware/planMiddleware.js';

const router = express.Router();

const CANONICAL_TIER_ORDER = ['free', 'starter', 'pro', 'enterprise'];

const getTierRank = (slug) => {
    const idx = CANONICAL_TIER_ORDER.indexOf(slug);
    return idx === -1 ? CANONICAL_TIER_ORDER.length : idx;
};

const serializeLimit = (value) => (Number.isFinite(value) ? value : null);

/**
 * @route   GET /api/plans
 * @desc    Public catalog of SaaS subscription plans (shared by marketing site & POS Settings)
 * @access  Public (global SaaS catalog — not tenant-scoped)
 */
router.get('/', async (req, res) => {
    try {
        const docs = await Plan.find()
            .select(
                'name badge price annualPrice annualBillingNote period desc features buttonText link popular order -_id'
            )
            .lean();

        const enrichedPlans = docs
            .map((plan) => {
                const slug = String(plan.name || '').trim().toLowerCase();
                const tierFeatures = PLAN_FEATURES[slug] || null;
                const priceAmount =
                    Object.prototype.hasOwnProperty.call(PLAN_PRICES, slug)
                        ? PLAN_PRICES[slug]
                        : slug === 'free'
                            ? 0
                            : null;

                return {
                    slug,
                    name: plan.name,
                    badge: plan.badge || '',
                    price: plan.price,
                    priceAmount,
                    ...(plan.annualPrice ? { annualPrice: plan.annualPrice } : {}),
                    ...(plan.annualBillingNote
                        ? { annualBillingNote: plan.annualBillingNote }
                        : {}),
                    period: plan.period,
                    desc: plan.desc,
                    features: Array.isArray(plan.features) ? plan.features : [],
                    buttonText: plan.buttonText,
                    link: plan.link,
                    popular: Boolean(plan.popular),
                    selfServe: SELF_SERVE_PLANS.includes(slug),
                    limits: tierFeatures
                        ? {
                              maxProducts: serializeLimit(tierFeatures.maxProducts),
                              maxUsers: serializeLimit(tierFeatures.maxUsers),
                          }
                        : null,
                    _sortOrder:
                        typeof plan.order === 'number'
                            ? plan.order
                            : getTierRank(slug),
                };
            })
            .sort((a, b) => {
                if (a._sortOrder !== b._sortOrder) {
                    return a._sortOrder - b._sortOrder;
                }
                return a.name.localeCompare(b.name);
            })
            .map(({ _sortOrder, ...publicPlan }) => publicPlan);

        res.set('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
        return res.status(200).json({
            success: true,
            data: enrichedPlans,
        });
    } catch (error) {
        console.error('[GET /api/plans] Failed to load plans:', error);
        return res.status(500).json({
            success: false,
            error: 'Failed to load plans',
        });
    }
});

export default router;