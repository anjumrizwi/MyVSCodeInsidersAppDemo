// ─────────────────────────────────────────────────────────────────────────────
// Mood configuration
// ─────────────────────────────────────────────────────────────────────────────
const MOODS = {
  happy: {
    label: 'Happy',
    tagline: 'Joyful & bright',
    emoji: '😊',
    heroGradient: 'from-yellow-400 to-amber-400',
    cardGradient: 'from-yellow-300 to-amber-300',
    badge: 'bg-amber-100 text-amber-800',
    btn: 'bg-amber-500 hover:bg-amber-600',
    textAccent: 'text-amber-600',
  },
  sad: {
    label: 'Sad',
    tagline: 'Needing comfort',
    emoji: '😢',
    heroGradient: 'from-blue-500 to-indigo-500',
    cardGradient: 'from-blue-300 to-indigo-300',
    badge: 'bg-blue-100 text-blue-800',
    btn: 'bg-blue-500 hover:bg-blue-600',
    textAccent: 'text-blue-600',
  },
  stressed: {
    label: 'Stressed',
    tagline: 'Time to unwind',
    emoji: '😤',
    heroGradient: 'from-purple-500 to-violet-500',
    cardGradient: 'from-purple-300 to-violet-300',
    badge: 'bg-purple-100 text-purple-800',
    btn: 'bg-purple-500 hover:bg-purple-600',
    textAccent: 'text-purple-600',
  },
  energetic: {
    label: 'Energetic',
    tagline: 'Full of power',
    emoji: '🔥',
    heroGradient: 'from-orange-500 to-red-500',
    cardGradient: 'from-orange-300 to-red-300',
    badge: 'bg-orange-100 text-orange-800',
    btn: 'bg-orange-500 hover:bg-orange-600',
    textAccent: 'text-orange-600',
  },
  cozy: {
    label: 'Cozy',
    tagline: 'Warm & snug',
    emoji: '🧸',
    heroGradient: 'from-stone-500 to-amber-700',
    cardGradient: 'from-stone-300 to-amber-400',
    badge: 'bg-stone-100 text-stone-800',
    btn: 'bg-stone-600 hover:bg-stone-700',
    textAccent: 'text-stone-600',
  },
  adventurous: {
    label: 'Adventurous',
    tagline: 'Ready to explore',
    emoji: '🌍',
    heroGradient: 'from-teal-500 to-emerald-500',
    cardGradient: 'from-teal-300 to-emerald-300',
    badge: 'bg-teal-100 text-teal-800',
    btn: 'bg-teal-500 hover:bg-teal-600',
    textAccent: 'text-teal-600',
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────
let currentMood = null;
let currentRecipeId = null;

// ─────────────────────────────────────────────────────────────────────────────
// DOM references
// ─────────────────────────────────────────────────────────────────────────────
const moodScreen    = document.getElementById('mood-screen');
const moodGrid      = document.getElementById('mood-grid');
const recipeScreen  = document.getElementById('recipe-screen');
const recipeLoading = document.getElementById('recipe-loading');
const recipeCard    = document.getElementById('recipe-card');
const backBtn       = document.getElementById('back-btn');
const newRecipeBtn  = document.getElementById('new-recipe-btn');
const moodBadge     = document.getElementById('mood-badge');

// Recipe card elements
const recipeHero        = document.getElementById('recipe-hero');
const recipeEmoji       = document.getElementById('recipe-emoji');
const recipeName        = document.getElementById('recipe-name');
const recipeDescription = document.getElementById('recipe-description');
const recipeTime        = document.getElementById('recipe-time');
const recipeIngredients = document.getElementById('recipe-ingredients');
const recipeInstructions = document.getElementById('recipe-instructions');

// ─────────────────────────────────────────────────────────────────────────────
// Build mood cards
// ─────────────────────────────────────────────────────────────────────────────
function buildMoodGrid() {
  moodGrid.innerHTML = '';

  Object.entries(MOODS).forEach(([key, mood], index) => {
    const card = document.createElement('button');
    card.className = `
      mood-card relative overflow-hidden rounded-3xl p-6 text-left text-white shadow-md cursor-pointer
      bg-gradient-to-br ${mood.cardGradient}
    `.trim();

    // Stagger entrance animation
    card.style.opacity = '0';
    card.style.animation = `fadeSlideIn 0.4s ease-out ${index * 0.07}s forwards`;

    // Add the animation keyframe dynamically so inline style works
    card.style.animationFillMode = 'forwards';

    card.innerHTML = `
      <div class="text-4xl mb-3">${mood.emoji}</div>
      <div class="font-extrabold text-xl leading-tight">${mood.label}</div>
      <div class="text-sm opacity-80 mt-0.5">${mood.tagline}</div>
      <div class="absolute bottom-3 right-4 text-white/40 text-5xl font-black select-none leading-none">
        ${mood.emoji}
      </div>
    `;

    card.addEventListener('click', () => selectMood(key));
    moodGrid.appendChild(card);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen transitions
// ─────────────────────────────────────────────────────────────────────────────
function showMoodScreen() {
  recipeScreen.classList.add('hidden');
  moodScreen.classList.remove('hidden');
  currentMood = null;
  currentRecipeId = null;
}

function showRecipeScreen() {
  moodScreen.classList.add('hidden');
  recipeScreen.classList.remove('hidden');
}

function setLoading(loading) {
  if (loading) {
    recipeLoading.classList.remove('hidden');
    recipeLoading.classList.add('flex');
    recipeCard.classList.add('hidden');
  } else {
    recipeLoading.classList.add('hidden');
    recipeLoading.classList.remove('flex');
    recipeCard.classList.remove('hidden');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Fetch a recipe from the API
// ─────────────────────────────────────────────────────────────────────────────
async function fetchRecipe(mood, excludeId = null) {
  const url = excludeId
    ? `/api/recipe/${mood}?exclude=${excludeId}`
    : `/api/recipe/${mood}`;

  const res = await fetch(url);

  if (!res.ok) {
    throw new Error(`Server error: ${res.status}`);
  }

  return res.json();
}

// ─────────────────────────────────────────────────────────────────────────────
// Render a recipe into the card
// ─────────────────────────────────────────────────────────────────────────────
function renderRecipe(recipe, moodCfg) {
  // Hero
  recipeHero.className = `rounded-3xl p-8 mb-6 text-center text-white shadow-lg bg-gradient-to-br ${moodCfg.heroGradient}`;
  recipeEmoji.textContent = recipe.emoji;
  recipeName.textContent = recipe.name;
  recipeDescription.textContent = recipe.description;
  recipeTime.textContent = recipe.time;

  // Mood badge
  moodBadge.className = `text-sm font-bold px-3 py-1 rounded-full ${moodCfg.badge}`;
  moodBadge.textContent = `${moodCfg.emoji} ${moodCfg.label}`;

  // Button colour
  newRecipeBtn.className = `flex items-center gap-2 px-8 py-3.5 rounded-full text-white font-bold text-base shadow-md transition-all hover:scale-105 hover:shadow-lg active:scale-100 ${moodCfg.btn}`;

  // Ingredients
  recipeIngredients.innerHTML = recipe.ingredients
    .map(item => `
      <li class="flex items-start gap-2">
        <span class="${moodCfg.textAccent} font-bold mt-0.5">•</span>
        <span>${item}</span>
      </li>
    `)
    .join('');

  // Instructions
  recipeInstructions.innerHTML = recipe.instructions
    .map((step, i) => `
      <li class="flex items-start gap-3">
        <span class="flex-shrink-0 w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center ${moodCfg.btn.split(' ')[0]}">
          ${i + 1}
        </span>
        <span>${step}</span>
      </li>
    `)
    .join('');

  // Entrance animation
  recipeCard.classList.add('anim-in');
  setTimeout(() => recipeCard.classList.remove('anim-in'), 500);
}

// ─────────────────────────────────────────────────────────────────────────────
// Select mood → load recipe
// ─────────────────────────────────────────────────────────────────────────────
async function selectMood(mood) {
  currentMood = mood;
  showRecipeScreen();
  setLoading(true);

  try {
    const recipe = await fetchRecipe(mood);
    currentRecipeId = recipe.id;
    renderRecipe(recipe, MOODS[mood]);
    setLoading(false);
  } catch (err) {
    console.error(err);
    setLoading(false);
    alert('Something went wrong fetching your recipe. Please try again.');
    showMoodScreen();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Try another recipe
// ─────────────────────────────────────────────────────────────────────────────
async function loadNewRecipe() {
  if (!currentMood) return;

  setLoading(true);

  try {
    const recipe = await fetchRecipe(currentMood, currentRecipeId);
    currentRecipeId = recipe.id;
    renderRecipe(recipe, MOODS[currentMood]);
    setLoading(false);
  } catch (err) {
    console.error(err);
    setLoading(false);
    alert('Something went wrong fetching your recipe. Please try again.');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Event listeners
// ─────────────────────────────────────────────────────────────────────────────
backBtn.addEventListener('click', showMoodScreen);
newRecipeBtn.addEventListener('click', loadNewRecipe);

// ─────────────────────────────────────────────────────────────────────────────
// Initialise
// ─────────────────────────────────────────────────────────────────────────────
buildMoodGrid();
