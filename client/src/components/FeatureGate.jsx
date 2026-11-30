import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, ArrowRight, Zap } from 'lucide-react';
import usePlanStore from '../store/planStore';

const PLAN_LABELS = { free: 'Free', starter: 'Starter', pro: 'Pro', enterprise: 'Enterprise' };

export default function FeatureGate({ feature, children, featureNameTitle = 'This Feature' }) {
    const navigate = useNavigate();

    const features      = usePlanStore((s) => s.features);
    const hasAccess     = usePlanStore((s) => s.features?.[feature]);
    const isLoading     = usePlanStore((s) => s.isLoading);
    const effectivePlan = usePlanStore((s) => s.effectivePlan) || 'free';
    const requiredPlan  = usePlanStore((s) => s.requiredPlans?.[feature]) || 'pro';
    const loadFailed = usePlanStore((s) => s.loadFailed);

    const currentLabel  = PLAN_LABELS[effectivePlan]  || 'Free';
    const requiredLabel = PLAN_LABELS[requiredPlan] || 'Pro';
    

    // Treat "plan data not fetched yet" as loading, so the paywall never flashes for paying users
    if (isLoading || features == null) {
        return (
            <div className="w-full min-h-[400px] flex items-center justify-center bg-slate-50/50 rounded-[2rem] border border-slate-100">
                <div className="flex flex-col items-center gap-3">
                    <div className="w-8 h-8 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
                    <span className="text-sm font-bold text-slate-400">Verifying access...</span>
                </div>
            </div>
        );
    }

    if (loadFailed) {
    return (
        <div className="w-full min-h-[300px] flex flex-col items-center justify-center gap-3 bg-slate-50 rounded-[2rem] border border-slate-200">
            <p className="text-sm font-bold text-slate-500">Could not verify your plan.</p>
            <button
                onClick={() => usePlanStore.getState().fetchPlanFeatures()}
                className="bg-slate-900 text-white text-sm font-bold px-5 py-2 rounded-xl"
            >
                Try again
            </button>
        </div>
    );
}

    if (hasAccess) {
        return <>{children}</>;
    }

    return (
        <div className="w-full min-h-[500px] flex flex-col items-center justify-center p-6 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] bg-slate-50/80 rounded-[2rem] border border-slate-200 relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-t from-slate-100 via-white/80 to-white/40"></div>

            <div className="bg-white p-8 md:p-10 rounded-3xl shadow-2xl border border-amber-200/50 flex flex-col items-center text-center max-w-lg relative z-10 transform transition-transform hover:scale-105 duration-300">
                <div className="w-20 h-20 bg-amber-50 rounded-full flex items-center justify-center mb-5 shadow-inner border border-amber-100">
                    <Lock size={36} className="text-amber-500" />
                </div>

                <div className="bg-amber-100 text-amber-700 text-[10px] font-black uppercase tracking-widest px-4 py-1.5 rounded-full mb-4 flex items-center gap-1.5 shadow-sm">
                    <Zap size={14} className="fill-amber-500 text-amber-500" /> {requiredLabel} PLAN REQUIRED
                </div>

                <h3 className="text-2xl font-black text-slate-800 tracking-tight mb-3">
                    {featureNameTitle} is Locked
                </h3>

                <p className="text-sm text-slate-500 font-medium mb-8 px-2 leading-relaxed">
                    You are currently on the <span className="font-bold text-slate-700">{currentLabel} plan</span>.
                    Upgrade to <span className="font-bold text-slate-700">{requiredLabel}</span>
                    {requiredPlan !== 'enterprise' && ' or higher'} to unlock this feature.
                </p>

                <div className="flex flex-col sm:flex-row gap-3 w-full">
                    <button
                        onClick={() => navigate('/settings')}
                        className="flex-1 bg-slate-900 hover:bg-blue-600 text-white font-bold py-3.5 px-4 rounded-xl shadow-lg transition-colors flex items-center justify-center gap-2 active:scale-95"
                    >
                        Upgrade to {requiredLabel} <ArrowRight size={18} />
                    </button>
                    <button
                        onClick={() => window.open('https://nexia-core.vercel.app/#pricing', '_blank')}
                        className="flex-1 bg-white hover:bg-slate-50 text-slate-700 font-bold py-3.5 px-4 rounded-xl border border-slate-200 transition-colors active:scale-95"
                    >
                        Learn More
                    </button>
                </div>
            </div>
        </div>
    );
}