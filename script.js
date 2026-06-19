const DRINKS_KEY = "personalAlcoholTracker.drinks";
const PRESETS_KEY = "personalAlcoholTracker.presets";
const SETTINGS_KEY = "personalAlcoholTracker.settings";

const PROFILE = {
  weightKg: 100,
  widmarkFactor: 0.68
};

const ALCOHOL_DENSITY = 0.789;
const STANDARD_DRINK_GRAMS = 14;
const ALCOHOL_CALORIES_PER_GRAM = 7;
const ABSORPTION_HOURS = {
  fast: 0.5,
  normal: 1,
  slow: 1.5
};

const DEFAULT_PRESETS = [
  { id: "beer-330", name: "Beer", abv: 5, amountMl: 330 },
  { id: "wine-150", name: "Wine", abv: 12.5, amountMl: 150 },
  { id: "shot-40", name: "Shot", abv: 40, amountMl: 40 },
  { id: "cocktail-200", name: "Cocktail", abv: 10, amountMl: 200 }
];

const form = document.querySelector("#drink-form");
const nameInput = document.querySelector("#drink-name");
const abvInput = document.querySelector("#drink-abv");
const amountInput = document.querySelector("#drink-amount");
const timeInput = document.querySelector("#drink-time");
const absorptionInput = document.querySelector("#absorption-setting");
const metabolismInput = document.querySelector("#metabolism-rate");
const hoursInput = document.querySelector("#hours-since-first");
const savePresetButton = document.querySelector("#save-preset");
const presetList = document.querySelector("#preset-list");
const drinkList = document.querySelector("#drink-list");
const emptyState = document.querySelector("#empty-state");

const summaryDrinks = document.querySelector("#summary-drinks");
const summaryGrams = document.querySelector("#summary-grams");
const statDrinks = document.querySelector("#stat-drinks");
const statGrams = document.querySelector("#stat-grams");
const statStrongest = document.querySelector("#stat-strongest");
const statAverageAbv = document.querySelector("#stat-average-abv");
const statFirst = document.querySelector("#stat-first");
const statLast = document.querySelector("#stat-last");
const estimatedBac = document.querySelector("#estimated-bac");
const alcoholRemaining = document.querySelector("#alcohol-remaining");
const soberAround = document.querySelector("#sober-around");
const peakBac = document.querySelector("#peak-bac");
const alcoholCalories = document.querySelector("#alcohol-calories");
const standardDrinks = document.querySelector("#standard-drinks");
const effectStatus = document.querySelector("#effect-status");

function loadJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function createId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function loadDrinks() {
  return loadJson(DRINKS_KEY, []);
}

function saveDrinks(drinks) {
  saveJson(DRINKS_KEY, drinks);
}

function loadPresets() {
  const saved = loadJson(PRESETS_KEY, null);
  if (saved) return saved;
  saveJson(PRESETS_KEY, DEFAULT_PRESETS);
  return DEFAULT_PRESETS;
}

function savePresets(presets) {
  saveJson(PRESETS_KEY, presets);
}

function loadSettings() {
  return loadJson(SETTINGS_KEY, {
    metabolismRate: 0.015,
    absorption: "normal"
  });
}

function saveSettings() {
  saveJson(SETTINGS_KEY, {
    metabolismRate: Number.parseFloat(metabolismInput.value),
    absorption: absorptionInput.value
  });
}

function isToday(dateString) {
  const drinkDate = new Date(dateString);
  const now = new Date();
  return drinkDate.getFullYear() === now.getFullYear()
    && drinkDate.getMonth() === now.getMonth()
    && drinkDate.getDate() === now.getDate();
}

function getTodayDrinks() {
  return loadDrinks().filter((drink) => isToday(drink.createdAt));
}

function gramsForDrink(drink) {
  return drink.amountMl * (drink.abv / 100) * ALCOHOL_DENSITY;
}

function bacFromGrams(grams) {
  return (grams / (PROFILE.weightKg * 1000 * PROFILE.widmarkFactor)) * 100;
}

