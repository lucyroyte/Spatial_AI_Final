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
