import * as THREE from 'three';

/** Sichtbarkeit in Stufen: gemeinsame Materialien, damit nicht jeder Baum ein eigenes braucht */
const STEPS = [1, 0.72, 0.46, 0.24];
const cache = new Map<string, THREE.Material>();
function ghostOf(base: THREE.Material, step: number) {
  if (!step) return base;
  const key = base.uuid + step;
  let g = cache.get(key);
  if (!g) {
    g = base.clone();
    g.transparent = true;
    g.opacity = base.opacity * STEPS[step];
    g.depthWrite = false;
    cache.set(key, g);
  }
  return g;
}

interface Item {
  box: THREE.Box3;
  parts: { mesh: THREE.Mesh; base: THREE.Material }[];
  want: number;
  step: number;
}

/** Was zwischen Kamera und Figur (oder Feld) steht, wird durchsichtig, statt sie zu verdecken */
export class Ghosts {
  private items: Item[] = [];
  private wait = 0;
  private ray = new THREE.Ray();
  private hit = new THREE.Vector3();

  add(o: THREE.Object3D) {
    o.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(o);
    // etwas enger als der äußere Kasten: Baumkronen füllen ihn nicht aus
    const size = box.getSize(new THREE.Vector3());
    box.expandByVector(new THREE.Vector3(-size.x * 0.1, 0, -size.z * 0.1));
    const parts: Item['parts'] = [];
    o.traverse((c) => {
      if (c instanceof THREE.Mesh && !Array.isArray(c.material)) parts.push({ mesh: c, base: c.material });
    });
    this.items.push({ box, parts, want: 0, step: 0 });
  }

  /** Mehrmals pro Sekunde prüfen und die Stufen weich nachziehen */
  update(dt: number, cam: THREE.Vector3, targets: () => THREE.Vector3[]) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.07;
    const ts = targets();
    for (const it of this.items) {
      it.want = 0;
      for (const t of ts) {
        this.ray.origin.copy(t);
        this.ray.direction.copy(cam).sub(t);
        const far = this.ray.direction.length();
        this.ray.direction.divideScalar(far);
        if (this.ray.intersectBox(it.box, this.hit) && this.hit.distanceTo(t) < far) {
          it.want = STEPS.length - 1;
          break;
        }
      }
      if (it.want === it.step) continue;
      it.step += Math.sign(it.want - it.step);
      for (const p of it.parts) p.mesh.material = ghostOf(p.base, it.step);
    }
  }
}
