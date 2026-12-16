// Logique de la bulle : onglets, saisie et sauvegarde automatique.
const bubble = document.getElementById('bubble');
const tabsEl = document.getElementById('tabs');
const editor = document.getElementById('editor');
const statusEl = document.getElementById('status');
const pinBtn = document.getElementById('pin');

let state = { notes: [], activeId: null };
let saveTimer = null;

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

async function saveNow() {
  clearTimeout(saveTimer);
  try {
    await window.api.saveNotes(state);
    statusEl.textContent = 'Enregistré';
  } catch (err) {
    statusEl.textContent = 'Erreur d\'enregistrement';
    console.error(err);
  }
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

    tab.addEventListener('click', () => selectNote(note.id));
    tab.addEventListener('dblclick', () => startRename(tab, note));
    tabsEl.appendChild(tab);
  }
}

function selectNote(id) {
  state.activeId = id;
  editor.value = activeNote()?.content ?? '';
  renderTabs();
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
  scheduleSave();
});

document.getElementById('add-tab').addEventListener('click', addNote);
document.getElementById('close').addEventListener('click', () => window.api.close());
pinBtn.addEventListener('click', () => window.api.setPinned(!pinBtn.classList.contains('on')));

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 't') { e.preventDefault(); addNote(); }
  if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(); }
  if (e.key === 'Escape' && document.activeElement === editor) window.api.close();
});

window.api.onState((open) => {
  bubble.classList.toggle('open', open);
  if (open) editor.focus();
  else saveNow();
});
window.api.onPinned((value) => pinBtn.classList.toggle('on', value));
window.addEventListener('beforeunload', saveNow);

// ---- Démarrage -----------------------------------------------------------
(async () => {
  const saved = await window.api.loadNotes();
  if (saved && Array.isArray(saved.notes) && saved.notes.length) {
    state = saved;
    if (!activeNote()) state.activeId = state.notes[0].id;
  } else {
    const first = newNote('Note 1');
    state = { notes: [first], activeId: first.id };
  }
  editor.value = activeNote().content;
  renderTabs();
})();
