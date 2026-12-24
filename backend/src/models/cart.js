import mongoose from "mongoose";

const cartSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  items: [{ dishId: { type: String, required: true }, quantity: { type: Number, required: true, min: 1, max: 99 } }],
}, { timestamps: true });

const Cart = mongoose.models.Cart ?? mongoose.model("Cart", cartSchema);
export default Cart;
