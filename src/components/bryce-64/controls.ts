import { MathUtils, Mesh, Object3D, Vector2, Vector3, type Intersection } from 'three';
import { type createPortrait, front } from './portrait';

export type Control = {
  offset: Vector2;
  move: (x: number, y: number) => void;
};

// Rebuild the selected part from its original vertices on every move. This
// keeps limits absolute, even when grabbing a part that's already stretched.
function shape(part: Object3D | Object3D[], adjust: (p: Vector3, dx: number, dy: number) => void) {
  const layers: { mesh: Mesh; rest: Float32Array }[] = [];
  for (const layer of Array.isArray(part) ? part : [part]) {
    layer.traverse(mesh => {
      if (mesh instanceof Mesh) {
        layers.push({ mesh, rest: mesh.geometry.attributes.position.array.slice() });
      }
    });
  }
  const point = new Vector3();
  return (dx: number, dy: number) => {
    for (const { mesh, rest } of layers) {
      const geometry = mesh.geometry;
      const positions = geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        point.fromArray(rest, i * 3);
        adjust(point, dx, dy);
        positions.setXYZ(i, point.x, point.y, point.z);
      }
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
  };
}

// Pin the temples and ramp up the pull from the hairline to the crown.
// Apply it at the same rest height on both the scalp and the hair.
function pullHair(p: Vector3, x: number, y: number, restY = p.y) {
  const weight = MathUtils.smoothstep(restY, .93, 2.26);
  p.x += x * weight;
  p.y += y * weight;
  p.z += Math.max(0, -y) * weight * .45;
}

// Use the same field for the brow, socket and skin. The arch carries the
// pull, with progressively less movement at the tips and the lower eyelid.
function pullBrow(p: Vector3, x: number, y: number, eye = false) {
  if (p.y <= -.1 || p.y >= 1.56 || p.z < .4 || (!x && !y)) return;
  const t = (Math.abs(p.x) - .19) / .87;
  if (t <= 0 || t >= 1) return;
  const arch = Math.sin(Math.PI * t);
  const height = MathUtils.smoothstep(p.y, -.1, .83) * (1 - MathUtils.smoothstep(p.y, .78, 1.56));
  const weight = eye
    ? Math.max(0, p.y + .025) * (.46 + .48 * arch)
    : arch * height;
  const depth = front(p.x, p.y);
  p.x += x * weight;
  p.y += y * weight;
  p.z += front(p.x, p.y) - depth + weight * Math.hypot(x, y) * .14;
}

export function createControls({ head, eyes, ears, nose, hair, jaw }: ReturnType<typeof createPortrait>) {
  const controls = new Map<Object3D, Control>();
  function bind(part: Object3D, minX: number, maxX: number, minY: number, maxY: number,
    update: (dx: number, dy: number) => void, affectsSkin = false) {
    const offset = new Vector2();
    controls.set(part, {
      offset,
      move(x, y) {
        offset.set(MathUtils.clamp(x, minX, maxX), MathUtils.clamp(y, minY, maxY));
        update(offset.x, offset.y);
        if (affectsSkin) updateSkin(chin.x, chin.y);
      },
    });
    return offset;
  }

  ears.forEach((ear, i) => {
    const side = i === 0 ? -1 : 1;
    bind(ear, side < 0 ? -1.45 : -.12, side > 0 ? 1.45 : .12, -1, 1, shape(ear, (p, x, y) => {
      // Pin the root inside the skull and pull the rim and inner ear together.
      const weight = MathUtils.clamp((p.x * side - 1.2) / .36, 0, 1);
      p.x += x * weight;
      p.y += y * weight;
    }));
  });

  bind(nose, -1.25, 1.25, -1.15, .78, shape(nose, (p, x, y) => {
    // Keep the entire outline embedded in the face. Only the far end
    // travels the full distance, with the intervening rings stretching out.
    const weight = MathUtils.smoothstep(p.z, 1.25, 1.64);
    p.x += x * weight;
    p.y += y * weight;
    p.z += Math.hypot(x, y) * weight * .46;
  }));

  const brows = eyes.map(({ eyebrow, lid, iris }) => {
    const moveBrow = shape(eyebrow, pullBrow);
    const moveEye = shape([lid, iris], (p, x, y) => pullBrow(p, x, y, true));
    return bind(eyebrow, -.245, .245, -.36, .44, (x, y) => {
      moveBrow(x, y);
      moveEye(x, y);
    }, true);
  });
  const crown = bind(hair, -1.25, 1.25, -.54, .85, shape(hair, pullHair), true);

  // The jaw group contains the continuous skin mesh and beard. Compose all
  // offsets from rest so a brow pull cannot undo the other brow or the chin.
  const updateSkin = shape(jaw, (p, x, y) => {
    const weight = MathUtils.clamp((-p.y - 1) / .85, 0, 1);
    p.x += x * weight * (1 - Math.max(0, y));
    p.y += y * weight;
    const brow = brows[p.x < 0 ? 0 : 1];
    const restY = p.y;
    pullBrow(p, brow.x, brow.y);
    pullHair(p, crown.x, crown.y, restY);
  });
  const chin = bind(jaw, -.66, .66, -.55, .32, updateSkin);

  function pick(hit: Intersection | undefined) {
    if (!hit) return;
    // Only the first visible surface is eligible. The upper face and sideburns
    // share geometry with the jaw but aren't handles.
    const part = hit.object.parent === head ? hit.object : hit.object.parent;
    if (!part) return;
    if (part === jaw && head.worldToLocal(hit.point.clone()).y > -1.06) return;
    return controls.get(part);
  }

  return { pick, controls: [...controls.values()] };
}
