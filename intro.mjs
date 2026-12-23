import { fixture } from './model.mjs';
import { drawMap } from './map.mjs';

const timeline = [
  [0, 'Three supply locations. Two production lines.'],
  [950, 'Both lines request the same critical spare part.'],
  [2050, 'Shipping both from North would breach its protected reserve.'],
  [3150, 'Primus FHE can check inventory feasibility while it is encrypted.'],
  [4450, 'A split route serves both lines and preserves the reserve.'],
  [6100, 'DepotWeave · Private inventory. Smarter allocation.']
];

export function setupIntro() {
  const dialog = document.getElementById('intro');
  if (!dialog.showModal) return;
  const scene = document.getElementById('intro-scene');
  const copy = document.getElementById('intro-stage');
  const replay = document.getElementById('replay-intro');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const storageKey = 'depotweave:intro:seen';
  let seen = false;
  let timers = [];
  try { seen = localStorage.getItem(storageKey) === '1'; } catch {}
  scene.innerHTML = drawMap(fixture, null, null, false, { illustrative: true });

  const setStep = index => {
    scene.dataset.step = index;
    copy.textContent = timeline[index][1];
  };
  const show = () => {
    if (dialog.open) return;
    setStep(reduced.matches ? 5 : 0);
    dialog.showModal();
    try { localStorage.setItem(storageKey, '1'); } catch {}
    if (!reduced.matches) timers = timeline.slice(1).map(([delay], index) =>
      setTimeout(() => setStep(index + 1), delay));
  };
  const close = () => dialog.close();
  dialog.addEventListener('close', () => {
    timers.forEach(clearTimeout);
    timers = [];
    replay.focus({ preventScroll: true });
  });
  document.getElementById('skip-intro').addEventListener('click', close);
  document.getElementById('launch-workspace').addEventListener('click', close);
  replay.addEventListener('click', show);
  if (!seen && !reduced.matches) show();
}
