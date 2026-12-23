import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BOARD, BOARDS, levelAt, setBoard, spaceLevel } from '../core/board';
import { finaleProps } from './finale';
import { buildMarks, ferryDocks, keepFree } from './marks';
import { buildDecor, buildTerrain, edgePoints, heightAt, PLATEAU, wx, wz } from './world';

/** Alles, was auf dem Brett steht und nicht zum Weg gehört */
function props() {
  const marks = buildMarks();
  const list: { name: string; o: THREE.Object3D }[] = marks.map(({ m, o }) => ({ name: m.kind, o }));
  buildDecor(keepFree(marks)).children.forEach((o) => list.push({ name: 'deko', o }));
  finaleProps().land.forEach((o) => list.push({ name: 'finale', o }));
  list.push({ name: 'gelände', o: buildTerrain() });
  return list;
}

/** Punkte auf dem Weg, links und rechts davon und rund um jedes Feld; h = Höhe des Wegs dort */
function walkway() {
  const pts: { x: number; z: number; h: number; at: string }[] = [];
  for (const s of BOARD.spaces) {
    const h = spaceLevel(BOARD, s.id);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      for (const r of [0, 0.35, 0.68]) pts.push({ x: wx(s.x) + Math.cos(a) * r, z: wz(s.y) + Math.sin(a) * r, h, at: `Feld ${s.id}` });
    }
    s.next.forEach((n, k) => {
      const p = edgePoints(s.id, k);
      for (let i = 1; i < p.length; i++) {
        const [ax, az] = p[i - 1];
        const [bx, bz] = p[i];
        const len = Math.hypot(bx - ax, bz - az);
        for (let d = 0; d <= len; d += 0.12)
          for (const w of [-0.42, 0, 0.42]) {
            const x = ax + ((bx - ax) * d) / len - ((bz - az) / len) * w;
            const z = az + ((bz - az) * d) / len + ((bx - ax) / len) * w;
            pts.push({ x, z, h: s.track ? 9 : levelAt(BOARD, x, z), at: `Weg ${s.id}-${n}` });
          }
      }
    });
  }
  return pts;
}

type Pt = ReturnType<typeof walkway>[number];

/** Ruft fn für jeden Punkt unter einem Dreieck von o auf (Blick senkrecht von oben), y = Höhe des Dreiecks dort */
function above(o: THREE.Object3D, grid: Map<string, Pt[]>, fn: (p: Pt, y: number) => void) {
  o.updateMatrixWorld(true);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  o.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    const pos = c.geometry.attributes.position as THREE.BufferAttribute;
    const idx = c.geometry.index as THREE.BufferAttribute | null;
    for (let i = 0; i < (idx?.count ?? pos.count); i += 3) {
      v.forEach((w, k) => w.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(c.matrixWorld));
      const [p, q, r] = v;
      const det = (q.z - r.z) * (p.x - r.x) + (r.x - q.x) * (p.z - r.z);
      if (Math.abs(det) < 1e-9) continue;
      for (let gx = Math.floor(Math.min(p.x, q.x, r.x)); gx <= Math.max(p.x, q.x, r.x); gx++)
        for (let gz = Math.floor(Math.min(p.z, q.z, r.z)); gz <= Math.max(p.z, q.z, r.z); gz++)
          for (const t of grid.get(`${gx},${gz}`) ?? []) {
            const a = ((q.z - r.z) * (t.x - r.x) + (r.x - q.x) * (t.z - r.z)) / det;
            const b = ((r.z - p.z) * (t.x - r.x) + (p.x - r.x) * (t.z - r.z)) / det;
            if (a >= 0 && b >= 0 && a + b <= 1) fn(t, a * p.y + b * q.y + (1 - a - b) * r.y);
          }
    }
  });
}

describe('Bretter', () => {
  it.each(Object.keys(BOARDS))('%s: nichts steht auf Feldern oder Wegen', (id) => {
    setBoard(id);
    const grid = new Map<string, Pt[]>();
    for (const p of walkway()) {
      const key = `${Math.floor(p.x)},${Math.floor(p.z)}`;
      grid.set(key, [...(grid.get(key) ?? []), p]);
    }
    const hits = new Map<string, Set<string>>();
    for (const { name, o } of props())
      above(o, grid, (p, y) => {
        if (y - PLATEAU - p.h < 0.2) return;
        const key = `${name} bei ${o.position.x.toFixed(1)}/${o.position.z.toFixed(1)}`;
        hits.set(key, (hits.get(key) ?? new Set()).add(p.at));
      });
    expect([...hits].map(([k, at]) => `${k}: ${[...at].join(', ')}`)).toEqual([]);
  });

  it.each(Object.keys(BOARDS))('%s: Wahrzeichen stehen fest auf dem Land und nicht ineinander', (id) => {
    setBoard(id);
    const marks = buildMarks().filter(({ m }) => m.kind !== 'pier');
    const at = ({ m, o }: (typeof marks)[number]) => `${m.kind} bei ${o.position.x.toFixed(1)}/${o.position.z.toFixed(1)}`;
    const bad: string[] = [];
    const v = new THREE.Vector3();
    const boxes = marks.map((k) => {
      k.o.updateMatrixWorld(true);
      // Boden unter allem, was unten aufsteht
      let gap = 0;
      // Kasten um alles, was nicht hoch oben ist (Baumkronen dürfen überstehen)
      const low = new THREE.Box3();
      k.o.traverse((c) => {
        if (!(c instanceof THREE.Mesh)) return;
        const pos = c.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(c.matrixWorld);
          if (v.y < k.o.position.y + 1.05) low.expandByPoint(v);
          if (v.y < k.o.position.y + 0.25) gap = Math.max(gap, v.y - heightAt(v.x, v.z));
        }
      });
      if (k.m.kind !== 'waterfall' && gap > 0.35) bad.push(`${at(k)} schwebt ${gap.toFixed(2)}`);
      if (k.o.position.y < PLATEAU - 0.2) bad.push(`${at(k)} steht im Wasser`);
      return low;
    });
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b, j) => a.intersectsBox(b) && bad.push(`${at(marks[i])} steckt in ${at(marks[i + 1 + j])}`)));
    for (const { id: f, start, inward, len } of ferryDocks())
      boxes.forEach((b, i) => {
        for (let d = 0; d < len + 0.5; d += 0.3) if (b.distanceToPoint(v.copy(start).addScaledVector(inward, d).setY(b.min.y)) < 0.5) return void bad.push(`${at(marks[i])} am Anleger ${f}`);
      });
    expect(bad).toEqual([]);
  });
});
