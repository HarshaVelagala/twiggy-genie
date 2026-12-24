import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema({
  dishId: { type: String, required: true }, dishName: { type: String, required: true },
  quantity: { type: Number, required: true }, unitPrice: { type: Number, required: true },
  subtotal: { type: Number, required: true },
}, { _id: false });
const orderSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  checkoutKey: { type: String, required: true }, restaurantId: { type: String, required: true },
  restaurantName: { type: String, required: true }, items: { type: [orderItemSchema], required: true },
  subtotal: { type: Number, required: true }, total: { type: Number, required: true },
  deliveryAddress: { type: String, required: true }, paymentMethod: { type: String, enum: ["cod", "demo"], required: true },
  paymentStatus: { type: String, enum: ["pending", "demo_paid"], required: true },
  status: { type: String, enum: ["placed", "confirmed", "preparing", "out_for_delivery", "delivered", "cancelled"], default: "placed" },
  statusHistory: [{ status: { type: String, enum: ["placed", "confirmed", "preparing", "out_for_delivery", "delivered", "cancelled"], required: true }, changedAt: { type: Date, required: true }, changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true } }],
}, { timestamps: true });
orderSchema.index({ userId: 1, checkoutKey: 1, restaurantId: 1 }, { unique: true });
const Order = mongoose.models.Order ?? mongoose.model("Order", orderSchema);
export default Order;
