// server/routes/storefrontRoutes.js
//
// Public storefront routes — intentionally NO protect/authorize
// middleware (public-facing shoppers, not staff). Every handler resolves
// shopId server-side from :shopSlug — see resolveActiveShop() in
// storefrontController.js. Mount this under its own prefix in server.js,
// separate from the POS admin's /api/* routes.

import express from 'express';
import {
  getShopBySlug,
  getStorefrontCategories,
  getStorefrontProducts,
  getStorefrontProductBySlug,
} from '../controllers/storefrontController.js';

const router = express.Router();

router.get('/:shopSlug', getShopBySlug);
router.get('/:shopSlug/categories', getStorefrontCategories);
router.get('/:shopSlug/products', getStorefrontProducts);
router.get('/:shopSlug/products/:productSlug', getStorefrontProductBySlug);

export default router;