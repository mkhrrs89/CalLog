setTimeout(function installDailies() {
  'use strict';
  if (!window.App || App.__dailiesInstalled) return;
  App.__dailiesInstalled = true;
  const SETTING_KEY = 'dailyPresets';
  const presets = () => Array.isArray(App.cache.settings?.[SETTING_KEY])
    ? App.cache.settings[SETTING_KEY].filter(item => item && typeof item === 'object' && item.id && item.foodId)
    : [];
  const portionChoices = food => [
    { key: 'default', name: String(food?.servingLabel || 'Default serving').trim(), calories: Math.max(0, Number(food?.calories) || 0) },
    ...(food?.portions || []).map((p, index) => ({
      key: p.id ? `id:${p.id}` : `name:${String(p.name || '').trim()}`,
      name: String(p.name || `Serving ${index + 1}`).trim(),
      calories: Number(p.calories),
    })),
  ];
  const selectedPortion = (food, preset) => {
    if (!food) return null;
    const choices = portionChoices(food);
    if (!preset || !preset.portionKey || preset.portionKey === 'default') return choices[0];
    return choices.find(p => p.key === preset.portionKey)
      || choices.find(p => p.name === preset.portionName && preset.portionKey !== 'default')
      || null;
  };
  const validMultiplier = value => Number.isFinite(value) && value > 0 && value <= 100
    && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;

  App.dailiesSectionHtml = function() {
    const values = presets();
    const byId = new Map(this.cache.foods.map(f => [f.id, f]));
    const tags = new Map(this.cache.tags.map(t => [t.id, t]));
    return `
      <section class="card section dailies-settings">
        <div class="section-title">
          <div><h2>Dailies</h2><p class="small">Choose saved foods or recipes, portions, serving counts and meal tags for one-tap logging.</p></div>
          <button type="button" class="btn primary small-btn" onclick="App.editDailyPreset()">Add food</button>
        </div>
        ${values.length ? `<div class="dailies-list">${values.map(preset => {
          const food = byId.get(preset.foodId);
          const portion = selectedPortion(food, preset);
          const multiplier = Number(preset.multiplier);
          const tag = preset.mealTagId ? tags.get(preset.mealTagId) : null;
          const invalid = !food || !portion || !Number.isFinite(portion.calories)
            || portion.calories < 0 || !validMultiplier(multiplier)
            || (preset.mealTagId && !tag);
          const details = [
            `${Number.isFinite(multiplier) ? multiplier : '?'}× ${portion?.name || preset.portionName || 'Missing portion'}`,
            tag?.name || (preset.mealTagId ? 'Missing meal tag' : 'Untagged'),
            !invalid ? `${this.formatNumber(Math.round(portion.calories * multiplier))} cal` : 'Needs attention',
          ];
          return `<div class="dailies-item${invalid ? ' dailies-item-invalid' : ''}">
            <span class="dailies-item-main">
              ${this.foodIconHtml(food)}
              <span class="food-icon-text"><strong>${this.esc(food?.name || 'Missing saved food')}</strong>
                <span class="tiny muted">${this.esc(details.join(' · '))}</span>
              </span>
            </span>
            <div class="dailies-item-actions">
              <button type="button" class="btn ghost small-btn" onclick="App.editDailyPreset(${this.attr(JSON.stringify(preset.id))})">Edit</button>
              <button type="button" class="btn danger small-btn" onclick="App.removeDailyPreset(${this.attr(JSON.stringify(preset.id))})">Remove</button>
            </div>
          </div>`;
        }).join('')}</div>` : `<div class="empty-state">No dailies configured. Add saved foods here, then tap Log Dailies on the daily log.</div>`}
        <p class="small dailies-explainer">Each preset is logged once per selected date. If you tap Log Dailies again, only presets not yet logged for that date will be added. Removing a preset never removes past entries.</p>
      </section>`;
  };

  const originalRenderSettings = App.renderSettings;
  App.renderSettings = async function(...args) {
    const html = await originalRenderSettings.apply(this, args);
    const marker = '<section class="card section">\n          <div class="section-title"><div><h2>Custom meal tags</h2>';
    return html.includes(marker) ? html.replace(marker, this.dailiesSectionHtml() + '\n        ' + marker) : html;
  };

  App.editDailyPreset = function(id = '') {
    const saved = presets().find(p => p.id === id) || null;
    this.dailiesDraft = { id: saved?.id || '', foodId: saved?.foodId || '' };
    this.showModal(`
      <div class="dailies-editor">
        <div class="row space">
          <div><div class="eyebrow">Settings · Dailies</div><h2>${saved ? 'Edit daily food' : 'Add daily food'}</h2></div>
          <button type="button" class="icon-btn" onclick="App.closeModal()" aria-label="Close">×</button>
        </div>
        <form class="form-grid" onsubmit="event.preventDefault();App.saveDailyPreset()">
          <div id="dailiesSelectedFood" class="dailies-selected-food"></div>
          <label>Find a saved food or recipe
            <input id="dailiesFoodSearch" autocomplete="off" type="search"
                   placeholder="Search saved foods…" oninput="App.searchDailiesFoods(this.value)" />
          </label>
          <div id="dailiesFoodMatches" class="dailies-food-matches"></div>
          <div id="dailiesFields" class="form-grid" hidden>
            <label>Serving / portion
              <select id="dailiesPortion" onchange="App.updateDailyPreview()"></select>
            </label>
            <label>Number of servings
              <input id="dailiesMultiplier" type="number" min="0.01" max="100" step="0.01"
                inputmode="decimal" required value="1" oninput="App.updateDailyPreview()" />
            </label>
            <label>Meal tag
              <select id="dailiesMealTag">
                <option value="">Untagged</option>
                ${this.cache.tags.map(tag => `<option value="${this.attr(tag.id)}">${this.esc(tag.name)}</option>`).join('')}
              </select>
            </label>
            <div id="dailiesCaloriePreview" class="small muted"></div>
          </div>
          <div class="actions">
            <button class="btn primary" type="submit" id="dailiesSave">Save daily food</button>
            <button type="button" class="btn ghost" onclick="App.closeModal()">Cancel</button>
          </div>
        </form>
      </div>`);
    this.setDailySelectedFood(saved?.foodId || '', saved);
    this.searchDailiesFoods('');
  };

  App.searchDailiesFoods = function(query) {
    const container = document.getElementById('dailiesFoodMatches');
    if (!container) return;
    const search = this.normalizeName(query || '');
    const matching = [...this.cache.foods]
      .filter(food => food?.name && (!search || [food.name, food.source, food.folder]
        .some(value => this.normalizeName(value || '').includes(search))))
      .sort((a, b) => {
        const aa = this.normalizeName(a.name), bb = this.normalizeName(b.name);
        if (search && aa.startsWith(search) !== bb.startsWith(search)) return aa.startsWith(search) ? -1 : 1;
        return (Date.parse(b.lastUsedAt || '') || 0) - (Date.parse(a.lastUsedAt || '') || 0) ||
          a.name.localeCompare(b.name);
      }).slice(0, 12);
    container.innerHTML = matching.map(food =>
      `<button type="button" class="dailies-food-match" onclick="App.setDailySelectedFood(${this.attr(JSON.stringify(food.id))})">
        <span class="food-name">${this.esc(food.name)}</span>
        <span class="tiny muted">${this.formatNumber(food.calories)} cal${food.recipe ? ' · Recipe' : ''}</span>
      </button>`
    ).join('') || `<div class="tiny muted">No saved foods match that search.</div>`;
  };

  App.setDailySelectedFood = function(foodId, savedPreset = null) {
    const food = this.cache.foods.find(f => f.id === foodId) || null;
    if (!this.dailiesDraft) return;
    this.dailiesDraft.foodId = food?.id || '';
    const heading = document.getElementById('dailiesSelectedFood');
    const fields = document.getElementById('dailiesFields');
    const portionSelect = document.getElementById('dailiesPortion');
    const multiplierInput = document.getElementById('dailiesMultiplier');
    const tagSelect = document.getElementById('dailiesMealTag');
    if (!heading || !fields || !portionSelect || !multiplierInput || !tagSelect) return;
    heading.textContent = food ? `Selected: ${food.name}` : 'Select a saved food from the search results.';
    fields.hidden = !food;
    if (!food) return;

    portionSelect.innerHTML = portionChoices(food).map(portion =>
      `<option value="${this.attr(portion.key)}">${this.esc(portion.name)} · ${this.formatNumber(portion.calories)} cal</option>`
    ).join('');
    const oldPortion = savedPreset ? selectedPortion(food, savedPreset) : null;
    if (savedPreset && !oldPortion) {
      const missingPortion = document.createElement('option');
      missingPortion.value = '__missing__';
      missingPortion.textContent = 'Missing serving portion — choose replacement';
      portionSelect.appendChild(missingPortion);
      portionSelect.value = missingPortion.value;
    } else {
      portionSelect.value = oldPortion?.key || 'default';
    }
    multiplierInput.value = savedPreset?.multiplier ?? 1;
    const mealTagId = savedPreset ? savedPreset.mealTagId
      : (this.cache.tags.some(t => t.id === food.defaultMealTagId) ? food.defaultMealTagId : '');
    if (mealTagId && !this.cache.tags.some(t => t.id === mealTagId)) {
      const missing = document.createElement('option');
      missing.value = '__missing__';
      missing.textContent = 'Missing meal tag — choose replacement';
      tagSelect.appendChild(missing);
      tagSelect.value = missing.value;
    } else tagSelect.value = mealTagId || '';
    this.updateDailyPreview();
  };

  App.updateDailyPreview = function() {
    const food = this.cache.foods.find(f => f.id === this.dailiesDraft?.foodId);
    const select = document.getElementById('dailiesPortion');
    const multiplier = Number(document.getElementById('dailiesMultiplier')?.value);
    const preview = document.getElementById('dailiesCaloriePreview');
    if (!preview || !select || !food) return;
    const portion = portionChoices(food).find(p => p.key === select.value);
    preview.textContent = portion && validMultiplier(multiplier)
      ? `${this.formatNumber(Math.round(portion.calories * multiplier))} calories will be logged`
      : 'Select a valid portion and serving amount.';
  };

  App.saveDailyPreset = async function() {
    if (this.__dailyPresetSaving) return;
    const draft = this.dailiesDraft;
    const food = this.cache.foods.find(f => f.id === draft?.foodId);
    const portionKey = document.getElementById('dailiesPortion')?.value || '';
    const multiplierRaw = document.getElementById('dailiesMultiplier')?.value ?? '';
    const multiplier = multiplierRaw.trim() ? Number(multiplierRaw) : NaN;
    const mealTagId = document.getElementById('dailiesMealTag')?.value || '';
    if (!food) return this.showToast('Choose a saved food');
    const portion = portionChoices(food).find(item => item.key === portionKey);
    if (!portion || !Number.isFinite(portion.calories) || portion.calories < 0)
      return this.showToast('Select a valid serving portion');
    if (!validMultiplier(multiplier)) return this.showToast('Enter 0.01–100 servings, up to two decimals');
    if (mealTagId && !this.cache.tags.some(t => t.id === mealTagId))
      return this.showToast('Choose an existing meal tag or Untagged');
    this.__dailyPresetSaving = true;
    try {
      const all = presets();
      const entry = {
        id: draft.id || this.uid('daily'),
        foodId: food.id,
        portionKey: portion.key,
        portionName: portion.name,
        multiplier,
        mealTagId,
      };
      const index = all.findIndex(p => p.id === draft.id);
      if (index >= 0) all[index] = entry;
      else all.push(entry);
      await this.setSetting(SETTING_KEY, all);
      this.closeModal();
      await this.render();
      this.showToast('Dailies saved');
    } catch (error) {
      console.error('Could not save daily preset', error);
      this.showToast('Could not save daily food');
    } finally {
      this.__dailyPresetSaving = false;
    }
  };

  App.removeDailyPreset = function(id) {
    const item = presets().find(p => p.id === id);
    if (!item) return;
    const food = this.cache.foods.find(f => f.id === item.foodId);
    return this.confirmAction({
      title: 'Remove this daily?',
      message: `Stop including “${food?.name || 'this food'}” in future Log Dailies batches? Previously logged entries will stay unchanged.`,
      confirmLabel: 'Remove from Dailies', danger: true,
      onConfirm: async () => {
        await this.setSetting(SETTING_KEY, presets().filter(p => p.id !== id));
        await this.render();
        this.showToast('Daily removed');
      },
    });
  };

  App.logDailies = async function() {
    if (this.__dailiesBusy) return;
    const all = presets();
    if (!all.length) return this.showToast('Set up your dailies in Settings first');
    this.__dailiesBusy = true;
    const button = document.getElementById('logDailiesButton');
    if (button) button.disabled = true;
    const date = this.view.date;
    const afterLog = this.afterLog;
    let count = 0, missing = 0, alreadyLogged = 0;
    let failure = false;
    try {
      // Check actual storage, not just the current UI cache, to prevent
      // double-logging on quick repeat taps or after a partial failed batch.
      const logged = await this.db.getAll('entries');
      const doneIds = new Set(logged.filter(e => e.date === date && e.dailyPresetId)
        .map(e => e.dailyPresetId));
      this.afterLog = async function() {};
      for (const preset of all) {
        // The batch is bound to the date selected when Log Dailies was tapped.
        // Never let navigation during a long write redirect later entries.
        if (this.view.date !== date) { failure = true; break; }
        if (doneIds.has(preset.id)) { alreadyLogged++; continue; }
        const food = this.cache.foods.find(f => f.id === preset.foodId);
        const portion = selectedPortion(food, preset);
        const multiplier = Number(preset.multiplier);
        if (!food || !portion || !Number.isFinite(portion.calories) || portion.calories < 0
          || !validMultiplier(multiplier)
          || (preset.mealTagId && !this.cache.tags.some(t => t.id === preset.mealTagId))) {
          missing++;
          continue;
        }
        const calories = Math.max(0, Math.round(portion.calories * multiplier));
        const tagId = preset.mealTagId || '';
        const originalPut = this.db.put;
        // The existing logging wrappers (including recipes and default tags)
        // call db.put. Stamp only this created entry for idempotency and keep
        // the chosen portion's per-serving calories for later swipe editing.
        this.db.put = function(store, value) {
          if (store === 'entries' && value?.foodId === food.id) {
            value = { ...value, dailyPresetId: preset.id, dailyLoggedOn: date,
              portionCalories: portion.calories };
          }
          return originalPut.call(this, store, value);
        };
        try {
          await this.logSavedFood(food, {
            calories, multiplier,
            portionName: portion.key === 'default' ? (food.servingLabel || 'Default') : portion.name,
            mealTagId: tagId,
            __mealTagSelectionExplicit: true,
          });
          doneIds.add(preset.id);
          count++;
          // The same food may have multiple daily presets. Refresh just that
          // food's in-memory useCount between writes so it increases correctly.
          const updated = await this.db.get('foods', food.id);
          if (updated) Object.assign(food, updated);
        } catch (error) {
          console.error('Could not log daily food', error);
          failure = true;
          break;
        } finally {
          this.db.put = originalPut;
        }
      }
    } catch (error) {
      console.error('Could not log dailies', error);
      failure = true;
    } finally {
      this.afterLog = afterLog;
      try {
        await this.refreshCache();
        if (count) this.view.bumpTotal = true;
        await this.render();
      } catch (error) { console.error('Could not refresh Dailies view', error); }
      this.__dailiesBusy = false;
      if (button?.isConnected) button.disabled = false;
    }
    if (failure) {
      this.showToast(`${count} logged; interrupted. Tap again to finish missing dailies.`);
    } else if (count) {
      this.showToast(`${count} dail${count === 1 ? 'y' : 'ies'} logged${missing ? ` · ${missing} need${missing === 1 ? 's' : ''} attention in Settings` : ''}`);
    } else if (missing) {
      this.showToast(`${missing} dail${missing === 1 ? 'y needs' : 'ies need'} attention in Settings`);
    } else {
      this.showToast(`Dailies already logged for ${this.formatDate(date)}`);
    }
  };
}, 0);
