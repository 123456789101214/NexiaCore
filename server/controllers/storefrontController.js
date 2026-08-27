import Shop from '../models/Shop.js';
import Product from '../models/Product.js';
import Category from '../models/Category.js';
import { getEffectivePlan, PLAN_FEATURES } from '../middleware/planMiddleware.js';

const PUBLIC_PRODUCT_FIELDS =
  'name slug sku barcode category price discount stock unit image';

/**
 * Resolves an ACTIVE, storefront-entitled shop by its slug.
 * A non-existent slug, an isActive:false shop, AND a shop whose plan
 * does not include the storefront feature ALL return the identical
 * `null` result — callers must never be able to tell any of these
 * three cases apart in the response they send back. Never leak product/
 * category data for an unentitled or inactive shop.
 *
 * ✅ NOW EXPORTED (was a private const) so storefrontCheckoutController.js
 * can reuse this exact gate instead of a second, drift-prone copy of the
 * same logic.
 */
export const resolveActiveShop = async (shopSlug) => {
  const shop = await Shop.findOne({ slug: shopSlug })
    .select('name address phone currency isActive deliveryFee')
    .lean();

  if (!shop || !shop.isActive) {
    return null;
  }

  // ✅ NEW: plan-feature gate, same source of truth requireFeature()
  // uses on the POS admin side — imported directly, never reimplemented,
  // so the two can never silently disagree.
  const effectivePlan = await getEffectivePlan(shop._id);
  const features = PLAN_FEATURES[effectivePlan] || PLAN_FEATURES.free;

  if (!features.storefront) {
    return null;
  }

  return shop;
};

export const getShopBySlug = async (req, res) => {
  try {
    const { shopSlug } = req.params;
    const shop = await resolveActiveShop(shopSlug);

    if (!shop) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const { isActive, _id, ...publicShop } = shop;

    return res.status(200).json({ success: true, data: publicShop });
  } catch (error) {
    console.error('getShopBySlug error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load store' });
  }
};

export const getStorefrontCategories = async (req, res) => {
  try {
    const { shopSlug } = req.params;
    const shop = await resolveActiveShop(shopSlug);

    if (!shop) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const categories = await Category.find({
      shopId: shop._id,
    })
      .select('name status')
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({ success: true, data: categories });
  } catch (error) {
    console.error('getStorefrontCategories error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load categories' });
  }
};

export const getStorefrontProducts = async (req, res) => {
  try {
    const { shopSlug } = req.params;
    const shop = await resolveActiveShop(shopSlug);

    if (!shop) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const { category, search, page = 1, limit = 20 } = req.query;

    const query = {
      shopId: shop._id,
      status: 'active',
    };

    if (category) {
      query.category = category;
    }

    if (search) {
      query.name = { $regex: search, $options: 'i' };
    }

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
    const skip = (pageNum - 1) * limitNum;

    const [products, total] = await Promise.all([
      Product.find(query)
        .select(PUBLIC_PRODUCT_FIELDS)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Product.countDocuments(query),
    ]);

    return res.status(200).json({
      success: true,
      data: products,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    console.error('getStorefrontProducts error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load products' });
  }
};

export const getStorefrontProductBySlug = async (req, res) => {
  try {
    const { shopSlug, productSlug } = req.params;
    const shop = await resolveActiveShop(shopSlug);

    if (!shop) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const product = await Product.findOne({
      shopId: shop._id,
      slug: productSlug,
      status: 'active',
    })
      .select(PUBLIC_PRODUCT_FIELDS)
      .lean();

    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    return res.status(200).json({ success: true, data: product });
  } catch (error) {
    console.error('getStorefrontProductBySlug error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load product' });
  }
};