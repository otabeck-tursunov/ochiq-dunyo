// Turish, o'tirish, yotish va chetdan mo'ralash qiymatlari.
export const STAND = 0;
export const CROUCH = 1;
export const PRONE = 2;

export const STANCES = [
  { name: '', eye: 1.7, aim: 1.4, speed: 1, spread: 1, hidden: 0 },
  { name: "O'tirgan", eye: 1.15, aim: 0.85, speed: 0.46, spread: 0.65, hidden: 0.1 },
  { name: 'Yotgan', eye: 0.45, aim: 0.3, speed: 0.18, spread: 0.4, hidden: 0.25 },
];
export const LEAN_OFFSET = 0.6; // kamera yon tomonga siljishi (metr)

// Dushman nishonga oladigan nuqta: balandlik va mo'ralashdagi yon siljish.
export function aimPoint(stance, lean, yaw) {
  const side = lean * LEAN_OFFSET * 0.7;
  return { height: STANCES[stance].aim, dx: Math.cos(yaw) * side, dz: -Math.sin(yaw) * side, hidden: STANCES[stance].hidden };
}
