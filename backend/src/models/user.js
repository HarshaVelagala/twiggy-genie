import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["customer", "admin"], default: "customer", required: true },
  phone: { type: String, trim: true, default: "" },
  address: { type: String, trim: true, default: "" },
  city: { type: String, trim: true, default: "" },
  supportedDiet: {
    type: String,
    enum: ["veg", "nonveg", "jain", "eggetarian"],
    default: "veg",
  },
  allergens: { type: [{ type: String, trim: true }], default: [] },
  defaultBudget: { type: Number, required: true, min: 0, default: 0 },
}, {
  timestamps: true,
});

userSchema.index({ city: 1, supportedDiet: 1 });

const User = mongoose.models.User ?? mongoose.model("User", userSchema);

export default User;
