// ===== FitYear personal plan: settings + meal & workout libraries =====
// Rule-based (no AI). Versioned so saved plans can tell which library built them.

const QP_LIB_VERSION = 1;

/* ---- Open decisions from the spec, kept in one place so they are easy to change ----
   askBodyDetails:  false → height / age / sex are NOT asked in the 5 questions;
                    targets use the simple bodyweight rules below. (Spec default.)
   sessionsPerWeek: 4 → fixed 4 sessions + 2 walk days + 1 rest. Layouts for 3 and 5
                    exist below, so switching to "ask days per week" later is a small change.
   skippedCountsForStreak: true → any check-in (even "Skipped") keeps the streak.
                    Set to false and a "Skipped" day counts as a missed day. (Spec default.) */
const QP_SETTINGS = {
  askBodyDetails: false,
  sessionsPerWeek: 4,
  skippedCountsForStreak: true,
};

// Daily targets from bodyweight: kcal = weight × k, protein = weight × g/kg.
const QP_TARGET_RULES = {
  lose: { kcal: 26, protein: 1.6 },
  gain: { kcal: 35, protein: 1.6 },
  fit:  { kcal: 31, protein: 1.2 },
};

const QP_SLOTS = ["breakfast", "lunch", "snack", "dinner"];
const QP_SLOT_LABEL = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner", topup: "Protein top-up" };
const QP_TIER = { low: 1, mid: 2, high: 3 };

