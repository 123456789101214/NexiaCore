// Single source of truth for plan prices (LKR/month). Keep in sync with seedPlans.js.
export const PLAN_PRICES = { starter: 1490, pro: 2990 };

// Enterprise is "Contact Sales", so it is never self-serve.
export const SELF_SERVE_PLANS = ['free', 'starter', 'pro'];