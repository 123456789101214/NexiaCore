import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Customer from '../models/Customer.js';
import StockMovement from '../models/StockMovement.js';
import { resolveOrderItems, deductStockAtomically, generateOrderNumber } from '../services/orderService.js';
import Product from '../models/Product.js';
export const createOrder = async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const { items, paymentMethod, customerId, customerName, customerPhone } = req.body;
        const shopId = req.user.shopId;

        const { processedItems, productOperations, stockMovementsBase, totalAmount, totalProfit } =
            await resolveOrderItems({   
                shopId,
                items: items.map((i) => ({ lookupValue: i.productId, quantity: i.quantity })),
                lookupField: '_id',
                session,
                userId: req.user._id,
                collectAllStockErrors: false,
            });

        await deductStockAtomically({
            productOperations,
            expectedCount: items.length,
            session,
        });

        if (paymentMethod === 'Credit') {
            if (!customerId) throw new Error("Customer identity required for credit sales");

            const customer = await Customer.findOne({ _id: customerId, shopId }).session(session);
            if (!customer || customer.status !== 'active') throw new Error("Customer not found or inactive");

            if ((customer.creditBalance + totalAmount) > customer.creditLimit) {
                throw new Error(
                    `Credit limit exceeded. ` +
                    `Limit: Rs.${customer.creditLimit}, ` +
                    `Current debt: Rs.${customer.creditBalance}, ` +
                    `Available: Rs.${customer.creditLimit - customer.creditBalance}`
                );
            }

            customer.creditBalance += totalAmount;
            await customer.save({ session });
        }

        const billNumber = generateOrderNumber('INV', shopId);

        const orderArray = await Order.create([{
            shopId,
            cashierId: req.user._id,
            customerId: customerId || null,
            customerName: customerName || 'Walk-in Customer',
            customerPhone: customerPhone || null,
            items: processedItems,
            totalAmount,
            totalProfit,
            paymentMethod,
            billNumber
        }], { session });

        const newOrder = orderArray[0];

        const finalMovements = stockMovementsBase.map((m) => ({ ...m, referenceId: newOrder._id }));
        await StockMovement.insertMany(finalMovements, { session });

        await session.commitTransaction();
        session.endSession();

        res.status(201).json({ success: true, data: newOrder });

    } catch (error) {
        await session.abortTransaction();
        session.endSession();
        res.status(400).json({ success: false, error: error.message });
    }
};

export const getSalesHistory = async (req, res) => {
    try {
        const { startDate, endDate, page = 1, limit = 50 } = req.query;
        let query = { shopId: req.user.shopId };

        if (startDate) {
            const start = new Date(startDate);
            const end = endDate ? new Date(endDate) : new Date(startDate);
            query.createdAt = {
                $gte: start,
                $lte: new Date(end.setHours(23, 59, 59, 999))
            };
        }

        const safeLimit = Math.min(parseInt(limit) || 50, 100);
        const skip = (Math.max(parseInt(page), 1) - 1) * safeLimit;

        const orders = await Order.find(query)
            .populate('cashierId', 'name')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(safeLimit)
            .lean();

        const total = await Order.countDocuments(query);

        const sanitizedOrders = orders.map(order => {
            const o = { ...order };
            if (req.user.role === 'cashier') {
                delete o.totalProfit;
            }
            if (req.user.role !== 'admin' && req.user.role !== 'owner') {
                o.items = o.items.map(item => {
                    const i = { ...item };
                    delete i.buyingPrice;
                    return i;
                });
            }
            return o;
        });

        res.status(200).json({
            success: true,
            data: sanitizedOrders,
            meta: { total, page: parseInt(page), pages: Math.ceil(total / safeLimit) }
        });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Failed to fetch sales history' });
    }
};