// diet: veg (everyone) · egg (egg + non-veg users) · nonveg (non-veg users only)
// tier: 1 low (≤ ₹150/day) · 2 mid (₹150–300) · 3 high (₹300+)   protein g · kcal · prep minutes
// Values are rough home-cooked estimates for a normal portion.
const MEAL_LIB = [
  // Breakfast
  { id: "b01", slot: "breakfast", name: "Poha with peanuts + bowl of curd", diet: "veg", tier: 1, protein: 16, kcal: 420, prep: 15 },
  { id: "b02", slot: "breakfast", name: "Moong dal chilla (3) + curd", diet: "veg", tier: 1, protein: 22, kcal: 400, prep: 20 },
  { id: "b03", slot: "breakfast", name: "Besan chilla (2) + curd", diet: "veg", tier: 1, protein: 20, kcal: 380, prep: 15 },
  { id: "b04", slot: "breakfast", name: "Vegetable upma + glass of milk", diet: "veg", tier: 1, protein: 15, kcal: 430, prep: 15 },
  { id: "b05", slot: "breakfast", name: "Oats cooked in milk + peanuts", diet: "veg", tier: 1, protein: 20, kcal: 430, prep: 10 },
  { id: "b06", slot: "breakfast", name: "Paneer paratha (2) + curd", diet: "veg", tier: 2, protein: 26, kcal: 560, prep: 20 },
  { id: "b07", slot: "breakfast", name: "Greek yogurt bowl with oats & fruit", diet: "veg", tier: 3, protein: 24, kcal: 380, prep: 5 },
  { id: "b08", slot: "breakfast", name: "Whey smoothie with banana & oats", diet: "veg", tier: 3, protein: 32, kcal: 420, prep: 5 },
  { id: "b09", slot: "breakfast", name: "Egg bhurji (3 eggs) + 2 roti", diet: "egg", tier: 1, protein: 24, kcal: 450, prep: 15 },
  { id: "b10", slot: "breakfast", name: "Boiled eggs (3) + 2 toast + milk", diet: "egg", tier: 1, protein: 28, kcal: 450, prep: 10 },
  { id: "b11", slot: "breakfast", name: "Masala omelette (3 eggs) + 2 toast", diet: "egg", tier: 1, protein: 23, kcal: 420, prep: 10 },
  { id: "b12", slot: "breakfast", name: "Chicken sandwich (whole wheat)", diet: "nonveg", tier: 2, protein: 30, kcal: 420, prep: 10 },
  // Lunch
  { id: "l01", slot: "lunch", name: "Dal-rice with salad", diet: "veg", tier: 1, protein: 18, kcal: 550, prep: 30 },
  { id: "l02", slot: "lunch", name: "Rajma-rice with salad", diet: "veg", tier: 1, protein: 20, kcal: 580, prep: 30 },
  { id: "l03", slot: "lunch", name: "Chole + 3 roti", diet: "veg", tier: 1, protein: 21, kcal: 560, prep: 30 },
  { id: "l04", slot: "lunch", name: "Soy chunk pulao + raita", diet: "veg", tier: 1, protein: 32, kcal: 560, prep: 30 },
  { id: "l05", slot: "lunch", name: "Curd rice + sprouts salad", diet: "veg", tier: 1, protein: 18, kcal: 500, prep: 15 },
  { id: "l06", slot: "lunch", name: "Paneer bhurji + 3 roti", diet: "veg", tier: 2, protein: 30, kcal: 600, prep: 20 },
  { id: "l07", slot: "lunch", name: "Tofu & veg stir-fry + rice", diet: "veg", tier: 2, protein: 26, kcal: 540, prep: 20 },
  { id: "l08", slot: "lunch", name: "Egg curry (3 eggs) + rice", diet: "egg", tier: 1, protein: 24, kcal: 600, prep: 30 },
  { id: "l09", slot: "lunch", name: "Chicken curry + 3 roti", diet: "nonveg", tier: 2, protein: 38, kcal: 620, prep: 35 },
  { id: "l10", slot: "lunch", name: "Fish curry + rice", diet: "nonveg", tier: 3, protein: 34, kcal: 580, prep: 30 },
  { id: "l11", slot: "lunch", name: "Grilled chicken breast + rice + dal", diet: "nonveg", tier: 3, protein: 48, kcal: 620, prep: 30 },
  // Snack
  { id: "s01", slot: "snack", name: "Roasted chana (50 g)", diet: "veg", tier: 1, protein: 10, kcal: 190, prep: 0 },
  { id: "s02", slot: "snack", name: "Sprouts chaat", diet: "veg", tier: 1, protein: 12, kcal: 180, prep: 10 },
  { id: "s03", slot: "snack", name: "Peanut chikki + buttermilk", diet: "veg", tier: 1, protein: 8, kcal: 230, prep: 0 },
  { id: "s04", slot: "snack", name: "Glass of milk + banana", diet: "veg", tier: 1, protein: 10, kcal: 250, prep: 0 },
  { id: "s05", slot: "snack", name: "Hung curd dip + veggie sticks", diet: "veg", tier: 2, protein: 12, kcal: 180, prep: 10 },
  { id: "s06", slot: "snack", name: "Paneer tikka (100 g)", diet: "veg", tier: 2, protein: 20, kcal: 280, prep: 20 },
  { id: "s07", slot: "snack", name: "Greek yogurt cup", diet: "veg", tier: 3, protein: 14, kcal: 140, prep: 0 },
  { id: "s08", slot: "snack", name: "Whey shake in water", diet: "veg", tier: 3, protein: 24, kcal: 130, prep: 2 },
  { id: "s09", slot: "snack", name: "Boiled eggs (2)", diet: "egg", tier: 1, protein: 12, kcal: 150, prep: 10 },
  { id: "s10", slot: "snack", name: "Chicken tikka (100 g)", diet: "nonveg", tier: 2, protein: 26, kcal: 220, prep: 25 },
  // Dinner
  { id: "d01", slot: "dinner", name: "Moong dal + 2 roti + sabzi", diet: "veg", tier: 1, protein: 18, kcal: 480, prep: 25 },
  { id: "d02", slot: "dinner", name: "Soya chunk curry + 2 roti", diet: "veg", tier: 1, protein: 30, kcal: 480, prep: 25 },
  { id: "d03", slot: "dinner", name: "Dal khichdi + curd", diet: "veg", tier: 1, protein: 18, kcal: 470, prep: 25 },
  { id: "d04", slot: "dinner", name: "Rajma + 2 roti", diet: "veg", tier: 1, protein: 18, kcal: 480, prep: 25 },
  { id: "d05", slot: "dinner", name: "Paneer bhurji + 2 roti", diet: "veg", tier: 2, protein: 26, kcal: 520, prep: 20 },
  { id: "d06", slot: "dinner", name: "Palak paneer + 2 roti", diet: "veg", tier: 2, protein: 24, kcal: 520, prep: 30 },
  { id: "d07", slot: "dinner", name: "Tofu bhurji + 2 roti", diet: "veg", tier: 2, protein: 24, kcal: 450, prep: 20 },
  { id: "d08", slot: "dinner", name: "Egg bhurji (3 eggs) + 2 roti + salad", diet: "egg", tier: 1, protein: 24, kcal: 450, prep: 15 },
  { id: "d09", slot: "dinner", name: "Chicken curry + 2 roti", diet: "nonveg", tier: 2, protein: 34, kcal: 520, prep: 35 },
  { id: "d10", slot: "dinner", name: "Grilled fish + sautéed veg + roti", diet: "nonveg", tier: 3, protein: 36, kcal: 460, prep: 25 },
  { id: "d11", slot: "dinner", name: "Chicken breast stir-fry + 2 roti", diet: "nonveg", tier: 3, protein: 42, kcal: 480, prep: 25 },
];

