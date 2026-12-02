// Foydalanuvchi sozlamalari brauzerda saqlanadi.
const KEY = 'sozlamalar';
const defaults = { sens: 1, volume: 0.8, name: '' };

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}

export const settings = { ...defaults, ...read() };

export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Saqlab bo'lmasa, sozlamalar shu sahifa uchungina amal qiladi.
  }
}
