// Keyboard and mouse input. Arrows / WASD fly, mouse steers when held
// (drag to bank and pitch), wheel trims throttle. One-shot keys are
// queued as actions for the game loop to consume.
export function createInput(canvas) {
  const keys = new Set();
  const actions = [];
  const mouse = { down: false, dx: 0, dy: 0, x: 0, y: 0, wheel: 0 };

  const ACTION_KEYS = {
    KeyG: 'gear', KeyF: 'flaps', KeyC: 'camera', KeyX: 'drop',
    KeyP: 'pause', KeyR: 'restart', KeyM: 'mute', Enter: 'confirm',
    Escape: 'menu', Digit1: 'mission1', Digit2: 'mission2', Digit3: 'mission3',
    Space: 'confirm',
  };
  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat && ACTION_KEYS[e.code]) actions.push(ACTION_KEYS[e.code]);
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('pointerdown', (e) => {
    mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY;
    actions.push('click');
  });
  addEventListener('pointerup', () => { mouse.down = false; mouse.dx = 0; mouse.dy = 0; });
  addEventListener('pointermove', (e) => {
    if (!mouse.down) return;
    mouse.dx = (e.clientX - mouse.x) / 160;
    mouse.dy = (e.clientY - mouse.y) / 160;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    mouse.wheel += e.deltaY < 0 ? 0.08 : -0.08;
  }, { passive: false });

  const held = (...codes) => codes.some((c) => keys.has(c)) ? 1 : 0;

  return {
    actions,
    mouse,
    readControls() {
      let roll = held('ArrowRight', 'KeyD') - held('ArrowLeft', 'KeyA');
      // ArrowUp pushes the nose down, like a real stick; W/S also pitch.
      let pitch = held('ArrowDown', 'KeyS') - held('ArrowUp', 'KeyW');
      if (mouse.down) {
        roll += Math.max(-1, Math.min(1, mouse.dx));
        pitch += Math.max(-1, Math.min(1, -mouse.dy));
      }
      let throttleDelta = held('ShiftLeft', 'ShiftRight', 'Equal') - held('ControlLeft', 'ControlRight', 'Minus');
      if (mouse.wheel !== 0) { throttleDelta += mouse.wheel * 6; mouse.wheel = 0; }
      return {
        pitch: Math.max(-1, Math.min(1, pitch)),
        roll: Math.max(-1, Math.min(1, roll)),
        rudder: held('KeyE') - held('KeyQ'),
        throttleDelta,
        brake: held('KeyB') === 1,
      };
    },
  };
}
