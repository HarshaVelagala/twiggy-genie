import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useCart } from "../../context/CartContext.jsx";

const dietaryLabels = {
  veg: "Vegetarian",
  egg: "Contains egg",
  nonveg: "Non-vegetarian",
};

export default function DishCard({ dish }) {
  const { user } = useAuth(); const { add } = useCart(); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  async function addDish() { setBusy(true); setMessage(""); try { await add(dish.id); setMessage("Added to cart"); } catch (error) { setMessage(error.message); } finally { setBusy(false); } }
  const allergenText = Array.isArray(dish.allergens)
    ? dish.allergens.length
      ? dish.allergens.join(", ")
      : "none listed"
    : "information unavailable";

  return (
    <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-semibold text-slate-900">{dish.name}</h3>
          <p className="mt-1 text-sm text-emerald-800">
            {dietaryLabels[dish.veg_type] ?? "Dietary information unavailable"}
          </p>
        </div>
        <span className="shrink-0 font-semibold text-slate-900">
          ₹{dish.price}
        </span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-600">
        <span className="rounded-full bg-slate-100 px-2.5 py-1">
          ★ {dish.rating.toFixed(1)}
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1">
          {dish.prep_minutes} min
        </span>
        {dish.jain_friendly && (
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
            Jain-friendly
          </span>
        )}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Allergens: {allergenText}
      </p>
      <div className="mt-4 flex items-center justify-between gap-3">
        {message && <p className="text-xs text-emerald-800" role="status">{message}</p>}
        {user && <button className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60" disabled={busy} onClick={addDish} type="button">{busy ? "Adding…" : "Add to cart"}</button>}
        {!user && <Link className="text-sm font-medium text-emerald-800 hover:underline" to="/login">Sign in to order</Link>}
      </div>
    </article>
  );
}
