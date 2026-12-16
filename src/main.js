// Processus principal d'Electron : gère la fenêtre "bulle", la souris,
// l'icône de notification et la sauvegarde des notes.
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  screen,
  ipcMain,
  globalShortcut,
  nativeImage,
} = require('electron');
const path = require('path');
const fs = require('fs');

// ---- Réglages faciles à modifier ----------------------------------------
const BUBBLE_WIDTH = 480; // largeur de la bulle (pixels)
const BUBBLE_HEIGHT = 420; // hauteur MAXIMALE de la fenêtre (pixels) ; elle s'adapte au texte en dessous
const TRIGGER_ZONE = 3; // distance au bord haut qui déclenche l'ouverture
const HIDE_DELAY = 0; // délai avant repli quand la souris s'éloigne (ms) : 0 = instantané
const LEAVE_MARGIN = 4; // marge autour de la bulle avant de considérer que la souris est partie
const POLL_INTERVAL = 30; // fréquence de vérification de la souris (ms)
const ANIMATION_MS = 120; // durée de l'animation (doit correspondre au CSS)
const SHORTCUT = 'CommandOrControl+Alt+N'; // raccourci clavier pour ouvrir/fermer
// -------------------------------------------------------------------------

let win = null;
let tray = null;
let expanded = false;
let pinned = false;
let leaveTimer = null;
let hideTimer = null;
let pollTimer = null;
let currentHeight = 160; // hauteur actuelle, envoyée par la page selon le texte

const storage = require('./storage');
const { forceFocus } = require('./focus');

// Sous Windows on utilise les icônes .ico (nettes à toutes les tailles), ailleurs les .png.
const assetPath = (name) =>
  path.join(__dirname, '..', 'assets', `${name}.${process.platform === 'win32' ? 'ico' : 'png'}`);

// Une seule instance de l'appli à la fois.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => expand(true));
  app.whenReady().then(start);
}

function start() {
  if (process.platform === 'win32') app.setAppUserModelId('com.nicolasjumeau.appdenote');

  createWindow();
  createTray();
  globalShortcut.register(SHORTCUT, () => (expanded ? collapse() : expand(true)));
  pollTimer = setInterval(checkMouse, POLL_INTERVAL);

  // Au premier lancement de la version installée, on active le démarrage avec Windows.
  if (app.isPackaged && !readSettings().loginItemConfigured) {
    app.setLoginItemSettings({ openAtLogin: true });
    writeSettings({ ...readSettings(), loginItemConfigured: true });
    refreshTrayMenu();
    // Petit message de bienvenue près de l'heure, une seule fois.
    if (process.platform === 'win32') {
      tray.displayBalloon({
        iconType: 'info',
        title: 'App de note est lancée',
        content:
          'Approche la souris du haut de l\'écran, au centre, ou fais Ctrl+Alt+N. ' +
          'L\'appli se lancera toute seule au démarrage de Windows.',
      });
    }
  }

  screen.on('display-metrics-changed', () => !expanded && placeWindow(screen.getPrimaryDisplay()));
}

