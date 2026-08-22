import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import {
  FiArrowLeft,
  FiArrowRight,
  FiBell,
  FiCheck,
  FiCheckCircle,
  FiChevronRight,
  FiDollarSign,
  FiEdit3,
  FiMail,
  FiPlus,
  FiTrash2,
  FiUsers,
  FiZap,
} from "react-icons/fi";

import AppLogo from "../../components/AppLogo";
import PageLoadingBar from "../../components/PageLoadingBar";
import SubscriptionLogo from "../../components/SubscriptionLogo";
import { useAuth } from "../../auth/UseAuth";

const API_HOST = import.meta.env.VITE_API_HOST;

const servicePresets = [
  { id: "netflix", name: "Netflix", prices: { HUF: 5000, EUR: 14, USD: 16 }, category: "streaming" },
  { id: "spotify", name: "Spotify", prices: { HUF: 2190, EUR: 11, USD: 12 }, category: "streaming" },
  { id: "youtube", name: "YouTube Premium", prices: { HUF: 2390, EUR: 13, USD: 14 }, category: "streaming" },
  { id: "disney", name: "Disney+", prices: { HUF: 2990, EUR: 10, USD: 11 }, category: "streaming" },
  { id: "max", name: "Max", prices: { HUF: 2990, EUR: 10, USD: 10 }, category: "streaming" },
  { id: "icloud", name: "iCloud+", prices: { HUF: 399, EUR: 1, USD: 1 }, category: "hosting" },
  { id: "google-one", name: "Google One", prices: { HUF: 699, EUR: 2, USD: 2 }, category: "hosting" },
  { id: "microsoft-365", name: "Microsoft 365", prices: { HUF: 2999, EUR: 10, USD: 10 }, category: "work" },
  { id: "nordvpn", name: "NordVPN", prices: { HUF: 2490, EUR: 7, USD: 8 }, category: "other" },
];

const currencyOptions = [
  { code: "HUF", label: "Magyar forint", symbol: "Ft" },
  { code: "EUR", label: "Euró", symbol: "€" },
  { code: "USD", label: "Amerikai dollár", symbol: "$" },
];

const reminderOptions = [1, 3, 7];
const billingCycles = [
  { value: "monthly", label: "Havi" },
  { value: "yearly", label: "Éves" },
  { value: "weekly", label: "Heti" },
];

const formatDateOnly = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatMoney = (amount, currency) =>
  new Intl.NumberFormat("hu-HU", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "HUF" ? 0 : 2,
  }).format(Number(amount) || 0);

const toMonthlyPrice = (item) => {
  const price = Number(item.price) || 0;
  if (item.billing_cycle === "yearly") return price / 12;
  if (item.billing_cycle === "weekly") return (price * 52) / 12;
  return price;
};

const createSelectedService = (preset, currency) => ({
  ...preset,
  price: preset.prices?.[currency] ?? preset.price ?? 0,
  currency,
  billing_cycle: "monthly",
  start_date: formatDateOnly(new Date()),
  is_shared: false,
});

const StepIndicator = ({ currentStep }) => (
  <div className="grid grid-cols-3 gap-2">
    {["Beállítások", "Előfizetések", "Áttekintés"].map((label, index) => {
      const step = index + 1;
      const active = step === currentStep;
      const complete = step < currentStep;

      return (
        <div key={label} className="min-w-0">
          <div
            className={`h-1.5 rounded-full transition ${
              active || complete ? "bg-blue-600" : "bg-slate-200"
            }`}
          />
          <div
            className={`mt-2 truncate text-xs font-black ${
              active ? "text-blue-600" : complete ? "text-slate-700" : "text-slate-400"
            }`}
          >
            {step}. {label}
          </div>
        </div>
      );
    })}
  </div>
);

