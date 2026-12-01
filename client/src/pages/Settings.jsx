import React, { useState, useEffect, useCallback } from 'react';
import API from '../services/api';
import usePlanStore from '../store/planStore';
import Swal from 'sweetalert2';
import {
    Store,
    CreditCard,
    Save,
    AlertCircle,
    ArrowUpCircle,
    CheckCircle2,
    Loader2,
    Clock,
    UploadCloud,
    XCircle,
    Check,
    X,
    MessageCircle,
    Sparkles
} from 'lucide-react';

const SALES_WHATSAPP_NUMBER = '94773205206';

const FALLBACK_PLANS = [
    {
        slug: 'free',
        name: 'Free',
        badge: '',
        price: 'Rs. 0',
        priceAmount: 0,
        period: '/ forever',
        desc: 'Try NexiaCore with the essentials. No credit card required.',
        features: [
            { text: 'Up to 500 Products', included: true },
            { text: '2 Staff Accounts', included: true },
            { text: 'Basic POS & GRN', included: true },
            { text: 'Customer Credit (up to 10 customers)', included: true },
            { text: 'Community Support', included: true },
            { text: 'Offline POS (PWA)', included: false },
            { text: 'Smart Expiry Alerts', included: false },
            { text: 'Full Analytics Dashboard', included: false }
        ],
        buttonText: 'Get Started Free',
        popular: false,
        selfServe: true,
        limits: { maxProducts: 500, maxUsers: 2 }
    },
    {
        slug: 'starter',
        name: 'Starter',
        badge: 'Most Popular',
        price: 'Rs. 1,490',
        priceAmount: 1490,
        period: '/ month',
        desc: 'Perfect for a single shop that is ready to grow.',
        features: [
            { text: 'Up to 2,000 Products', included: true },
            { text: '3 Staff Accounts', included: true },
            { text: 'Basic POS & GRN', included: true },
            { text: 'Unlimited Customer Credit (Naya Potha)', included: true },
            { text: 'Email & WhatsApp Support', included: true },
            { text: 'Offline POS (PWA)', included: false },
            { text: 'Smart Expiry Alerts', included: false },
            { text: 'Full Analytics Dashboard', included: false }
        ],
        buttonText: 'Start 14-Day Free Trial',
        popular: true,
        selfServe: true,
        limits: { maxProducts: 2000, maxUsers: 3 }
    },
    {
        slug: 'pro',
        name: 'Pro',
        badge: '',
        price: 'Rs. 2,990',
        priceAmount: 2990,
        period: '/ month',
        desc: 'Everything you need to run a busy, growing retail business.',
        features: [
            { text: 'Up to 5,000 Products', included: true },
            { text: '10 Staff Accounts', included: true },
            { text: 'Basic POS & GRN', included: true },
            { text: 'Unlimited Customer Credit (Naya Potha)', included: true },
            { text: 'Priority Support', included: true },
            { text: 'Offline POS (PWA)', included: true },
            { text: 'Smart Expiry Alerts', included: true },
            { text: 'Full Analytics Dashboard', included: true }
        ],
        buttonText: 'Start 14-Day Free Trial',
        popular: false,
        selfServe: true,
        limits: { maxProducts: 5000, maxUsers: 10 }
    },
    {
        slug: 'enterprise',
        name: 'Enterprise',
        badge: '',
        price: 'From Rs. 7,500',
        priceAmount: null,
        period: '/ branch / month',
        desc: 'For supermarket chains and multi-branch operations.',
        features: [
            { text: 'Unlimited Products', included: true },
            { text: 'Unlimited Staff', included: true },
            { text: 'Multi-tenant (Isolated Branches)', included: true },
            { text: 'Dedicated Account Manager', included: true },
            { text: 'Unlimited Customer Credit (Naya Potha)', included: true },
            { text: 'Offline POS (PWA)', included: true },
            { text: 'Smart Expiry Alerts', included: true },
            { text: 'Custom Integrations & SLA', included: true }
        ],
        buttonText: 'Contact Sales',
        popular: false,
        selfServe: false,
        limits: { maxProducts: null, maxUsers: null }
    }
];

const formatLimit = (value) => {
    if (value === null || value === undefined) return 'Unlimited';
    return Number(value).toLocaleString();
};

