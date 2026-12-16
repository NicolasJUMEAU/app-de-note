// Enregistrement des notes : un fichier .txt par note dans le dossier
// "Mes notes" sur le Bureau. Le nom du fichier = le nom de l'onglet.
// L'ordre des onglets est gardé dans un petit fichier caché à part.
const { app, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const FOLDER_NAME = 'Mes notes'; // nom du dossier créé sur le Bureau

const notesDir = () => path.join(app.getPath('desktop'), FOLDER_NAME);
const metaFile = () => path.join(app.getPath('userData'), 'notes-ordre.json');
const oldNotesFile = () => path.join(app.getPath('userData'), 'notes.json');

// Correspondance id de note -> nom de fichier, pour savoir quoi renommer/supprimer.
let files = new Map();
let activeId = null;

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeFileSafe(file, text) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file); // écriture "atomique" pour ne jamais perdre une note
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Transforme un titre d'onglet en nom de fichier valide pour Windows.
function safeName(title) {
  let name = String(title || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80);
  if (!name) name = 'Sans titre';
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) name += '_';
  return name;
}

function uniqueFile(title, used) {
  const base = safeName(title);
  let file = base + '.txt';
  for (let i = 2; used.has(file.toLowerCase()); i++) file = `${base} (${i}).txt`;
  used.add(file.toLowerCase());
  return file;
}

function saveMeta() {
  const order = [...files.entries()].map(([id, file]) => ({ id, file }));
  fs.mkdirSync(path.dirname(metaFile()), { recursive: true });
  writeFileSafe(metaFile(), JSON.stringify({ order, activeId }, null, 2));
}

// Lit le dossier du Bureau et renvoie les notes dans l'ordre des onglets.
function load() {
  const dir = notesDir();
  fs.mkdirSync(dir, { recursive: true });

  // Récupère les notes de l'ancienne version (avant le dossier sur le Bureau).
  const old = readJson(oldNotesFile(), null);
  if (old && Array.isArray(old.notes)) {
    const used = new Set(fs.readdirSync(dir).map((f) => f.toLowerCase()));
    const order = [];
    for (const n of old.notes) {
      const file = uniqueFile(n.title, used);
      writeFileSafe(path.join(dir, file), n.content || '');
      order.push({ id: n.id || newId(), file });
    }
    fs.writeFileSync(metaFile(), JSON.stringify({ order, activeId: old.activeId }, null, 2));
    fs.renameSync(oldNotesFile(), oldNotesFile() + '.ancien');
  }

  const onDisk = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.txt'));
  const meta = readJson(metaFile(), { order: [] });
  files = new Map();
  for (const { id, file } of meta.order || []) {
    if (onDisk.includes(file)) files.set(id, file);
  }
  // Fichiers .txt ajoutés à la main dans le dossier : ils deviennent des onglets.
  const known = new Set(files.values());
  for (const file of onDisk.sort((a, b) => a.localeCompare(b, 'fr'))) {
    if (!known.has(file)) files.set(newId(), file);
  }

  if (files.size === 0) {
    files.set(newId(), 'Note 1.txt');
    writeFileSafe(path.join(dir, 'Note 1.txt'), '');
  }

  activeId = files.has(meta.activeId) ? meta.activeId : files.keys().next().value;
  saveMeta();

  const notes = [...files.entries()].map(([id, file]) => ({
    id,
    title: file.slice(0, -4),
    content: fs.readFileSync(path.join(dir, file), 'utf8'),
  }));
  return { notes, activeId, folder: dir };
}

// Enregistre l'état envoyé par la bulle : écrit, renomme et supprime les fichiers.
async function save(state) {
  const dir = notesDir();
  fs.mkdirSync(dir, { recursive: true });
  const keep = new Set(state.notes.map((n) => n.id));

  // Notes supprimées : envoyées dans la Corbeille (récupérables).
  for (const [id, file] of files) {
    if (!keep.has(id)) {
      const full = path.join(dir, file);
      if (fs.existsSync(full)) await shell.trashItem(full).catch(() => fs.rmSync(full, { force: true }));
      files.delete(id);
    }
  }

  // Noms déjà pris : fichiers ajoutés à la main + notes qui ne changent pas de nom.
  const tracked = new Set([...files.values()].map((f) => f.toLowerCase()));
  const used = new Set(
    fs.readdirSync(dir).map((f) => f.toLowerCase()).filter((f) => !tracked.has(f))
  );
  const next = new Map();
  for (const note of state.notes) {
    const current = files.get(note.id);
    const wanted = safeName(note.title);
    if (current && (current === wanted + '.txt' || current.startsWith(wanted + ' ('))) {
      used.add(current.toLowerCase());
      next.set(note.id, current);
    }
  }
  for (const note of state.notes) {
    if (!next.has(note.id)) next.set(note.id, uniqueFile(note.title, used));
  }

  // Renommage en deux temps pour ne jamais écraser une autre note.
  const moving = [];
  for (const note of state.notes) {
    const file = next.get(note.id);
    const current = files.get(note.id);
    if (current && current !== file && fs.existsSync(path.join(dir, current))) {
      const tmp = path.join(dir, `${current}.${note.id}.renommage`);
      fs.renameSync(path.join(dir, current), tmp);
      moving.push([tmp, path.join(dir, file)]);
    }
  }
  for (const [tmp, target] of moving) fs.renameSync(tmp, target);

  for (const note of state.notes) {
    const file = next.get(note.id);
    const full = path.join(dir, file);
    const existing = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
    if (existing !== note.content) writeFileSafe(full, note.content);
  }

  files = next;
  activeId = state.activeId;
  saveMeta();
  // Renvoie les titres réels (ex. "Idées (2)") pour mettre à jour les onglets.
  return state.notes.map((n) => ({ id: n.id, title: files.get(n.id).slice(0, -4) }));
}

const openFolder = () => shell.openPath(notesDir());

module.exports = { load, save, openFolder, notesDir };