const OnboardingScreen = () => {
  const navigate = useNavigate();
  const { user, fetchProfile } = useAuth();
  const [step, setStep] = useState(1);
  const [baseCurrency, setBaseCurrency] = useState(user?.base_currency || "HUF");
  const [reminderDays, setReminderDays] = useState(() => {
    const stored = user?.notification_settings?.days_before_list;
    return Array.isArray(stored) && stored.length ? stored.map(Number) : [3];
  });
  const [emailEnabled, setEmailEnabled] = useState(
    Boolean(user?.notification_settings?.email_enabled)
  );
  const [selectedServices, setSelectedServices] = useState([]);
  const [customName, setCustomName] = useState("");
  const [saving, setSaving] = useState(false);
  const [createdSubscriptions, setCreatedSubscriptions] = useState(null);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState("");

  const currency = currencyOptions.find((item) => item.code === baseCurrency);
  const monthlyTotal = useMemo(
    () => selectedServices.reduce((sum, item) => sum + toMonthlyPrice(item), 0),
    [selectedServices]
  );

  const toggleReminderDay = (day) => {
    setReminderDays((current) => {
      if (current.includes(day)) {
        const next = current.filter((value) => value !== day);
        return next.length ? next : [day];
      }
      return [...current, day].sort((a, b) => a - b);
    });
  };

  const toggleService = (preset) => {
    setSelectedServices((current) => {
      const exists = current.some((item) => item.id === preset.id);
      if (exists) return current.filter((item) => item.id !== preset.id);
      return [...current, createSelectedService(preset, baseCurrency)];
    });
  };

  const updateSelectedService = (id, field, value) => {
    setSelectedServices((current) =>
      current.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleCurrencyChange = (nextCurrency) => {
    setBaseCurrency(nextCurrency);
    setSelectedServices((current) =>
      current.map((item) => ({
        ...item,
        price: item.prices?.[nextCurrency] ?? item.price,
        currency: nextCurrency,
      }))
    );
  };

  const addCustomService = () => {
    const name = customName.trim();
    if (!name) return;

    setSelectedServices((current) => [
      ...current,
      createSelectedService(
        {
          id: `custom-${Date.now()}`,
          name,
          price: 0,
          category: "other",
        },
        baseCurrency
      ),
    ]);
    setCustomName("");
  };

  const completeProfileOnboarding = async () => {
    const settings = user?.notification_settings || {};
    await axios.patch(
      `${API_HOST}/profile/onboarding`,
      {
        base_currency: baseCurrency,
        notification_settings: {
          ...settings,
          email_enabled: emailEnabled,
          days_before: reminderDays[0],
          days_before_list: reminderDays,
        },
      },
      {
        headers: { Authorization: `Bearer ${localStorage.getItem("accessToken")}` },
      }
    );
  };

  const finishOnboarding = async ({ skipSubscriptions = false } = {}) => {
    if (saving) return;
    setSaving(true);
    setError("");

    try {
      let created = createdSubscriptions;

      if (!skipSubscriptions && selectedServices.length > 0 && !created) {
        const response = await axios.post(
          `${API_HOST}/subscriptions/bulk`,
          {
            subscriptions: selectedServices,
          },
          {
            headers: { Authorization: `Bearer ${localStorage.getItem("accessToken")}` },
          }
        );
        created = response.data?.data || [];
        setCreatedSubscriptions(created);
      }

      await completeProfileOnboarding();
      await fetchProfile();
      setCompleted(true);
    } catch (err) {
      setError(err.response?.data?.error || "Nem sikerült befejezni a beállítást.");
    } finally {
      setSaving(false);
    }
  };

  if (completed) {
    return (
      <main className="sf-auth-page flex min-h-screen items-center justify-center px-4 py-12">
        <div className="sf-card w-full max-w-2xl rounded-[36px] p-8 text-center sm:p-12">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[28px] bg-emerald-100 text-4xl text-emerald-600">
            <FiCheckCircle />
          </div>
          <h1 className="mt-6 text-3xl font-black text-slate-950 sm:text-4xl">
            Kész, a SpendFox már neked dolgozik
          </h1>
          <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-slate-500">
            {createdSubscriptions?.length
              ? `${createdSubscriptions.length} előfizetést hozzáadtunk. Már láthatod a havi költésedet és a következő fizetéseidet.`
              : "A beállításaidat elmentettük. Előfizetést bármikor hozzáadhatsz a listádból."}
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            <div className="rounded-3xl bg-slate-950 p-5 text-left text-white">
              <div className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Becsült havi összeg
              </div>
              <div className="mt-2 text-2xl font-black">
                {formatMoney(monthlyTotal, baseCurrency)}
              </div>
            </div>
            <div className="rounded-3xl bg-blue-50 p-5 text-left text-blue-950">
              <div className="text-xs font-bold uppercase tracking-widest text-blue-500">
                Becsült éves összeg
              </div>
              <div className="mt-2 text-2xl font-black">
                {formatMoney(monthlyTotal * 12, baseCurrency)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate("/home", { replace: true })}
            className="mt-8 inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-7 py-4 text-sm font-black text-white shadow-lg shadow-blue-200 transition hover:bg-blue-500"
          >
            Irány a kezdőlap
            <FiArrowRight />
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="sf-auth-page min-h-screen px-4 py-8 sm:px-6 lg:py-12">
      <PageLoadingBar show={saving} />
      <div className="mx-auto w-full max-w-6xl overflow-hidden rounded-[36px] border border-white/70 bg-white/90 shadow-[0_32px_100px_rgba(15,23,42,0.16)] backdrop-blur-xl">
        <div className="grid lg:grid-cols-[21rem_minmax(0,1fr)]">
          <aside className="sf-dark-panel flex min-h-[15rem] flex-col justify-between p-7 sm:p-9 lg:min-h-[44rem]">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
                  <AppLogo size={50} />
                </div>
                <div>
                  <div className="text-lg font-black">SpendFox</div>
                  <div className="text-xs font-bold text-cyan-300">Gyors indulás</div>
                </div>
              </div>
              <h1 className="mt-9 text-3xl font-black leading-tight">
                Lásd végre egy helyen, mire megy el a pénzed.
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-slate-300">
                Néhány rövid beállítás után már számoljuk a havi költésedet és figyelünk a közelgő levonásokra.
              </p>
            </div>

            <div className="mt-8 space-y-3 text-sm font-bold text-slate-200">
              {["Kevesebb mint 3 perc", "Minden adat később módosítható", "Bármikor kihagyható"].map(
                (item) => (
                  <div key={item} className="flex items-center gap-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">
                      <FiCheck />
                    </span>
                    {item}
                  </div>
                )
              )}
            </div>
          </aside>

          <section className="flex min-h-[44rem] flex-col p-6 sm:p-9">
            <StepIndicator currentStep={step} />

            <div className="flex-1 py-8">
              {step === 1 && (
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-4 py-2 text-xs font-black uppercase tracking-widest text-blue-600">
                    <FiZap /> Személyre szabás
                  </div>
                  <h2 className="mt-4 text-3xl font-black tracking-tight text-slate-950">
                    Mivel számoljunk?
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-500">
                    Állítsd be az alapdevizát és azt, mikor szóljunk a következő fizetés előtt.
                  </p>

                  <div className="mt-8">
                    <div className="flex items-center gap-2 text-sm font-black text-slate-800">
                      <FiDollarSign className="text-blue-600" /> Alapdeviza
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      {currencyOptions.map((option) => (
                        <button
                          key={option.code}
                          type="button"
                          onClick={() => handleCurrencyChange(option.code)}
                          className={`rounded-2xl border p-4 text-left transition ${
                            baseCurrency === option.code
                              ? "border-blue-500 bg-blue-50 ring-4 ring-blue-50"
                              : "border-slate-200 bg-white hover:border-slate-300"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-lg font-black text-slate-950">{option.code}</span>
                            <span className="text-lg text-slate-400">{option.symbol}</span>
                          </div>
                          <div className="mt-1 text-xs font-semibold text-slate-500">{option.label}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-8">
                    <div className="flex items-center gap-2 text-sm font-black text-slate-800">
                      <FiBell className="text-orange-500" /> Emlékeztető
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">
                      Több napot is kiválaszthatsz. Az értesítés beállításait később bármikor finomíthatod.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {reminderOptions.map((day) => (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleReminderDay(day)}
                          className={`rounded-2xl border px-5 py-3 text-sm font-black transition ${
                            reminderDays.includes(day)
                              ? "border-blue-500 bg-blue-600 text-white"
                              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                          }`}
                        >
                          {day} nappal előtte
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="mt-8 flex cursor-pointer items-center justify-between gap-5 rounded-3xl border border-slate-200 bg-slate-50 p-5">
                    <span className="flex items-start gap-4">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-blue-600 shadow-sm">
                        <FiMail />
                      </span>
                      <span>
                        <span className="block text-sm font-black text-slate-950">E-mail értesítések</span>
                        <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                          A közelgő fizetésekről e-mailben is szólunk.
                        </span>
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={emailEnabled}
                      onChange={(event) => setEmailEnabled(event.target.checked)}
                      className="h-5 w-5 shrink-0 accent-blue-600"
                    />
                  </label>
                </div>
              )}

              {step === 2 && (
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-4 py-2 text-xs font-black uppercase tracking-widest text-blue-600">
                    <FiPlus /> Gyors hozzáadás
                  </div>
                  <h2 className="mt-4 text-3xl font-black tracking-tight text-slate-950">
                    Mely szolgáltatásokat használod?
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-500">
                    Válassz akár többet is. Az összegek becslések, mentés előtt szabadon módosíthatók.
                  </p>

                  <div className="mt-6 grid max-h-64 grid-cols-2 gap-3 overflow-y-auto pr-2 sm:grid-cols-3">
                    {servicePresets.map((preset) => {
                      const selected = selectedServices.some((item) => item.id === preset.id);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => toggleService(preset)}
                          className={`flex min-w-0 items-center gap-3 rounded-2xl border p-3 text-left transition ${
                            selected
                              ? "border-blue-500 bg-blue-50 ring-2 ring-blue-50"
                              : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <SubscriptionLogo name={preset.name} size={42} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-black text-slate-950">{preset.name}</span>
                            <span className="block text-xs font-semibold text-slate-500">
                              {formatMoney(preset.price, baseCurrency)}/hó
                            </span>
                          </span>
                          {selected && <FiCheck className="shrink-0 text-blue-600" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-5 flex gap-2">
                    <input
                      value={customName}
                      onChange={(event) => setCustomName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addCustomService();
                        }
                      }}
                      placeholder="Más szolgáltatás neve"
                      className="min-w-0 flex-1 rounded-2xl border border-slate-200 px-4 py-3 text-sm font-bold outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-50"
                    />
                    <button
                      type="button"
                      onClick={addCustomService}
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-white transition hover:bg-blue-600"
                      aria-label="Egyedi szolgáltatás hozzáadása"
                    >
                      <FiPlus />
                    </button>
                  </div>

                  {selectedServices.length > 0 && (
                    <div className="mt-7 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-black text-slate-900">Kiválasztott előfizetések</div>
                        <div className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-500">
                          {selectedServices.length} db
                        </div>
                      </div>
                      <div className="max-h-72 space-y-3 overflow-y-auto pr-2">
                        {selectedServices.map((item) => (
                          <div key={item.id} className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                            <div className="flex items-end gap-3">
                              <label className="min-w-0 flex-1">
                                <span className="text-xs font-bold text-slate-500">Név</span>
                                <input
                                  value={item.name}
                                  onChange={(event) => updateSelectedService(item.id, "name", event.target.value)}
                                  className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold outline-none focus:border-blue-500"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => toggleService(item)}
                                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-white text-slate-400 shadow-sm transition hover:bg-red-50 hover:text-red-500"
                                aria-label={`${item.name} eltávolítása`}
                              >
                                <FiTrash2 />
                              </button>
                            </div>

                            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                              <label>
                                <span className="text-xs font-bold text-slate-500">Díj ({currency?.symbol})</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.price}
                                  onChange={(event) => updateSelectedService(item.id, "price", event.target.value)}
                                  className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold outline-none focus:border-blue-500"
                                />
                              </label>
                              <label>
                                <span className="text-xs font-bold text-slate-500">Ciklus</span>
                                <select
                                  value={item.billing_cycle}
                                  onChange={(event) => updateSelectedService(item.id, "billing_cycle", event.target.value)}
                                  className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold outline-none focus:border-blue-500"
                                >
                                  {billingCycles.map((cycle) => (
                                    <option key={cycle.value} value={cycle.value}>{cycle.label}</option>
                                  ))}
                                </select>
                              </label>
                              <label>
                                <span className="text-xs font-bold text-slate-500">Kezdőnap</span>
                                <input
                                  type="date"
                                  value={item.start_date}
                                  onChange={(event) => updateSelectedService(item.id, "start_date", event.target.value)}
                                  className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold outline-none focus:border-blue-500"
                                />
                              </label>
                              <label className="cursor-pointer">
                                <span className="text-xs font-bold text-slate-500">Megosztott előfizetés</span>
                                <span className={`mt-1 flex h-11 items-center justify-between rounded-xl border px-3 transition ${
                                  item.is_shared
                                    ? "border-blue-500 bg-blue-50 text-blue-700"
                                    : "border-slate-200 bg-white text-slate-600"
                                }`}>
                                  <span className="flex items-center gap-2 text-sm font-bold">
                                    <FiUsers /> {item.is_shared ? "Igen" : "Nem"}
                                  </span>
                                  <input
                                    type="checkbox"
                                    checked={item.is_shared === true}
                                    onChange={(event) => updateSelectedService(item.id, "is_shared", event.target.checked)}
                                    className="h-4 w-4 accent-blue-600"
                                  />
                                </span>
                              </label>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {step === 3 && (
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-4 py-2 text-xs font-black uppercase tracking-widest text-emerald-600">
                    <FiCheckCircle /> Ellenőrzés
                  </div>
                  <h2 className="mt-4 text-3xl font-black tracking-tight text-slate-950">
                    Minden készen áll
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-500">
                    Nézd át az összesítést. Minden adatot később is módosíthatsz.
                  </p>

                  <div className="mt-8 grid gap-4 sm:grid-cols-3">
                    <div className="rounded-3xl bg-slate-950 p-5 text-white">
                      <div className="text-xs font-bold text-slate-400">Havi becslés</div>
                      <div className="mt-2 text-2xl font-black">{formatMoney(monthlyTotal, baseCurrency)}</div>
                    </div>
                    <div className="rounded-3xl bg-blue-50 p-5 text-blue-950">
                      <div className="text-xs font-bold text-blue-500">Éves becslés</div>
                      <div className="mt-2 text-2xl font-black">{formatMoney(monthlyTotal * 12, baseCurrency)}</div>
                    </div>
                    <div className="rounded-3xl bg-orange-50 p-5 text-orange-950">
                      <div className="text-xs font-bold text-orange-500">Figyelt szolgáltatás</div>
                      <div className="mt-2 text-2xl font-black">{selectedServices.length} db</div>
                    </div>
                  </div>

                  <div className="mt-6 rounded-3xl border border-slate-200 bg-slate-50 p-5">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-black text-slate-950">Értesítési beállítások</div>
                        <div className="mt-1 text-xs leading-relaxed text-slate-500">
                          {reminderDays.map((day) => `${day} nappal`).join(", ")} a fizetés előtt
                          {emailEnabled ? ", e-mailben is" : ""}.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-slate-600 shadow-sm transition hover:text-blue-600"
                        aria-label="Beállítások módosítása"
                      >
                        <FiEdit3 />
                      </button>
                    </div>
                  </div>

                  {selectedServices.length > 0 && (
                    <div className="mt-5 grid gap-2 sm:grid-cols-2">
                      {selectedServices.map((item) => (
                        <div key={item.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3">
                          <SubscriptionLogo name={item.name} size={40} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-black text-slate-950">{item.name}</div>
                            <div className="text-xs font-semibold text-slate-500">
                              {formatMoney(item.price, baseCurrency)} · {billingCycles.find((cycle) => cycle.value === item.billing_cycle)?.label}
                            </div>
                            <div className="mt-1 text-[11px] font-semibold text-slate-400">
                              Kezdés: {item.start_date} · {item.is_shared ? "Megosztott" : "Saját"}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
                {error}
              </div>
            )}

            <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                disabled={saving}
                onClick={() => finishOnboarding({ skipSubscriptions: true })}
                className="px-3 py-3 text-sm font-bold text-slate-400 transition hover:text-slate-700 disabled:opacity-50"
              >
                Később állítom be
              </button>

              <div className="flex gap-3">
                {step > 1 && (
                  <button
                    type="button"
                    onClick={() => setStep((current) => current - 1)}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50"
                  >
                    <FiArrowLeft /> Vissza
                  </button>
                )}
                {step < 3 ? (
                  <button
                    type="button"
                    onClick={() => setStep((current) => current + 1)}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 py-3 text-sm font-black text-white shadow-lg shadow-blue-100 transition hover:bg-blue-500 sm:flex-none"
                  >
                    Tovább <FiChevronRight />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => finishOnboarding()}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 py-3 text-sm font-black text-white shadow-lg shadow-blue-100 transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
                  >
                    {saving ? "Mentés..." : "SpendFox indítása"}
                    {!saving && <FiArrowRight />}
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
};

export default OnboardingScreen;
