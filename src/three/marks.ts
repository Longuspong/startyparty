import * as THREE from 'three';
import { BOARD } from '../core/board';
import { makeRng } from '../core/rng';
import type { BoardDef } from '../core/types';
import { buildBigTree, buildCastle, buildFence, buildHive, buildHut, buildMarket, buildPier, buildRuin, buildTent, buildWaterfall } from './pieces';
import { heightAt, landAt, PLATEAU, umbrella, wx, wz } from './world';

type Mark = BoardDef['marks'][number];

/** Wahrzeichen des Bretts, fertig aufgestellt. Ob eines auf dem Weg steht, prüft `path.test.ts`. */
export function buildMarks(): { m: Mark; o: THREE.Object3D }[] {
  const rng = makeRng(5);
  const make = (m: Mark): THREE.Object3D => {
    switch (m.kind) {
      case 'hive':
        return buildHive();
      case 'market':
        return buildMarket();
      case 'tent':
        return buildTent();
      case 'pier':
        return buildPier();
      case 'waterfall':
        return buildWaterfall();
      case 'bigtree':
        return buildBigTree();
      case 'fence':
        return buildFence(m.len ?? 2);
      case 'hut':
        return buildHut();
      case 'castle':
        return buildCastle();
      case 'ruin':
        return buildRuin();
      default:
        return umbrella(0.85, rng);
    }
  };
  return BOARD.marks.map((m) => {
    const o = make(m);
    o.position.set(m.x, m.kind === 'pier' ? PLATEAU - 0.04 : m.kind === 'waterfall' ? PLATEAU - 0.12 : heightAt(m.x, m.z) - 0.05, m.z);
    if (m.scale) o.scale.setScalar(m.scale);
    if (m.kind === 'pier') {
      // Steg beginnt an der Küste und ragt in Blickrichtung aufs Meer
      const dx = Math.sin(m.rot ?? 0);
      const dz = Math.cos(m.rot ?? 0);
      let k = 0;
      while (k < 6 && landAt(m.x + dx * k, m.z + dz * k).d < 0.9) k += 0.1;
      o.position.x = m.x + dx * (k - 0.5);
      o.position.z = m.z + dz * (k - 0.5);
    }
    // zur Inselmitte bzw. Kamera drehen
    o.rotation.y = m.rot ?? 0;
    return { m, o };
  });
}

/** Wo der Papagei steht: vorn neben der Theke (unterm Dach sähe man ihn von oben nicht) */
export function keeperSpot(): [number, number] | null {
  const shop = BOARD.shop;
  if (!shop) return null;
  const [lx, lz] = [0.8, 0.6];
  return [shop.x + Math.cos(shop.rot) * lx + Math.sin(shop.rot) * lz, shop.z - Math.sin(shop.rot) * lx + Math.cos(shop.rot) * lz];
}

/** Fähranleger: vom Steg-Feld nach innen, so lang, bis tiefes Wasser kommt */
export function ferryDocks() {
  return BOARD.spaces
    .filter((sp) => sp.type === 'ferry')
    .map((sp) => {
      const p = new THREE.Vector3(wx(sp.x), 0, wz(sp.y));
      const inward = p.clone().negate().normalize();
      const start = p.clone().addScaledVector(inward, 0.55);
      let len = 1;
      while (len < 4 && landAt(start.x + inward.x * len, start.z + inward.z * len).d < 1.08) len += 0.2;
      return { id: sp.id, start, inward, len: len + 0.6 };
    });
}

/** Plätze, die für Deko tabu sind: Wahrzeichen, Ladenbesitzer, Anleger samt Fähre */
export function keepFree(marks: ReturnType<typeof buildMarks>): THREE.Box3[] {
  const keep = marks.map(({ o }) => new THREE.Box3().setFromObject(o, true));
  const around = (x: number, z: number, r: number) => keep.push(new THREE.Box3(new THREE.Vector3(x - r, 0, z - r), new THREE.Vector3(x + r, 1, z + r)));
  const k = keeperSpot();
  if (k) around(...k, 0.45);
  for (const { start, inward, len } of ferryDocks())
    for (let d = 0; d <= len + 0.6; d += 0.4) around(start.x + inward.x * d, start.z + inward.z * d, d < len - 1.6 ? 0.5 : 1.4);
  return keep;
}
