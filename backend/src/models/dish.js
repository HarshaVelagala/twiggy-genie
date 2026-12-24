import mongoose from "mongoose";

const dishSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    restaurant_id: { type: String, required: true },
    name: { type: String, required: true },
    veg_type: { type: String, required: true },
    jain_friendly: { type: Boolean, required: true },
    spice_level: { type: Number, required: true },
    allergens: { type: [String], required: true },
    price: { type: Number, required: true },
    prep_minutes: { type: Number, required: true },
    rating: { type: Number, required: true },
  },
  { id: false },
);

dishSchema.index({ restaurant_id: 1, veg_type: 1 });
dishSchema.index({ restaurant_id: 1, jain_friendly: 1 });
dishSchema.index({ allergens: 1 });

const Dish = mongoose.models.Dish ?? mongoose.model("Dish", dishSchema);

export default Dish;
