setTimeout(function installMealTagQuickAdd() {
  'use strict';
  if (!window.App || App.__mealTagQuickAddInstalled) return;
  App.__mealTagQuickAddInstalled = true;

  const backdrop = () => document.getElementById('sheetBackdrop');
  const clearContext = () => {
    const sheet = backdrop();
    if (!sheet) return;
    delete sheet.dataset.logMealTagContext;
    delete sheet.dataset.logMealTagId;
  };
  // null: ordinary Add food. Empty string: intentionally selected Untagged.
  const activeTagId = () => {
    const sheet = backdrop();
    if (!sheet || sheet.classList.contains('hidden') || sheet.dataset.logMealTagContext !== '1') return null;
    const id = sheet.dataset.logMealTagId || '';
    if (id && !App.cache.tags.some(tag => tag.id === id)) return null;
    return id;
  };

  (function addTagSpecificRecents() {
  // Keep this scoped to the Add food sheet opened from a meal tag. The
  // ordinary green + and its collapsible global Recent section stay intact.
  App.recentLoggedFoodsForMealTag = function(tagId, limit = 10) {
    const foodsById = new Map(this.cache.foods.map(food => [food.id, food]));
    const scoreTime = entry => {
      const timestamp = Date.parse(entry.timestamp || entry.createdAt || '');
      if (Number.isFinite(timestamp)) return timestamp;
      return Date.parse(entry.date || '') || 0;
    };
    const matching = this.cache.entries.filter(entry => {
      if (!entry?.name?.trim() || entry.name === 'Unnamed Food') return false;
      return tagId
        ? entry.mealTagId === tagId
        : !entry.mealTagId && !entry.mealTagSnapshot?.name;
    }).sort((a, b) => scoreTime(b) - scoreTime(a)
      || String(b.id || '').localeCompare(String(a.id || '')));

    const seen = new Set();
    const results = [];
    for (const entry of matching) {
      const food = foodsById.get(entry.foodId) || null;
      const key = food ? `food:${food.id}` : `history:${this.normalizeName(entry.name)}`;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      results.push({ entry, food });
      if (results.length >= limit) break;
    }
    return results;
  };

  App.mealTagRecentSuggestionsHtml = function(tagId) {
    const name = tagId
      ? this.cache.tags.find(tag => tag.id === tagId)?.name || 'Meal tag'
      : 'Untagged';
    const items = this.recentLoggedFoodsForMealTag(tagId);
    return `
      <div class="meal-tag-recent-suggestions">
        <div class="group-head meal-tag-recent-heading">
          <span>Recently logged to ${this.esc(name)}</span>
        </div>
        ${items.length ? items.map(({entry, food}) => {
          const portion = String(entry.portionName || '').trim();
          const servingInfo = portion && !['Default', 'Manual', 'Manual override'].includes(portion)
            ? portion : '';
          return `
            <button class="search-result meal-tag-recent-item" type="button"
              data-meal-recent-entry-id="${this.attr(entry.id)}">
              <span class="food-icon-content">
                ${this.foodIconHtml(food || entry)}
                <span class="food-icon-text">
                  <strong>${this.esc(entry.name)}</strong>
                  ${servingInfo ? `<span class="tiny muted" style="display:block">${this.esc(servingInfo)}</span>` : ''}
                </span>
              </span>
              <span class="meal-tag-recent-calories">${entry.caloriesPending
                ? 'Calories TBD' : `${this.formatNumber(entry.calories)} cal`}</span>
            </button>`;
        }).join('') : `<div class="muted small">No foods logged to ${this.esc(name)} yet. Search above or add a new entry below.</div>`}
      </div>`;
  };

  const originalUpdateAddSearch = App.updateAddSearch;
  App.updateAddSearch = function(query) {
    const contextTag = activeTagId();
    if (contextTag !== null && !String(query || '').trim()) {
      // Preserve the existing collapsed global Recent list beneath the new
      // meal-specific history, rather than removing a previous feature.
      const result = originalUpdateAddSearch.call(this, query);
      const target = document.getElementById('addSearchResults');
      if (target) {
        const existing = target.innerHTML;
        const globalRecent = existing.includes('add-food-recent-details') ? existing : '';
        target.innerHTML = this.mealTagRecentSuggestionsHtml(contextTag) + globalRecent;
      }
      return result;
    }
    return originalUpdateAddSearch.call(this, query);
  };

  App.selectRecentMealTagFood = function(entryId) {
    const entry = this.cache.entries.find(item => item.id === entryId);
    if (!entry || activeTagId() === null) return;

    const food = this.cache.foods.find(item => item.id === entry.foodId);
    if (food) return this.chooseSavedFood(food.id);

    // Unsaved history stays a manual entry, just as in normal history search.
    // Preserve its logged calories and serving text without creating a food.
    this.prefillFromHistory(entry.name, entry.calories);
    if (entry.caloriesPending) {
      const calories = document.getElementById('manualCalories');
      if (calories) calories.value = '';
    }
    const portion = String(entry.portionName || '').trim();
    const serving = document.getElementById('manualServingLabel');
    if (serving) {
      if (['Default', 'Manual', 'Manual override', 'Calories pending'].includes(portion)) {
        serving.value = '';
      } else {
        const multiplier = Number(entry.multiplier ?? 1);
        serving.value = Number.isFinite(multiplier) && multiplier !== 1
          ? `${multiplier}× ${portion}` : portion;
      }
    }
    const source = document.getElementById('manualSource');
    if (source) source.value = entry.source || '';
    const form = document.getElementById('manualEntryForm');
    form?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  document.addEventListener('click', event => {
    const item = event.target.closest('[data-meal-recent-entry-id]');
    if (!item) return;
    event.preventDefault();
    App.selectRecentMealTagFood(item.dataset.mealRecentEntryId || '');
  });
})();

  const originalOpenAddSheet = App.openAddSheet;
  App.openAddSheet = async function(...args) {
    clearContext();
    return originalOpenAddSheet.apply(this, args);
  };

  const originalCloseSheet = App.closeSheet;
  App.closeSheet = function(...args) {
    const result = originalCloseSheet.apply(this, args);
    clearContext();
    return result;
  };

  App.openAddSheetForMealTag = async function(tagId = '') {
    const id = String(tagId ?? '');
    const tag = id ? this.cache.tags.find(item => item.id === id) : null;
    if (id && !tag) return this.showToast('That meal tag no longer exists');

    await this.openAddSheet();
    const sheet = backdrop();
    if (!sheet || sheet.classList.contains('hidden')) return;
    sheet.dataset.logMealTagContext = '1';
    sheet.dataset.logMealTagId = id;

    const manualTag = document.getElementById('manualMealTag');
    if (manualTag) manualTag.value = id;

    const eyebrow = document.querySelector('#sheetContent .sheet-head .eyebrow');
    if (eyebrow) eyebrow.textContent = `${this.formatDate(this.view.date)} · ${tag?.name || 'Untagged'}`;

    // Replace generic recent suggestions with this tag's own logging history.
    this.updateAddSearch('');
  };

  // Run after all existing saved-food defaults; they normally reset the
  // selected tag to a food's own default each time the logger opens.
  const originalOpenSavedFoodLogger = App.openSavedFoodLogger;
  App.openSavedFoodLogger = function(...args) {
    const contextTag = activeTagId();
    const result = originalOpenSavedFoodLogger.apply(this, args);
    if (contextTag !== null) {
      const select = document.getElementById('savedMealTag');
      if (select) {
        select.value = contextTag;
        select.dataset.userSelected = 'true';
      }
    }
    return result;
  };

  // A saved food without extra portions is logged immediately, without a
  // savedMealTag control. Supply its tapped group as an explicit one-off tag.
  const originalLogSavedFood = App.logSavedFood;
  App.logSavedFood = function(food, options = {}) {
    const contextTag = activeTagId();
    if (contextTag !== null && !document.getElementById('savedMealTag')) {
      return originalLogSavedFood.call(this, food, {
        ...options,
        mealTagId: contextTag,
        __mealTagSelectionExplicit: true,
      });
    }
    return originalLogSavedFood.call(this, food, options);
  };

  document.addEventListener('click', event => {
    const button = event.target.closest(
      '.meal-tag-add-trigger[data-log-meal-tag-id], .meal-tag-empty[data-log-meal-tag-id]'
    );
    if (!button) return;
    // Don't open the add sheet if this click follows dropping a dragged entry.
    if (Date.now() < Number(App.__mealTagDragSuppressClickUntil || 0)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    event.preventDefault();
    App.openAddSheetForMealTag(button.dataset.logMealTagId || '');
  }, true);
}, 0);