function formatTime(dateString) {
  return new Intl.DateTimeFormat([], {
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(dateString));
}

function formatClock(date) {
  return new Intl.DateTimeFormat([], {
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function todayAtTime(timeValue) {
  if (!timeValue) return new Date();
  const [hours, minutes] = timeValue.split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

function setCurrentTimeDefault() {
  const now = new Date();
  timeInput.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

function calculateBacAt(drinks, targetDate, metabolismRate, manualHours) {
  if (!drinks.length) return 0;

  const firstDrinkMs = Math.min(...drinks.map((drink) => new Date(drink.createdAt).getTime()));
  const manualOffset = Number.isFinite(manualHours) ? manualHours * 36e5 : null;
  const effectiveNow = manualOffset === null ? targetDate.getTime() : firstDrinkMs + manualOffset;

  const absorbedBac = drinks.reduce((sum, drink) => {
    const drinkTime = new Date(drink.createdAt).getTime();
    const elapsedHours = Math.max(0, (effectiveNow - drinkTime) / 36e5);
    const absorptionHours = ABSORPTION_HOURS[drink.absorption || "normal"];
    const absorptionRatio = Math.min(1, elapsedHours / absorptionHours);
    return sum + (bacFromGrams(gramsForDrink(drink)) * absorptionRatio);
  }, 0);

  const elapsedSinceFirst = Math.max(0, (effectiveNow - firstDrinkMs) / 36e5);
  return Math.max(0, absorbedBac - (elapsedSinceFirst * metabolismRate));
}

function calculatePeakBac(drinks, metabolismRate) {
  if (!drinks.length) return 0;
  const now = new Date();
  let peak = 0;

  for (let minutes = 0; minutes <= 720; minutes += 5) {
    const future = new Date(now.getTime() + minutes * 60000);
    peak = Math.max(peak, calculateBacAt(drinks, future, metabolismRate, NaN));
  }

  return peak;
}

function estimateSoberDate(drinks, metabolismRate) {
  if (!drinks.length) return null;
  const now = new Date();
  let lastBac = calculateBacAt(drinks, now, metabolismRate, NaN);
  let hasBeenAboveZero = lastBac > 0;

  for (let minutes = 5; minutes <= 24 * 60; minutes += 5) {
    const future = new Date(now.getTime() + minutes * 60000);
    const bac = calculateBacAt(drinks, future, metabolismRate, NaN);

    if (bac > 0.0005) {
      hasBeenAboveZero = true;
    }

    if (hasBeenAboveZero && lastBac > 0.0005 && bac <= 0.0005) {
      return future;
    }

    lastBac = bac;
  }

  return null;
}

function getEffectLevel(bac) {
  if (bac < 0.03) return { text: "Little to no noticeable effects", tone: "" };
  if (bac < 0.06) return { text: "Mild relaxation", tone: "" };
  if (bac < 0.10) return { text: "Noticeable impairment", tone: "warn" };
  if (bac <= 0.20) return { text: "Significant impairment", tone: "danger" };
  return { text: "High intoxication", tone: "danger" };
}

function getDisplayEffect(currentBac, peakBacValue) {
  const riskBac = Math.max(currentBac, peakBacValue);
  const effect = getEffectLevel(riskBac);
  const isStillAbsorbing = peakBacValue > currentBac + 0.005;

  if (isStillAbsorbing && riskBac >= 0.03) {
    return {
      text: `${effect.text} expected as alcohol absorbs`,
      tone: effect.tone || "warn"
    };
  }

  return effect;
}

function estimateHoursSinceFirst(drinks) {
  if (!drinks.length) return 0;
  const firstTime = Math.min(...drinks.map((drink) => new Date(drink.createdAt).getTime()));
  return Math.max(0, (Date.now() - firstTime) / 36e5);
}

function updateHoursPlaceholder(drinks) {
  const estimatedHours = estimateHoursSinceFirst(drinks);
  hoursInput.placeholder = drinks.length ? `Auto: ${estimatedHours.toFixed(2)}` : "Auto";
}

function fillDrinkForm(drink) {
  nameInput.value = drink.name;
  abvInput.value = drink.abv;
  amountInput.value = drink.amountMl;
  nameInput.focus();
}

function renderPresets() {
  const presets = loadPresets();
  presetList.innerHTML = "";

  presets.forEach((preset) => {
    const card = document.createElement("div");
    card.className = "preset-card";

    const button = document.createElement("button");
    button.className = "preset-button";
    button.type = "button";
    button.dataset.id = preset.id;

    const title = document.createElement("strong");
    title.textContent = preset.name;
    const detail = document.createElement("span");
    detail.textContent = `${preset.abv}% / ${preset.amountMl} ml`;
    button.append(title, detail);

    const deleteButton = document.createElement("button");
    deleteButton.className = "tiny-button";
    deleteButton.type = "button";
    deleteButton.dataset.id = preset.id;
    deleteButton.textContent = "x";
    deleteButton.setAttribute("aria-label", `Delete ${preset.name} preset`);

    card.append(button, deleteButton);
    presetList.appendChild(card);
  });
}

function renderDrinks(drinks) {
  drinkList.innerHTML = "";
  emptyState.classList.toggle("visible", drinks.length === 0);

  [...drinks]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .forEach((drink) => {
      const row = document.createElement("tr");
      const cells = [
        formatTime(drink.createdAt),
        drink.name,
        `${drink.abv.toFixed(1)}%`,
        `${drink.amountMl} ml`,
        `${gramsForDrink(drink).toFixed(1)} g`
      ];

      cells.forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      });

      const actionCell = document.createElement("td");
      const deleteButton = document.createElement("button");
      deleteButton.className = "delete-button";
      deleteButton.type = "button";
      deleteButton.dataset.id = drink.id;
      deleteButton.textContent = "Delete";
      actionCell.appendChild(deleteButton);
      row.appendChild(actionCell);

      drinkList.appendChild(row);
    });
}

function renderStats(drinks) {
  const totalDrinks = drinks.length;
  const totalGrams = drinks.reduce((sum, drink) => sum + gramsForDrink(drink), 0);
  const strongest = drinks.reduce((best, drink) => !best || drink.abv > best.abv ? drink : best, null);
  const averageAbv = totalDrinks
    ? drinks.reduce((sum, drink) => sum + drink.abv, 0) / totalDrinks
    : 0;
  const sorted = [...drinks].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  summaryDrinks.textContent = totalDrinks;
  summaryGrams.textContent = `${totalGrams.toFixed(1)} g`;
  statDrinks.textContent = totalDrinks;
  statGrams.textContent = `${totalGrams.toFixed(1)} g`;
  statStrongest.textContent = strongest ? `${strongest.name} (${strongest.abv.toFixed(1)}%)` : "None";
  statAverageAbv.textContent = `${averageAbv.toFixed(1)}%`;
  statFirst.textContent = sorted[0] ? formatTime(sorted[0].createdAt) : "None";
  statLast.textContent = sorted[sorted.length - 1] ? formatTime(sorted[sorted.length - 1].createdAt) : "None";

  return totalGrams;
}

function renderBac(drinks, totalGrams) {
  const metabolismRate = Number.parseFloat(metabolismInput.value);
  const enteredHours = Number.parseFloat(hoursInput.value);
  const bac = calculateBacAt(drinks, new Date(), metabolismRate, enteredHours);
  const peak = calculatePeakBac(drinks, metabolismRate);
  const remainingGrams = bac / 100 * PROFILE.weightKg * 1000 * PROFILE.widmarkFactor;
  const soberDate = estimateSoberDate(drinks, metabolismRate);
  const effect = getDisplayEffect(bac, peak);

  estimatedBac.textContent = `${bac.toFixed(3)}%`;
  peakBac.textContent = `${peak.toFixed(3)}%`;
  alcoholRemaining.textContent = `${remainingGrams.toFixed(1)} g`;
  alcoholCalories.textContent = `${Math.round(totalGrams * ALCOHOL_CALORIES_PER_GRAM)} kcal`;
  standardDrinks.textContent = (totalGrams / STANDARD_DRINK_GRAMS).toFixed(1);
  soberAround.textContent = soberDate ? formatClock(soberDate) : "Now";
  effectStatus.textContent = effect.text;
  effectStatus.className = `status-box ${effect.tone}`.trim();
}

function render() {
  const drinks = getTodayDrinks();
  updateHoursPlaceholder(drinks);
  renderPresets();
  renderDrinks(drinks);
  const totalGrams = renderStats(drinks);
  renderBac(drinks, totalGrams);
}

function addDrinkFromForm() {
  const name = nameInput.value.trim();
  const abv = Number.parseFloat(abvInput.value);
  const amountMl = Number.parseFloat(amountInput.value);

  if (!name || !Number.isFinite(abv) || !Number.isFinite(amountMl) || abv < 0 || amountMl <= 0) {
    return false;
  }

  const drinks = loadDrinks();
  drinks.push({
    id: createId(),
    name,
    abv,
    amountMl,
    absorption: absorptionInput.value,
    createdAt: todayAtTime(timeInput.value).toISOString()
  });

  saveDrinks(drinks);
  form.reset();
  const settings = loadSettings();
  absorptionInput.value = settings.absorption;
  setCurrentTimeDefault();
  render();
  return true;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  addDrinkFromForm();
});

savePresetButton.addEventListener("click", () => {
  const name = nameInput.value.trim();
  const abv = Number.parseFloat(abvInput.value);
  const amountMl = Number.parseFloat(amountInput.value);

  if (!name || !Number.isFinite(abv) || !Number.isFinite(amountMl) || abv < 0 || amountMl <= 0) {
    return;
  }

  const presets = loadPresets().filter((preset) => preset.name.toLowerCase() !== name.toLowerCase());
  presets.push({ id: createId(), name, abv, amountMl });
  savePresets(presets);
  renderPresets();
});

presetList.addEventListener("click", (event) => {
  const presetButton = event.target.closest(".preset-button");
  const deleteButton = event.target.closest(".tiny-button");

  if (presetButton) {
    const preset = loadPresets().find((item) => item.id === presetButton.dataset.id);
    if (preset) fillDrinkForm(preset);
  }

  if (deleteButton) {
    savePresets(loadPresets().filter((preset) => preset.id !== deleteButton.dataset.id));
    renderPresets();
  }
});

drinkList.addEventListener("click", (event) => {
  const button = event.target.closest(".delete-button");
  if (!button) return;

  const drinks = loadDrinks().filter((drink) => drink.id !== button.dataset.id);
  saveDrinks(drinks);
  render();
});

[hoursInput, metabolismInput, absorptionInput].forEach((input) => {
  input.addEventListener("input", () => {
    saveSettings();
    render();
  });
});

function init() {
  const settings = loadSettings();
  metabolismInput.value = String(settings.metabolismRate);
  absorptionInput.value = settings.absorption;
  setCurrentTimeDefault();
  render();
}

init();
