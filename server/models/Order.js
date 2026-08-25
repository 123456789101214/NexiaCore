import mongoose from 'mongoose';

const OrderSchema = new mongoose.Schema({
    shopId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Shop',
        required: true
    },
    cashierId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: function () { return this.source === 'pos'; },
        default: null
    },
    customerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Customer',
        default: null
    },
    storeCustomerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'StoreCustomer',
        default: null
    },
    customerName: {
        type: String,
        default: 'Walk-in Customer'
    },
    customerPhone: {
        type: String,
        default: null
    },
    items: [{
        productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
        name:       { type: String, required: true },
        quantity:   { type: Number, required: true, min: 0.01 },
        price:      { type: Number, required: true },
        buyingPrice:{ type: Number, required: true },
        subTotal:   { type: Number, required: true }
    }],
    totalAmount: { type: Number, required: true },
    totalProfit: { type: Number, required: true },

    paymentMethod: {
        type: String,
        enum: ['Cash', 'Card', 'Online', 'Credit', 'Bank Transfer', 'PayHere', 'Cash on Delivery'],
        default: 'Cash'
    },
    status: {
        type: String,
        enum: ['completed', 'voided', 'pending_payment', 'processing', 'shipped', 'delivered', 'cancelled'],
        default: 'completed'
    },
    billNumber: {
        type: String,
        required: true
    },

    voidedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    voidedAt:   { type: Date, default: null },
    voidReason: { type: String, default: null },

    source: {
        type: String,
        enum: ['pos', 'storefront'],
        default: 'pos'
    },
    deliveryMethod: {
        type: String,
        enum: ['delivery', 'pickup'],
        default: null
    },
    deliveryStatus: {
        type: String,
        enum: ['pending', 'processing', 'out_for_delivery', 'delivered'],
        default: null
    },
    shippingDetails: {
        fullName:    { type: String, default: null },
        addressLine1:{ type: String, default: null },
        addressLine2:{ type: String, default: null },
        city:        { type: String, default: null },
        district:    { type: String, default: null },
        postalCode:  { type: String, default: null },
        instructions:{ type: String, default: null },
        email:       { type: String, default: null },
        phone:       { type: String, default: null }
    },
    payhereOrderId:     { type: String, default: null },
    payherePaymentId:   { type: String, default: null },
    payhereStatusCode:  { type: String, default: null }

}, { timestamps: true });

OrderSchema.index({ shopId: 1, billNumber: 1 }, { unique: true });
OrderSchema.index({ shopId: 1, createdAt: -1 });
OrderSchema.index({ shopId: 1, paymentMethod: 1 });
OrderSchema.index({ shopId: 1, customerId: 1 });
OrderSchema.index({ shopId: 1, status: 1 });
OrderSchema.index({ shopId: 1, source: 1, createdAt: -1 });
OrderSchema.index({ shopId: 1, storeCustomerId: 1 });
OrderSchema.index({ payhereOrderId: 1 }, { sparse: true });

const Order = mongoose.model('Order', OrderSchema);
export default Order;