// Visitor figures. Each figure is about 5.6 ft tall, stands at y = 0 and
// faces +x (the model's heading convention). The shirt carries the
// activity colour from the legend; skin, hair and trousers vary by person
// so a crowd doesn't look cloned. pose(activity, t) sets sitting/standing
// and swings arms and legs while walking.
import * as THREE from 'three';

const SKIN = ['#f3d2b5', '#e8b98f', '#c98e62', '#a66b45', '#7a4b2f', '#5a3826'];
const HAIR = ['#2b1d16', '#4a3020', '#6b4a2b', '#b08350', '#d9c27a', '#8c8c8c', '#1d1d24', '#7b3b22'];
const TROUSERS = ['#26364a', '#3a3f47', '#5b5348', '#2f4a3a', '#7a6a55', '#1f2329', '#4d5f7a'];
const SHOES = ['#1f1f22', '#5a4632', '#f1efe8', '#3b2b22'];

const mats = new Map();
const lam = (c) => { if (!mats.has(c)) mats.set(c, new THREE.MeshLambertMaterial({ color: c })); return mats.get(c); };
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

const G = {
  leg: new THREE.CylinderGeometry(0.25, 0.21, 2.5, 8).translate(0, -1.25, 0),
  shoe: new THREE.BoxGeometry(0.62, 0.26, 0.34).translate(0.12, 0.13, 0),
  hips: new THREE.CylinderGeometry(0.6, 0.56, 0.45, 10),
  torso: new THREE.CylinderGeometry(0.72, 0.58, 1.75, 10),
  shoulders: new THREE.SphereGeometry(0.72, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.38, 0.62),
  arm: new THREE.CapsuleGeometry(0.17, 1.45, 3, 6).translate(0, -0.85, 0),
  hand: new THREE.SphereGeometry(0.18, 8, 6),
  neck: new THREE.CylinderGeometry(0.17, 0.2, 0.3, 8),
  head: new THREE.SphereGeometry(0.43, 16, 12),
  hair: new THREE.SphereGeometry(0.46, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
  bun: new THREE.SphereGeometry(0.2, 8, 6),
  cap: new THREE.CylinderGeometry(0.47, 0.47, 0.18, 14),
  brim: new THREE.BoxGeometry(0.42, 0.05, 0.5),
};

export function makeVisitor(id, shirtMat) {
  const r = hash(id), pick = (a, k) => a[(r >>> k) % a.length];
  const skin = lam(pick(SKIN, 1)), hair = lam(pick(HAIR, 5)), pants = lam(pick(TROUSERS, 9)), shoe = lam(pick(SHOES, 13));
  const g = new THREE.Group();
  const root = new THREE.Group(); // lowered when sitting
  g.add(root);
  const legs = [], arms = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(0, 2.62, side * 0.3);
    const leg = new THREE.Mesh(G.leg, pants);
    const foot = new THREE.Mesh(G.shoe, shoe); foot.position.y = -2.6;
    hip.add(leg, foot); root.add(hip); legs.push(hip);
    const sh = new THREE.Group(); sh.position.set(0, 4.25, side * 0.8);
    const arm = new THREE.Mesh(G.arm, shirtMat); arm.rotation.x = side * 0.08;
    const hand = new THREE.Mesh(G.hand, skin); hand.position.set(0, -1.75, side * 0.12);
    sh.add(arm, hand); root.add(sh); arms.push(sh);
  }
  const hips = new THREE.Mesh(G.hips, pants); hips.position.y = 2.72;
  const torso = new THREE.Mesh(G.torso, shirtMat); torso.position.y = 3.62;
  const shoulders = new THREE.Mesh(G.shoulders, shirtMat); shoulders.position.y = 4.48;
  const neck = new THREE.Mesh(G.neck, skin); neck.position.y = 4.7;
  const head = new THREE.Group(); head.position.y = 5.2;
  const face = new THREE.Mesh(G.head, skin); face.scale.set(1, 1.1, 0.95);
  const hairMesh = new THREE.Mesh(G.hair, hair); hairMesh.position.set(-0.04, 0.04, 0); hairMesh.rotation.z = 0.35;
  head.add(face, hairMesh);
  const extra = (r >>> 17) % 5;
  if (extra === 0) { const b = new THREE.Mesh(G.bun, hair); b.position.set(-0.42, 0.18, 0); head.add(b); }
  if (extra === 1) {
    const capMat = lam(pick(['#b91c1c', '#1f2937', '#e5e1d3', '#2f6f4e'], 19));
    const c = new THREE.Mesh(G.cap, capMat); c.position.y = 0.3;
    const br = new THREE.Mesh(G.brim, capMat); br.position.set(0.4, 0.24, 0);
    head.add(c, br);
  }
  root.add(hips, torso, shoulders, neck, head);
  for (const m of [hips, torso, shoulders, ...legs.flatMap((l) => l.children), ...arms.flatMap((a) => a.children)]) m.castShadow = true;
  g.userData = { root, legs, arms, shirts: [torso, shoulders, ...arms.map((a) => a.children[0])], phase: (r % 628) / 100, base: 1 };
  return g;
}

// Pose for an activity; t is seconds, used for the walking swing.
export function poseVisitor(o, activity, t, moving) {
  const { root, legs, arms, phase } = o.userData;
  const sit = activity === 'sitting' || activity === 'boating';
  root.position.y = sit ? -1.15 : 0;
  const swing = !sit && moving ? Math.sin(t * 7 + phase) * 0.5 : 0;
  for (const [i, side] of [-1, 1].entries()) {
    legs[i].rotation.z = sit ? Math.PI / 2 - 0.15 : swing * side;
    arms[i].rotation.z = sit ? 0.5 : -swing * side * 0.8;
    arms[i].rotation.x = sit ? 0 : side * 0.06;
  }
}

