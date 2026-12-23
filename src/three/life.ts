import * as THREE from 'three';
import { BOARD } from '../core/board';
import { BLUE, PINK, SUN, VIOLET, duck, gull, hotAirBalloon, rnd, sailBoat, softCloud } from './kit';
import { PLATEAU, landAt } from './world';

type Mover = (t: number, dt: number) => void;

/** Leben rund ums Brett: Wolken, Boote, Möwen, Enten, Ballons. Nichts davon kommt den Feldern in die Quere. */
export class BoardLife {
  group = new THREE.Group();
  private movers: Mover[] = [];

  constructor() {
    const ext = BOARD.extent ?? 10;
    const r = rnd(12);
    /** Runde um das Land mit etwas Abstand zur Küste (dort, wo die Insel weit hinausragt, weiter draußen) */
    const ringR = (gap: number) => {
      let max = 0;
      for (let a = 0; a < 40; a++) {
        let q = ext * 0.6;
        const [c, s] = [Math.cos((a / 40) * Math.PI * 2), Math.sin((a / 40) * Math.PI * 2)];
        for (let k = ext * 1.6; k > ext * 0.6; k -= 0.3) if (landAt(c * k, s * k).d < 1.1) { q = k; break; }
        max = Math.max(max, q);
      }
      return max + gap;
    };
    const coast = ringR(0);
    const orbit = (o: THREE.Object3D, rad: number, a0: number, speed: number, y: (t: number) => number, tilt = 0, turn = 0) => {
      this.group.add(o);
      this.movers.push((t) => {
        const a = a0 + (t * speed) / rad;
        o.position.set(Math.cos(a) * rad, y(t), Math.sin(a) * rad);
        // fährt in Umlaufrichtung (+z ist vorn); turn dreht breite Dinge quer
        o.rotation.set(Math.sin(t * 1.3 + a0) * tilt, Math.atan2(-Math.sin(a), Math.cos(a)) + turn, Math.sin(t * 1.7 + a0) * tilt);
      });
    };
    // Wolken: nur draußen über dem Meer, langsam im Kreis
    const cloudCol = BOARD.id === 'insel' ? '#fff0da' : BOARD.id === 'torte' ? '#fff5fa' : '#ffffff';
    for (let i = 0; i < 6; i++) {
      const c = softCloud(1.0 + r() * 0.6, cloudCol);
      const y = 1.6 + r() * 1.4;
      orbit(c, coast + 4.5 + r() * 3.5, (i / 6) * Math.PI * 2 + r() * 0.5, 0.16 + r() * 0.12, () => y, 0, Math.PI / 2);
    }
    if (BOARD.id === 'torte') {
      // Zwei Heißluftballons drehen ihre Runde
      orbit(hotAirBalloon(0.95), coast + 2.4, 0.6, 0.25, (t) => 4.2 + Math.sin(t * 0.5) * 0.3);
      orbit(hotAirBalloon(0.75, [PINK, '#fff3dc']), coast + 2.0, 3.6, 0.22, (t) => 3.5 + Math.sin(t * 0.6 + 2) * 0.3);
    } else {
      const cols = BOARD.id === 'insel' ? [SUN, '#ff8a5b'] : [PINK, BLUE, VIOLET];
      cols.forEach((c, i) => orbit(sailBoat(c, 0.95), coast + 2.2 + (i % 2) * 0.8, 0.9 + i * 2.3, 0.32, (t) => 0.02 + Math.sin(t * 1.4 + i) * 0.05, 0.05));
      for (let i = 0; i < 3; i++) {
        const g = gull(0.62);
        orbit(g, ext * (0.5 + i * 0.28), i * 2.1, 1.1, (t) => 5 + Math.sin(t * 0.7 + i) * 0.4);
        this.movers.push((t) => (g.userData.wings as THREE.Object3D[]).forEach((w) => (w.rotation.z = (w.userData.side as number) * (0.15 + Math.sin(t * 5 + i * 2) * 0.4))));
      }
    }
    // Small Lake Island: Entenfamilie auf dem See
    const pond = BOARD.id === 'insel' ? BOARD.ponds?.[0] : undefined;
    if (pond)
      [0.85, 0.5, 0.5, 0.45].forEach((s, i) => {
        const d = duck(s, i ? '#ffe28a' : '#ffffff');
        this.group.add(d);
        this.movers.push((t) => {
          const at = (a: number) => [pond.x + Math.cos(a) * pond.rx * 0.55, pond.z + Math.sin(a) * pond.rz * 0.5];
          const a = t * 0.16 - i * 0.3;
          const [x, z] = at(a);
          const [nx, nz] = at(a + 0.02);
          d.position.set(x, PLATEAU - 0.12 + Math.sin(t * 2 + i) * 0.015, z);
          d.rotation.y = Math.atan2(nx - x, nz - z);
        });
      });
  }

  update(t: number, dt: number) {
    for (const f of this.movers) f(t, dt);
  }
}
