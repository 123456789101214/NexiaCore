import mongoose from 'mongoose';
import Order from '../models/Order.js';
import StockMovement from '../models/StockMovement.js';
import { resolveOrderItems, deductStockAtomically, generateOrderNumber } from '../services/orderService.js';
import { resolveActiveShop } from './storefrontController.js';

export const createStorefrontOrder = async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const { shopSlug } = req.params;
        const { items, deliveryMethod, paymentMethod, shippingDetails } = req.body;

        const shop = await resolveActiveShop(shopSlug);
        if (!shop) {
            throw Object.assign(new Error('Store not found'), { status: 404 });
        }

        if (!items || items.length === 0) {
            throw Object.assign(new Error('Cannot place an empty order'), { status: 400 });
        }

        if (!['delivery', 'pickup'].includes(deliveryMethod)) {
            throw Object.assign(new Error('A valid delivery method is required'), { status: 400 });
        }

        const PAYMENT_METHOD_MAP = {
            payhere: 'PayHere',
            cod: 'Cash on Delivery',
            bank_transfer: 'Bank Transfer',
        };
        const mappedPaymentMethod = PAYMENT_METHOD_MAP[paymentMethod];
        if (!mappedPaymentMethod) {
            throw Object.assign(
                new Error('Invalid payment method. Use payhere, cod, or bank_transfer.'),
                { status: 400 }
            );
        }

        const ORDER_STATUS_MAP = {
            payhere: 'pending_payment',
            bank_transfer: 'pending_payment',
            cod: 'processing',
        };

        const isGuest = !req.storeCustomer;
        if (isGuest && deliveryMethod === 'delivery' && (!shippingDetails || !shippingDetails.phone)) {
            throw Object.assign(new Error('Shipping details are required for guest delivery'), { status: 400 });
        }

        const { processedItems, productOperations, stockMovementsBase, totalAmount, totalProfit } =
            await resolveOrderItems({
                shopId: shop._id,
                items: items.map((i) => ({ lookupValue: i.productSlug, quantity: i.quantity })),
                lookupField: 'slug',
                session,
                userId: null,
                collectAllStockErrors: true,
            });

        await deductStockAtomically({
            productOperations,
            expectedCount: items.length,
            session,
        });

        const billNumber = generateOrderNumber('ORD', shop._id);
        
        // 💡 DYNAMIC DELIVERY FEE LOGIC
        // Default to 0. Only apply if the method is 'delivery' AND the shop has a fee > 0.
        let finalDeliveryFee = 0;
        if (deliveryMethod === 'delivery') {
            finalDeliveryFee = shop.deliveryFee && shop.deliveryFee > 0 ? shop.deliveryFee : 0;
        }

        const orderArray = await Order.create([{
            shopId: shop._id,
            customerId: null,
            storeCustomerId: req.storeCustomer?._id || null,
            customerName: shippingDetails?.fullName || req.storeCustomer?.name || 'Guest',
            customerPhone: shippingDetails?.phone || req.storeCustomer?.phone || null,
            items: processedItems,
            deliveryFee: finalDeliveryFee, // <-- SAVED TO DB
            totalAmount: totalAmount + finalDeliveryFee, // <-- ADDED TO GRAND TOTAL
            totalProfit,
            paymentMethod: mappedPaymentMethod,
            billNumber,
            source: 'storefront',
            deliveryMethod,
            deliveryStatus: 'pending',
            shippingDetails: deliveryMethod === 'delivery' ? shippingDetails : null,
            status: ORDER_STATUS_MAP[paymentMethod],
        }], { session });

        const newOrder = orderArray[0];

        const finalMovements = stockMovementsBase.map((m) => ({ ...m, referenceId: newOrder._id }));
        await StockMovement.insertMany(finalMovements, { session });

        await session.commitTransaction();
        session.endSession();

        return res.status(201).json({ success: true, data: { orderId: newOrder.billNumber } });

    } catch (error) {
        await session.abortTransaction();
        session.endSession();

        if (error.code === 'INSUFFICIENT_STOCK') {
            return res.status(409).json({
                success: false,
                code: 'INSUFFICIENT_STOCK',
                message: error.message,
                affectedItems: error.affectedItems.map((i) => i.lookupValue),
            });
        }

        const status = error.status || 400;
        return res.status(status).json({ success: false, message: error.message });
    }
};
/**
 * Deliberately does NOT use resolveActiveShop's plan-gate here — an
 * already-placed order should stay trackable even if the shop's plan
 * later lapses (a paid customer shouldn't lose visibility into an order
 * they already placed and paid for). Only checks isActive, not the
 * storefront feature flag.
 */
export const trackOrder = async (req, res) => {
    try {
        const { shopSlug, orderId } = req.params;
        const Shop = mongoose.model('Shop');

        const shop = await Shop.findOne({ slug: shopSlug, isActive: true }).select('_id').lean();
        if (!shop) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        const order = await Order.findOne({ shopId: shop._id, billNumber: orderId, source: 'storefront' })
            .select('billNumber items totalAmount deliveryFee status deliveryMethod deliveryStatus shippingDetails createdAt')
            .lean();

        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        const sanitized = {
            ...order,
            items: order.items.map(({ buyingPrice, ...rest }) => rest),
        };

        return res.status(200).json({ success: true, data: sanitized });
    } catch (error) {
        console.error('trackOrder error:', error);
        return res.status(500).json({ success: false, message: 'Failed to load order' });
    }
};