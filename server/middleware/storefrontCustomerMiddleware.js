import jwt from 'jsonwebtoken';
import StoreCustomer from '../models/StoreCustomer.js';

const CUSTOMER_JWT_SECRET = process.env.CUSTOMER_JWT_SECRET;

if (!CUSTOMER_JWT_SECRET) {
    console.warn('[storefrontCustomerMiddleware] CUSTOMER_JWT_SECRET is not set — customer auth will fail.');
}

const COOKIE_NAME = 'nexia_customer_session';

export function issueCustomerCookie(res, { customerId, shopId }) {
    const token = jwt.sign(
        { customerId, shopId },
        CUSTOMER_JWT_SECRET,
        { expiresIn: '30d' }
    );

    res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        maxAge: 30 * 24 * 60 * 60 * 1000,
        path: '/',
    });
}

export function clearCustomerCookie(res) {
    res.clearCookie(COOKIE_NAME, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/',
    });
}

export async function requireStoreCustomer(req, res, next) {
    try {
        const token = req.cookies?.[COOKIE_NAME];
        if (!token) {
            return res.status(401).json({ success: false, message: 'Not signed in' });
        }

        const decoded = jwt.verify(token, CUSTOMER_JWT_SECRET);

        const customer = await StoreCustomer.findOne({
            _id: decoded.customerId,
            shopId: decoded.shopId,
            isActive: true,
        }).select('name email phone shopId');

        if (!customer) {
            clearCustomerCookie(res);
            return res.status(401).json({ success: false, message: 'Session invalid' });
        }

        req.storeCustomer = customer;
        next();
    } catch (error) {
        clearCustomerCookie(res);
        return res.status(401).json({ success: false, message: 'Session expired or invalid' });
    }
}

export function verifyStorefrontOrigin(req, res, next) {
    const allowedOrigin = process.env.STOREFRONT_URL;
    const origin = req.headers.origin;

    if (!origin || !allowedOrigin || origin !== allowedOrigin) {
        return res.status(403).json({ success: false, message: 'Request origin not allowed' });
    }
    next();
}

export { COOKIE_NAME };