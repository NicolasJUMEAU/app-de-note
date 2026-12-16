// Logique de la bulle : onglets, saisie et sauvegarde automatique.
const bubble = document.getElementById('bubble');
const tabsEl = document.getElementById('tabs');
const editor = document.getElementById('editor');
const statusEl = document.getElementById('status');
const pinBtn = document.getElementById('pin');

let state = { notes: [], activeId: null };
let saveTimer = null;
let folderName = 'Mes notes';

// ---- Taille de la bulle selon le texte ---------------------------------------
const MIN_LINES = 2; // hauteur de départ de la zone de saisie (en lignes)
const MAX_LINES = 14; // au-delà, la note défile au lieu d'agrandir la bulle
const SHADOW_SPACE = 10; // place laissée sous la bulle pour l'ombre (pixels)

function fitHeight() {
  const style = getComputedStyle(editor);
  const line = parseFloat(style.lineHeight);
  const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  editor.style.height = '0px';
  const wanted = editor.scrollHeight;
  const min = MIN_LINES * line + padding;
  const max = MAX_LINES * line + padding;
  editor.style.height = Math.min(max, Math.max(min, wanted)) + 'px';
  editor.style.overflowY = wanted > max ? 'auto' : 'hidden';
  window.api.resize(bubble.offsetHeight + SHADOW_SPACE);
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const activeNote = () => state.notes.find((n) => n.id === state.activeId);

function newNote(title) {
  return { id: newId(), title, content: '', updatedAt: Date.now() };
}

// ---- Sauvegarde automatique ---------------------------------------------
function scheduleSave() {
  statusEl.textContent = 'Enregistrement…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}

// Les enregistrements passent un par un (file d'attente) pour éviter les conflits.
let queue = Promise.resolve();

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const snapshot = JSON.parse(JSON.stringify(state));
  queue = queue.then(async () => {
    try {
      const titles = await window.api.saveNotes(snapshot);
      // Le nom du fichier peut différer (caractères interdits, doublon) : on l'affiche.
      let changed = false;
      for (const { id, title } of titles) {
        const note = state.notes.find((n) => n.id === id);
        const sent = snapshot.notes.find((n) => n.id === id);
        // On ne touche pas à un titre que tu as modifié entre-temps.
        if (note && note.title === sent.title && note.title !== title) { note.title = title; changed = true; }
      }
      if (changed && !tabsEl.querySelector('input')) renderTabs();
      if (!saveTimer) statusEl.textContent = 'Enregistré dans Bureau\\' + folderName;
    } catch (err) {
      statusEl.textContent = 'Erreur d\'enregistrement';
      console.error(err);
    }
  });
  return queue;
}

// Relit le dossier (au cas où un fichier a été modifié ou ajouté à la main).
async function reload() {
  await queue;
  if (saveTimer) return;
  const saved = await window.api.loadNotes();
  folderName = saved.folder.split(/[\\/]/).pop();
  const keepActive = saved.notes.some((n) => n.id === state.activeId) ? state.activeId : saved.activeId;
  state = { notes: saved.notes, activeId: keepActive };
  if (editor.value !== activeNote().content) editor.value = activeNote().content;
  if (!tabsEl.querySelector('input')) renderTabs();
  statusEl.textContent = 'Enregistré dans Bureau\\' + folderName;
  fitHeight();
}

// ---- Affichage des onglets ----------------------------------------------
function renderTabs() {
  tabsEl.innerHTML = '';
  for (const note of state.notes) {
    const tab = document.createElement('div');
    tab.className = 'tab' + (note.id === state.activeId ? ' active' : '');
    tab.title = note.title;

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = note.title || 'Sans titre';
    tab.appendChild(name);

    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = '×';
    del.title = 'Supprimer cette note';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteNote(note.id);
    });
    tab.appendChild(del);

    tab.addEventListener('click', () => note.id !== state.activeId && selectNote(note.id));
    tab.addEventListener('dblclick', () => startRename(tab, note));
    tabsEl.appendChild(tab);
  }
}

function selectNote(id) {
  state.activeId = id;
  editor.value = activeNote()?.content ?? '';
  renderTabs();
  fitHeight();
  editor.focus();
  scheduleSave();
}

function addNote() {
  const note = newNote(`Note ${state.notes.length + 1}`);
  state.notes.push(note);
  selectNote(note.id);
  const tab = tabsEl.lastElementChild;
  tab.scrollIntoView({ inline: 'end' });
  startRename(tab, note);
}

function deleteNote(id) {
  const note = state.notes.find((n) => n.id === id);
  if (note.content.trim()) {
    // On garde la bulle ouverte pendant la question de confirmation.
    const wasPinned = pinBtn.classList.contains('on');
    window.api.setPinned(true);
    const ok = confirm(`Supprimer la note « ${note.title} » ?`);
    window.api.setPinned(wasPinned);
    if (!ok) return;
  }

  const index = state.notes.indexOf(note);
  state.notes.splice(index, 1);
  if (state.notes.length === 0) state.notes.push(newNote('Note 1'));
  if (state.activeId === id) {
    state.activeId = state.notes[Math.max(0, index - 1)].id;
  }
  selectNote(state.activeId);
}

function startRename(tab, note) {
  const input = document.createElement('input');
  input.value = note.title;
  tab.replaceChildren(input);
  input.focus();
  input.select();

  let done = false;
  const finish = (keep) => {
    if (done) return;
    done = true;
    if (keep && input.value.trim()) note.title = input.value.trim();
    renderTabs();
    editor.focus();
    scheduleSave();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

// ---- Événements ----------------------------------------------------------
editor.addEventListener('input', () => {
  const note = activeNote();
  note.content = editor.value;
  note.updatedAt = Date.now();
  fitHeight();
  scheduleSave();
});

document.getElementById('add-tab').addEventListener('click', addNote);
document.getElementById('folder').addEventListener('click', () => window.api.openFolder());
document.getElementById('close').addEventListener('click', () => window.api.close());
pinBtn.addEventListener('click', () => window.api.setPinned(!pinBtn.classList.contains('on')));

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 't') { e.preventDefault(); addNote(); }
  if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(); }
  if (e.key === 'Escape' && document.activeElement === editor) window.api.close();
});

window.api.onState((open) => {
  bubble.classList.toggle('open', open);
  if (open) { editor.focus(); reload(); }
  else saveNow();
});
// Quand la fenêtre reçoit le clavier, on remet le curseur dans la note.
window.addEventListener('focus', () => {
  const active = document.activeElement;
  if (bubble.classList.contains('open') && (!active || active === document.body)) editor.focus();
});
window.api.onPinned((value) => pinBtn.classList.toggle('on', value));
window.addEventListener('beforeunload', saveNow);

// ---- Démarrage -----------------------------------------------------------
reload();
