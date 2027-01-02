(function () {
  'use strict';

  const Store = window.VisionStore;

  const state = {
    projects: [],
    contents: [],
    assets: [],
    timeline: [],
    budgetEntries: [],
    settings: { currency: 'EGP', autoTimeline: true },
    ui: {
      currentTab: 'projects',
      search: '',
      scope: 'all',
      activeTag: null,
      currentProjectId: null,
      currentNoteId: null,
      editorProjectIds: [],
      projectModalId: null,
      timelineProjectId: null,
      budgetKind: 'expense',
      budgetProjectId: null,
      assetUploadProjectId: null,
      editorReturn: { screen: 'main', projectId: null }
    }
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function todayISO() { return new Date().toISOString().slice(0, 10); }
  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }
  function cleanText(str) {
    return String(str == null ? '' : str)
      .replace(/\\r\\n/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '  ');
  }
  function debounce(fn, ms) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), ms);
    };
  }
  function normalizeTagsInput(str) {
    return String(str || '').split(/[\s,]+/).map(t => t.replace(/^#/, '').trim()).filter(Boolean);
  }
  function extractHashtags(text) {
    const out = [], re = /#([a-zA-Z0-9_\-]+)/g, src = String(text || '');
    let m;
    while ((m = re.exec(src))) out.push(m[1].toLowerCase());
    return out;
  }
  function getProject(id) { return state.projects.find(p => p.id === id); }
  function getNote(id) { return state.contents.find(c => c.id === id); }
  function formatMoney(n) {
    const cur = state.settings.currency || 'EGP';
    return `${cur} ${(Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  }

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function normalizeState(raw) {
    const s = raw || {};
    state.projects = (s.projects || []).map(p => ({
      id: p.id || uid('proj'),
      title: p.title || 'Untitled Project',
      instructions: cleanText(p.instructions || ''),
      stage: p.stage || 'idea',
      budgetCap: Number(p.budgetCap) || 0,
      tags: Array.isArray(p.tags) ? p.tags : normalizeTagsInput(p.tags || ''),
      createdAt: p.createdAt || todayISO(),
      updatedAt: p.updatedAt || todayISO()
    }));
    state.contents = (s.contents || []).map(c => ({
      id: c.id || uid('note'),
      topic: cleanText(c.topic || ''),
      body: cleanText(c.body || ''),
      series: c.series || '',
      status: c.status || 'drafting',
      projectIds: Array.isArray(c.projectIds) ? c.projectIds : [],
      tags: Array.isArray(c.tags) ? c.tags : normalizeTagsInput(c.tags || ''),
      createdAt: c.createdAt || todayISO(),
      updatedAt: c.updatedAt || todayISO()
    }));
    state.assets = (s.assets || []).map(a => ({
      id: a.id || uid('asset'),
      name: a.name || 'asset',
      fileName: a.fileName || a.name || 'asset',
      type: a.type || 'application/octet-stream',
      size: a.size || 0,
      base64: a.base64 || null,
      projectIds: Array.isArray(a.projectIds) ? a.projectIds : [],
      contentIds: Array.isArray(a.contentIds) ? a.contentIds : [],
      createdAt: a.createdAt || todayISO()
    }));
    state.timeline = (s.timeline || []).map(t => ({
      id: t.id || uid('tl'),
      projectId: t.projectId || null,
      type: t.type || 'note',
      text: cleanText(t.text || ''),
      dueAt: t.dueAt || '',
      done: !!t.done,
      auto: !!t.auto,
      createdAt: t.createdAt || todayISO()
    }));
    state.budgetEntries = (s.budgetEntries || []).map(e => ({
      id: e.id || uid('bud'),
      projectId: e.projectId || null,
      kind: e.kind === 'income' ? 'income' : 'expense',
      label: e.label || '',
      amount: Number(e.amount) || 0,
      category: e.category || '',
      date: e.date || todayISO(),
      note: cleanText(e.note || ''),
      createdAt: e.createdAt || todayISO()
    }));
    state.settings = Object.assign({ currency: 'EGP', autoTimeline: true }, s.settings || {});
  }

  function getSanitizedState() {
    return {
      projects: state.projects,
      contents: state.contents,
      assets: state.assets.map(a => { const c = Object.assign({}, a); delete c.base64; return c; }),
      timeline: state.timeline,
      budgetEntries: state.budgetEntries,
      settings: state.settings,
      savedAt: new Date().toISOString()
    };
  }

  function getFullState() {
    return {
      projects: state.projects,
      contents: state.contents,
      assets: state.assets,
      timeline: state.timeline,
      budgetEntries: state.budgetEntries,
      settings: state.settings,
      savedAt: new Date().toISOString()
    };
  }

  async function saveStateNow() {
    try {
      const res = await Store.saveWorkspace(getSanitizedState());
      if (res && res.ok) {
        const editorView = $('#editor-view');
        if (editorView && editorView.classList.contains('active')) {
          $('#editor-save-status').textContent = 'Saved locally';
        }
      }
      return res;
    } catch (err) {
      console.error('[Visionotes] Save failed:', err);
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  const scheduleSave = debounce(() => { saveStateNow(); }, 300);

  async function hydrateAssets() {
    await Promise.all(state.assets.map(async (a) => {
      if (a.base64 || !a.fileName || Store.mode === 'memory') return;
      try {
        const b64 = await Store.readAssetBase64(a.fileName);
        if (b64) a.base64 = b64;
      } catch (e) {}
    }));
  }

  async function deleteWorkspaceFile(relPath) {
    try {
      if (Store.mode === 'capacitor' && Store.capacitorFs) {
        await Store.capacitorFs.deleteFile({ path: `Visionotes/${relPath}`, directory: 'DOCUMENTS' });
      } else if (Store.mode === 'fsapi' && Store.fsapiHandle) {
        const parts = relPath.split('/');
        let dir = Store.fsapiHandle;
        for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i]);
        await dir.removeEntry(parts[parts.length - 1]);
      }
    } catch (e) {}
  }

  function matchesSearch(text) {
    const q = state.ui.search.trim().toLowerCase();
    if (!q) return true;
    const hay = String(text || '').toLowerCase();
    if (hay.includes(q)) return true;
    if (q.startsWith('#')) return hay.includes(q.slice(1));
    return false;
  }
  function matchesTag(item) {
    const tag = state.ui.activeTag;
    if (!tag) return true;
    const t = tag.toLowerCase();
    if ((item.tags || []).some(x => String(x).toLowerCase() === t)) return true;
    if (item.body && extractHashtags(item.body).includes(t)) return true;
    if (item.instructions && extractHashtags(item.instructions).includes(t)) return true;
    if (item.text && extractHashtags(item.text).includes(t)) return true;
    if (item.label && extractHashtags(item.label).includes(t)) return true;
    return false;
  }
  function matchesProjectFilter(p) {
    return matchesSearch([p.title, p.instructions, (p.tags || []).join(' ')].join(' ')) && matchesTag(p);
  }
  function matchesContentFilter(c) {
    const projNames = (c.projectIds || []).map(pid => (getProject(pid) || {}).title || '').join(' ');
    return matchesSearch([c.topic, c.body, c.series, (c.tags || []).join(' '), projNames].join(' ')) && matchesTag(c);
  }
  function matchesTimelineFilter(t) {
    const project = t.projectId ? getProject(t.projectId) : null;
    return matchesSearch([t.text, t.type, project ? project.title : ''].join(' ')) && matchesTag(t);
  }
  function matchesAssetFilter(a) {
    return matchesSearch([a.name, a.type].join(' ')) && matchesTag(a);
  }
  function matchesBudgetEntry(e) {
    return matchesSearch([e.label, e.category, e.note, String(e.amount)].join(' ')) && matchesTag(e);
  }
  function collectTags() {
    const set = new Set();
    state.projects.forEach(p => {
      (p.tags || []).forEach(t => set.add(String(t).toLowerCase()));
      extractHashtags(p.instructions || '').forEach(t => set.add(t));
    });
    state.contents.forEach(c => {
      (c.tags || []).forEach(t => set.add(String(t).toLowerCase()));
      extractHashtags(c.body || '').forEach(t => set.add(t));
    });
    state.timeline.forEach(t => extractHashtags(t.text || '').forEach(tag => set.add(tag)));
    return Array.from(set).filter(Boolean).sort();
  }

  function getProjectBudget(projectId) {
    let income = 0, expense = 0;
    state.budgetEntries.forEach(e => {
      if (e.projectId !== projectId) return;
      if (e.kind === 'income') income += Number(e.amount) || 0;
      else expense += Number(e.amount) || 0;
    });
    return { income, expense, net: income - expense };
  }
  function getGlobalBudget() {
    let income = 0, expense = 0;
    state.budgetEntries.forEach(e => {
      if (e.kind === 'income') income += Number(e.amount) || 0;
      else expense += Number(e.amount) || 0;
    });
    return { income, expense, net: income - expense };
  }

  function showMain(skipEditorSave) {
    const editorView = $('#editor-view');
    const editorVisible = editorView && editorView.style.display !== 'none' && editorView.classList.contains('active');
    if (!skipEditorSave && editorVisible) saveEditor(false);
    $('#main-shell').style.display = '';
    $('#workspace-view').style.display = 'none';
    if (editorView) { editorView.style.display = 'none'; editorView.classList.remove('active'); }
  }
  function showWorkspace() {
    $('#main-shell').style.display = 'none';
    $('#workspace-view').style.display = 'flex';
    const editorView = $('#editor-view');
    if (editorView) { editorView.style.display = 'none'; editorView.classList.remove('active'); }
  }
  function showEditor() {
    $('#main-shell').style.display = 'none';
    $('#workspace-view').style.display = 'none';
    const editorView = $('#editor-view');
    editorView.style.display = 'block';
    editorView.classList.add('active');
  }
  function switchTab(tab) {
    showMain(false);
    state.ui.currentTab = tab;
    $$('.tab-btn').forEach(btn => {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $$('.view').forEach(v => {
      if (v.id === 'editor-view') return;
      v.classList.toggle('active', v.id === 'view-' + tab);
    });
    renderAll();
  }
  function handleTagChip(tag) {
    if (!tag) return;
    state.ui.activeTag = state.ui.activeTag === tag ? null : tag;
    showMain(true);
    renderAll();
    toast(state.ui.activeTag ? `Filtering #${state.ui.activeTag}` : 'Tag filter cleared');
  }

  function openModal(id) { const el = document.getElementById(id); if (el) el.style.display = 'flex'; }
  function closeModal(id) { const el = document.getElementById(id); if (el) el.style.display = 'none'; }

  function renderStats() {
    $('#stat-projects').textContent = state.projects.length;
    $('#stat-content').textContent = state.contents.length;
    const openTasks = state.timeline.filter(t => (t.type === 'task' || t.type === 'reminder') && !t.done).length;
    $('#stat-tasks').textContent = openTasks;
    $('#badge-projects').textContent = state.projects.length;
  }
  function renderTagCloud() {
    const tags = collectTags(), el = $('#tag-cloud');
    if (!tags.length) { el.innerHTML = ''; return; }
    el.innerHTML = tags.slice(0, 30).map(t => {
      const active = state.ui.activeTag === t ? 'active' : '';
      return `<button class="tag-chip ${active}" data-tag-chip="${esc(t)}">#${esc(t)}</button>`;
    }).join('');
  }

  function projectCardHTML(p) {
    const bud = getProjectBudget(p.id);
    const netClass = bud.net >= 0 ? 'card-net--pos' : 'card-net--neg';
    const tagsHtml = (p.tags || []).map(t => `<span class="tag-chip" data-tag-chip="${esc(t)}">#${esc(t)}</span>`).join('');
    const noteCount = state.contents.filter(c => (c.projectIds || []).includes(p.id)).length;
    return `
      <div class="project-card" data-project-id="${esc(p.id)}">
        <div class="project-card-title">${esc(p.title || 'Untitled')}</div>
        <div class="project-card-topic">${esc((p.instructions || '').slice(0, 120))}</div>
        <div class="project-card-meta">${tagsHtml}</div>
        <div class="project-card-footer">
          <span>${esc(p.stage || 'idea')} · ${noteCount} notes</span>
          <span class="card-net ${netClass}">Net: ${formatMoney(bud.net)}</span>
        </div>
      </div>
    `;
  }

  function renderBoard() {
    const stages = ['idea', 'developing', 'drafting', 'publishing', 'done'];
    const filtered = state.projects.filter(matchesProjectFilter);
    stages.forEach(stage => {
      const col = document.getElementById('col-' + stage);
      const count = document.getElementById('count-' + stage);
      const items = filtered.filter(p => (p.stage || 'idea') === stage);
      if (col) col.innerHTML = items.map(projectCardHTML).join('');
      if (count) count.textContent = items.length;
    });
    const board = $('#board-columns'), empty = $('#projects-empty-state'), total = state.projects.length;
    if (total === 0) {
      board.style.display = 'none'; empty.style.display = '';
      empty.querySelector('.empty-title').textContent = 'Your next idea starts here.';
      empty.querySelector('.empty-desc').textContent = 'Create a project to give a thought its own home, workflow, content, assets, budget, and progress trail.';
      $('#btn-start-first-project').style.display = '';
    } else if (filtered.length === 0) {
      board.style.display = 'none'; empty.style.display = '';
      empty.querySelector('.empty-title').textContent = 'No projects match.';
      empty.querySelector('.empty-desc').textContent = 'Try clearing the search or tag filter.';
      $('#btn-start-first-project').style.display = 'none';
    } else {
      board.style.display = ''; empty.style.display = 'none';
    }
  }

  function renderContentList() {
    const contents = state.contents.filter(matchesContentFilter)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    const el = $('#content-list');
    if (!contents.length) {
      el.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><h3 class="empty-title">No notes yet.</h3><p class="empty-desc">Start with a topic and let the idea evolve.</p></div>`;
      return;
    }
    el.innerHTML = contents.map(c => {
      const projNames = (c.projectIds || []).map(pid => (getProject(pid) || {}).title).filter(Boolean).join(', ');
      const tagsHtml = (c.tags || []).map(t => `<span class="tag-chip" data-tag-chip="${esc(t)}">#${esc(t)}</span>`).join('');
      return `
        <div class="content-card" data-note-id="${esc(c.id)}">
          <div class="content-topic">${esc(c.topic || 'Untitled')}</div>
          <div class="content-excerpt">${esc((c.body || '').slice(0, 180))}</div>
          <div class="project-card-meta" style="margin-top:10px;">
            <span class="tag-chip tag-chip--gold">${esc(c.status || 'drafting')}</span>${tagsHtml}
          </div>
          ${projNames ? `<div class="entry-sub" style="margin-top:8px;">Projects: ${esc(projNames)}</div>` : ''}
        </div>
      `;
    }).join('');
  }

  function renderAssetsInto(container, assets) {
    if (!assets.length) {
      container.innerHTML = `<p class="muted" style="font-size:13px; grid-column:1/-1;">No assets yet.</p>`;
      return;
    }
    container.innerHTML = assets.map(a => {
      const type = a.type || 'file';
      let thumb;
      if (a.base64 && type.startsWith('image/')) thumb = `<img src="data:${esc(type)};base64,${a.base64}" alt="${esc(a.name)}" />`;
      else thumb = `<span class="asset-type">${esc(type.split('/')[0] || 'file')}</span>`;
      const shortType = type.split('/').pop() || 'file';
      return `
        <div class="asset-card" data-asset-id="${esc(a.id)}">
          <div class="asset-thumb">${thumb}</div>
          <div class="asset-info">
            <div class="asset-name">${esc(a.name)}</div>
            <div class="asset-type">${esc(shortType)}</div>
          </div>
          <button class="btn-ghost btn-sm" data-delete-asset="${esc(a.id)}" style="position:absolute; top:4px; right:4px; padding:2px 6px; font-size:11px; background:rgba(11,12,14,0.65); border-radius:4px;">✕</button>
        </div>
      `;
    }).join('');
  }
  function renderAssetsGrid() {
    renderAssetsInto($('#assets-grid'), state.assets.filter(matchesAssetFilter));
  }

  function sortTimeline(a, b) {
    return (String(b.createdAt || '') + String(b.dueAt || '')).localeCompare(String(a.createdAt || '') + String(a.dueAt || ''));
  }
  function timelineClass(t) {
    if (t.type === 'link') return 'timeline-item--aqua';
    if (t.type === 'reminder' || t.type === 'task') {
      if (!t.done && t.dueAt && t.dueAt < todayISO()) return 'timeline-item--crimson';
      return 'timeline-item--aqua';
    }
    return '';
  }
  function renderTimelineRail(container, entries, showProject) {
    if (!entries.length) {
      container.innerHTML = `<p class="muted" style="font-size:13px;">No timeline entries yet.</p>`;
      return;
    }
    container.innerHTML = entries.map(t => {
      const cls = timelineClass(t);
      const project = t.projectId ? getProject(t.projectId) : null;
      const due = t.dueAt ? ` · due ${esc(t.dueAt)}` : '';
      const doneBtn = (t.type === 'task' || t.type === 'reminder')
        ? `<button class="btn btn-ghost btn-sm" data-toggle-done="${esc(t.id)}">${t.done ? '✓ Done' : 'Mark done'}</button>` : '';
      return `
        <div class="timeline-item ${cls} ${t.done ? 'done' : ''}" data-timeline-id="${esc(t.id)}">
          <div class="timeline-item-head">
            <span class="timeline-type">${esc((t.type || 'note').toUpperCase())}</span>
            <span class="timeline-date">${esc(t.createdAt || '')}${due}</span>
          </div>
          <div class="timeline-text">${esc(t.text || '')}</div>
          ${showProject && project ? `<div class="entry-sub" style="margin-top:6px;">Project: ${esc(project.title)}</div>` : ''}
          ${doneBtn}
        </div>
      `;
    }).join('');
  }
  function renderGlobalTimeline() {
    renderTimelineRail($('#timeline-global-rail'), state.timeline.filter(matchesTimelineFilter).sort(sortTimeline), true);
  }

  function entryRowHTML(e) {
    const isIncome = e.kind === 'income';
    const sign = isIncome ? '+' : '-';
    const subParts = [e.date || '', e.category || '', e.note || ''].filter(Boolean).join(' · ');
    return `
      <div class="entry-row">
        <div class="entry-main">
          <span class="entry-label">${esc(e.label || (isIncome ? 'Income' : 'Expense'))}</span>
          <span class="entry-sub">${esc(subParts)}</span>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="entry-amount ${isIncome ? 'entry-amount--in' : 'entry-amount--out'}">${sign}${formatMoney(e.amount)}</span>
          <button class="btn-ghost btn-sm" data-delete-budget="${esc(e.id)}" title="Delete" style="padding:2px 6px;">✕</button>
        </div>
      </div>
    `;
  }

  function renderBudget() {
    const total = getGlobalBudget();
    $('#budget-total-income').textContent = formatMoney(total.income);
    $('#budget-total-expense').textContent = formatMoney(total.expense);
    const netEl = $('#budget-net');
    netEl.textContent = formatMoney(total.net);
    netEl.classList.toggle('crimson', total.net < 0);
    netEl.classList.toggle('gold', total.net >= 0);
    $('#budget-currency-label').textContent = state.settings.currency || 'EGP';

    const byProj = $('#budget-by-project');
    const hasFilter = !!(state.ui.search.trim() || state.ui.activeTag);
    const projectsWithEntries = state.projects.filter(p => {
      const entries = state.budgetEntries.filter(e => e.projectId === p.id);
      if (!entries.length) return false;
      if (!hasFilter) return true;
      if (matchesSearch(p.title) && matchesTag(p)) return true;
      return entries.some(matchesBudgetEntry);
    });

    if (!projectsWithEntries.length) {
      byProj.innerHTML = `<p class="muted" style="font-size:13px;">Project income and expenses will appear here automatically.</p>`;
    } else {
      byProj.innerHTML = projectsWithEntries.map(p => {
        const b = getProjectBudget(p.id), cap = Number(p.budgetCap) || 0;
        const pct = cap > 0 ? Math.min(100, (b.expense / cap) * 100) : 0;
        const over = cap > 0 && b.expense > cap;
        return `
          <div style="padding:10px 0; border-bottom:1px solid var(--line);">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
              <div>
                <strong>${esc(p.title)}</strong>
                <div class="entry-sub">${cap > 0 ? 'Cap ' + formatMoney(cap) : 'No cap'}</div>
              </div>
              <div style="text-align:right; font-variant-numeric:tabular-nums;">
                <div class="aqua">In: ${formatMoney(b.income)}</div>
                <div class="crimson">Out: ${formatMoney(b.expense)}</div>
                <div class="gold">Net: ${formatMoney(b.net)}</div>
              </div>
            </div>
            ${cap > 0 ? `<div class="budget-bar-track"><div class="budget-bar-fill ${over ? 'over' : ''}" style="width:${pct}%"></div></div>` : ''}
          </div>
        `;
      }).join('');
    }

    const gen = state.budgetEntries.filter(e => !e.projectId && matchesBudgetEntry(e))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const genEl = $('#budget-general-list');
    genEl.innerHTML = !gen.length
      ? `<p class="muted" style="font-size:13px;">No general expenses or income yet. Add one above.</p>`
      : gen.map(entryRowHTML).join('');
  }

  function renderWorkspace() {
    const p = getProject(state.ui.currentProjectId);
    if (!p) { showMain(true); return; }
    $('#ws-stage-eyebrow').textContent = `PROJECT · ${(p.stage || 'idea').toUpperCase()}`;
    $('#ws-project-title').textContent = p.title || 'Untitled Project';
    $('#ws-project-instructions').textContent = p.instructions || 'No instructions added yet.';
    $('#ws-project-tags').innerHTML = (p.tags || []).map(t => `<span class="tag-chip" data-tag-chip="${esc(t)}">#${esc(t)}</span>`).join('');

    const bud = getProjectBudget(p.id);
    $('#ws-money-in').textContent = 'In: ' + formatMoney(bud.income);
    $('#ws-money-out').textContent = 'Out: ' + formatMoney(bud.expense);
    $('#ws-money-net').textContent = 'Net: ' + formatMoney(bud.net);

    const linked = state.contents.filter(c => (c.projectIds || []).includes(p.id));
    $('#ws-content-list').innerHTML = !linked.length
      ? `<p class="muted" style="font-size:13px;">No content linked yet.</p>`
      : linked.map(c => `
        <div class="content-card" data-note-id="${esc(c.id)}" style="margin-bottom:8px;">
          <div class="content-topic" style="font-size:18px;">${esc(c.topic || 'Untitled')}</div>
          <div class="content-excerpt">${esc((c.body || '').slice(0, 120))}</div>
        </div>
      `).join('');

    const tl = state.timeline.filter(t => t.projectId === p.id).sort(sortTimeline);
    renderTimelineRail($('#ws-timeline-rail'), tl, false);

    const entries = state.budgetEntries.filter(b => b.projectId === p.id)
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    $('#ws-budget-entries').innerHTML = !entries.length
      ? `<p class="muted" style="font-size:13px;">No income or expenses yet.</p>`
      : entries.map(entryRowHTML).join('');

    const cap = Number(p.budgetCap) || 0, bar = $('#ws-budget-bar');
    if (cap > 0) {
      const pct = Math.min(100, (bud.expense / cap) * 100);
      bar.style.width = pct + '%';
      bar.classList.toggle('over', bud.expense > cap);
      $('#ws-budget-cap-label').textContent = `Cap: ${formatMoney(cap)}`;
    } else {
      bar.style.width = '0%'; bar.classList.remove('over');
      $('#ws-budget-cap-label').textContent = 'No cap set';
    }
    $('#ws-budget-spent-label').textContent = `Spent: ${formatMoney(bud.expense)}`;

    renderAssetsInto($('#ws-assets-grid'), state.assets.filter(a => (a.projectIds || []).includes(p.id)));
  }

  function openWorkspace(projectId) {
    state.ui.currentProjectId = projectId;
    showWorkspace();
    renderWorkspace();
  }

  function renderAll() {
    renderStats(); renderTagCloud(); renderBoard(); renderContentList();
    renderAssetsGrid(); renderGlobalTimeline(); renderBudget();
    const ws = $('#workspace-view');
    if (ws && ws.style.display !== 'none') renderWorkspace();
  }

  function openProjectModal(projectId) {
    state.ui.projectModalId = projectId || null;
    if (projectId) {
      const p = getProject(projectId);
      if (!p) return;
      $('#modal-project-title').textContent = 'Edit project';
      $('#project-input-title').value = p.title || '';
      $('#project-input-instructions').value = p.instructions || '';
      $('#project-input-stage').value = p.stage || 'idea';
      $('#project-input-cap').value = p.budgetCap || '';
      $('#project-input-tags').value = (p.tags || []).map(t => '#' + t).join(' ');
    } else {
      $('#modal-project-title').textContent = 'New project';
      $('#project-input-title').value = '';
      $('#project-input-instructions').value = '';
      $('#project-input-stage').value = 'idea';
      $('#project-input-cap').value = '';
      $('#project-input-tags').value = '';
    }
    openModal('modal-project');
    setTimeout(() => $('#project-input-title').focus(), 60);
  }

  function saveProjectModal() {
    const title = cleanText($('#project-input-title').value.trim()) || 'Untitled Project';
    const instructions = cleanText($('#project-input-instructions').value);
    const stage = $('#project-input-stage').value || 'idea';
    const cap = Number($('#project-input-cap').value) || 0;
    const tags = normalizeTagsInput($('#project-input-tags').value);
    if (state.ui.projectModalId) {
      const p = getProject(state.ui.projectModalId);
      if (p) Object.assign(p, { title, instructions, stage, budgetCap: cap, tags, updatedAt: todayISO() });
    } else {
      state.projects.push({ id: uid('proj'), title, instructions, stage, budgetCap: cap, tags, createdAt: todayISO(), updatedAt: todayISO() });
    }
    closeModal('modal-project');
    saveStateNow();
    renderAll();
    if ($('#workspace-view').style.display !== 'none') renderWorkspace();
    toast('Project saved');
  }

  async function deleteCurrentProject() {
    const id = state.ui.currentProjectId;
    if (!id || !confirm('Delete this project?')) return;
    const p = getProject(id);
    state.projects = state.projects.filter(x => x.id !== id);
    state.contents.forEach(c => { c.projectIds = (c.projectIds || []).filter(pid => pid !== id); });
    state.assets.forEach(a => { a.projectIds = (a.projectIds || []).filter(pid => pid !== id); });
    state.timeline = state.timeline.filter(t => t.projectId !== id);
    state.budgetEntries = state.budgetEntries.filter(b => b.projectId !== id);
    if (p) await deleteWorkspaceFile(`project-${Store.shortId(p.id)}-${Store.slugify(p.title)}.md`);
    state.ui.currentProjectId = null;
    showMain(true); renderAll(); saveStateNow(); toast('Project deleted');
  }

  function openTimelineModal(projectId) {
    state.ui.timelineProjectId = projectId || null;
    $('#timeline-input-type').value = 'note';
    $('#timeline-input-text').value = '';
    $('#timeline-input-due').value = '';
    openModal('modal-timeline');
    setTimeout(() => $('#timeline-input-text').focus(), 60);
  }
  function saveTimelineModal() {
    const type = $('#timeline-input-type').value || 'note';
    const text = cleanText($('#timeline-input-text').value.trim());
    if (!text) { toast('Write something first'); return; }
    state.timeline.push({
      id: uid('tl'), projectId: state.ui.timelineProjectId, type, text,
      dueAt: $('#timeline-input-due').value || '', done: false, auto: false, createdAt: todayISO()
    });
    closeModal('modal-timeline'); saveStateNow(); renderAll();
    if ($('#workspace-view').style.display !== 'none') renderWorkspace();
    toast('Added to timeline');
  }

  function openBudgetModal(kind, projectId) {
    state.ui.budgetKind = kind;
    state.ui.budgetProjectId = projectId || null;
    $('#modal-budget-title').textContent = kind === 'income' ? 'Add income' : 'Add expense';
    $('#budget-entry-kind').value = kind;
    $('#budget-input-label').value = '';
    $('#budget-input-amount').value = '';
    $('#budget-input-category').value = '';
    $('#budget-input-date').value = todayISO();
    $('#budget-input-note').value = '';
    openModal('modal-budget-entry');
    setTimeout(() => $('#budget-input-label').focus(), 60);
  }
  function saveBudgetModal() {
    const kind = $('#budget-entry-kind').value || 'expense';
    const label = cleanText($('#budget-input-label').value.trim()) || (kind === 'income' ? 'Income' : 'Expense');
    const amount = Number($('#budget-input-amount').value) || 0;
    if (amount <= 0) { toast('Enter an amount'); return; }
    const category = $('#budget-input-category').value.trim();
    const date = $('#budget-input-date').value || todayISO();
    const note = cleanText($('#budget-input-note').value.trim());
    const projectId = state.ui.budgetProjectId;
    state.budgetEntries.push({ id: uid('bud'), projectId, kind, label, amount, category, date, note, createdAt: todayISO() });
    if (projectId && state.settings.autoTimeline) {
      state.timeline.push({
        id: uid('tl'), projectId, type: 'note',
        text: `${kind === 'income' ? 'Income' : 'Expense'} logged: ${label} — ${formatMoney(amount)}${category ? ' (' + category + ')' : ''}`,
        dueAt: '', done: false, auto: true, createdAt: todayISO()
      });
    }
    closeModal('modal-budget-entry'); saveStateNow(); renderAll();
    if ($('#workspace-view').style.display !== 'none') renderWorkspace();
    toast(kind === 'income' ? 'Income added' : 'Expense added');
  }

  /* ---------- EDITOR WITH PROJECT CHIPS ---------- */
  function renderEditorProjectChips() {
    const wrap = $('#editor-project-chips');
    if (!wrap) return;
    if (!state.projects.length) {
      wrap.innerHTML = `<span class="muted" style="font-size:12px;">No projects yet</span>`;
      return;
    }
    wrap.innerHTML = state.projects.map(p => {
      const active = state.ui.editorProjectIds.includes(p.id) ? 'active' : '';
      return `<button type="button" class="project-chip-toggle ${active}" data-editor-project-chip="${esc(p.id)}">${esc(p.title)}</button>`;
    }).join('');
  }

  function openEditor(noteId, projectId, returnTo) {
    state.ui.currentNoteId = noteId || null;
    state.ui.editorReturn = { screen: returnTo || 'main', projectId: projectId || null };
    const note = noteId ? getNote(noteId) : null;
    if (note) {
      $('#editor-topic').value = note.topic || '';
      $('#editor-body').value = note.body || '';
      $('#editor-series').value = note.series || '';
      $('#editor-status').value = note.status || 'drafting';
      $('#editor-tags').value = (note.tags || []).map(t => '#' + t).join(' ');
      state.ui.editorProjectIds = (note.projectIds || []).slice();
      $('#editor-save-status').textContent = 'Saved locally';
    } else {
      $('#editor-topic').value = '';
      $('#editor-body').value = '';
      $('#editor-series').value = '';
      $('#editor-status').value = 'drafting';
      $('#editor-tags').value = '';
      state.ui.editorProjectIds = projectId ? [projectId] : [];
      $('#editor-save-status').textContent = 'New note';
    }
    renderEditorProjectChips();
    showEditor();
    setTimeout(() => { if (note) $('#editor-body').focus(); else $('#editor-topic').focus(); }, 60);
  }

  function saveEditor(force) {
    const topicRaw = cleanText($('#editor-topic').value.trim());
    const body = cleanText($('#editor-body').value);
    const series = cleanText($('#editor-series').value.trim());
    const status = $('#editor-status').value;
    const tags = normalizeTagsInput($('#editor-tags').value);
    const projectIds = state.ui.editorProjectIds.filter(id => !!getProject(id));

    if (!state.ui.currentNoteId) {
      if (!topicRaw && !body.trim()) {
        if (force) toast('Write a topic or content first');
        else $('#editor-save-status').textContent = 'Start typing…';
        return Promise.resolve();
      }
      const note = {
        id: uid('note'), topic: topicRaw || 'Untitled', body, series, status,
        projectIds, tags, createdAt: todayISO(), updatedAt: todayISO()
      };
      state.contents.push(note);
      state.ui.currentNoteId = note.id;
    } else {
      const note = getNote(state.ui.currentNoteId);
      if (!note) return Promise.resolve();
      Object.assign(note, { topic: topicRaw || 'Untitled', body, series, status, projectIds, tags, updatedAt: todayISO() });
    }

    if (force) {
      return saveStateNow().then(() => { $('#editor-save-status').textContent = 'Saved locally'; });
    }
    $('#editor-save-status').textContent = 'Saving…';
    scheduleSave();
    return Promise.resolve();
  }

  function returnFromEditor() {
    const ret = state.ui.editorReturn || { screen: 'main' };
    if (ret.screen === 'workspace' && ret.projectId && getProject(ret.projectId)) {
      state.ui.currentProjectId = ret.projectId;
      showWorkspace(); renderWorkspace(); renderAll();
    } else {
      showMain(true); renderAll();
    }
  }
  async function leaveEditor() { await saveEditor(true); returnFromEditor(); }
  async function deleteCurrentNote() {
    const id = state.ui.currentNoteId;
    if (!id) { showMain(true); return; }
    if (!confirm('Delete this note?')) return;
    const note = getNote(id);
    state.contents = state.contents.filter(c => c.id !== id);
    if (note) await deleteWorkspaceFile(`note-${Store.shortId(note.id)}-${Store.slugify(note.topic)}.md`);
    state.ui.currentNoteId = null;
    await saveStateNow();
    returnFromEditor();
    toast('Note deleted');
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  async function handleAssetFiles(files, projectId) {
    for (const file of files) {
      try {
        const base64 = await fileToBase64(file);
        const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        await Store.saveAssetFile(safeName, base64);
        state.assets.push({
          id: uid('asset'), name: file.name, fileName: safeName,
          type: file.type || 'application/octet-stream', size: file.size || 0,
          base64, projectIds: projectId ? [projectId] : [], contentIds: [], createdAt: todayISO()
        });
      } catch (e) { console.error(e); }
    }
    saveStateNow(); renderAll();
    if ($('#workspace-view').style.display !== 'none') renderWorkspace();
    toast('Asset uploaded');
  }

  function openSettings() {
    const info = Store.getStorageInfo();
    $('#settings-folder-status').textContent = info.connected ? `Connected: ${info.label}` : info.label;
    $('#settings-currency').value = state.settings.currency || 'EGP';
    $('#settings-autotimeline').checked = !!state.settings.autoTimeline;
    openModal('modal-settings');
  }
  function updateStorageUI() {
    const info = Store.getStorageInfo();
    const btn = $('#btn-storage-status');
    if (btn) btn.title = info.label;
  }

  function bindEvents() {
    $('#brand-home-btn').addEventListener('click', () => { showMain(false); switchTab('projects'); });
    $('#btn-storage-status').addEventListener('click', openSettings);
    $('#btn-export-backup').addEventListener('click', () => Store.exportWorkspaceZip(getFullState()));
    $('#btn-new-project-top').addEventListener('click', () => openProjectModal(null));

    const searchInput = $('#global-search-input'), clearBtn = $('#btn-clear-search');
    const searchDebounce = debounce(() => renderAll(), 140);
    searchInput.addEventListener('input', () => {
      state.ui.search = searchInput.value;
      clearBtn.style.display = state.ui.search ? '' : 'none';
      searchDebounce();
    });
    clearBtn.addEventListener('click', () => {
      searchInput.value = ''; state.ui.search = ''; clearBtn.style.display = 'none'; renderAll();
    });

    $$('#filter-pills .pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope;
        state.ui.scope = scope;
        $$('#filter-pills .pill').forEach(b => b.classList.toggle('active', b === btn));
        if (scope !== 'all') switchTab(scope); else renderAll();
      });
    });

    $$('.tab-btn').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

    $('#tag-cloud').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-tag-chip]');
      if (chip) handleTagChip(chip.dataset.tagChip);
    });

    $('#board-columns').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-tag-chip]');
      if (chip) { handleTagChip(chip.dataset.tagChip); return; }
      const card = e.target.closest('.project-card');
      if (card) openWorkspace(card.dataset.projectId);
    });

    $('#btn-new-project-board').addEventListener('click', () => openProjectModal(null));
    $('#btn-start-first-project').addEventListener('click', () => openProjectModal(null));

    $('#btn-new-content').addEventListener('click', () => openEditor(null, null, 'main'));
    $('#content-list').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-tag-chip]');
      if (chip) { handleTagChip(chip.dataset.tagChip); return; }
      const card = e.target.closest('.content-card');
      if (card) openEditor(card.dataset.noteId, null, 'main');
    });

    $('#btn-upload-asset').addEventListener('click', () => {
      state.ui.assetUploadProjectId = null;
      $('#asset-upload-input').click();
    });
    $('#asset-upload-input').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      await handleAssetFiles(files, state.ui.assetUploadProjectId);
      e.target.value = ''; state.ui.assetUploadProjectId = null;
    });

    $('#btn-new-timeline-global').addEventListener('click', () => openTimelineModal(null));
    $('#btn-add-general-income').addEventListener('click', () => openBudgetModal('income', null));
    $('#btn-add-general-expense').addEventListener('click', () => openBudgetModal('expense', null));

    $('#btn-workspace-back').addEventListener('click', () => {
      state.ui.currentProjectId = null; showMain(true); renderAll();
    });
    $('#btn-edit-project').addEventListener('click', () => openProjectModal(state.ui.currentProjectId));
    $('#btn-delete-project').addEventListener('click', deleteCurrentProject);
    $('#btn-ws-new-content').addEventListener('click', () => openEditor(null, state.ui.currentProjectId, 'workspace'));
    $('#btn-ws-new-timeline').addEventListener('click', () => openTimelineModal(state.ui.currentProjectId));
    $('#btn-ws-add-income').addEventListener('click', () => openBudgetModal('income', state.ui.currentProjectId));
    $('#btn-ws-add-expense').addEventListener('click', () => openBudgetModal('expense', state.ui.currentProjectId));
    $('#btn-ws-upload-asset').addEventListener('click', () => {
      state.ui.assetUploadProjectId = state.ui.currentProjectId;
      $('#asset-upload-input').click();
    });
    $('#ws-content-list').addEventListener('click', (e) => {
      const card = e.target.closest('.content-card');
      if (card) openEditor(card.dataset.noteId, state.ui.currentProjectId, 'workspace');
    });
    $('#ws-project-tags').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-tag-chip]');
      if (chip) handleTagChip(chip.dataset.tagChip);
    });

    // Editor project chips
    const chipWrap = $('#editor-project-chips');
    if (chipWrap) {
      chipWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-editor-project-chip]');
        if (!btn) return;
        const id = btn.dataset.editorProjectChip;
        if (state.ui.editorProjectIds.includes(id)) {
          state.ui.editorProjectIds = state.ui.editorProjectIds.filter(x => x !== id);
        } else {
          state.ui.editorProjectIds.push(id);
        }
        renderEditorProjectChips();
        saveEditor(false);
      });
    }

    $('#btn-editor-back').addEventListener('click', leaveEditor);
    $('#btn-editor-save').addEventListener('click', () => { saveEditor(true).then(() => toast('Note saved')); });
    $('#btn-editor-delete').addEventListener('click', deleteCurrentNote);

    ['#editor-topic', '#editor-body', '#editor-series', '#editor-status', '#editor-tags'].forEach(sel => {
      const el = $(sel);
      if (!el) return;
      const handler = () => { $('#editor-save-status').textContent = 'Saving…'; saveEditor(false); };
      el.addEventListener('input', handler);
      el.addEventListener('change', handler);
    });

    $$('[data-close-modal]').forEach(btn => btn.addEventListener('click', () => closeModal(btn.dataset.closeModal)));
    $$('.modal-overlay').forEach(ov => ov.addEventListener('click', (e) => { if (e.target === ov) ov.style.display = 'none'; }));

    $('#btn-save-project-modal').addEventListener('click', saveProjectModal);
    $('#btn-save-timeline-modal').addEventListener('click', saveTimelineModal);
    $('#btn-save-budget-modal').addEventListener('click', saveBudgetModal);

    $('#btn-pick-folder').addEventListener('click', async () => {
      const res = await Store.connectFolder();
      if (res.ok) {
        toast('Folder connected');
        updateStorageUI();
        for (const a of state.assets) {
          if (a.base64 && a.fileName) { try { await Store.saveAssetFile(a.fileName, a.base64); } catch (e) {} }
        }
        await saveStateNow();
        await hydrateAssets();
        renderAll();
        openSettings();
      } else toast(res.error || 'Could not connect folder');
    });

    $('#settings-currency').addEventListener('change', (e) => {
      state.settings.currency = e.target.value; saveStateNow(); renderAll();
    });
    $('#settings-autotimeline').addEventListener('change', (e) => {
      state.settings.autoTimeline = !!e.target.checked; saveStateNow();
    });

    $('#btn-export-zip').addEventListener('click', () => Store.exportWorkspaceZip(getFullState()));
    $('#btn-export-json').addEventListener('click', () => Store.exportWorkspaceJSON(getFullState()));
    $('#btn-import-backup').addEventListener('click', () => $('#import-file-input').click());

    $('#import-file-input').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const res = await Store.importBackupFile(file);
        normalizeState(res.state);
        await hydrateAssets();
        for (const a of state.assets) {
          if (a.base64 && a.fileName) { try { await Store.saveAssetFile(a.fileName, a.base64); } catch (err) {} }
        }
        await saveStateNow();
        renderAll();
        closeModal('modal-settings');
        const pCount = state.projects.length;
        const nCount = state.contents.length;
        const bCount = state.budgetEntries.length;
        const tCount = state.timeline.length;
        toast(`Imported: ${pCount} projects · ${nCount} notes · ${bCount} budget · ${tCount} timeline`);
      } catch (err) {
        console.error('Import failed:', err);
        toast('Import failed: ' + (err.message || 'unknown'));
      }
      e.target.value = '';
    });

    document.addEventListener('click', async (e) => {
      const delAsset = e.target.closest('[data-delete-asset]');
      if (delAsset) {
        e.stopPropagation();
        const id = delAsset.dataset.deleteAsset;
        const asset = state.assets.find(a => a.id === id);
        if (!asset || !confirm('Delete this asset?')) return;
        state.assets = state.assets.filter(a => a.id !== id);
        await deleteWorkspaceFile(`assets/${asset.fileName || asset.name}`);
        saveStateNow(); renderAll();
        if ($('#workspace-view').style.display !== 'none') renderWorkspace();
        toast('Asset deleted');
        return;
      }
      const delBudget = e.target.closest('[data-delete-budget]');
      if (delBudget) {
        e.stopPropagation();
        state.budgetEntries = state.budgetEntries.filter(b => b.id !== delBudget.dataset.deleteBudget);
        saveStateNow(); renderAll();
        if ($('#workspace-view').style.display !== 'none') renderWorkspace();
        toast('Budget entry deleted');
        return;
      }
      const toggle = e.target.closest('[data-toggle-done]');
      if (toggle) {
        e.stopPropagation();
        const t = state.timeline.find(x => x.id === toggle.dataset.toggleDone);
        if (t) { t.done = !t.done; saveStateNow(); renderAll(); if ($('#workspace-view').style.display !== 'none') renderWorkspace(); }
      }
    });

    // Flush save when app goes to background
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        const ed = $('#editor-view');
        if (ed && ed.classList.contains('active')) saveEditor(false);
        saveStateNow();
      }
    });
    window.addEventListener('pagehide', () => { saveStateNow(); });
  }

  async function init() {
    bindEvents();
    await Store.initStorage();
    Store.onStatusChange = function () {};
    const stored = await Store.loadWorkspace();
    normalizeState(stored);
    await hydrateAssets();
    updateStorageUI();
    renderAll();
  }

  init();
})();
