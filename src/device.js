// Qurilma turi. Sinash uchun manzilga ?touch=1 qo'shsa bo'ladi.
const forced = new URLSearchParams(location.search).get('touch') === '1';
export const isTouch = forced || (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);
if (isTouch) document.documentElement.classList.add('touch');
