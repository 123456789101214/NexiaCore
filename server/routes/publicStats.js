import express from 'express';
import rateLimit from 'express-rate-limit';
import Shop from '../models/Shop.js';

const router = express.Router();

const statsLimiter = rateLimit({ windowMs: 60_000, max: 30 });

// Key check instead of `protect`, because this is called by the landing server, not a logged-in user
const verifyLandingKey = (req, res, next) => {
    if (req.header('x-api-key') !== process.env.LANDING_STATS_KEY) {
        return res.status(401).json({ message: 'Unauthorized' });
    }
    next();
};

router.get('/', statsLimiter, verifyLandingKey, async (req, res) => {
    try {
        const shops = await Shop.countDocuments();
        res.set('Cache-Control', 'public, max-age=30');
        res.json({ shops });
    } catch (error) {
        res.status(500).json({ message: 'Failed to load stats' });
    }
});

export default router;