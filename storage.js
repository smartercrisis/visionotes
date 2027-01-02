(function (global) {
  'use strict';

  const APP_FOLDER = 'Visionotes';
  const WORKSPACE_FILE = 'workspace.json';
  const GENERAL_BUDGET_FILE = 'general-budget.md';
  const ASSETS_DIR = 'assets';

  const Store = {
    mode: 'memory',
    fsapiHandle: null,
    capacitorFs: null,
    lastSavedAt: null,
    onStatusChange: null
  };

  function notifyStatus(message, ok = true) {
    Store.lastSavedAt = new Date();
    if (typeof Store.onStatusChange === 'function') {
      Store.onStatusChange({ message, ok, at: Store.lastSavedAt, mode: Store.mode });
    }
  }

  function slugify(str) {
    return String(str || 'untitled')
      .toLowerCase().trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 48) || 'untitled';
  }

  function shortId(id) {
    return String(id || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
  }

  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function escapeYaml(str) {
    return JSON.stringify(String(str == null ? '' : str));
  }

  function normalizeTags(tags) {
    if (!Array.isArray(tags)) {
      return String(tags || '').split(/[\s,]+/).map(t => t.replace(/^#/, '').trim()).filter(Boolean);
    }
    return tags.map(t => String(t).replace(/^#/, '').trim()).filter(Boolean);
  }

  function cleanText(str) {
    return String(str == null ? '' : str)
      .replace(/\\r\\n/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '  ');
  }

  function uint8ToBase64(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function base64ToUint8(b64) {
    const binary = atob(b64.includes(',') ? b64.split(',')[1] : b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function textToUint8(str) { return new TextEncoder().encode(str); }
  function uint8ToText(bytes) { return new TextDecoder('utf-8').decode(bytes); }

  function detectCapacitorFilesystem() {
    try {
      const cap = global.Capacitor;
      if (cap && cap.Plugins && cap.Plugins.Filesystem) return cap.Plugins.Filesystem;
    } catch (e) {}
    return null;
  }

  async function ensureCapacitorPermissions(fs) {
    try {
      if (typeof fs.checkPermissions === 'function') {
        const status = await fs.checkPermissions();
        const need = (status.publicStorage && status.publicStorage !== 'granted') ||
                     (status.storage && status.storage !== 'granted');
        if (need && typeof fs.requestPermissions === 'function') await fs.requestPermissions();
      }
    } catch (e) {}
  }

  async function initStorage() {
    const capFs = detectCapacitorFilesystem();
    if (capFs) {
      Store.capacitorFs = capFs;
      Store.mode = 'capacitor';
      await ensureCapacitorPermissions(capFs);
      try {
        if (typeof capFs.mkdir === 'function') {
          await capFs.mkdir({ path: `${APP_FOLDER}/${ASSETS_DIR}`, directory: 'DOCUMENTS', recursive: true }).catch(() => {});
        }
      } catch (e) {}
      notifyStatus(`Connected to Documents/${APP_FOLDER}/`, true);
      return { mode: Store.mode };
    }
    if (typeof global.showDirectoryPicker === 'function') {
      Store.mode = 'fsapi-ready';
      return { mode: Store.mode };
    }
    Store.mode = 'memory';
    return { mode: Store.mode };
  }

  async function connectFolder() {
    const capFs = detectCapacitorFilesystem();
    if (capFs) {
      Store.capacitorFs = capFs;
      Store.mode = 'capacitor';
      await ensureCapacitorPermissions(capFs);
      await capFs.mkdir({ path: `${APP_FOLDER}/${ASSETS_DIR}`, directory: 'DOCUMENTS', recursive: true }).catch(() => {});
      notifyStatus(`Connected to Documents/${APP_FOLDER}/`, true);
      return { ok: true, mode: Store.mode, label: `Documents/${APP_FOLDER}/` };
    }
    if (typeof global.showDirectoryPicker === 'function') {
      try {
        const handle = await global.showDirectoryPicker({ mode: 'readwrite' });
        Store.fsapiHandle = handle;
        Store.mode = 'fsapi';
        await ensureFsapiSubdir(ASSETS_DIR);
        notifyStatus(`Connected to folder: ${handle.name}/`, true);
        return { ok: true, mode: Store.mode, label: `${handle.name}/` };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : 'Folder selection cancelled' };
      }
    }
    return { ok: false, error: 'Folder access not available. Use Android/iOS app for internal storage.' };
  }

  function getStorageInfo() {
    if (Store.mode === 'capacitor') {
      return { mode: 'capacitor', label: `Internal Storage / Documents/${APP_FOLDER}/`, connected: true };
    }
    if (Store.mode === 'fsapi' && Store.fsapiHandle) {
      return { mode: 'fsapi', label: `${Store.fsapiHandle.name}/`, connected: true };
    }
    if (Store.mode === 'fsapi-ready') {
      return { mode: 'fsapi-ready', label: 'No folder chosen yet', connected: false };
    }
    return { mode: 'memory', label: 'Memory only (connect folder or use APK)', connected: false };
  }

  async function capWriteText(relPath, text) {
    await Store.capacitorFs.writeFile({
      path: `${APP_FOLDER}/${relPath}`, data: text, directory: 'DOCUMENTS', encoding: 'utf8', recursive: true
    });
  }

  async function capWriteBase64(relPath, base64Data) {
    await Store.capacitorFs.writeFile({
      path: `${APP_FOLDER}/${relPath}`, data: base64Data, directory: 'DOCUMENTS', recursive: true
    });
  }

  async function capReadText(relPath) {
    const res = await Store.capacitorFs.readFile({
      path: `${APP_FOLDER}/${relPath}`, directory: 'DOCUMENTS', encoding: 'utf8'
    });
    return res.data;
  }

  async function capReadBase64(relPath) {
    const res = await Store.capacitorFs.readFile({ path: `${APP_FOLDER}/${relPath}`, directory: 'DOCUMENTS' });
    return res.data;
  }

  async function capExists(relPath) {
    try {
      await Store.capacitorFs.stat({ path: `${APP_FOLDER}/${relPath}`, directory: 'DOCUMENTS' });
      return true;
    } catch (e) { return false; }
  }

  async function capListDir(relPath) {
    try {
      const res = await Store.capacitorFs.readdir({ path: `${APP_FOLDER}/${relPath}`, directory: 'DOCUMENTS' });
      return (res.files || []).map(f => (typeof f === 'string' ? { name: f } : f));
    } catch (e) { return []; }
  }

  async function ensureFsapiSubdir(name) {
    if (!Store.fsapiHandle) return null;
    return Store.fsapiHandle.getDirectoryHandle(name, { create: true });
  }

  async function fsapiWriteText(relPath, text) {
    const parts = relPath.split('/');
    let dir = Store.fsapiHandle;
    for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i], { create: true });
    const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(text);
    await writable.close();
  }

  async function fsapiWriteBase64(relPath, base64Data) {
    const bytes = base64ToUint8(base64Data);
    const parts = relPath.split('/');
    let dir = Store.fsapiHandle;
    for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i], { create: true });
    const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(bytes);
    await writable.close();
  }

  async function fsapiReadText(relPath) {
    const parts = relPath.split('/');
    let dir = Store.fsapiHandle;
    for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i]);
    const fileHandle = await dir.getFileHandle(parts[parts.length - 1]);
    const file = await fileHandle.getFile();
    return await file.text();
  }

  async function fsapiListDir(relPath) {
    try {
      const parts = relPath ? relPath.split('/').filter(Boolean) : [];
      let dir = Store.fsapiHandle;
      for (const p of parts) dir = await dir.getDirectoryHandle(p);
      const out = [];
      for await (const [name, handle] of dir.entries()) {
        out.push({ name, isDirectory: handle.kind === 'directory' });
      }
      return out;
    } catch (e) { return []; }
  }

  async function writeText(relPath, text) {
    if (Store.mode === 'capacitor' && Store.capacitorFs) return capWriteText(relPath, text);
    if (Store.mode === 'fsapi' && Store.fsapiHandle) return fsapiWriteText(relPath, text);
    return false;
  }

  async function writeBinary(relPath, base64Data) {
    if (Store.mode === 'capacitor' && Store.capacitorFs) return capWriteBase64(relPath, base64Data);
    if (Store.mode === 'fsapi' && Store.fsapiHandle) return fsapiWriteBase64(relPath, base64Data);
    return false;
  }

  async function readText(relPath) {
    try {
      if (Store.mode === 'capacitor' && Store.capacitorFs) {
        if (await capExists(relPath)) return await capReadText(relPath);
      }
      if (Store.mode === 'fsapi' && Store.fsapiHandle) {
        return await fsapiReadText(relPath);
      }
    } catch (e) {}
    return null;
  }

  async function listFiles(relPath) {
    if (Store.mode === 'capacitor' && Store.capacitorFs) return capListDir(relPath);
    if (Store.mode === 'fsapi' && Store.fsapiHandle) return fsapiListDir(relPath);
    return [];
  }

  function buildFrontMatter(data) {
    const lines = ['---'];
    Object.keys(data).forEach(key => {
      const val = data[key];
      if (val === undefined || val === null) return;
      if (Array.isArray(val)) lines.push(`${key}: [${val.map(v => escapeYaml(v)).join(', ')}]`);
      else if (typeof val === 'boolean' || typeof val === 'number') lines.push(`${key}: ${val}`);
      else lines.push(`${key}: ${escapeYaml(val)}`);
    });
    lines.push('---', '');
    return lines.join('\n');
  }

  function parseFrontMatter(raw) {
    const text = String(raw || '');
    const match = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
    if (!match) return { data: {}, body: text };
    const yamlBlock = match[1];
    const body = match[2];
    const data = {};
    yamlBlock.split('\n').forEach(line => {
      const idx = line.indexOf(':');
      if (idx === -1) return;
      const key = line.slice(0, idx).trim();
      let val = line.slice(idx + 1).trim();
      if (!key) return;
      try {
        if (val.startsWith('[') || val.startsWith('"') || val.startsWith('{')) data[key] = JSON.parse(val);
        else if (val === 'true') data[key] = true;
        else if (val === 'false') data[key] = false;
        else if (val !== '' && !isNaN(Number(val))) data[key] = Number(val);
        else data[key] = val;
      } catch (e) { data[key] = val.replace(/^"|"$/g, ''); }
    });
    return { data, body };
  }

  function generateProjectMarkdown(project, state) {
    const tags = normalizeTags(project.tags);
    const front = buildFrontMatter({
      id: project.id, type: 'project', title: project.title, stage: project.stage || 'idea',
      budgetCap: project.budgetCap || 0, tags, created: project.createdAt || todayISO(), updated: project.updatedAt || todayISO()
    });

    const linkedNotes = (state.contents || []).filter(c => (c.projectIds || []).includes(project.id));
    const linkedAssets = (state.assets || []).filter(a => (a.projectIds || []).includes(project.id));
    const timeline = (state.timeline || []).filter(t => t.projectId === project.id);
    const entries = (state.budgetEntries || []).filter(b => b.projectId === project.id);

    let md = front;
    md += `# ${project.title || 'Untitled Project'}\n\n`;
    md += `## Instructions & Topic\n\n${project.instructions || '_No instructions added yet._'}\n\n`;
    if (tags.length) md += `## Tags\n\n${tags.map(t => '#' + t).join(' ')}\n\n`;

    md += `## Linked Content (${linkedNotes.length})\n\n`;
    if (linkedNotes.length) {
      linkedNotes.forEach(n => {
        md += `- **${n.topic || 'Untitled'}** (${n.status || 'drafting'}) — \`note-${shortId(n.id)}-${slugify(n.topic)}.md\`\n`;
      });
    } else md += `_No content notes linked yet._\n`;
    md += `\n`;

    md += `## Timeline (${timeline.length})\n\n`;
    if (timeline.length) {
      timeline.forEach(t => {
        const due = t.dueAt ? ` — due ${t.dueAt}` : '';
        const done = t.done ? ' [x]' : ' [ ]';
        md += `-${done} **${(t.type || 'note').toUpperCase()}** (${t.createdAt || ''})${due}: ${t.text || ''}\n`;
      });
    } else md += `_No timeline entries yet._\n`;
    md += `\n`;

    md += `## Project Budget Entries (${entries.length})\n\n`;
    if (entries.length) {
      md += `| Date | Type | Label | Category | Amount | Note |\n|---|---|---|---|---:|---|\n`;
      entries.forEach(e => {
        md += `| ${e.date || ''} | ${e.kind} | ${(e.label || '').replace(/\|/g, '/')} | ${(e.category || '').replace(/\|/g, '/')} | ${e.amount || 0} | ${(e.note || '').replace(/\|/g, '/')} |\n`;
      });
    } else md += `_No project budget entries yet._\n`;
    md += `\n`;

    md += `## Assets (${linkedAssets.length})\n\n`;
    if (linkedAssets.length) {
      linkedAssets.forEach(a => { md += `- ${a.name} (\`assets/${a.fileName || a.name}\`)\n`; });
    } else md += `_No assets linked yet._\n`;

    return md;
  }

  function generateNoteMarkdown(note) {
    const tags = normalizeTags(note.tags);
    const front = buildFrontMatter({
      id: note.id, type: 'note', topic: note.topic || 'Untitled', series: note.series || '',
      status: note.status || 'drafting', projectIds: note.projectIds || [], tags,
      created: note.createdAt || todayISO(), updated: note.updatedAt || todayISO()
    });
    return front + `# ${note.topic || 'Untitled'}\n\n${note.body || ''}\n`;
  }

  function generateGeneralBudgetMarkdown(state) {
    const entries = (state.budgetEntries || []).filter(b => !b.projectId);
    const front = buildFrontMatter({
      type: 'general-budget', updated: todayISO(), currency: (state.settings && state.settings.currency) || 'EGP'
    });
    let md = front;
    md += `# General Budget (Unassigned)\n\nCurrency: **${(state.settings && state.settings.currency) || 'EGP'}**\n\n`;
    let income = 0, expense = 0;
    entries.forEach(e => { if (e.kind === 'income') income += Number(e.amount) || 0; else expense += Number(e.amount) || 0; });
    md += `- Total General Income: **${income}**\n- Total General Expenses: **${expense}**\n- Net: **${income - expense}**\n\n`;
    md += `| Date | Type | Label | Category | Amount | Note |\n|---|---|---|---|---:|---|\n`;
    if (entries.length) {
      entries.forEach(e => {
        md += `| ${e.date || ''} | ${e.kind} | ${(e.label || '').replace(/\|/g, '/')} | ${(e.category || '').replace(/\|/g, '/')} | ${e.amount || 0} | ${(e.note || '').replace(/\|/g, '/')} |\n`;
      });
    } else md += `| — | — | _No general entries yet_ | — | 0 | — |\n`;
    return md;
  }

  async function saveWorkspace(state, options = {}) {
    const summary = { wroteWorkspace: false, projectFiles: 0, noteFiles: 0, generalBudget: false, errors: [] };
    try {
      if (Store.mode === 'memory' || (Store.mode === 'fsapi-ready' && !Store.fsapiHandle)) {
        try { global.localStorage.setItem('visionotes_workspace_backup', JSON.stringify(state)); } catch (e) {}
        notifyStatus('Saved in browser memory (connect folder for real files)', true);
        return { ok: true, fallback: true, summary };
      }

      const hasData = (state.projects && state.projects.length) || (state.contents && state.contents.length) ||
                      (state.budgetEntries && state.budgetEntries.length) || (state.timeline && state.timeline.length);

      // SAFETY: do not overwrite existing workspace.json with an empty state unless explicitly forced
      if (!hasData && !options.forceEmpty) {
        const existingRaw = await readText(WORKSPACE_FILE);
        if (existingRaw) {
          try {
            const existing = JSON.parse(existingRaw);
            if (existing && ((existing.projects && existing.projects.length) || (existing.contents && existing.contents.length))) {
              notifyStatus('Existing workspace protected (no overwrite)', true);
              return { ok: true, skippedOverwrite: true, summary };
            }
          } catch (e) {}
        }
      }

      await writeText(WORKSPACE_FILE, JSON.stringify(state, null, 2));
      summary.wroteWorkspace = true;

      if (!options.skipMarkdown) {
        for (const p of (state.projects || [])) {
          const fileName = `project-${shortId(p.id)}-${slugify(p.title)}.md`;
          await writeText(fileName, generateProjectMarkdown(p, state));
          summary.projectFiles++;
        }
        for (const n of (state.contents || [])) {
          const fileName = `note-${shortId(n.id)}-${slugify(n.topic)}.md`;
          await writeText(fileName, generateNoteMarkdown(n));
          summary.noteFiles++;
        }
        await writeText(GENERAL_BUDGET_FILE, generateGeneralBudgetMarkdown(state));
        summary.generalBudget = true;
      }

      notifyStatus(`Saved · ${summary.projectFiles} projects, ${summary.noteFiles} notes`, true);
      return { ok: true, summary };
    } catch (err) {
      console.error('[VisionStore] saveWorkspace error:', err);
      notifyStatus('Save error: ' + (err.message || 'unknown'), false);
      return { ok: false, error: err.message || String(err), summary };
    }
  }

  async function rebuildFromMarkdownFiles() {
    const files = await listFiles('');
    const names = files.map(f => (typeof f === 'string' ? f : f.name));
    const projectFiles = names.filter(n => /^project-.*\.md$/i.test(n));
    const noteFiles = names.filter(n => /^note-.*\.md$/i.test(n));

    const state = { projects: [], contents: [], assets: [], timeline: [], budgetEntries: [], settings: { currency: 'EGP', autoTimeline: true } };

    for (const fileName of projectFiles) {
      const raw = await readText(fileName);
      if (!raw) continue;
      const { data, body } = parseFrontMatter(raw);
      const projId = data.id || ('proj-' + shortId(fileName));
      const titleMatch = body.match(/^#\s+(.+)$/m);
      const title = data.title || (titleMatch ? titleMatch[1].trim() : fileName.replace(/\.md$/i, ''));
      const instMatch = body.match(/## Instructions & Topic\s*\n+([\s\S]*?)(?=\n## |$)/);
      const instructions = cleanText(instMatch ? instMatch[1].trim().replace(/^_No instructions added yet\._$/, '') : '');

      state.projects.push({
        id: projId, title, instructions, stage: data.stage || 'idea',
        budgetCap: Number(data.budgetCap) || 0, tags: normalizeTags(data.tags || []),
        createdAt: data.created || todayISO(), updatedAt: data.updated || todayISO()
      });

      // Parse project budget table if present
      const budSection = body.match(/## Project Budget Entries[\s\S]*?\| Date \| Type \| Label \| Category \| Amount \| Note \|\s*\n\|[^\n]+\|\s*\n([\s\S]*?)(?=\n## |$)/);
      if (budSection) {
        budSection[1].split('\n').forEach(line => {
          if (!line.trim().startsWith('|')) return;
          const cols = line.split('|').map(c => c.trim()).filter((c, idx) => idx > 0 && idx < 7);
          if (cols.length < 5 || cols[0] === '—') return;
          const amount = Number(cols[4]) || 0;
          if (amount <= 0) return;
          state.budgetEntries.push({
            id: 'bud-' + Math.random().toString(36).slice(2, 9),
            projectId: projId, kind: cols[1] === 'income' ? 'income' : 'expense',
            label: cols[2], category: cols[3], amount, date: cols[0], note: cols[5] || '', createdAt: cols[0] || todayISO()
          });
        });
      }

      // Parse timeline lines if present
      const tlSection = body.match(/## Timeline[\s\S]*?\n\n([\s\S]*?)(?=\n## |$)/);
      if (tlSection) {
        tlSection[1].split('\n').forEach(line => {
          const m = line.match(/^-\s*(\[[ xX]\])\s*\*\*([A-Z]+)\*\*\s*\(([^)]*)\)(?:\s*—\s*due\s*([0-9-]+))?:\s*(.*)$/);
          if (!m) return;
          const text = cleanText(m[5] || '');
          if (!text || text === '_No timeline entries yet._') return;
          state.timeline.push({
            id: 'tl-' + Math.random().toString(36).slice(2, 9),
            projectId: projId, type: (m[2] || 'note').toLowerCase(), text,
            dueAt: m[4] || '', done: m[1].toLowerCase() === '[x]', auto: false, createdAt: m[3] || todayISO()
          });
        });
      }
    }

    for (const fileName of noteFiles) {
      const raw = await readText(fileName);
      if (!raw) continue;
      const { data, body } = parseFrontMatter(raw);
      const topicMatch = body.match(/^#\s+(.+)$/m);
      const topic = data.topic || (topicMatch ? topicMatch[1].trim() : 'Untitled');
      const bodyText = topicMatch ? body.slice(topicMatch[0].length).trim() : body.trim();
      state.contents.push({
        id: data.id || ('note-' + shortId(fileName)),
        topic: cleanText(topic), body: cleanText(bodyText), series: data.series || '',
        status: data.status || 'drafting',
        projectIds: Array.isArray(data.projectIds) ? data.projectIds : [],
        tags: normalizeTags(data.tags || []), createdAt: data.created || todayISO(), updatedAt: data.updated || todayISO()
      });
    }

    // Link notes to projects if only one project exists and note has no projectIds
    if (state.projects.length === 1) {
      state.contents.forEach(c => {
        if (!c.projectIds.length) c.projectIds = [state.projects[0].id];
      });
      state.budgetEntries.forEach(b => {
        if (!b.projectId) b.projectId = state.projects[0].id;
      });
    }

    return (state.projects.length || state.contents.length) ? state : null;
  }

  async function loadWorkspace() {
    try {
      const raw = await readText(WORKSPACE_FILE);
      if (raw) {
        const parsed = JSON.parse(raw);
        const hasData = (parsed.projects && parsed.projects.length) || (parsed.contents && parsed.contents.length);
        if (hasData) {
          notifyStatus('Loaded workspace from folder', true);
          return parsed;
        }
        // workspace.json is empty shell — try rebuilding from .md files
        const rebuilt = await rebuildFromMarkdownFiles();
        if (rebuilt) {
          notifyStatus('Rebuilt workspace from Markdown files', true);
          return rebuilt;
        }
        return parsed;
      }
    } catch (e) { console.warn('[VisionStore] loadWorkspace error:', e); }

    const rebuilt = await rebuildFromMarkdownFiles();
    if (rebuilt) {
      notifyStatus('Recovered workspace from .md files', true);
      return rebuilt;
    }

    try {
      const fallback = global.localStorage.getItem('visionotes_workspace_backup');
      if (fallback) return JSON.parse(fallback);
    } catch (e) {}
    return null;
  }

  async function saveAssetFile(fileName, base64Data) {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    await writeBinary(`${ASSETS_DIR}/${safeName}`, base64Data);
    return safeName;
  }

  async function readAssetBase64(fileName) {
    if (Store.mode === 'capacitor' && Store.capacitorFs) return await capReadBase64(`${ASSETS_DIR}/${fileName}`);
    if (Store.mode === 'fsapi' && Store.fsapiHandle) {
      const parts = [ASSETS_DIR, fileName];
      let dir = Store.fsapiHandle;
      for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i]);
      const fh = await dir.getFileHandle(parts[parts.length - 1]);
      const file = await fh.getFile();
      const buf = await file.arrayBuffer();
      return uint8ToBase64(new Uint8Array(buf));
    }
    return null;
  }

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(uint8) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < uint8.length; i++) crc = CRC_TABLE[(crc ^ uint8[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function u16(n) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, n, true); return b; }
  function u32(n) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0, true); return b; }
  function concatUint8(arrays) {
    const total = arrays.reduce((s, a) => s + a.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    arrays.forEach(a => { out.set(a, offset); offset += a.length; });
    return out;
  }

  function buildZip(files) {
    const localParts = [], centralParts = [];
    let offset = 0;
    files.forEach(file => {
      const nameBytes = textToUint8(file.name), data = file.data, crc = crc32(data), size = data.length;
      const localHeader = concatUint8([
        u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
        u32(crc), u32(size), u32(size), u16(nameBytes.length), u16(0), nameBytes
      ]);
      localParts.push(localHeader, data);
      const centralHeader = concatUint8([
        u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
        u32(crc), u32(size), u32(size), u16(nameBytes.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameBytes
      ]);
      centralParts.push(centralHeader);
      offset += localHeader.length + data.length;
    });
    const centralDir = concatUint8(centralParts), centralOffset = offset, centralSize = centralDir.length;
    const eocd = concatUint8([
      u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
      u32(centralSize), u32(centralOffset), u16(0)
    ]);
    return concatUint8([...localParts, centralDir, eocd]);
  }

  function parseZip(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer), view = new DataView(arrayBuffer);
    let eocdOffset = -1;
    for (let i = bytes.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocdOffset = i; break; }
    }
    if (eocdOffset === -1) throw new Error('Invalid ZIP');
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const centralOffset = view.getUint32(eocdOffset + 16, true);
    const files = [];
    let pos = centralOffset;
    for (let i = 0; i < totalEntries; i++) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      const compSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localHeaderOffset = view.getUint32(pos + 42, true);
      const name = uint8ToText(bytes.subarray(pos + 46, pos + 46 + nameLen));
      const lNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      files.push({ name, data: bytes.subarray(dataStart, dataStart + compSize) });
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return files;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function exportWorkspaceJSON(state) {
    downloadBlob(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }), `visionotes-workspace-${todayISO()}.json`);
    notifyStatus('Exported workspace.json', true);
  }

  function exportWorkspaceZip(state) {
    const files = [{ name: 'workspace.json', data: textToUint8(JSON.stringify(state, null, 2)) }];
    (state.projects || []).forEach(p => {
      files.push({ name: `project-${shortId(p.id)}-${slugify(p.title)}.md`, data: textToUint8(generateProjectMarkdown(p, state)) });
    });
    (state.contents || []).forEach(n => {
      files.push({ name: `note-${shortId(n.id)}-${slugify(n.topic)}.md`, data: textToUint8(generateNoteMarkdown(n)) });
    });
    files.push({ name: GENERAL_BUDGET_FILE, data: textToUint8(generateGeneralBudgetMarkdown(state)) });
    (state.assets || []).forEach(a => {
      if (a.base64) files.push({ name: `${ASSETS_DIR}/${a.fileName || a.name}`, data: base64ToUint8(a.base64) });
    });
    downloadBlob(new Blob([buildZip(files)], { type: 'application/zip' }), `visionotes-export-${todayISO()}.zip`);
    notifyStatus('Exported full backup (.zip)', true);
  }

  async function importBackupFile(file) {
    const name = (file.name || '').toLowerCase();
    const buffer = await file.arrayBuffer();
    if (name.endsWith('.json')) {
      const parsed = JSON.parse(uint8ToText(new Uint8Array(buffer)));
      if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON backup');
      return { format: 'json', state: parsed };
    }
    if (name.endsWith('.zip')) {
      const entries = parseZip(buffer);
      const wsEntry = entries.find(e => e.name === WORKSPACE_FILE);
      if (!wsEntry) throw new Error('ZIP missing workspace.json');
      const parsed = JSON.parse(uint8ToText(wsEntry.data));
      if (Array.isArray(parsed.assets)) {
        for (const asset of parsed.assets) {
          const assetEntry = entries.find(e => e.name === `${ASSETS_DIR}/${asset.fileName || asset.name}`);
          if (assetEntry && !asset.base64) asset.base64 = uint8ToBase64(assetEntry.data);
        }
      }
      return { format: 'zip', state: parsed, entries };
    }
    throw new Error('Unsupported file. Use .zip or .json');
  }

  Store.initStorage = initStorage;
  Store.connectFolder = connectFolder;
  Store.getStorageInfo = getStorageInfo;
  Store.saveWorkspace = saveWorkspace;
  Store.loadWorkspace = loadWorkspace;
  Store.rebuildFromMarkdownFiles = rebuildFromMarkdownFiles;
  Store.saveAssetFile = saveAssetFile;
  Store.readAssetBase64 = readAssetBase64;
  Store.exportWorkspaceJSON = exportWorkspaceJSON;
  Store.exportWorkspaceZip = exportWorkspaceZip;
  Store.importBackupFile = importBackupFile;
  Store.generateProjectMarkdown = generateProjectMarkdown;
  Store.generateNoteMarkdown = generateNoteMarkdown;
  Store.generateGeneralBudgetMarkdown = generateGeneralBudgetMarkdown;
  Store.slugify = slugify;
  Store.shortId = shortId;
  Store.cleanText = cleanText;

  global.VisionStore = Store;
})(window);
