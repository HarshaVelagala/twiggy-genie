import mongoose from "mongoose";

const cartSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  items: [{ dishId: { type: String, required: true }, quantity: { type: Number, required: true, min: 1, max: 99 } }],
  revision: { type: Number, default: 0, min: 0 },
}, { timestamps: true });

cartSchema.pre("save", function incrementRevision() {
  this.revision = (this.revision ?? 0) + 1;
});

const Cart = mongoose.models.Cart ?? mongoose.model("Cart", cartSchema);
export default Cart;