export function setShirt(o, mat) {
  for (const m of o.userData.shirts) m.material = mat;
}

// Dogs: a rounded body on four legs, head with snout and floppy or pointed
// ears, and a tail. About 2 ft at the shoulder; faces +x. Coat and build
// vary per dog. poseDog() trots the legs and wags the tail.
const COATS = [
  { body: '#8b5a2b', dark: '#5e3a1b' }, { body: '#d6b07a', dark: '#a9824f' }, { body: '#2b2724', dark: '#141210' },
  { body: '#efe6d6', dark: '#b9ab94' }, { body: '#b8682e', dark: '#7d4219' }, { body: '#7c7f86', dark: '#4f5258' },
];
const D = {
  body: new THREE.CapsuleGeometry(0.5, 1.5, 4, 10).rotateZ(Math.PI / 2),
  chest: new THREE.SphereGeometry(0.58, 12, 10),
  leg: new THREE.CylinderGeometry(0.15, 0.12, 1.15, 6).translate(0, -0.575, 0),
  paw: new THREE.SphereGeometry(0.15, 6, 5).scale(1.3, 0.7, 1),
  neck: new THREE.CylinderGeometry(0.28, 0.36, 0.7, 8),
  head: new THREE.SphereGeometry(0.42, 12, 10),
  snout: new THREE.CylinderGeometry(0.17, 0.22, 0.5, 8).rotateZ(Math.PI / 2),
  nose: new THREE.SphereGeometry(0.09, 6, 5),
  earFlop: new THREE.BoxGeometry(0.14, 0.5, 0.26).translate(0, -0.22, 0),
  earUp: new THREE.ConeGeometry(0.15, 0.4, 4).translate(0, 0.18, 0),
  tail: new THREE.CylinderGeometry(0.05, 0.1, 0.95, 6).translate(0, 0.47, 0),
  collar: new THREE.TorusGeometry(0.33, 0.06, 6, 12),
};
export function makeDogFigure(id) {
  const r = hash(id), coat = COATS[r % COATS.length];
  const fur = lam(coat.body), dark = lam(coat.dark), nose = lam('#1a1412');
  const collar = lam(['#c0392b', '#2563eb', '#16a34a', '#f59e0b'][(r >>> 4) % 4]);
  const g = new THREE.Group();
  const s = 0.85 + ((r >>> 8) % 4) * 0.1; // small to large
  const root = new THREE.Group(); root.scale.setScalar(s); g.add(root);
  const body = new THREE.Mesh(D.body, fur); body.position.y = 1.45;
  const chest = new THREE.Mesh(D.chest, fur); chest.position.set(0.75, 1.55, 0);
  const neck = new THREE.Mesh(D.neck, fur); neck.position.set(1.15, 2.0, 0); neck.rotation.z = -0.6;
  const col = new THREE.Mesh(D.collar, collar); col.position.set(1.2, 2.05, 0); col.rotation.y = Math.PI / 2; col.rotation.x = 0.6;
  const head = new THREE.Group(); head.position.set(1.45, 2.4, 0);
  const skull = new THREE.Mesh(D.head, fur);
  const snout = new THREE.Mesh(D.snout, dark); snout.position.set(0.42, -0.1, 0);
  const tip = new THREE.Mesh(D.nose, nose); tip.position.set(0.68, -0.05, 0);
  head.add(skull, snout, tip);
  const floppy = (r >>> 12) % 2 === 0;
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(floppy ? D.earFlop : D.earUp, dark);
    ear.position.set(-0.08, floppy ? 0.25 : 0.32, side * 0.3);
    ear.rotation.x = side * (floppy ? 0.25 : -0.2);
    head.add(ear);
  }
  const legs = [];
  for (const [x, z] of [[0.7, 0.28], [0.7, -0.28], [-0.75, 0.28], [-0.75, -0.28]]) {
    const hip = new THREE.Group(); hip.position.set(x, 1.2, z);
    const leg = new THREE.Mesh(D.leg, fur);
    const paw = new THREE.Mesh(D.paw, dark); paw.position.set(0.05, -1.17, 0);
    hip.add(leg, paw); legs.push(hip);
  }
  const tail = new THREE.Group(); tail.position.set(-1.2, 1.65, 0); tail.rotation.z = 0.9;
  tail.add(new THREE.Mesh(D.tail, fur));
  root.add(body, chest, neck, col, head, tail, ...legs);
  for (const m of [body, chest, ...legs.map((l) => l.children[0])]) m.castShadow = true;
  g.userData = { legs, tail, head, phase: (r % 628) / 100, base: 1 };
  return g;
}
export function poseDog(o, t, moving) {
  const { legs, tail, head, phase } = o.userData;
  const a = moving ? Math.sin(t * 10 + phase) * 0.55 : 0;
  // Diagonal pairs move together, as in a trot.
  legs[0].rotation.z = a; legs[3].rotation.z = a; legs[1].rotation.z = -a; legs[2].rotation.z = -a;
  tail.rotation.x = Math.sin(t * (moving ? 9 : 5) + phase) * 0.5;
  head.rotation.z = moving ? Math.sin(t * 10 + phase) * 0.05 : Math.sin(t * 1.3 + phase) * 0.12;
}
