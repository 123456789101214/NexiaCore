import crypto from 'crypto';
import { Resend } from 'resend';
import mongoose from 'mongoose';
import Shop from '../models/Shop.js';
import StoreCustomer from '../models/StoreCustomer.js';
import { issueCustomerCookie, clearCustomerCookie } from '../middleware/storefrontCustomerMiddleware.js';

const resend = new Resend(process.env.RESEND_API_KEY);

const OTP_EXPIRY_MINUTES = 10;
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

async function resolveActiveShopId(shopSlug) {
    const shop = await Shop.findOne({ slug: shopSlug, isActive: true }).select('_id').lean();
    return shop ? shop._id : null;
}

function isEmail(identifier) {
    return /\S+@\S+\.\S+/.test(identifier);
}

export const requestOtp = async (req, res) => {
    try {
        const { shopSlug } = req.params;
        const { identifier } = req.body;

        if (!identifier || typeof identifier !== 'string') {
            return res.status(400).json({ success: false, message: 'Email or phone is required' });
        }

        const shopId = await resolveActiveShopId(shopSlug);
        if (!shopId) {
            return res.status(404).json({ success: false, message: 'Store not found' });
        }

        if (!isEmail(identifier)) {
            return res.status(501).json({
                success: false,
                message: 'Phone-based OTP is not yet available. Please use email to sign in.',
            });
        }

        let customer = await StoreCustomer.findOne({ shopId, email: identifier.toLowerCase() })
            .select('+otpRequestedAt +otpLockedUntil');

        if (customer?.otpRequestedAt) {
            const secondsSinceLast = (Date.now() - customer.otpRequestedAt.getTime()) / 1000;
            if (secondsSinceLast < OTP_RESEND_COOLDOWN_SECONDS) {
                return res.status(429).json({
                    success: false,
                    message: `Please wait ${Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - secondsSinceLast)}s before requesting another code`,
                });
            }
        }

        if (customer?.otpLockedUntil && customer.otpLockedUntil > new Date()) {
            return res.status(429).json({
                success: false,
                message: 'Too many attempts. Please try again later.',
            });
        }

        const otp = crypto.randomInt(100000, 999999).toString();
        const otpExpiry = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

        if (!customer) {
            customer = await StoreCustomer.create({
                shopId,
                name: 'Customer',
                email: identifier.toLowerCase(),
                isVerified: false,
            });
        }

        customer.otp = otp;
        customer.otpExpiry = otpExpiry;
        customer.otpRequestedAt = new Date();
        customer.otpAttempts = 0;
        customer.otpLockedUntil = null;
        await customer.save();

        await resend.emails.send({
            from: process.env.EMAIL_FROM,
            to: identifier,
            subject: 'Your NexiaCore Storefront login code',
            html: `<p>Your verification code is <strong>${otp}</strong>. It expires in ${OTP_EXPIRY_MINUTES} minutes.</p>`,
        });

        return res.status(200).json({ success: true, message: 'OTP sent' });
    } catch (error) {
        console.error('requestOtp error:', error);
        return res.status(500).json({ success: false, message: 'Failed to send OTP' });
    }
};

export const verifyOtp = async (req, res) => {
    try {
        const { shopSlug } = req.params;
        const { identifier, otp } = req.body;

        if (!identifier || !otp) {
            return res.status(400).json({ success: false, message: 'Identifier and OTP are required' });
        }

        const shopId = await resolveActiveShopId(shopSlug);
        if (!shopId) {
            return res.status(404).json({ success: false, message: 'Store not found' });
        }

        const customer = await StoreCustomer.findOne({ shopId, email: identifier.toLowerCase() })
            .select('+otp +otpExpiry +otpAttempts +otpLockedUntil');

        if (!customer || !customer.otp || !customer.otpExpiry) {
            return res.status(400).json({ success: false, message: 'Invalid or expired OTP' });
        }

        if (customer.otpLockedUntil && customer.otpLockedUntil > new Date()) {
            return res.status(429).json({ success: false, message: 'Too many attempts. Please try again later.' });
        }

        if (customer.otpExpiry < new Date()) {
            return res.status(400).json({ success: false, message: 'OTP has expired' });
        }

        if (customer.otp !== otp) {
            customer.otpAttempts = (customer.otpAttempts || 0) + 1;
            if (customer.otpAttempts >= MAX_OTP_ATTEMPTS) {
                customer.otpLockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
                customer.otp = null;
                customer.otpExpiry = null;
            }
            await customer.save();
            return res.status(400).json({ success: false, message: 'Incorrect OTP' });
        }

        customer.isVerified = true;
        customer.otp = null;
        customer.otpExpiry = null;
        customer.otpAttempts = 0;
        customer.otpLockedUntil = null;
        await customer.save();

        issueCustomerCookie(res, { customerId: customer._id, shopId });

        return res.status(200).json({
            success: true,
            data: { name: customer.name, email: customer.email, phone: customer.phone },
        });
    } catch (error) {
        console.error('verifyOtp error:', error);
        return res.status(500).json({ success: false, message: 'Failed to verify OTP' });
    }
};

export const logoutCustomer = async (req, res) => {
    clearCustomerCookie(res);
    return res.status(200).json({ success: true, message: 'Logged out' });
};

export const getMyOrders = async (req, res) => {
    try {
        const Order = mongoose.model('Order');
        const orders = await Order.find({
            shopId: req.storeCustomer.shopId,
            storeCustomerId: req.storeCustomer._id,
            source: 'storefront',
        })
            .select('billNumber items totalAmount status deliveryMethod deliveryStatus paymentMethod createdAt')
            .sort({ createdAt: -1 })
            .lean();

        const sanitized = orders.map((o) => ({
            ...o,
            items: o.items.map(({ buyingPrice, ...rest }) => rest),
        }));

        return res.status(200).json({ success: true, data: sanitized });
    } catch (error) {
        console.error('getMyOrders error:', error);
        return res.status(500).json({ success: false, message: 'Failed to load orders' });
    }
};

/**
 * GET /api/storefront/:shopSlug/customers/me
 * Protected — lightweight session/profile check. req.storeCustomer is
 * already populated by requireStoreCustomer (it already fetched name/
 * email/phone to validate the session), so this is just returning
 * data that's already in memory — no extra DB query.
 */
export const getMyProfile = async (req, res) => {
    return res.status(200).json({
        success: true,
        data: {
            name: req.storeCustomer.name,
            email: req.storeCustomer.email,
            phone: req.storeCustomer.phone,
        },
    });
};