export const voidOrder = async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const shopId = req.user.shopId;

        const { voidReason } = req.body;
        if (!voidReason || voidReason.trim() === '') {
            throw new Error("Void reason is required");
        }

        const order = await Order.findOne({ _id: req.params.id, shopId }).session(session);
        if (!order) throw new Error("Order not found");
        if (order.status === 'voided') throw new Error("Order is already voided");

        const stockOperations = [];
        const stockMovements = [];

        for (const item of order.items) {
            const product = await Product.findById(item.productId).session(session);

            stockOperations.push({
                updateOne: {
                    filter: { _id: item.productId, shopId },
                    update: { $inc: { stock: item.quantity } }
                }
            });

            stockMovements.push({
                shopId,
                productId: item.productId,
                type: 'void_return',
                quantity: item.quantity,
                balanceAfter: (product ? product.stock : 0) + item.quantity,
                userId: req.user._id,
                referenceId: order._id,
                note: `Order voided: ${order.billNumber} — Reason: ${voidReason}`
            });
        }

        if (stockOperations.length > 0) {
            await Product.bulkWrite(stockOperations, { session });
            await StockMovement.insertMany(stockMovements, { session });
        }

        if (order.paymentMethod === 'Credit' && order.customerId) {
            const customer = await Customer.findOne({ _id: order.customerId, shopId }).session(session);
            if (customer) {
                customer.creditBalance = Math.max(0, customer.creditBalance - order.totalAmount);
                await customer.save({ session });
            }
        }

        order.status = 'voided';
        order.voidedAt = new Date();
        order.voidedBy = req.user._id;
        order.voidReason = voidReason;
        await order.save({ session });

        await session.commitTransaction();
        session.endSession();

        res.status(200).json({ success: true, message: "Order voided and stock restored." });

    } catch (error) {
        await session.abortTransaction();
        session.endSession();
        res.status(400).json({ success: false, error: error.message });
    }
};

// @desc    Update order fulfillment and delivery status (Storefront / POS)
// @route   PUT /api/orders/:id/status
// @access  Private (Admin / Owner / Manager)
export const updateOrderStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, deliveryStatus } = req.body;
        const shopId = req.user.shopId;

        // 1. Find the order by ID and assure it belongs to the current shop (Security Fix)
        const order = await Order.findOne({ _id: id, shopId });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }

        // 2. Prevent updating already voided or cancelled orders
        if (order.status === 'voided' || order.status === 'cancelled') {
            return res.status(400).json({
                success: false,
                message: `Cannot update order status because it is already ${order.status}`
            });
        }

        // 3. Update the fields if provided
        if (status) {
            order.status = status;
        }

        if (deliveryStatus) {
            order.deliveryStatus = deliveryStatus;
        }

        const updatedOrder = await order.save();

        res.status(200).json({
            success: true,
            message: 'Order status updated successfully',
            data: updatedOrder
        });

    } catch (error) {
        console.error('Error updating order status:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while updating order status',
            error: error.message
        });
    }
};

// @desc    Un-void a voided order and re-deduct stock
// @route   PUT /api/orders/:id/unvoid
// @access  Private (Admin / Owner)
export const unvoidOrder = async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const shopId = req.user.shopId;

        const order = await Order.findOne({ _id: req.params.id, shopId }).session(session);
        if (!order) throw new Error("Order not found");
        if (order.status !== 'voided') throw new Error("Order is not voided currently");

        const stockOperations = [];
        const stockMovements = [];

        for (const item of order.items) {
            const product = await Product.findById(item.productId).session(session);

            stockOperations.push({
                updateOne: {
                    filter: { _id: item.productId, shopId },
                    update: { $inc: { stock: -item.quantity } } 
                }
            });

            stockMovements.push({
                shopId,
                productId: item.productId,
                type: 'unvoid_deduction',
                quantity: item.quantity, 
                balanceAfter: (product ? product.stock : 0) - item.quantity,
                userId: req.user._id,
                referenceId: order._id,
                note: `Order restored (Un-voided): ${order.billNumber}`
            });
        }

        if (stockOperations.length > 0) {
            await Product.bulkWrite(stockOperations, { session });
            await StockMovement.insertMany(stockMovements, { session });
        }

        if (order.paymentMethod === 'Credit' && order.customerId) {
            const customer = await Customer.findOne({ _id: order.customerId, shopId }).session(session);
            if (customer) {
                customer.creditBalance += order.totalAmount;
                await customer.save({ session });
            }
        }

        // 🚀 THE FIX IS HERE: Sync Storefront and POS to a Finalized State
        if (order.source === 'storefront') {
            order.status = 'delivered';       // Tells POS this is fully done (Will show a violet 🌐 DELIVERED badge)
            order.deliveryStatus = 'delivered'; // Tells Storefront this is fully done
        } else {
            order.status = 'completed';       // Normal POS orders go to completed
        }
        
        // Clear void details
        order.voidedAt = null;
        order.voidedBy = null;
        order.voidReason = null;
        
        await order.save({ session });

        await session.commitTransaction();
        session.endSession();

        res.status(200).json({ success: true, message: "Order restored successfully." });

    } catch (error) {
        await session.abortTransaction();
        session.endSession();
        res.status(400).json({ success: false, error: error.message });
    }
};