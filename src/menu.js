// Bosh menyu va pauza oynasi: ekranlar o'rtasida o'tish va sozlamalar.
import './menu.css';
import { choice, level, saveChoice } from './quality.js';
import { settings, saveSettings } from './settings.js';
import { initAudio, beep, setVolume } from './audio.js';

const $ = (id) => document.getElementById(id);
const MODE_HINTS = {
  coop: "Dushmanlar va missiyalar hammada bir xil. Sheriklarga o'q tegmaydi, halok bo'lsangiz sherik yonida tirilasiz.",
  pvp: "Orolda hamma o'zi uchun. Qurol, uy va jiplar bor, birinchi bo'lib 15 ta raqibni yo'q qilgan yutadi.",
  arena: "Devor bilan o'ralgan maydonda Qizil va Ko'k jamoa. Jamoa hisobi 20 ga yetgan jamoa g'olib.",
};
const QUALITY_HINTS = {
  auto: (names) => `Kompyuteringizga qarab tanlanadi (hozir: ${names[level]}). Kadrlar kamaysa, tasvir o'zi soddalashadi.`,
  low: () => "Kuchsiz kompyuter va noutbuklar uchun: soya va o't yo'q, materiallar sodda.",
  medium: () => "Ko'pchilik kompyuterlar uchun: yengil soya, o'rtacha ko'rish masofasi.",
  high: () => "Eng chiroyli tasvir: to'liq soya, o't va uzoq ko'rish masofasi. Kuchli videokarta kerak.",
};
const QUALITY_NAMES = { low: 'Past', medium: "O'rta", high: 'Yuqori' };

