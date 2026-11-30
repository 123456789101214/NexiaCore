import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Plan from '../models/Plan.js';
import dns from 'dns';

// server folder eke thiyena .env eka load karanna
dotenv.config();

if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const PLANS = [
  {
    order: 1,
    name: "Free",
    badge: "",
    price: "Rs. 0",
    period: "/ forever",
    desc: "Try NexiaCore with the essentials. No credit card required.",
    features: [
      { text: "Up to 500 Products", included: true },
      { text: "2 Staff Accounts", included: true },
      { text: "Basic POS & GRN", included: true },
      { text: "Customer Credit (up to 10 customers)", included: true },
      { text: "Community Support", included: true },
      { text: "Offline POS (PWA)", included: false },
      { text: "Smart Expiry Alerts", included: false },
      { text: "Full Analytics Dashboard", included: false },
    ],
    buttonText: "Get Started Free",
    link: "https://app.nexiacore.shop/register",
    popular: false
  },
  {
    order: 2,
    name: "Starter",
    badge: "Most Popular",
    price: "Rs. 1,490",
    period: "/ month",
    desc: "Perfect for a single shop that is ready to grow.",
    features: [
      { text: "Up to 2,000 Products", included: true },
      { text: "3 Staff Accounts", included: true },
      { text: "Basic POS & GRN", included: true },
      { text: "Unlimited Customer Credit (Naya Potha)", included: true },
      { text: "Email & WhatsApp Support", included: true },
      { text: "Offline POS (PWA)", included: false },
      { text: "Smart Expiry Alerts", included: false },
      { text: "Full Analytics Dashboard", included: false },
    ],
    buttonText: "Start 14-Day Free Trial",
    link: "https://app.nexiacore.shop/register",
    popular: true
  },
  {
    order: 3,
    name: "Pro",
    badge: "",
    price: "Rs. 2,990",
    period: "/ month",
    desc: "Everything you need to run a busy, growing retail business.",
    features: [
      { text: "Up to 5,000 Products", included: true },
      { text: "10 Staff Accounts", included: true },
      { text: "Basic POS & GRN", included: true },
      { text: "Unlimited Customer Credit (Naya Potha)", included: true },
      { text: "Priority Support", included: true },
      { text: "Offline POS (PWA)", included: true },
      { text: "Smart Expiry Alerts", included: true },
      { text: "Full Analytics Dashboard", included: true },
    ],
    buttonText: "Start 14-Day Free Trial",
    link: "https://app.nexiacore.shop/register",
    popular: false
  },
  {
    order: 4,
    name: "Enterprise",
    badge: "",
    price: "From Rs. 7,500",
    period: "/ branch / month",
    desc: "For supermarket chains and multi-branch operations.",
    features: [
      { text: "Unlimited Products", included: true },
      { text: "Unlimited Staff", included: true },
      { text: "Multi-tenant (Isolated Branches)", included: true },
      { text: "Dedicated Account Manager", included: true },
      { text: "Unlimited Customer Credit (Naya Potha)", included: true },
      { text: "Offline POS (PWA)", included: true },
      { text: "Smart Expiry Alerts", included: true },
      { text: "Custom Integrations & SLA", included: true },
    ],
    buttonText: "Contact Sales",
    link: "#contact",
    popular: false
  }
];

const seedPlansData = async () => {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is missing in .env file");
    }

    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB Connected for seeding...');

    for (const planData of PLANS) {
      await Plan.findOneAndUpdate(
        { name: planData.name },
        planData,
        { upsert: true, new: true }
      );
      console.log(`Plan '${planData.name}' synced successfully.`);
    }

    console.log('All subscription plans seeded successfully!');
    process.exit(0);
  } catch (error) {
    console.error('Error seeding plans:', error);
    process.exit(1);
  }
};

seedPlansData();