// Protein top-ups, added once to a day that falls >10% short of the protein target.
const TOPUP_LIB = [
  { id: "t01", slot: "topup", name: "Bowl of curd (200 g)", diet: "veg", tier: 1, protein: 7, kcal: 120, prep: 0 },
  { id: "t02", slot: "topup", name: "Glass of milk", diet: "veg", tier: 1, protein: 8, kcal: 150, prep: 0 },
  { id: "t03", slot: "topup", name: "Soy chunks (30 g dry, boiled)", diet: "veg", tier: 1, protein: 15, kcal: 105, prep: 10 },
  { id: "t04", slot: "topup", name: "Roasted chana + peanuts (40 g)", diet: "veg", tier: 1, protein: 8, kcal: 180, prep: 0 },
  { id: "t05", slot: "topup", name: "Paneer cubes (50 g)", diet: "veg", tier: 2, protein: 9, kcal: 130, prep: 0 },
  { id: "t06", slot: "topup", name: "Hung curd (150 g)", diet: "veg", tier: 2, protein: 15, kcal: 150, prep: 0 },
  { id: "t07", slot: "topup", name: "Tofu (100 g)", diet: "veg", tier: 2, protein: 12, kcal: 120, prep: 5 },
  { id: "t08", slot: "topup", name: "Whey protein (1 scoop)", diet: "veg", tier: 3, protein: 24, kcal: 120, prep: 1 },
  { id: "t09", slot: "topup", name: "Greek yogurt (150 g)", diet: "veg", tier: 3, protein: 14, kcal: 140, prep: 0 },
  { id: "t10", slot: "topup", name: "2 boiled eggs", diet: "egg", tier: 1, protein: 12, kcal: 150, prep: 10 },
  { id: "t11", slot: "topup", name: "Chicken (100 g, cooked)", diet: "nonveg", tier: 2, protein: 25, kcal: 170, prep: 15 },
  { id: "t12", slot: "topup", name: "Chicken breast or fish (120 g)", diet: "nonveg", tier: 3, protein: 30, kcal: 165, prep: 15 },
];

/* ---- Workouts ----
   Strength exercise names match FitYear tutorials (tap one for the how-to). */
const QP_WORKOUTS = {
  upperA:   { title: "Upper body A", kind: "strength", exercises: ["Barbell Bench Press", "Barbell Row", "DB Shoulder Press", "Lat Pulldown"] },
  lowerA:   { title: "Lower body A", kind: "strength", exercises: ["Barbell Back Squat", "Romanian Deadlift", "DB Lunge", "Plank"] },
  upperB:   { title: "Upper body B", kind: "strength", exercises: ["Incline DB Press", "Seated Cable Row", "Overhead Press", "DB Lateral Raise"] },
  lowerB:   { title: "Lower body B", kind: "strength", exercises: ["Leg Press", "Hip Thrust", "Reverse Lunge", "Leg Raise"] },
  fullA:    { title: "Full body A", kind: "strength", exercises: ["Push-Up", "Bodyweight Squat", "Glute Bridge", "Plank"] },
  fullB:    { title: "Full body B", kind: "strength", exercises: ["Incline Push-Up", "Reverse Lunge", "Doorway Row", "Side Plank"] },
  fullC:    { title: "Full body C", kind: "strength", exercises: ["Push-Up", "Split Squat", "Single-Leg Glute Bridge", "Dead Bug"] },
  mobility: { title: "Mobility & stretch", kind: "mobility", exercises: ["Cat-cow", "Hip flexor stretch", "Thoracic rotations", "Hamstring stretch", "Child's pose"] },
  walk:     { title: "Walk day", kind: "walk", exercises: ["Brisk Walk / Jog"] },
  rest:     { title: "Rest day", kind: "rest", exercises: [] },
};

// Mon → Sun layouts by training location and sessions per week.
const QP_LAYOUTS = {
  gym: {
    3: ["upperA", "walk", "lowerA", "walk", "upperB", "walk", "rest"],
    4: ["upperA", "lowerA", "walk", "upperB", "lowerB", "walk", "rest"],
    5: ["upperA", "lowerA", "walk", "upperB", "lowerB", "upperA", "rest"],
  },
  home: {
    3: ["fullA", "walk", "fullB", "walk", "fullC", "walk", "rest"],
    4: ["fullA", "walk", "fullB", "mobility", "fullC", "walk", "rest"],
    5: ["fullA", "walk", "fullB", "mobility", "fullC", "fullA", "rest"],
  },
};

// Goal changes the reps: fat loss / get fit = 12–15 with short rest; muscle = 8–12.
const QP_REPS = {
  lose: { sets: 3, reps: "12–15", rest: "45–60 s" },
  fit:  { sets: 3, reps: "12–15", rest: "45–60 s" },
  gain: { sets: 3, reps: "8–12", rest: "90 s" },
};

const QP_STEPS_TARGET = "7,000–8,000 steps";
const QP_HEALTH_NOTE = "General guidance only. If you have a medical condition, are pregnant or under 18, check with a doctor or dietitian first.";
