// Telefon uchun ekrandagi boshqaruv: chapda joystik, o'ngda qarash va tugmalar.
import './touch.css';

const STICK = 56; // joystik radiusi (px)
const SPRINT = 1.35; // joystik shundan uzoqqa tortilsa yuguradi

const button = (id, label, extra = '') => `<button type="button" class="tb ${extra}" data-b="${id}">${label}</button>`;

// api: { player, state() -> { active, driving, aiming, context, slots, index },
//        look(dx, dy), fire(bool), aim(), jump(bool), lean(code, bool), crouch(), prone(),
//        reload(), interact(), drop(), slot(i), pause() }
export function createTouchControls(api) {
  const root = document.createElement('div');
  root.id = 'touch';
  root.className = 'off';
  root.innerHTML = `
    <div id="t-move"><div id="t-base"><div id="t-knob"></div></div></div>
    <div id="t-look"></div>
    ${button('pause', 'II', 'pause')}
    <div id="t-slots">${[0, 1, 2].map((i) => button(`slot${i}`, '—', 'slot')).join('')}${button('drop', '⤓', 'drop')}</div>
    ${button('fire', 'OTISH', 'fire foot')}
    ${button('fire2', 'OTISH', 'fire2 foot')}
    ${button('aim', '◎', 'aim foot')}
    ${button('jump', '⤒', 'jump')}
    ${button('crouch', "O'TIR", 'crouch foot')}
    ${button('prone', 'YOT', 'prone foot')}
    ${button('reload', '⟳', 'reload foot')}
    ${button('leanL', '◁', 'leanl foot')}
    ${button('leanR', '▷', 'leanr foot')}
    ${button('use', 'F', 'use')}
    <div id="t-rotate">Telefonni yon tomonga buring ⟳</div>`;
  document.body.appendChild(root);

  const $ = (selector) => root.querySelector(selector);
  const base = $('#t-base');
  const knob = $('#t-knob');
  const axis = api.player.axis;

  // ---- Joystik ----
  let stick = null;
  const moveZone = $('#t-move');
  const releaseStick = () => {
    stick = null;
    axis.x = 0;
    axis.y = 0;
    api.player.keys.delete('ShiftLeft');
    base.classList.remove('on');
    base.style.left = '';
    base.style.top = '';
    knob.style.transform = '';
  };
  moveZone.addEventListener('pointerdown', (e) => {
    if (stick) return;
    capture(moveZone, e);
    stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
    base.style.left = `${e.clientX}px`;
    base.style.top = `${e.clientY}px`;
    base.classList.add('on');
  });
  moveZone.addEventListener('pointermove', (e) => {
    if (!stick || e.pointerId !== stick.id) return;
    let dx = (e.clientX - stick.x) / STICK;
    let dy = (e.clientY - stick.y) / STICK;
    const length = Math.hypot(dx, dy);
    // Oldinga uzoqroq tortilsa — yugurish.
    if (length > SPRINT && -dy > Math.abs(dx)) api.player.keys.add('ShiftLeft');
    else api.player.keys.delete('ShiftLeft');
    if (length > 1) {
      dx /= length;
      dy /= length;
    }
    axis.x = Math.abs(dx) < 0.12 ? 0 : dx;
    axis.y = Math.abs(dy) < 0.12 ? 0 : -dy;
    knob.style.transform = `translate(${dx * STICK}px, ${dy * STICK}px)`;
  });
  for (const type of ['pointerup', 'pointercancel']) {
    moveZone.addEventListener(type, (e) => stick && e.pointerId === stick.id && releaseStick());
  }

  // ---- Qarash: o'ng tomondagi maydon va otish tugmalari ustida surish ----
  const looks = new Map();
  const startLook = (element, e) => {
    capture(element, e);
    looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const moveLook = (e) => {
    const last = looks.get(e.pointerId);
    if (!last) return;
    api.look(e.clientX - last.x, e.clientY - last.y);
    last.x = e.clientX;
    last.y = e.clientY;
  };
  const lookZone = $('#t-look');
  lookZone.addEventListener('pointerdown', (e) => startLook(lookZone, e));
  lookZone.addEventListener('pointermove', moveLook);
  for (const type of ['pointerup', 'pointercancel']) lookZone.addEventListener(type, (e) => looks.delete(e.pointerId));

  // ---- Tugmalar ----
  const held = {
    fire: (on) => api.fire(on),
    fire2: (on) => api.fire(on),
    jump: (on) => api.jump(on),
    leanL: (on) => api.lean('KeyQ', on),
    leanR: (on) => api.lean('KeyE', on),
  };
  const tapped = {
    aim: api.aim, crouch: api.crouch, prone: api.prone, reload: api.reload,
    use: api.interact, drop: api.drop, pause: api.pause,
    slot0: () => api.slot(0), slot1: () => api.slot(1), slot2: () => api.slot(2),
  };
  for (const element of root.querySelectorAll('.tb')) {
    const id = element.dataset.b;
    const aimable = id === 'fire' || id === 'fire2';
    element.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      element.classList.add('down');
      if (aimable) startLook(element, e);
      else capture(element, e);
      if (held[id]) held[id](true);
      else tapped[id]?.();
    });
    if (aimable) element.addEventListener('pointermove', moveLook);
    for (const type of ['pointerup', 'pointercancel']) {
      element.addEventListener(type, (e) => {
        element.classList.remove('down');
        looks.delete(e.pointerId);
        held[id]?.(false);
      });
    }
  }

  let shown = false;
  return {
    // Har kadrda: ko'rinish va yozuvlarni yangilaydi.
    update() {
      const s = api.state();
      if (s.active !== shown) {
        shown = s.active;
        root.classList.toggle('off', !shown);
        if (!shown) {
          releaseStick();
          looks.clear();
          for (const b of root.querySelectorAll('.down')) b.classList.remove('down');
          api.fire(false);
        }
      }
      if (!shown) return;
      root.classList.toggle('driving', s.driving);
      $('.aim').classList.toggle('active', s.aiming);
      const use = $('.use');
      use.style.display = s.context ? '' : 'none';
      if (use.textContent !== s.context) use.textContent = s.context;
      s.slots.forEach((name, i) => {
        const slot = $(`[data-b="slot${i}"]`);
        if (slot.textContent !== name) slot.textContent = name;
        slot.classList.toggle('active', i === s.index);
      });
    },
  };
}

function capture(element, event) {
  try {
    element.setPointerCapture(event.pointerId);
  } catch {
    // Sun'iy hodisalarda ushlab bo'lmaydi — zarari yo'q.
  }
}
