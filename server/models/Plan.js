import mongoose from 'mongoose';

const featureSchema = new mongoose.Schema({
  text: { 
    type: String, 
    required: true 
  },
  included: { 
    type: Boolean, 
    required: true 
  }
}, { _id: false });

const planSchema = new mongoose.Schema({
  name: { 
    type: String, 
    required: true, 
    unique: true 
  },
  badge: { 
    type: String 
  },
  price: { 
    type: String, 
    required: true 
  },
  period: { 
    type: String, 
    required: true 
  },
  desc: { 
    type: String, 
    required: true 
  },
  features: [featureSchema],
  buttonText: { 
    type: String, 
    required: true 
  },
  link: { 
    type: String, 
    required: true 
  },
  popular: { 
    type: Boolean, 
    default: false 
  }
}, { 
  timestamps: true 
});

export default mongoose.model('Plan', planSchema);