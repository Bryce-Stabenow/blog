import {
  DirectionalLight, HemisphereLight, OrthographicCamera, Raycaster, Scene,
  Vector2, WebGLRenderer,
} from 'three';
import { type Control, createControls } from './controls';
import { createPortrait } from './portrait';

export function start(canvas: HTMLCanvasElement, reset: HTMLButtonElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false });
  const scene = new Scene();
  const camera = new OrthographicCamera(-4, 4, 4, -4, .1, 30);
  camera.position.set(0, .31, 12);
  const portrait = createPortrait();
  const { head, eyes } = portrait;
  const { controls, pick } = createControls(portrait);
  scene.add(head, new HemisphereLight(0xfff9f6, 0xffc1ca, 1.39));
  function light(color: number, intensity: number, x: number, y: number, z: number) {
    const light = new DirectionalLight(color, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  }
  light(0xfff4de, 2.38, -4, 6, 5);
  light(0xc2d6ff, 1.04, 4, 1, 2);
  light(0xffd4a0, 3.2, 3, 4, -4);

  let scale = 1;
  function size() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    scale = Math.min(height * .59 / 4.4, width * .79 / 3.14);
    camera.right = width / (2 * scale);
    camera.left = -camera.right;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    // Keep the slightly chunky raster edges of a console game at every pixel density.
    const resolution = Math.min(1, 680 / height);
    renderer.setSize(Math.round(width * resolution), Math.round(height * resolution), false);
  }
  size();
  new ResizeObserver(size).observe(canvas);

  const ray = new Raycaster();
  const pointer = new Vector2(), gaze = new Vector2();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let drag: { id: number; control: Control; origin: Vector2; start: Vector2 } | undefined;
  let restoring: { time: number; offsets: Vector2[] } | undefined;

  function target(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((e.clientX - rect.left) / rect.width * 2 - 1,
      1 - (e.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    return pick(ray.intersectObject(head)[0]);
  }

  canvas.addEventListener('pointerdown', e => {
    if (drag || e.button !== 0) return;
    const control = target(e);
    if (!control) return;
    restoring = undefined;
    drag = { id: e.pointerId, control, origin: control.offset.clone(), start: new Vector2(e.clientX, e.clientY) };
    canvas.setPointerCapture(e.pointerId);
    canvas.dataset.grip = 'closed';
  });

  canvas.addEventListener('pointermove', e => {
    if (!drag) {
      if (e.buttons) return;
      canvas.dataset.grip = target(e) ? 'open' : '';
      return;
    }
    if (e.pointerId !== drag.id) return;
    const { control, origin, start } = drag;
    control.move(origin.x + (e.clientX - start.x) / scale, origin.y + (start.y - e.clientY) / scale);
  });

  function release(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return;
    drag = undefined;
    delete canvas.dataset.grip;
  }
  canvas.addEventListener('lostpointercapture', release);
  canvas.addEventListener('pointerleave', () => pointer.set(0, 0));

  function resetFace() {
    if (drag) {
      canvas.releasePointerCapture(drag.id);
      drag = undefined;
      delete canvas.dataset.grip;
    }
    restoring = { time: performance.now(), offsets: controls.map(c => c.offset.clone()) };
  }
  reset.addEventListener('click', resetFace);
  window.addEventListener('keydown', e => {
    if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && e.key.toLowerCase() === 'r') resetFace();
  });

  let previous = 0;
  renderer.setAnimationLoop(time => {
    const dt = Math.min((time - previous) / 1000, .1);
    previous = time;
    const t = reduced.matches ? 0 : time / 1000;
    if (restoring) {
      const { offsets } = restoring;
      const progress = Math.max(0, (time - restoring.time) / 520);
      const done = progress >= 1 || reduced.matches;
      const amount = done ? 0 : Math.cos(progress * 10) * (1 - progress) ** 4;
      offsets.forEach(({ x, y }, i) => {
        if (x || y) controls[i].move(x * amount, y * amount);
      });
      if (done) restoring = undefined;
    }
    if (!drag) {
      gaze.lerp(pointer, 1 - Math.exp(-8 * dt));
      if (gaze.distanceToSquared(pointer) < .000001) gaze.copy(pointer);
      head.rotation.set(-gaze.y * .12 + .022 * Math.sin(t * 1.4),
        gaze.x * .29 + .055 * Math.sin(t * .87), .018 * Math.sin(t * 1.2));
      head.position.y = .046 * Math.sin(t * 1.87);
    }
    const blink = drag ? 0 : Math.max(0, 1 - Math.abs(t % 4.2 - 3.9) * 11);
    for (const { lid, iris, centerY } of eyes) {
      lid.scale.y = iris.scale.y = 1 - .94 * blink;
      lid.position.y = centerY() * (1 - lid.scale.y);
      iris.position.set(gaze.x * .083, lid.position.y + gaze.y * .032 * lid.scale.y, 0);
    }
    renderer.render(scene, camera);
  });
}