const Settings = () => {
    const fetchPlanFeatures = usePlanStore((state) => state.fetchPlanFeatures);

    const [activeTab, setActiveTab] = useState('profile');
    const [shopData, setShopData] = useState(null);
    const [trialDaysRemaining, setTrialDaysRemaining] = useState(0);
    const [paymentHistory, setPaymentHistory] = useState([]);
    const [plans, setPlans] = useState(FALLBACK_PLANS);
    const [isLoading, setIsLoading] = useState(true);
    const [isSavingProfile, setIsSavingProfile] = useState(false);

    const [formData, setFormData] = useState({
        name: '',
        phone: '',
        address: '',
        currency: 'LKR',
        taxRate: 0,
        billPrefix: 'INV',
        timezone: 'Asia/Colombo',
        deliveryFee: 0
    });

    const [showUpgradeModal, setShowUpgradeModal] = useState(false);
    const [selectedPlan, setSelectedPlan] = useState(null);
    const [paymentMethod, setPaymentMethod] = useState('Online Transfer');
    const [transactionId, setTransactionId] = useState('');
    const [receiptFile, setReceiptFile] = useState(null);
    const [upgradeLoading, setUpgradeLoading] = useState(false);
    const [upgradeError, setUpgradeError] = useState('');

    const fetchShopData = useCallback(async () => {
        try {
            const [subResult, plansResult] = await Promise.allSettled([
                API.get('/subscription'),
                API.get('/plans')
            ]);

            if (subResult.status === 'fulfilled' && subResult.value.data?.success) {
                const { shop, trialDaysRemaining: days, paymentHistory: history } = subResult.value.data.data;
                setShopData(shop);
                setTrialDaysRemaining(days || 0);
                setPaymentHistory(Array.isArray(history) ? history : []);
                setFormData({
                    name: shop.name || '',
                    phone: shop.phone || '',
                    address: shop.address || '',
                    currency: shop.currency || 'LKR',
                    taxRate: shop.taxRate || 0,
                    billPrefix: shop.billPrefix || 'INV',
                    timezone: shop.timezone || 'Asia/Colombo',
                    deliveryFee: shop.deliveryFee || 0
                });
            } else {
                throw new Error('Failed to load subscription data');
            }

            if (
                plansResult.status === 'fulfilled' &&
                plansResult.value.data?.success &&
                Array.isArray(plansResult.value.data.data) &&
                plansResult.value.data.data.length > 0
            ) {
                setPlans(plansResult.value.data.data);
            }
        } catch (error) {
            Swal.fire({
                title: 'Error',
                text: error.response?.data?.error || 'Failed to load shop settings.',
                icon: 'error',
                customClass: { popup: 'dark:bg-slate-800 dark:text-slate-100 rounded-[2rem]' }
            });
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchShopData();
    }, [fetchShopData]);

    const handleProfileSave = async (e) => {
        e.preventDefault();
        setIsSavingProfile(true);
        try {
            const res = await API.put('/subscription/settings', formData);
            if (res.data?.success) {
                setShopData(res.data.data);
                Swal.fire({
                    toast: true,
                    position: 'top-end',
                    icon: 'success',
                    title: 'Settings saved securely',
                    showConfirmButton: false,
                    timer: 2000,
                    customClass: { popup: 'dark:bg-slate-800 dark:text-slate-100' }
                });
            }
        } catch (error) {
            Swal.fire({
                title: 'Update Failed',
                text: error.response?.data?.error || 'Failed to update settings',
                icon: 'error',
                customClass: { popup: 'dark:bg-slate-800 dark:text-slate-100 rounded-[2rem]' }
            });
        } finally {
            setIsSavingProfile(false);
        }
    };

    const handleContactSales = (plan) => {
        const shopName = shopData?.name || 'My Shop';
        const currentTier = (shopData?.subscriptionPlan || 'free').toUpperCase();
        const message = `Hello NexiaCore Sales! I'd like to inquire about the ${plan.name} plan (${plan.price} ${plan.period}) for my shop "${shopName}" (Current plan: ${currentTier}).`;
        const whatsappUrl = `https://wa.me/${SALES_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
        window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
    };

    const openUpgradeModal = (plan) => {
    const normalizedSlug = String(plan?.slug || plan?.name || '').trim().toLowerCase();
    if (!plan || plan.selfServe === false || normalizedSlug === 'enterprise') {
        handleContactSales(plan || { name: 'Enterprise', price: 'From Rs. 7,500', period: '/ branch / month' });
        return;
    }
    setSelectedPlan({ ...plan, slug: normalizedSlug });
    setPaymentMethod('Online Transfer');
    setTransactionId('');
    setReceiptFile(null);
    setUpgradeError('');
    setShowUpgradeModal(true);
};

    const handleUpgrade = async (e) => {
        e.preventDefault();

        const targetSlug = String(selectedPlan?.slug || selectedPlan?.name || '').trim().toLowerCase();
        if (!selectedPlan || selectedPlan.selfServe === false || !targetSlug || paymentMethod === 'PayHere') return;

        setUpgradeLoading(true);
        setUpgradeError('');

        try {
            const submitData = new FormData();
            submitData.append('plan', targetSlug);
            submitData.append('paymentMethod', paymentMethod);

            if (paymentMethod === 'Online Transfer') {
                if (!transactionId || transactionId.trim().length < 5) {
                    setUpgradeError('Please enter a valid transaction reference (min 5 characters)');
                    setUpgradeLoading(false);
                    return;
                }
                submitData.append('transactionId', transactionId.trim());
            }

            if (paymentMethod === 'Bank Deposit') {
                if (!receiptFile) {
                    setUpgradeError('Please upload your bank deposit slip');
                    setUpgradeLoading(false);
                    return;
                }
                submitData.append('receipt', receiptFile);
            }

            const res = await API.post('/subscription/upgrade', submitData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            Swal.fire({
                title: 'Submitted',
                text: res.data?.message || 'Your upgrade request has been submitted.',
                icon: 'success',
                customClass: { popup: 'dark:bg-slate-800 dark:text-slate-100 rounded-[2rem]' }
            });

            setShowUpgradeModal(false);
            setSelectedPlan(null);
            await Promise.all([fetchShopData(), fetchPlanFeatures()]);
        } catch (err) {
            setUpgradeError(err.response?.data?.error || 'Upgrade failed');
        } finally {
            setUpgradeLoading(false);
        }
    };

    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 5 * 1024 * 1024) {
            Swal.fire({
                title: 'File Too Large',
                text: 'Maximum file size allowed is 5MB',
                icon: 'warning',
                customClass: { popup: 'dark:bg-slate-800 dark:text-slate-100 rounded-[2rem]' }
            });
            return;
        }
        setReceiptFile(file);
    };

    if (isLoading) {
        return (
            <div className="flex justify-center items-center min-h-[60vh]">
                <Loader2 className="animate-spin text-blue-600" size={48} />
            </div>
        );
    }

    if (!shopData) {
        return (
            <div className="text-center text-red-500 mt-20 font-bold">
                Failed to load shop settings. Please refresh and try again.
            </div>
        );
    }

    const currentPlanSlug = (shopData.subscriptionPlan || 'free').toLowerCase();
    const currentStatus = (shopData.planStatus || 'active').toLowerCase();

    const pendingPayment = (paymentHistory || []).find((p) => p.status === 'pending_verification');
    const pendingPlanSlug = pendingPayment?.plan ? pendingPayment.plan.toLowerCase() : null;
    const hasAnyPending = Boolean(pendingPlanSlug) || currentStatus === 'pending_verification';

    const latestPayment = paymentHistory?.length > 0 ? paymentHistory[0] : null;
    const wasRejected = latestPayment?.status === 'rejected';

    const isCurrentTier = (slug) => {
        if (slug === 'free') {
            return currentPlanSlug === 'free' && currentStatus !== 'trial';
        }
        return currentPlanSlug === slug && currentStatus === 'active';
    };

    const formattedSelectedAmount =
        typeof selectedPlan?.priceAmount === 'number'
            ? `Rs. ${selectedPlan.priceAmount.toLocaleString()}.00`
            : selectedPlan?.price || 'Custom';

    return (
        <div className="p-4 md:p-8 max-w-7xl mx-auto font-sans animate-in fade-in duration-500 dark:[color-scheme:dark] transition-colors duration-500">
            <h1 className="text-3xl font-black text-slate-800 dark:text-slate-100 tracking-tighter mb-8 transition-colors">
                TENANT SETTINGS
            </h1>

            {/* Animated Tabs */}
            <div className="flex gap-4 md:gap-6 mb-8 border-b border-slate-200 dark:border-slate-800 transition-colors">
                <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    className={`relative pb-4 px-2 md:px-4 font-black text-[10px] md:text-xs uppercase tracking-widest transition-colors duration-300 flex items-center gap-2 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 rounded-t-2xl ${
                        activeTab === 'profile'
                            ? 'text-blue-600 dark:text-blue-500'
                            : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'
                    }`}
                >
                    <Store size={16} className="shrink-0" />
                    <span className="hidden md:inline-block">Shop Profile</span>
                    <span className="md:hidden">Profile</span>
                    <span
                        className={`absolute bottom-0 left-0 w-full h-[3px] rounded-t-full bg-blue-600 dark:bg-blue-500 transition-transform duration-300 ease-out origin-left ${
                            activeTab === 'profile' ? 'scale-x-100' : 'scale-x-0'
                        }`}
                    />
                </button>

                <button
                    type="button"
                    onClick={() => setActiveTab('subscription')}
                    className={`relative pb-4 px-2 md:px-4 font-black text-[10px] md:text-xs uppercase tracking-widest transition-colors duration-300 flex items-center gap-2 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 rounded-t-2xl ${
                        activeTab === 'subscription'
                            ? 'text-blue-600 dark:text-blue-500'
                            : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'
                    }`}
                >
                    <CreditCard size={16} className="shrink-0" />
                    <span className="hidden md:inline-block">Subscription & Billing</span>
                    <span className="md:hidden">Billing</span>
                    <span
                        className={`absolute bottom-0 left-0 w-full h-[3px] rounded-t-full bg-blue-600 dark:bg-blue-500 transition-transform duration-300 ease-out origin-left ${
                            activeTab === 'subscription' ? 'scale-x-100' : 'scale-x-0'
                        }`}
                    />
                </button>
            </div>

            {/* TAB 1: SHOP PROFILE */}
            {activeTab === 'profile' && (
                <form
                    onSubmit={handleProfileSave}
                    className="bg-white dark:bg-slate-900/60 backdrop-blur-md p-6 md:p-8 rounded-3xl shadow-sm dark:shadow-none border border-slate-100 dark:border-slate-800/60 max-w-4xl transition-colors animate-in fade-in zoom-in-[0.98] slide-in-from-bottom-4 duration-500"
                >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                            <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1 transition-colors">
                                Shop Name
                            </label>
                            <input
                                type="text"
                                className="w-full mt-2 p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-2xl font-bold text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 transition-all"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                required
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1 transition-colors">
                                Phone Number
                            </label>
                            <input
                                type="text"
                                className="w-full mt-2 p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-2xl font-bold text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 transition-all"
                                value={formData.phone}
                                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                            />
                        </div>
                        <div className="md:col-span-2">
                            <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1 transition-colors">
                                Physical Address
                            </label>
                            <textarea
                                className="w-full mt-2 p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-2xl font-bold text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 transition-all"
                                rows="2"
                                value={formData.address}
                                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1 transition-colors">
                                Base Currency
                            </label>
                            <input
                                type="text"
                                className="w-full mt-2 p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-2xl font-bold text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 uppercase transition-all"
                                value={formData.currency}
                                onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1 transition-colors">
                                Tax Rate (%)
                            </label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                max="100"
                                className="w-full mt-2 p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-2xl font-bold text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 transition-all"
                                value={formData.taxRate}
                                onChange={(e) =>
                                    setFormData({ ...formData, taxRate: parseFloat(e.target.value) || 0 })
                                }
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1 transition-colors">
                                Invoice Prefix
                            </label>
                            <input
                                type="text"
                                className="w-full mt-2 p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-2xl font-bold text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 uppercase transition-all"
                                value={formData.billPrefix}
                                onChange={(e) => setFormData({ ...formData, billPrefix: e.target.value })}
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1 transition-colors">
                                Delivery Fee (LKR)
                            </label>
                            <input
                                type="number"
                                min="0"
                                className="w-full mt-2 p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-2xl font-bold text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 transition-all"
                                value={formData.deliveryFee}
                                onChange={(e) =>
                                    setFormData({ ...formData, deliveryFee: parseFloat(e.target.value) || 0 })
                                }
                            />
                        </div>
                    </div>
                    <button
                        type="submit"
                        disabled={isSavingProfile}
                        className="mt-8 md:mt-10 w-full md:w-auto px-8 py-4 bg-blue-600 text-white font-black text-xs uppercase tracking-widest rounded-2xl flex justify-center items-center gap-2 hover:bg-blue-700 active:scale-95 shadow-xl shadow-blue-100 dark:shadow-none transition-all disabled:opacity-60"
                    >
                        {isSavingProfile ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                        {isSavingProfile ? 'Saving...' : 'Save Configuration'}
                    </button>
                </form>
            )}

            {/* TAB 2: SUBSCRIPTION & BILLING */}
            {activeTab === 'subscription' && (
                <div className="space-y-8 animate-in fade-in zoom-in-[0.98] slide-in-from-bottom-4 duration-500">
                    {wasRejected && !hasAnyPending && latestPayment && (
                        <div className="bg-red-50 dark:bg-red-500/10 border-l-4 border-red-500 p-5 rounded-r-2xl flex items-center gap-4 font-bold text-sm shadow-sm dark:shadow-none transition-colors">
                            <XCircle className="text-red-500 dark:text-red-400 shrink-0" size={28} />
                            <div className="flex flex-col">
                                <span className="text-red-800 dark:text-red-400 uppercase tracking-tight font-black">
                                    Verification Failed
                                </span>
                                <span className="text-red-600 dark:text-red-500 text-xs mt-1">
                                    Reason: <span className="italic">"{latestPayment.rejectionReason || 'Invalid slip'}"</span> — Please submit a valid payment reference or slip to activate your plan.
                                </span>
                            </div>
                        </div>
                    )}

                    {currentStatus === 'pending_verification' && (
                        <div className="bg-amber-50 dark:bg-amber-500/10 border-l-4 border-amber-500 p-5 rounded-r-2xl flex items-center gap-3 font-bold text-sm shadow-sm dark:shadow-none transition-colors">
                            <Clock className="text-amber-500 shrink-0" size={24} />
                            <p className="text-amber-800 dark:text-amber-400">
                                Your payment for the <span className="uppercase font-black">{pendingPlanSlug || 'selected'}</span> plan is under review. Activation completes within 1–2 business days.
                            </p>
                        </div>
                    )}

                    {currentStatus === 'trial' && !hasAnyPending && (
                        <div
                            className={`p-5 rounded-2xl flex items-center gap-3 font-bold text-sm border-l-4 transition-colors ${
                                trialDaysRemaining <= 3
                                    ? 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border-red-500'
                                    : 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-400 border-amber-500'
                            }`}
                        >
                            <AlertCircle size={20} className="shrink-0" />
                            <p>
                                Your SaaS trial ends in {trialDaysRemaining} {trialDaysRemaining === 1 ? 'day' : 'days'}. Choose Starter or Pro below to keep uninterrupted access.
                            </p>
                        </div>
                    )}

                    {/* Current Plan Hero Card */}
                    <div className="bg-slate-900 dark:bg-slate-950/80 text-white p-8 md:p-10 rounded-3xl shadow-2xl relative overflow-hidden flex flex-col md:flex-row justify-between items-start md:items-center gap-6 transition-colors">
                        <div className="absolute top-0 right-0 opacity-10 pointer-events-none">
                            <CreditCard size={200} className="-mt-10 -mr-10" />
                        </div>
                        <div className="relative z-10">
                            <p className="text-slate-400 font-black uppercase tracking-widest text-[10px] mb-3">
                                Active Subscription
                            </p>
                            <h2 className="text-4xl md:text-5xl font-black uppercase tracking-tighter flex flex-wrap items-center gap-4">
                                {shopData.subscriptionPlan || 'FREE'}
                                <span
                                    className={`px-4 py-1.5 text-[10px] md:text-xs rounded-full font-black tracking-widest text-white ${
                                        currentStatus === 'active'
                                            ? 'bg-emerald-500'
                                            : currentStatus === 'pending_verification' || currentStatus === 'trial'
                                                ? 'bg-amber-500'
                                                : 'bg-red-500'
                                    }`}
                                >
                                    {currentStatus.replace('_', ' ')}
                                </span>
                            </h2>
                            {shopData.planExpiresAt && (
                                <p className="text-slate-400 text-xs font-bold mt-4 uppercase tracking-widest">
                                    Valid until:{' '}
                                    <span className="text-white">
                                        {new Date(shopData.planExpiresAt).toLocaleDateString()}
                                    </span>
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Live 4-Tier Plan Cards (Synced with MongoDB /api/plans) */}
                    <div>
                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
                            <div>
                                <h3 className="font-black text-lg text-slate-800 dark:text-slate-100 tracking-tighter uppercase">
                                    Available Plans
                                </h3>
                                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
                                    Live pricing and limits synced directly with NexiaCore billing.
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
                            {plans.map((plan) => {
                                const slug = String(plan.slug || plan.name || '').trim().toLowerCase();
                                const isCurrent = isCurrentTier(slug);
                                const isPending = pendingPlanSlug === slug;
                                const isEnterprise = plan.selfServe === false || slug === 'enterprise';
                                const isFree = slug === 'free';
                                const highlight = Boolean(plan.popular);

                                return (
                                    <div
                                        key={slug}
                                        className={`relative flex flex-col rounded-3xl p-6 border transition-all duration-300 ${
                                            highlight
                                                ? 'bg-slate-900 dark:bg-slate-900 text-white border-blue-500/60 shadow-xl shadow-blue-950/20'
                                                : 'bg-white dark:bg-slate-900/60 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none'
                                        }`}
                                    >
                                        {plan.badge && (
                                            <span className="absolute -top-3 right-5 inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400 text-amber-950 text-[10px] font-black uppercase tracking-widest shadow">
                                                <Sparkles size={11} />
                                                {plan.badge}
                                            </span>
                                        )}

                                        <div className="mb-4">
                                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                                <h4 className="text-lg font-black uppercase tracking-tight">
                                                    {plan.name}
                                                </h4>
                                                {isCurrent && (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-black uppercase tracking-widest">
                                                        <CheckCircle2 size={11} />
                                                        Current
                                                    </span>
                                                )}
                                            </div>
                                            <p
                                                className={`text-xs leading-relaxed min-h-[34px] ${
                                                    highlight ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                                                }`}
                                            >
                                                {plan.desc}
                                            </p>
                                        </div>

                                        <div className="pb-4 mb-4 border-b border-slate-200/70 dark:border-slate-800">
                                            <div className="flex flex-wrap items-baseline gap-1.5">
                                                <span className="text-2xl font-black tracking-tight">
                                                    {plan.price}
                                                </span>
                                                {plan.period && (
                                                    <span
                                                        className={`text-xs font-bold ${
                                                            highlight ? 'text-slate-400' : 'text-slate-400 dark:text-slate-500'
                                                        }`}
                                                    >
                                                        {plan.period}
                                                    </span>
                                                )}
                                            </div>

                                            {plan.limits && (
                                                <div className="flex flex-wrap gap-2 mt-3">
                                                    <span
                                                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                                                            highlight
                                                                ? 'bg-white/10 text-slate-200'
                                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                                        }`}
                                                    >
                                                        {formatLimit(plan.limits.maxProducts)} Products
                                                    </span>
                                                    <span
                                                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                                                            highlight
                                                                ? 'bg-white/10 text-slate-200'
                                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                                        }`}
                                                    >
                                                        {formatLimit(plan.limits.maxUsers)} Staff
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        <ul className="flex-1 space-y-2.5 mb-6">
                                            {(plan.features || []).map((feat, idx) => (
                                                <li
                                                    key={`${slug}-feat-${idx}`}
                                                    className={`flex items-start gap-2 text-xs font-semibold ${
                                                        feat.included
                                                            ? highlight
                                                                ? 'text-slate-100'
                                                                : 'text-slate-700 dark:text-slate-200'
                                                            : highlight
                                                                ? 'text-slate-500 line-through'
                                                                : 'text-slate-400 dark:text-slate-600 line-through'
                                                    }`}
                                                >
                                                    <span
                                                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                                                            feat.included
                                                                ? highlight
                                                                    ? 'bg-emerald-500/20 text-emerald-400'
                                                                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                                                : highlight
                                                                    ? 'bg-white/5 text-slate-500'
                                                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                                                        }`}
                                                    >
                                                        {feat.included ? <Check size={10} strokeWidth={3} /> : <X size={10} strokeWidth={3} />}
                                                    </span>
                                                    <span>{feat.text}</span>
                                                </li>
                                            ))}
                                        </ul>

                                        {/* Plan CTA */}
                                        {isCurrent ? (
                                            <div
                                                className={`w-full py-3.5 px-4 rounded-2xl text-[10px] font-black uppercase tracking-widest text-center flex items-center justify-center gap-1.5 ${
                                                    highlight
                                                        ? 'bg-white/10 text-emerald-300'
                                                        : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                                }`}
                                            >
                                                <CheckCircle2 size={14} />
                                                Active Plan
                                            </div>
                                        ) : isFree ? (
                                            <div
                                                className={`w-full py-3.5 px-4 rounded-2xl text-[10px] font-black uppercase tracking-widest text-center ${
                                                    highlight
                                                        ? 'bg-white/10 text-slate-300'
                                                        : 'bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400'
                                                }`}
                                            >
                                                Base Tier
                                            </div>
                                        ) : isEnterprise ? (
                                            <button
                                                type="button"
                                                onClick={() => handleContactSales(plan)}
                                                className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all active:scale-95 shadow-md shadow-emerald-600/20"
                                            >
                                                <MessageCircle size={15} />
                                                Contact Sales (WhatsApp)
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => openUpgradeModal(plan)}
                                                disabled={hasAnyPending}
                                                className={`w-full py-3.5 px-4 rounded-2xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all active:scale-95 ${
                                                    hasAnyPending
                                                        ? 'bg-slate-300 dark:bg-slate-800 text-slate-500 dark:text-slate-500 cursor-not-allowed'
                                                        : highlight
                                                            ? 'bg-blue-500 hover:bg-blue-400 text-white shadow-lg shadow-blue-500/30'
                                                            : 'bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-200 dark:shadow-none'
                                                }`}
                                            >
                                                {isPending ? (
                                                    <>
                                                        <Clock size={15} className="animate-pulse" />
                                                        Pending Review
                                                    </>
                                                ) : (
                                                    <>
                                                        <ArrowUpCircle size={15} />
                                                        Upgrade to {plan.name}
                                                    </>
                                                )}
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Financial Payment History */}
                    <div className="bg-white dark:bg-slate-900/60 backdrop-blur-md rounded-3xl border border-slate-100 dark:border-slate-800/60 p-6 md:p-8 shadow-sm dark:shadow-none transition-colors">
                        <h3 className="font-black text-lg text-slate-800 dark:text-slate-100 tracking-tighter mb-6 uppercase">
                            Billing History
                        </h3>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-separate border-spacing-y-2">
                                <thead>
                                    <tr className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                                        <th className="pb-2 pl-4">Timestamp</th>
                                        <th className="pb-2">Tier</th>
                                        <th className="pb-2">Investment</th>
                                        <th className="pb-2">Gateway</th>
                                        <th className="pb-2">Status</th>
                                        <th className="pb-2 pr-4 text-right">Reference</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(paymentHistory || []).length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan="6"
                                                className="py-12 text-center text-slate-400 dark:text-slate-500 text-xs font-bold uppercase tracking-widest"
                                            >
                                                No financial records found
                                            </td>
                                        </tr>
                                    ) : (
                                        paymentHistory.map((payment) => (
                                            <tr
                                                key={payment._id}
                                                className="bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                            >
                                                <td className="p-4 rounded-l-2xl text-xs font-bold text-slate-600 dark:text-slate-400">
                                                    {payment.createdAt
                                                        ? new Date(payment.createdAt).toLocaleDateString()
                                                        : '—'}
                                                </td>
                                                <td className="p-4 text-xs font-black uppercase text-slate-800 dark:text-slate-200">
                                                    {payment.plan}
                                                </td>
                                                <td className="p-4 text-xs font-black text-blue-600 dark:text-blue-400">
                                                    {payment.currency || 'LKR'} {(payment.amount ?? 0).toLocaleString()}
                                                </td>
                                                <td className="p-4 text-xs font-bold text-slate-600 dark:text-slate-400">
                                                    {payment.paymentMethod}
                                                </td>
                                                <td className="p-4">
                                                    <span
                                                        className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${
                                                            payment.status === 'completed'
                                                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                                                                : payment.status === 'pending_verification'
                                                                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400'
                                                                    : payment.status === 'rejected'
                                                                        ? 'bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-400'
                                                                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                                                        }`}
                                                    >
                                                        {(payment.status || 'unknown').replace('_', ' ')}
                                                    </span>
                                                </td>
                                                <td className="p-4 rounded-r-2xl text-xs text-slate-400 dark:text-slate-500 font-mono text-right flex justify-end gap-2 items-center">
                                                    {payment.transactionId || 'N/A'}
                                                    {payment.receiptUrl && (
                                                        <a
                                                            href={payment.receiptUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="text-blue-500 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                                                            title="View Slip"
                                                        >
                                                            <UploadCloud size={14} />
                                                        </a>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* Self-Serve Upgrade Modal (Starter / Pro only) */}
            {showUpgradeModal && selectedPlan && (
                <div className="fixed inset-0 bg-slate-900/60 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-colors">
                    <form
                        onSubmit={handleUpgrade}
                        className="bg-white dark:bg-[#0f172a] rounded-3xl w-full max-w-lg shadow-2xl animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh] transition-colors"
                    >
                        <div className="p-6 md:p-8 shrink-0 pb-4">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <h2 className="text-2xl md:text-3xl font-black tracking-tighter mb-1 uppercase text-slate-800 dark:text-slate-100">
                                        Deploy {selectedPlan.name}
                                    </h2>
                                    <p className="text-xs font-bold text-slate-400 dark:text-slate-500">
                                        Choose your preferred payment method to proceed.
                                    </p>
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="text-lg font-black text-blue-600 dark:text-blue-400">
                                        {selectedPlan.price}
                                    </p>
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        {selectedPlan.period}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="px-6 md:px-8 space-y-6 overflow-y-auto pb-4">
                            <div className="flex bg-slate-100 dark:bg-slate-800/50 p-1 rounded-2xl transition-colors overflow-x-auto snap-x">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPaymentMethod('PayHere');
                                        setUpgradeError('');
                                    }}
                                    className={`flex-1 min-w-[130px] snap-start py-3 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all ${
                                        paymentMethod === 'PayHere'
                                            ? 'bg-white dark:bg-slate-700 shadow-sm text-amber-500'
                                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'
                                    }`}
                                >
                                    Pay Online (Soon)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPaymentMethod('Online Transfer');
                                        setUpgradeError('');
                                    }}
                                    className={`flex-1 min-w-[130px] snap-start py-3 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all ${
                                        paymentMethod === 'Online Transfer'
                                            ? 'bg-white dark:bg-slate-700 shadow-sm text-blue-600 dark:text-blue-400'
                                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'
                                    }`}
                                >
                                    Bank Transfer
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPaymentMethod('Bank Deposit');
                                        setUpgradeError('');
                                    }}
                                    className={`flex-1 min-w-[130px] snap-start py-3 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all ${
                                        paymentMethod === 'Bank Deposit'
                                            ? 'bg-white dark:bg-slate-700 shadow-sm text-blue-600 dark:text-blue-400'
                                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'
                                    }`}
                                >
                                    Slip Upload
                                </button>
                            </div>

                            {paymentMethod === 'PayHere' ? (
                                <div className="space-y-4 animate-in slide-in-from-left-4 duration-300">
                                    <div className="bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-2xl p-6 text-center relative overflow-hidden">
                                        <div className="absolute top-6 -right-12 w-48 bg-amber-500 text-white text-[9px] font-black uppercase tracking-[0.3em] py-1.5 text-center rotate-45 shadow-sm">
                                            Coming Soon
                                        </div>

                                        <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-lg text-[10px] font-black uppercase tracking-widest mb-4 mt-2">
                                            Setup in Progress
                                        </div>
                                        <p className="text-3xl font-black text-slate-800 dark:text-slate-100 mb-2 opacity-60">
                                            {formattedSelectedAmount}{' '}
                                            <span className="text-sm text-slate-400">{selectedPlan.period}</span>
                                        </p>
                                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-5">
                                            Automated online payments via PayHere are currently awaiting live gateway activation. Please use Bank Transfer or Slip Upload for now.
                                        </p>
                                        <div className="flex justify-center gap-2 opacity-40 grayscale">
                                            <span className="px-3 py-1.5 bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 rounded font-black text-[10px] tracking-widest border border-blue-200 dark:border-blue-800/50">
                                                VISA
                                            </span>
                                            <span className="px-3 py-1.5 bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300 rounded font-black text-[10px] tracking-widest border border-red-200 dark:border-red-800/50">
                                                MASTERCARD
                                            </span>
                                            <span className="px-3 py-1.5 bg-sky-100 dark:bg-sky-900/30 text-sky-800 dark:text-sky-300 rounded font-black text-[10px] tracking-widest border border-sky-200 dark:border-sky-800/50">
                                                AMEX
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            ) : paymentMethod === 'Online Transfer' ? (
                                <div className="space-y-4 animate-in slide-in-from-left-4 duration-300">
                                    <div className="p-4 bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-2xl text-xs font-bold text-blue-800 dark:text-blue-300">
                                        Amount to transfer:{' '}
                                        <span className="font-black">{formattedSelectedAmount}</span> ({selectedPlan.name} Plan — 30 days)
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">
                                            Transaction Reference ID
                                        </label>
                                        <input
                                            type="text"
                                            className="w-full p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-2xl font-mono text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 transition-colors"
                                            placeholder="e.g. TXN-98234234"
                                            value={transactionId}
                                            onChange={(e) => setTransactionId(e.target.value)}
                                        />
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-4 animate-in slide-in-from-right-4 duration-300">
                                    <div className="p-4 bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-2xl text-xs font-bold text-blue-800 dark:text-blue-300">
                                        Deposit amount:{' '}
                                        <span className="font-black">{formattedSelectedAmount}</span> ({selectedPlan.name} Plan — 30 days)
                                    </div>
                                    <label className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">
                                        Upload Bank Slip
                                    </label>
                                    <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 rounded-2xl p-6 text-center hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors relative group">
                                        <input
                                            type="file"
                                            id="receiptFile"
                                            accept="image/jpeg, image/png, application/pdf"
                                            onChange={handleFileChange}
                                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                        />
                                        <div className="flex flex-col items-center justify-center gap-2 pointer-events-none">
                                            <UploadCloud
                                                size={32}
                                                className={`transition-transform ${
                                                    receiptFile
                                                        ? 'text-emerald-500'
                                                        : 'text-blue-400 dark:text-blue-500 group-hover:scale-110'
                                                }`}
                                            />
                                            <span
                                                className={`text-xs font-bold ${
                                                    receiptFile
                                                        ? 'text-emerald-600 dark:text-emerald-400'
                                                        : 'text-slate-500 dark:text-slate-400'
                                                }`}
                                            >
                                                {receiptFile ? receiptFile.name : 'Click to upload JPG, PNG or PDF'}
                                            </span>
                                            {!receiptFile && (
                                                <span className="text-[9px] text-slate-400 dark:text-slate-500 uppercase tracking-widest font-black mt-1">
                                                    Max 5MB
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl text-[10px] text-slate-600 dark:text-slate-400 font-black uppercase tracking-widest leading-relaxed">
                                        Upload your bank deposit slip. Our team verifies within 1–2 business days.
                                    </div>
                                </div>
                            )}

                            {upgradeError && (
                                <div className="p-3 bg-red-50 dark:bg-red-500/10 border border-red-100 dark:border-red-500/20 rounded-xl text-red-600 dark:text-red-400 text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 animate-in fade-in zoom-in">
                                    <AlertCircle size={14} /> {upgradeError}
                                </div>
                            )}
                        </div>

                        <div className="p-6 md:p-8 shrink-0 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 rounded-b-3xl flex gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    setShowUpgradeModal(false);
                                    setSelectedPlan(null);
                                }}
                                disabled={upgradeLoading}
                                className="flex-1 py-4 bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase tracking-widest rounded-2xl hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                disabled={upgradeLoading || paymentMethod === 'PayHere'}
                                className={`flex-[2] py-4 text-white text-[10px] font-black uppercase tracking-widest rounded-2xl transition-colors shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 ${
                                    paymentMethod === 'PayHere'
                                        ? 'bg-slate-400 dark:bg-slate-700 cursor-not-allowed shadow-none'
                                        : 'bg-slate-900 dark:bg-blue-600 hover:bg-black dark:hover:bg-blue-500 shadow-slate-900/20 dark:shadow-none'
                                }`}
                            >
                                {upgradeLoading ? (
                                    <Loader2 className="animate-spin" size={16} />
                                ) : paymentMethod === 'PayHere' ? (
                                    'Currently Unavailable'
                                ) : paymentMethod === 'Online Transfer' ? (
                                    'Submit Transfer Ref'
                                ) : (
                                    'Submit for Verification'
                                )}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default Settings;