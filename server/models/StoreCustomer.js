import mongoose from 'mongoose';

const StoreCustomerSchema = new mongoose.Schema({
    shopId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Shop',
        required: true
    },
    name: {
        type: String,
        required: true,
        trim: true
    },
    email: {
        type: String,
        trim: true,
        lowercase: true,
        default: null
    },
    phone: {
        type: String,
        trim: true,
        default: null
    },
    isVerified: {
        type: Boolean,
        default: false
    },
    isActive: {
        type: Boolean,
        default: true
    },

    otp:            { type: String, default: null, select: false },
    otpExpiry:      { type: Date,   default: null, select: false },
    otpRequestedAt: { type: Date,   default: null, select: false },
    otpAttempts:    { type: Number, default: 0,    select: false },
    otpLockedUntil: { type: Date,   default: null, select: false },

    addresses: [{
        fullName:     { type: String },
        addressLine1: { type: String },
        addressLine2: { type: String },
        city:         { type: String },
        district:     { type: String },
        postalCode:   { type: String },
        phone:        { type: String },
        isDefault:    { type: Boolean, default: false }
    }]

}, { timestamps: true });

StoreCustomerSchema.index({ shopId: 1, email: 1 }, { unique: true, sparse: true });
StoreCustomerSchema.index({ shopId: 1, phone: 1 }, { unique: true, sparse: true });

const StoreCustomer = mongoose.model('StoreCustomer', StoreCustomerSchema);
export default StoreCustomer;