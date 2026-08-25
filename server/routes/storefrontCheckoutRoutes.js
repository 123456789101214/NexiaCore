import express from 'express';
import rateLimit from 'express-rate-limit';
import { createStorefrontOrder, trackOrder } from '../controllers/storefrontCheckoutController.js';
import { requestOtp, verifyOtp, logoutCustomer, getMyOrders, getMyProfile  } from '../controllers/customerAuthController.js';
import { requireStoreCustomer, verifyStorefrontOrigin } from '../middleware/storefrontCustomerMiddleware.js';

const router = express.Router({ mergeParams: true });

const otpRequestLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5 });
const otpVerifyLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });
const checkoutLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });

router.post('/customers/auth/otp', otpRequestLimiter, requestOtp);
router.post('/customers/auth/verify', otpVerifyLimiter, verifyStorefrontOrigin, verifyOtp);
router.post('/customers/auth/logout', verifyStorefrontOrigin, logoutCustomer);
router.get('/customers/me/orders', requireStoreCustomer, getMyOrders);
router.get('/customers/me', requireStoreCustomer, getMyProfile);

router.post('/orders', checkoutLimiter, verifyStorefrontOrigin, softRequireStoreCustomer, createStorefrontOrder);
router.get('/orders/:orderId/track', trackOrder);

async function softRequireStoreCustomer(req, res, next) {
    const hasCookie = Boolean(req.cookies?.nexia_customer_session);
    if (!hasCookie) return next();
    return requireStoreCustomer(req, res, next);
}

export default router;