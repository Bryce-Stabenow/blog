import {
  DirectionalLight, HemisphereLight, Mesh, OrthographicCamera, Raycaster, Scene,
  Vector2, Vector3, WebGLRenderer,
} from 'three';
import { createPortrait } from './portrait';

export function start(canvas: HTMLCanvasElement, reset: HTMLButtonElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false });
  const scene = new Scene();
  const camera = new OrthographicCamera(-4, 4, 4, -4, .1, 30);
  camera.position.set(0, .31, 12);
  const { head, eyes } = createPortrait();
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

  const parts: { mesh: Mesh; rest: Float32Array; from: Float32Array; weights: Float32Array }[] = [];
  head.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const positions = mesh.geometry.attributes.position;
    parts.push({ mesh, rest: positions.array.slice(), from: positions.array.slice(),
      weights: new Float32Array(positions.count) });
  });

  const ray = new Raycaster();
  const pointer = new Vector2(), gaze = new Vector2();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let drag: { id: number; x: number; y: number } | undefined;
  let restoring = -1;
  let stretched = false;
  function pick(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((e.clientX - rect.left) / rect.width * 2 - 1,
      1 - (e.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    return ray.intersectObject(head)[0];
  }
  canvas.addEventListener('pointerdown', e => {
    if (drag || e.button !== 0) return;
    const hit = pick(e);
    if (!hit) return;
    restoring = -1;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.dataset.grip = 'closed';

    // Weight all layers in the same coordinate system. Give each feature a
    // soft boundary so the hair, eyes and skin can't be peeled off separately.
    const center = head.worldToLocal(hit.point.clone());
    const vertex = new Vector3();
    for (const { mesh, from, weights } of parts) {
      from.set(mesh.geometry.attributes.position.array);
      for (let i = 0; i < weights.length; i++) {
        vertex.fromArray(from, i * 3).sub(center);
        vertex.z *= .46;
        weights[i] = 1 / (1 + (vertex.length() / .51) ** 3);
      }
    }
  });

  function deform(dx: number, dy: number, restore?: number) {
    const lift = Math.hypot(dx, dy) * .14;
    for (const { mesh, from, rest, weights } of parts) {
      const geometry = mesh.geometry;
      const pos = geometry.attributes.position;
      for (let i = 0; i < weights.length; i++) {
        const j = i * 3;
        if (restore !== undefined) {
          for (let k = j; k < j + 3; k++) pos.array[k] = rest[k] + restore * (from[k] - rest[k]);
        } else {
          pos.array[j] = from[j] + dx * weights[i];
          pos.array[j + 1] = from[j + 1] + dy * weights[i];
          pos.array[j + 2] = from[j + 2] + lift * weights[i];
        }
      }
      pos.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
  }
  canvas.addEventListener('pointermove', e => {
    if (!drag) {
      canvas.dataset.grip = pick(e) ? 'open' : '';
      return;
    }
    if (e.pointerId !== drag.id) return;
    const x = (e.clientX - drag.x) / scale, y = (drag.y - e.clientY) / scale;
    const limit = Math.max(1, Math.hypot(x,y) / 2.2);
    stretched = true;
    deform(x / limit, y / limit);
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
    for (const { mesh, from } of parts) from.set(mesh.geometry.attributes.position.array);
    stretched = false;
    restoring = performance.now();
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
    if (restoring >= 0) {
      const progress = Math.max(0, (time - restoring) / 520);
      const done = progress >= 1 || reduced.matches;
      deform(0, 0, done ? 0 : Math.cos(progress * 10) * (1 - progress) ** 4);
      if (done) restoring = -1;
    }
    if (!drag) {
      gaze.lerp(pointer, 1 - Math.exp(-8 * dt));
      head.rotation.set(-gaze.y * .12 + .022 * Math.sin(t * 1.4),
        gaze.x * .29 + .055 * Math.sin(t * .87), .018 * Math.sin(t * 1.2));
      head.position.y = .046 * Math.sin(t * 1.87);
    }
    // A blink about the resting eye line would snap a stretched eye back down.
    const blink = stretched || drag ? 0 : Math.max(0, 1 - Math.abs(t % 4.2 - 3.9) * 11);
    for (const { lid, iris } of eyes) {
      lid.scale.y = iris.scale.y = 1 - .94 * blink;
      lid.position.y = .215 * (1 - lid.scale.y);
      iris.position.set(gaze.x * .083, lid.position.y + gaze.y * .032 * lid.scale.y, 0);
    }
    renderer.render(scene, camera);
  });
}
