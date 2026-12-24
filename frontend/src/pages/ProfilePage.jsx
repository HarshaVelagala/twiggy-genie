import { useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";

const dietOptions = [
  ["veg", "Vegetarian"],
  ["nonveg", "Non-vegetarian"],
  ["jain", "Jain"],
  ["eggetarian", "Eggetarian"],
];

export default function ProfilePage() {
  const { user, updateProfile } = useAuth();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSaved(false);
    setSubmitting(true);
    const formData = new FormData(event.currentTarget);
    try {
      await updateProfile({
        name: formData.get("name"),
        phone: formData.get("phone"),
        address: formData.get("address"),
        city: formData.get("city"),
        supportedDiet: formData.get("supportedDiet"),
        allergens: formData.get("allergens")
          .split(",")
          .map((allergen) => allergen.trim())
          .filter(Boolean),
        defaultBudget: Number(formData.get("defaultBudget")),
      });
      setSaved(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mx-auto my-10 max-w-2xl rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
      <h1 className="text-2xl font-semibold">Your profile</h1>
      <p className="mt-2 text-sm text-slate-600">
        Update your details and food preferences. Your email is {user.email}.
      </p>
      <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
        <label className="text-sm font-medium">
          Name
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" name="name" required maxLength={100} defaultValue={user.name} />
        </label>
        <label className="text-sm font-medium">
          Phone
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" name="phone" autoComplete="tel" defaultValue={user.phone} />
        </label>
        <label className="text-sm font-medium sm:col-span-2">
          Address
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" name="address" autoComplete="street-address" defaultValue={user.address} />
        </label>
        <label className="text-sm font-medium">
          City
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" name="city" autoComplete="address-level2" defaultValue={user.city} />
        </label>
        <label className="text-sm font-medium">
          Supported diet
          <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" name="supportedDiet" defaultValue={user.supportedDiet}>
            {dietOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Allergens
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" name="allergens" placeholder="Peanuts, shellfish" defaultValue={user.allergens.join(", ")} />
        </label>
        <label className="text-sm font-medium">
          Default budget
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" type="number" name="defaultBudget" min="0" step="any" required defaultValue={user.defaultBudget} />
        </label>
        <div className="sm:col-span-2">
          {error && <p className="mb-3 text-sm text-red-700" role="alert">{error}</p>}
          {saved && <p className="mb-3 text-sm text-emerald-800" role="status">Profile saved.</p>}
          <button className="rounded-lg bg-emerald-700 px-5 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60" disabled={submitting} type="submit">
            {submitting ? "Saving…" : "Save profile"}
          </button>
        </div>
      </form>
    </section>
  );
}