// handlers: { solo(), join({name, room, mode}) -> xato matni yoki null, invite() -> havola }
export function createMenu(handlers) {
  const root = $('menu');
  const panels = [...root.querySelectorAll('[data-panel]')];
  let current = 'home';
  let home = 'home'; // "Orqaga" tugmasi qayerga qaytaradi
  let primary = () => {};
  let ready = false;
  let confirmQuit = 0;

  const show = (name) => {
    current = name;
    for (const p of panels) p.hidden = p.dataset.panel !== name;
    root.dataset.screen = name;
    root.querySelector(`[data-panel="${name}"] .btn:not([disabled])`)?.focus({ preventScroll: true });
  };

  const toast = (() => {
    let timer = 0;
    return (text) => {
      const el = $('toast');
      el.textContent = text;
      el.classList.add('show');
      clearTimeout(timer);
      timer = setTimeout(() => el.classList.remove('show'), 2200);
    };
  })();

  // ---- Multiplayer ----
  const selectedMode = () => root.querySelector('input[name="mode"]:checked').value;
  const hint = () => {
    $('online-hint').textContent = `${MODE_HINTS[selectedMode()]} Do'stlar bilan o'ynash uchun bir xil xona kodini yozing.`;
  };
  root.querySelectorAll('input[name="mode"]').forEach((input) => input.addEventListener('change', hint));
  hint();
  $('name').value = settings.name;

  $('online-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('join');
    const error = $('online-error');
    error.hidden = true;
    button.disabled = true;
    button.querySelector('b').textContent = 'ULANMOQDA...';
    settings.name = $('name').value.trim();
    saveSettings();
    const failure = await handlers.join({ name: settings.name, room: $('room').value.trim().toUpperCase(), mode: selectedMode() });
    button.disabled = false;
    button.querySelector('b').textContent = 'KIRISH';
    if (failure) {
      error.textContent = failure;
      error.hidden = false;
    }
  });

  // ---- Sozlamalar ----
  const quality = root.querySelector(`input[name="quality"][value="${choice}"]`);
  if (quality) quality.checked = true;
  const qualityHint = () => {
    const value = root.querySelector('input[name="quality"]:checked').value;
    $('quality-hint').textContent = QUALITY_HINTS[value](QUALITY_NAMES);
  };
  qualityHint();
  root.querySelectorAll('input[name="quality"]').forEach((input) => input.addEventListener('change', () => {
    qualityHint();
    $('quality-hint').textContent += ' Sahifa qayta yuklanadi...';
    // Soya va materiallar boshidan yaratilishi uchun sahifa yangilanadi.
    setTimeout(() => saveChoice(input.value), 450);
  }));

  const sens = $('sens');
  sens.value = settings.sens;
  const showSens = () => ($('sens-out').textContent = `${Math.round(sens.value * 100)}%`);
  showSens();
  sens.addEventListener('input', () => {
    settings.sens = Number(sens.value);
    showSens();
    saveSettings();
  });
  const volume = $('volume');
  volume.value = settings.volume;
  const showVolume = () => ($('volume-out').textContent = `${Math.round(volume.value * 100)}%`);
  showVolume();
  volume.addEventListener('input', () => {
    settings.volume = Number(volume.value);
    setVolume(settings.volume);
    showVolume();
    saveSettings();
  });
  volume.addEventListener('change', () => beep(660, 0.12, 0.12));

  // ---- Tugmalar ----
  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    initAudio();
    beep(520, 0.035, 0.05);
    const action = button.dataset.action;
    if (action !== 'quit') confirmQuit = 0;
    if (action === 'solo') handlers.solo();
    else if (action === 'online' || action === 'settings' || action === 'controls') {
      home = current;
      show(action);
    } else if (action === 'back') show(home);
    else if (action === 'invite') {
      const link = handlers.invite();
      try {
        await navigator.clipboard.writeText(link);
        toast('Havola nusxalandi');
      } catch {
        toast(link);
      }
    } else if (action === 'quit') {
      // Tasodifan bosilib ketmasligi uchun ikki marta bosiladi.
      if (confirmQuit && performance.now() - confirmQuit < 4000) location.reload();
      confirmQuit = performance.now();
      button.classList.add('sure');
      button.querySelector('b').textContent = 'ROSTDAN HAM? YANA BOSING';
      setTimeout(() => {
        button.classList.remove('sure');
        button.querySelector('b').textContent = 'BOSH MENYUGA';
      }, 4000);
    }
  });
  $('primary').addEventListener('click', () => {
    initAudio();
    primary();
  });
  // Esc ichki oynadan chiqaradi.
  addEventListener('keydown', (event) => {
    if (event.code !== 'Escape' || root.classList.contains('hidden')) return;
    if (['online', 'settings', 'controls'].includes(current)) show(home);
  });

  return {
    get visible() {
      return !root.classList.contains('hidden');
    },

    progress(part) {
      const percent = Math.round(part * 100);
      $('loader-bar').style.width = `${percent}%`;
      $('loader-text').textContent = `RESURSLAR YUKLANMOQDA ${percent}%`;
    },

    // Hamma narsa yuklandi: tugmalar ochiladi.
    ready() {
      ready = true;
      $('foot').classList.add('done');
      $('loader-text').textContent = '';
      for (const b of root.querySelectorAll('[data-panel="home"] .btn')) b.disabled = false;
      show('home');
    },

    failed() {
      $('loader-text').textContent = "YUKLAB BO'LMADI — SAHIFANI YANGILANG";
    },

    showHome() {
      root.classList.remove('hidden', 'ingame');
      if (ready) show('home');
    },

    // Pauza, natija yoki ulanish oynasi: title, matn qatorlari va asosiy tugma.
    showPause({ title, lines = [], label, run, invite = false }) {
      root.classList.remove('hidden');
      root.classList.add('ingame');
      $('pause-title').textContent = title;
      $('pause-lines').textContent = lines.join('\n');
      $('primary').querySelector('b').textContent = label;
      $('invite').hidden = !invite;
      primary = run;
      home = 'pause';
      show('pause');
    },

    // Havola orqali kelganlar uchun multiplayer oynasini oldindan to'ldiradi.
    openOnline({ room, mode }) {
      if (room) $('room').value = room.toUpperCase().slice(0, 8);
      const radio = root.querySelector(`input[name="mode"][value="${mode}"]`);
      if (radio) radio.checked = true;
      hint();
      home = 'home';
      show('online');
    },

    hide() {
      root.classList.add('hidden');
    },
  };
}
