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