function createWindow() {
  win = new BrowserWindow({
    width: BUBBLE_WIDTH,
    height: currentHeight,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    icon: assetPath('icon'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  win.loadFile(path.join(__dirname, 'index.html'));
  placeWindow(screen.getPrimaryDisplay());
}

// Centre la bulle en haut de l'écran donné.
function placeWindow(display) {
  const { x, y, width } = display.bounds;
  win.setBounds({
    x: Math.round(x + (width - BUBBLE_WIDTH) / 2),
    y,
    width: BUBBLE_WIDTH,
    height: currentHeight,
  });
}

// La page demande une nouvelle hauteur quand le texte grandit ou rétrécit.
function resizeWindow(height) {
  if (!win) return;
  const h = Math.max(80, Math.min(BUBBLE_HEIGHT, Math.round(Number(height) || 0)));
  if (h === currentHeight) return;
  currentHeight = h;
  const b = win.getBounds();
  win.setBounds({ x: b.x, y: b.y, width: BUBBLE_WIDTH, height: h });
}

// Vérifie régulièrement où est la souris.
function checkMouse() {
  if (!win) return;
  const p = screen.getCursorScreenPoint();

  if (!expanded) {
    const display = screen.getDisplayNearestPoint(p);
    const { x, y, width } = display.bounds;
    const left = x + (width - BUBBLE_WIDTH) / 2;
    const nearTop = p.y <= y + TRIGGER_ZONE;
    const inFront = p.x >= left && p.x <= left + BUBBLE_WIDTH;
    if (nearTop && inFront) {
      placeWindow(display);
      expand(false);
    }
    return;
  }

  if (pinned) return;
  const b = win.getBounds();
  const inside =
    p.x >= b.x - LEAVE_MARGIN &&
    p.x <= b.x + b.width + LEAVE_MARGIN &&
    p.y >= b.y - LEAVE_MARGIN &&
    p.y <= b.y + b.height + LEAVE_MARGIN;

  if (inside) {
    clearTimeout(leaveTimer);
    leaveTimer = null;
  } else if (!leaveTimer) {
    leaveTimer = setTimeout(() => {
      leaveTimer = null;
      collapse();
    }, HIDE_DELAY);
  }
}

// Fait sortir la bulle. stayOpen = true la garde ouverte (raccourci, icône).
function expand(stayOpen) {
  clearTimeout(hideTimer);
  if (stayOpen) setPinned(true);
  if (expanded) return forceFocus(win);
  expanded = true;
  win.show();
  forceFocus(win);
  win.webContents.send('bubble:state', true);
}

// Replie la bulle (animation puis masquage de la fenêtre).
function collapse() {
  if (!expanded) return;
  expanded = false;
  setPinned(false);
  win.webContents.send('bubble:state', false);
  hideTimer = setTimeout(() => !expanded && win.hide(), ANIMATION_MS);
}

function setPinned(value) {
  pinned = value;
  if (win) win.webContents.send('bubble:pinned', pinned);
}

// ---- Icône dans la zone de notification ---------------------------------
function createTray() {
  const icon = nativeImage.createFromPath(assetPath('tray'));
  tray = new Tray(icon);
  tray.setToolTip('App de note : approche la souris du haut de l\'écran');
  tray.on('click', () => (expanded ? collapse() : expand(true)));
  refreshTrayMenu();
}

function refreshTrayMenu() {
  if (!tray) return;
  const loginEnabled = app.isPackaged && app.getLoginItemSettings().openAtLogin;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Ouvrir la bulle', click: () => expand(true) },
      { label: 'Ouvrir le dossier des notes', click: () => storage.openFolder() },
      { type: 'separator' },
      {
        label: app.isPackaged
          ? 'Lancer au démarrage de Windows'
          : 'Lancer au démarrage (version installée seulement)',
        type: 'checkbox',
        enabled: app.isPackaged,
        checked: loginEnabled,
        click: (item) => {
          app.setLoginItemSettings({ openAtLogin: item.checked });
          refreshTrayMenu();
        },
      },
      { type: 'separator' },
      { label: 'Quitter', click: () => app.quit() },
    ])
  );
}

// ---- Sauvegarde ----------------------------------------------------------
function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file); // écriture "atomique" pour ne jamais perdre les notes
}

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const readSettings = () => readJson(settingsFile(), {});
const writeSettings = (s) => writeJson(settingsFile(), s);

ipcMain.handle('notes:load', () => storage.load());
ipcMain.handle('notes:save', (_e, data) => storage.save(data));
ipcMain.on('notes:open-folder', () => storage.openFolder());
ipcMain.on('bubble:pin', (_e, value) => setPinned(Boolean(value)));
ipcMain.on('bubble:close', () => collapse());
ipcMain.on('bubble:resize', (_e, height) => resizeWindow(height));

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  clearInterval(pollTimer);
});

// L'appli reste ouverte même sans fenêtre visible.
app.on('window-all-closed', () => {});
