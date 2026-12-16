// Donne vraiment le clavier à la bulle quand elle apparaît.
//
// Sous Windows, une appli qui n'est pas au premier plan n'a normalement pas le
// droit de « voler » le focus : win.focus() ne suffit pas toujours et le texte
// tapé partirait dans l'appli d'avant. On utilise donc une astuce classique de
// Windows (AttachThreadInput) via la bibliothèque koffi. Si quelque chose
// échoue, on se contente du focus normal d'Electron.

let user32 = null;
let kernel32 = null;

function loadWin32() {
  if (user32 || process.platform !== 'win32') return;
  try {
    const koffi = require('koffi');
    const u = koffi.load('user32.dll');
    const k = koffi.load('kernel32.dll');
    user32 = {
      GetForegroundWindow: u.func('intptr_t __stdcall GetForegroundWindow()'),
      GetWindowThreadProcessId: u.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, void *pid)'),
      AttachThreadInput: u.func('int __stdcall AttachThreadInput(uint32_t from, uint32_t to, int attach)'),
      SetForegroundWindow: u.func('int __stdcall SetForegroundWindow(intptr_t hwnd)'),
      BringWindowToTop: u.func('int __stdcall BringWindowToTop(intptr_t hwnd)'),
      SetFocus: u.func('intptr_t __stdcall SetFocus(intptr_t hwnd)'),
    };
    kernel32 = { GetCurrentThreadId: k.func('uint32_t __stdcall GetCurrentThreadId()') };
  } catch (err) {
    console.warn('Focus Windows indisponible :', err.message);
    user32 = null;
  }
}

function win32Focus(win) {
  loadWin32();
  if (!user32) return;
  const buf = win.getNativeWindowHandle();
  const hwnd = buf.length >= 8 ? buf.readBigInt64LE(0) : BigInt(buf.readInt32LE(0));
  const fg = user32.GetForegroundWindow();
  if (fg === hwnd || BigInt(fg) === hwnd) return;
  const myThread = kernel32.GetCurrentThreadId();
  const fgThread = fg ? user32.GetWindowThreadProcessId(fg, null) : 0;
  const attach = fgThread && fgThread !== myThread;
  if (attach) user32.AttachThreadInput(myThread, fgThread, 1);
  try {
    user32.BringWindowToTop(hwnd);
    user32.SetForegroundWindow(hwnd);
    user32.SetFocus(hwnd);
  } finally {
    if (attach) user32.AttachThreadInput(myThread, fgThread, 0);
  }
}

function forceFocus(win) {
  if (!win) return;
  try {
    win32Focus(win);
  } catch (err) {
    console.warn('Focus Windows impossible :', err.message);
  }
  win.focus();
  win.webContents.focus();
}

module.exports = { forceFocus };
