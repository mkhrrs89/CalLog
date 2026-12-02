(() => {
  'use strict';

  if (!window.App || typeof App.entriesHtml !== 'function') return;

  const originalEntriesHtml = App.entriesHtml;

  App.entriesHtml = function(entries) {
    if (this.view.entryView !== 'grouped' || (!entries.length && !this.cache.tags.length)) {
      return originalEntriesHtml.call(this, entries);
    }

    const tags = this.tagMap();
    const tagOrder = new Map(this.cache.tags.map((tag, index) => [tag.id, index]));
    // Always show every current meal tag, in the user's saved order, even
    // when this particular date has no entries assigned to that tag.
    const groups = new Map(this.cache.tags.map((tag, index) => [
      `tag:${tag.id}`,
      {
        name: tag.name,
        tagId: tag.id,
        items: [],
        order: index,
        firstEntryIndex: Number.MAX_SAFE_INTEGER,
        untagged: false,
      },
    ]));

    for (const [entryIndex, entry] of entries.entries()) {
      const currentTag = tags.get(entry.mealTagId);
      const snapshotName = entry.mealTagSnapshot?.name;
      const name = currentTag?.name || snapshotName || 'Untagged';
      const key = entry.mealTagId
        ? `tag:${entry.mealTagId}`
        : snapshotName
          ? `snapshot:${snapshotName}`
          : 'untagged';

      if (!groups.has(key)) {
        groups.set(key, {
          name,
          tagId: currentTag?.id || '',
          items: [],
          order: currentTag
            ? (tagOrder.get(currentTag.id) ?? Number.MAX_SAFE_INTEGER)
            : Number.MAX_SAFE_INTEGER,
          firstEntryIndex: entryIndex,
          untagged: !entry.mealTagId && !snapshotName,
        });
      }

      const group = groups.get(key);
      group.items.push(entry);
      group.firstEntryIndex = Math.min(group.firstEntryIndex, entryIndex);
    }

    const orderedGroups = [...groups.values()].sort((a, b) => {
      if (a.untagged !== b.untagged) return a.untagged ? 1 : -1;
      if (a.order !== b.order) return a.order - b.order;
      return a.firstEntryIndex - b.firstEntryIndex;
    });

    return orderedGroups.map(({ name, tagId, items, untagged }) => {
      const groupTotal = items.reduce(
        (sum, entry) => sum + Number(entry.calories || 0),
        0
      );
      const dropAttributes = tagId
        ? ` data-meal-tag-id="${this.attr(tagId)}" data-meal-tag-name="${this.attr(name)}"`
        : '';

      // Current meal tags and Untagged are selectable destinations.
      // Historical tags no longer in Settings remain display-only.
      const loggable = Boolean(tagId || untagged);
      const addAttribute = `data-log-meal-tag-id="${this.attr(tagId)}"`;
      const title = loggable
        ? `<button type="button" class="meal-tag-add-trigger" ${addAttribute} aria-label="Add food to ${this.attr(name)}">${this.esc(name)}</button>`
        : `<span>${this.esc(name)}</span>`;
      const empty = loggable
        ? `<button type="button" class="meal-tag-empty" ${addAttribute} aria-label="Add food to ${this.attr(name)}">Drop foods here</button>`
        : '<div class="meal-tag-empty">Drop foods here</div>';
      return `
        <section class="meal-tag-group"${dropAttributes}>
          <div class="group-head">
            ${title}
            <span class="group-total">${this.formatNumber(groupTotal)} cal</span>
          </div>
          <div class="entry-list">${items.length
            ? items.map(entry => this.entryRowHtml(entry, tags)).join('')
            : empty}</div>
        </section>`;
    }).join('');
  };

  const style = document.createElement('style');
  style.textContent = `
    .group-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }

    .group-head .group-total {
      flex: 0 0 auto;
      white-space: nowrap;
      text-transform: none;
      font-variant-numeric: tabular-nums;
    }
  `;
  document.head.appendChild(style);
})();
