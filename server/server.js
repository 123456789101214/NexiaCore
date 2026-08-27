import express from 'express';
import dotenv from 'dotenv';
import colors from 'colors';
import cors from 'cors';
import dns from 'dns';
import cookieParser from 'cookie-parser';           // ✅ NEW
import connectDB from './config/db.js';
import helmet from 'helmet';
import morgan from 'morgan';

import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import supplierRoutes from './routes/supplierRoutes.js';
import purchaseRoutes from './routes/purchaseRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import grnRoutes from './routes/grnRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import shopRoutes from './routes/shopRoutes.js';
import subscriptionRoutes from './routes/subscriptionRoutes.js';
import superAdminRoutes from './routes/superAdminRoutes.js';
import userRoutes from './routes/userRoutes.js';
import staffRoutes from './routes/staffRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import { startSubscriptionReminders } from './jobs/subscriptionReminder.js';
import storefrontRoutes from './routes/storefrontRoutes.js';
import storefrontCheckoutRoutes from './routes/storefrontCheckoutRoutes.js';  // ✅ NEW

dotenv.config();

if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 5000;

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
});

app.use(helmet());

const allowedOrigins = [
  'https://app.nexiacore.shop',
  'https://nexia-core.vercel.app',
  'http://localhost',
  'capacitor://localhost',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:3000',
  'http://localhost:5000/api',
  'https://store.nexiacore.shop',   // ✅ ADDED — was missing entirely, production storefront would have been CORS-blocked
  // ❌ REMOVED: 'http://localhost:5000/api' — the backend's own origin,
  // can never be the value of a browser's Origin header calling itself
];
app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);

    if (allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      console.warn(`[CORS BLOCKED] Attempted access from origin: ${origin}`);
      callback(new Error('The CORS policy for this site does not allow access from the specified Origin.'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept']
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());   // ✅ NEW — required for req.cookies to exist at all; must come before any route that reads it
if (process.env.NODE_ENV === 'development') {
    app.use(morgan('dev'));
}

app.get('/api/health', (req, res) => {
    res.status(200).json({
        status: "OK",
        uptime: process.uptime(),
        timestamp: new Date(),
    });
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/purchases', purchaseRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/grn', grnRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/shops', shopRoutes);
app.use('/api/subscription', subscriptionRoutes);
app.use('/api/super-admin', superAdminRoutes);
app.use('/api/users', userRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/storefront', storefrontRoutes);
app.use('/api/storefront/:shopSlug', storefrontCheckoutRoutes);   // ✅ NEW — additive, disjoint paths from storefrontRoutes above

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "API route not found",
    });
});

app.use((err, req, res, next) => {
    console.error(err.stack);

    res.status(err.status || 500).json({
        success: false,
        message: err.message || "Internal Server Error",
    });
});


const startServer = async () => {
    try {
        await connectDB();

        startSubscriptionReminders();

        app.listen(PORT, () => {
            console.log(
                `🚀 Server running in ${process.env.NODE_ENV} mode on port ${PORT}`.yellow.bold
            );
        });

    } catch (error) {
        console.error(`Server failed: ${error.message}`.red.bold);
        process.exit(1);
    }
};

startServer();