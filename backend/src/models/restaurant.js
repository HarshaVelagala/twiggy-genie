import mongoose from "mongoose";

const restaurantSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    city: { type: String, required: true },
    cuisine: { type: String, required: true },
    description: { type: String, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    rating: { type: Number, required: true },
    open_hours: { type: String, required: true },
    is_open: { type: Boolean, required: true },
    price_band: { type: Number, required: true },
  },
  { id: false },
);

restaurantSchema.index({ city: 1, is_open: 1 });
restaurantSchema.index({ cuisine: 1 });
restaurantSchema.index({ rating: -1 });

const Restaurant =
  mongoose.models.Restaurant ??
  mongoose.model("Restaurant", restaurantSchema);

export default Restaurant;
