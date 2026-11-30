import { create } from 'zustand';
import API from '../services/api';

const FREE_FALLBACK = {
    customerCredit: false,
    analytics: false,
    stockForecast: false,
    expiryAlerts: false,
    bulkUpload: false,
    advancedReports: false,
    storefront: false,
};

const usePlanStore = create((set, get) => ({
    features: null,
    effectivePlan: null,
    requiredPlans: null,
    planStatus: null,
    trialDaysRemaining: null,
    isLoading: true,
    loadFailed: false,

    fetchPlanFeatures: async () => {
        try {
            const res = await API.get('/subscription');
            const { features, effectivePlan, requiredPlans, shop, trialDaysRemaining } = res.data.data;

            set({
                features,
                effectivePlan,
                requiredPlans,
                planStatus: shop?.planStatus,
                trialDaysRemaining,
                isLoading: false,
                loadFailed: false
            });
        } catch (error) {
            console.error('Failed to fetch plan features:', error);
            // Fallback to FREE plan if API fails
            set({
                features: FREE_FALLBACK,
                effectivePlan: 'free',
                requiredPlans: null,
                isLoading: false,
                loadFailed: true
            });
        }
    },

    hasFeature: (featureName) => {
        const { features } = get();
        if (!features) return false;
        return features[featureName] === true;
    },

    clearPlan: () => set({
        features: null,
        effectivePlan: null,
        requiredPlans: null,
        planStatus: null,
        trialDaysRemaining: null,
        isLoading: true,
        loadFailed: false
    })
}));

export default usePlanStore;