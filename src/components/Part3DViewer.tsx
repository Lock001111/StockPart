import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { DimTemplate } from '../types';
import type { BearingVariant } from '../constants/bearingVariants';

interface Part3DViewerProps {
  template: DimTemplate;
  bearingVariant?: BearingVariant;
  idMm: number;
  odMm: number;
  widthMm: number;
  isDark: boolean;
  /** Physical-relative scale multiplier (null/undefined = Auto Fit, 1 = 1:1, 0.5 = 1:2, 2 = 2:1, etc.) */
  scaleValue?: number | null;
  scaleLabel?: string;
}

const isSoftwareGl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

function buildPartGroup(
  template: DimTemplate,
  idMm: number,
  odMm: number,
  widthMm: number,
  scaleValue?: number | null,
  bearingVariant: BearingVariant = 'deep_groove',
): THREE.Group {
  const group = new THREE.Group();
  const safeOd = Math.max(odMm, idMm + 2, 6);
  const safeId = Math.max(1, Math.min(idMm, safeOd - 1.5));
  const safeW = Math.max(1, widthMm);

  // Auto fit normalizes OD to ~3.2 scene units. Fixed scale uses 1 scene unit = 25 mm reference × scaleValue.
  const scale =
    scaleValue && scaleValue > 0
      ? (scaleValue / 25)
      : 3.2 / Math.max(safeOd, safeW * 1.4);
  const rIn = (safeId / 2) * scale;
  const rOut = (safeOd / 2) * scale;
  const h = safeW * scale;

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x1e242b,
    roughness: 0.72,
    metalness: 0.08,
  });
  const lipRubberMat = new THREE.MeshStandardMaterial({
    color: 0x26323e,
    roughness: 0.52,
    metalness: 0.14,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.22,
    metalness: 0.92,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.12,
    metalness: 0.98,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc8a45c,
    roughness: 0.32,
    metalness: 0.88,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.45,
    metalness: 0.2,
  });

  if (template === 'torus') {
    const cs = (rOut - rIn) / 2;
    const majorR = rIn + cs;
    const torusGeo = new THREE.TorusGeometry(majorR, cs, 28, 72);
    torusGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(torusGeo, rubberMat);
    ring.castShadow = true;
    ring.receiveShadow = true;
    group.add(ring);

    // Subtle molded parting line seam ring
    const seamGeo = new THREE.TorusGeometry(majorR + cs * 0.99, Math.max(0.008, cs * 0.03), 8, 72);
    seamGeo.rotateX(Math.PI / 2);
    group.add(new THREE.Mesh(seamGeo, lipRubberMat));

    // Inner bore guide ring (visual ID reference accent)
    const boreRingGeo = new THREE.TorusGeometry(rIn, Math.max(0.012, cs * 0.05), 10, 64);
    boreRingGeo.rotateX(Math.PI / 2);
    group.add(new THREE.Mesh(boreRingGeo, accentMat));
    group.position.y = cs;
  } else if (template === 'lip_seal' || template === 'oil_seal') {
    // Realistic U-cup / Oil Seal Lathe profile with inner sealing lip + outer jacket + garter spring
    const radialW = Math.max(0.08, rOut - rIn);
    const pts =
      template === 'lip_seal'
        ? [
            new THREE.Vector2(rOut, 0),
            new THREE.Vector2(rOut, h),
            new THREE.Vector2(rOut - radialW * 0.24, h),
            new THREE.Vector2(rOut - radialW * 0.24, h * 0.34),
            new THREE.Vector2(rIn + radialW * 0.26, h * 0.34),
            new THREE.Vector2(rIn + radialW * 0.14, h * 0.95),
            new THREE.Vector2(rIn, h * 0.85),
            new THREE.Vector2(rIn + radialW * 0.08, h * 0.2),
            new THREE.Vector2(rIn + radialW * 0.38, 0),
            new THREE.Vector2(rOut, 0),
          ]
        : [
            new THREE.Vector2(rOut, 0),
            new THREE.Vector2(rOut, h),
            new THREE.Vector2(rIn + radialW * 0.35, h),
            new THREE.Vector2(rIn + radialW * 0.35, h * 0.72),
            new THREE.Vector2(rIn + radialW * 0.1, h * 0.52),
            new THREE.Vector2(rIn, h * 0.35),
            new THREE.Vector2(rIn + radialW * 0.15, h * 0.15),
            new THREE.Vector2(rIn + radialW * 0.35, h * 0.24),
            new THREE.Vector2(rIn + radialW * 0.35, 0),
            new THREE.Vector2(rOut, 0),
          ];

    const latheGeo = new THREE.LatheGeometry(pts, 64);
    const body = new THREE.Mesh(latheGeo, template === 'lip_seal' ? accentMat : rubberMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Metallic reinforcing casing ring on outer face
    const shellPts = [
      new THREE.Vector2(rOut + 0.008, h * 0.08),
      new THREE.Vector2(rOut + 0.008, h * 0.92),
      new THREE.Vector2(rOut - radialW * 0.08, h * 0.92),
      new THREE.Vector2(rOut - radialW * 0.08, h * 0.08),
      new THREE.Vector2(rOut + 0.008, h * 0.08),
    ];
    const shellMesh = new THREE.Mesh(new THREE.LatheGeometry(shellPts, 64), steelMat);
    group.add(shellMesh);

    // Garter spring inside seal groove
    const springR = rIn + radialW * 0.27;
    const springTube = Math.max(0.015, Math.min(radialW * 0.09, h * 0.09));
    const springGeo = new THREE.TorusGeometry(springR, springTube, 12, 64);
    springGeo.rotateX(Math.PI / 2);
    const springMesh = new THREE.Mesh(springGeo, chromeMat);
    springMesh.position.y = h * 0.56;
    group.add(springMesh);
  } else if (template === 'bearing') {
    const radialW = Math.max(0.15, rOut - rIn);
    const pitchR = (rIn + rOut) / 2;
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.72,
      metalness: 0.55,
    });
    const addRing = (innerR: number, outerR: number, height: number, yBase: number, mat: THREE.Material) => {
      const pts = [
        new THREE.Vector2(outerR, 0),
        new THREE.Vector2(outerR, height),
        new THREE.Vector2(innerR, height),
        new THREE.Vector2(innerR, 0),
        new THREE.Vector2(outerR, 0),
      ];
      const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 56), mat);
      m.position.y = yBase;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      return m;
    };

    if (bearingVariant === 'thrust_ball') {
      // Horizontal stacked shaft washer + balls + housing washer
      const plateH = h * 0.3;
      const ballR = Math.min(radialW * 0.34, h * 0.25);
      addRing(rIn + radialW * 0.06, rOut, plateH, 0, steelMat); // housing washer
      addRing(rIn, rOut - radialW * 0.06, plateH, h - plateH, accentMat); // shaft washer
      const ballCount = Math.max(7, Math.min(18, Math.floor((2 * Math.PI * pitchR) / (ballR * 2.45))));
      const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(ballR, 18, 14), chromeMat, ballCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < ballCount; i++) {
        const a = (i / ballCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * pitchR, h / 2, Math.sin(a) * pitchR);
        dummy.updateMatrix();
        balls.setMatrixAt(i, dummy.matrix);
      }
      balls.instanceMatrix.needsUpdate = true;
      group.add(balls);
      const cage = new THREE.Mesh(new THREE.TorusGeometry(pitchR, Math.max(0.015, ballR * 0.18), 8, 56).rotateX(Math.PI / 2), brassMat);
      cage.position.y = h / 2;
      group.add(cage);
    } else if (bearingVariant === 'thrust_needle') {
      // Flat radial needle cage (AXK) without washers
      const cageH = Math.max(0.08, Math.min(0.24, h * 1.4));
      addRing(rOut - radialW * 0.12, rOut, cageH, 0, brassMat);
      addRing(rIn, rIn + radialW * 0.12, cageH, 0, brassMat);
      const nCount = 20;
      const needleLen = radialW * 0.7;
      const needleR = Math.max(0.025, cageH * 0.36);
      const geo = new THREE.CylinderGeometry(needleR, needleR, needleLen, 10);
      geo.rotateZ(Math.PI / 2);
      const needles = new THREE.InstancedMesh(geo, chromeMat, nCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < nCount; i++) {
        const a = (i / nCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * pitchR, cageH / 2, Math.sin(a) * pitchR);
        dummy.rotation.set(0, -a, 0);
        dummy.updateMatrix();
        needles.setMatrixAt(i, dummy.matrix);
      }
      needles.instanceMatrix.needsUpdate = true;
      group.add(needles);
    } else if (bearingVariant === 'needle_radial') {
      // Thin drawn cup outer shell (no inner ring!) + long slim vertical needles
      const shellT = Math.max(0.05, radialW * 0.24);
      addRing(rOut - shellT, rOut, h, 0, steelMat);
      const needleR = Math.max(0.025, (radialW - shellT) * 0.42);
      const needleRingR = rOut - shellT - needleR * 1.05;
      const nCount = Math.max(14, Math.min(30, Math.floor((2 * Math.PI * needleRingR) / (needleR * 2.35))));
      const needles = new THREE.InstancedMesh(new THREE.CylinderGeometry(needleR, needleR, h * 0.84, 10), chromeMat, nCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < nCount; i++) {
        const a = (i / nCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * needleRingR, h / 2, Math.sin(a) * needleRingR);
        dummy.updateMatrix();
        needles.setMatrixAt(i, dummy.matrix);
      }
      needles.instanceMatrix.needsUpdate = true;
      group.add(needles);
    } else if (bearingVariant === 'tapered_roller') {
      const raceT = radialW * 0.24;
      addRing(rOut - raceT, rOut, h * 0.82, h * 0.09, steelMat);
      addRing(rIn, rIn + raceT, h * 0.9, 0, steelMat);
      const rTop = Math.max(0.03, radialW * 0.14);
      const rBot = Math.max(0.045, radialW * 0.22);
      const nCount = Math.max(10, Math.min(20, Math.floor((2 * Math.PI * pitchR) / (rBot * 2.4))));
      const rollers = new THREE.InstancedMesh(new THREE.CylinderGeometry(rTop, rBot, h * 0.72, 12), chromeMat, nCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < nCount; i++) {
        const a = (i / nCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * pitchR, h * 0.48, Math.sin(a) * pitchR);
        dummy.rotation.set(0, -a, 0.24);
        dummy.updateMatrix();
        rollers.setMatrixAt(i, dummy.matrix);
      }
      rollers.instanceMatrix.needsUpdate = true;
      group.add(rollers);
    } else if (bearingVariant === 'cylindrical_roller') {
      const raceT = radialW * 0.25;
      addRing(rOut - raceT, rOut, h, 0, steelMat);
      addRing(rIn, rIn + raceT, h, 0, steelMat);
      const rollerR = Math.max(0.04, (radialW - 2 * raceT) * 0.46);
      const nCount = Math.max(9, Math.min(18, Math.floor((2 * Math.PI * pitchR) / (rollerR * 2.5))));
      const rollers = new THREE.InstancedMesh(new THREE.CylinderGeometry(rollerR, rollerR, h * 0.74, 14), chromeMat, nCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < nCount; i++) {
        const a = (i / nCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * pitchR, h / 2, Math.sin(a) * pitchR);
        dummy.updateMatrix();
        rollers.setMatrixAt(i, dummy.matrix);
      }
      rollers.instanceMatrix.needsUpdate = true;
      group.add(rollers);
    } else if (bearingVariant === 'spherical_roller' || bearingVariant === 'self_aligning_ball') {
      const raceT = radialW * 0.24;
      addRing(rOut - raceT, rOut, h, 0, steelMat);
      addRing(rIn, rIn + raceT, h, 0, steelMat);
      const elemR = Math.min(radialW * 0.22, h * 0.21);
      const nCount = Math.max(9, Math.min(18, Math.floor((2 * Math.PI * pitchR) / (elemR * 2.6))));
      const geo =
        bearingVariant === 'spherical_roller'
          ? new THREE.CylinderGeometry(elemR * 0.85, elemR * 0.85, h * 0.34, 12)
          : new THREE.SphereGeometry(elemR, 16, 12);
      const mesh = new THREE.InstancedMesh(geo, chromeMat, nCount * 2);
      const dummy = new THREE.Object3D();
      [0.29, 0.71].forEach((yf, rowIdx) => {
        for (let i = 0; i < nCount; i++) {
          const a = (i / nCount) * Math.PI * 2;
          dummy.position.set(Math.cos(a) * pitchR, h * yf, Math.sin(a) * pitchR);
          dummy.rotation.set(0, -a, bearingVariant === 'spherical_roller' ? (rowIdx === 0 ? 0.22 : -0.22) : 0);
          dummy.updateMatrix();
          mesh.setMatrixAt(rowIdx * nCount + i, dummy.matrix);
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
      group.add(mesh);
    } else if (bearingVariant === 'angular_contact') {
      const raceT = radialW * 0.26;
      addRing(rOut - raceT, rOut, h, 0, accentMat);
      addRing(rIn, rIn + raceT, h, 0, steelMat);
      const ballR = Math.min(radialW * 0.26, h * 0.33);
      const nCount = Math.max(8, Math.min(18, Math.floor((2 * Math.PI * pitchR) / (ballR * 2.45))));
      const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(ballR, 18, 14), chromeMat, nCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < nCount; i++) {
        const a = (i / nCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * pitchR, h * 0.56, Math.sin(a) * pitchR);
        dummy.updateMatrix();
        balls.setMatrixAt(i, dummy.matrix);
      }
      balls.instanceMatrix.needsUpdate = true;
      group.add(balls);
      const ringLine = new THREE.Mesh(new THREE.TorusGeometry(pitchR, Math.max(0.014, ballR * 0.16), 8, 56).rotateX(Math.PI / 2), brassMat);
      ringLine.position.y = h * 0.56;
      group.add(ringLine);
    } else if (bearingVariant === 'mounted_ucp' || bearingVariant === 'mounted_ucf' || bearingVariant === 'mounted_ucfl') {
      const insertR = Math.min(1.05, rOut * 0.9);
      const boreR = Math.max(0.28, insertR * 0.54);
      const ringDepth = Math.max(0.45, Math.min(1.0, h * 0.72));
      const baseDepth = ringDepth * 0.72;
      // Insert bearing upright along Z axis
      const insertGroup = new THREE.Group();
      insertGroup.rotation.x = Math.PI / 2;
      const ir = new THREE.Mesh(new THREE.CylinderGeometry(boreR * 1.18, boreR * 1.18, ringDepth * 1.25, 32), steelMat);
      insertGroup.add(ir);
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(boreR * 0.98, boreR * 0.98, ringDepth * 1.28, 32), rubberMat);
      insertGroup.add(hole);
      const outerB = new THREE.Mesh(new THREE.CylinderGeometry(insertR, insertR, ringDepth * 0.85, 36), chromeMat);
      insertGroup.add(outerB);

      const housingShape = new THREE.Shape();
      if (bearingVariant === 'mounted_ucp') {
        const bw = insertR * 2.55;
        const bh = insertR * 0.42;
        housingShape.moveTo(-bw, -insertR * 1.15);
        housingShape.lineTo(bw, -insertR * 1.15);
        housingShape.lineTo(bw, -insertR * 1.15 + bh);
        housingShape.lineTo(insertR * 1.32, -insertR * 1.15 + bh);
        housingShape.absarc(0, 0, insertR * 1.32, -0.35, Math.PI + 0.35, false);
        housingShape.lineTo(-bw, -insertR * 1.15 + bh);
        housingShape.closePath();
      } else if (bearingVariant === 'mounted_ucf') {
        const s = insertR * 1.65;
        housingShape.moveTo(-s + 0.25, -s);
        housingShape.lineTo(s - 0.25, -s);
        housingShape.quadraticCurveTo(s, -s, s, -s + 0.25);
        housingShape.lineTo(s, s - 0.25);
        housingShape.quadraticCurveTo(s, s, s - 0.25, s);
        housingShape.lineTo(-s + 0.25, s);
        housingShape.quadraticCurveTo(-s, s, -s, s - 0.25);
        housingShape.lineTo(-s, -s + 0.25);
        housingShape.quadraticCurveTo(-s, -s, -s + 0.25, -s);
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
          const hp = new THREE.Path();
          hp.absarc(sx * s * 0.72, sy * s * 0.72, insertR * 0.19, 0, Math.PI * 2, true);
          housingShape.holes.push(hp);
        });
      } else {
        housingShape.absellipse(0, 0, insertR * 1.25, insertR * 2.05, 0, Math.PI * 2, false, 0);
        [-1, 1].forEach((sy) => {
          const hp = new THREE.Path();
          hp.absarc(0, sy * insertR * 1.52, insertR * 0.2, 0, Math.PI * 2, true);
          housingShape.holes.push(hp);
        });
      }
      const centerHole = new THREE.Path();
      centerHole.absarc(0, 0, insertR * 0.98, 0, Math.PI * 2, true);
      housingShape.holes.push(centerHole);
      const hExt = new THREE.ExtrudeGeometry(housingShape, { depth: baseDepth, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
      hExt.translate(0, 0, -baseDepth / 2);
      const housingMesh = new THREE.Mesh(hExt, housingMat);
      housingMesh.castShadow = true;
      housingMesh.receiveShadow = true;
      // Add housing vertically in Y-up space
      const mountedRoot = new THREE.Group();
      mountedRoot.add(housingMesh);
      insertGroup.position.set(0, 0, 0);
      mountedRoot.add(insertGroup);
      mountedRoot.position.y = bearingVariant === 'mounted_ucp' ? insertR * 1.18 : bearingVariant === 'mounted_ucf' ? insertR * 1.68 : insertR * 2.08;
      group.add(mountedRoot);
    } else if (bearingVariant === 'insert_uc') {
      const raceT = radialW * 0.25;
      addRing(rOut - raceT, rOut, h * 0.65, h * 0.175, accentMat);
      addRing(rIn, rIn + raceT, h * 1.25, 0, steelMat);
      const ballR = Math.min(radialW * 0.24, h * 0.26);
      const nCount = Math.max(8, Math.min(16, Math.floor((2 * Math.PI * pitchR) / (ballR * 2.55))));
      const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(ballR, 16, 12), chromeMat, nCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < nCount; i++) {
        const a = (i / nCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * pitchR, h / 2, Math.sin(a) * pitchR);
        dummy.updateMatrix();
        balls.setMatrixAt(i, dummy.matrix);
      }
      balls.instanceMatrix.needsUpdate = true;
      group.add(balls);
      // Set screw pins on extended collar
      [0, Math.PI * 0.5].forEach((a) => {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 10), rubberMat);
        pin.position.set(Math.cos(a) * (rIn + raceT * 0.9), h * 1.08, Math.sin(a) * (rIn + raceT * 0.9));
        pin.rotation.z = Math.PI / 2;
        pin.rotation.y = -a;
        group.add(pin);
      });
    } else if (bearingVariant === 'cam_follower') {
      // Thick-walled roller on horizontal threaded stud
      const rollerR = Math.max(0.55, Math.min(1.05, rOut));
      const rollerW = Math.max(0.55, Math.min(1.15, h));
      const studR = Math.max(0.22, rollerR * 0.42);
      const studL = rollerW * 1.9;
      const axisY = rollerR + 0.05;
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(rollerR, rollerR, rollerW, 40), chromeMat);
      roller.rotation.z = Math.PI / 2;
      roller.position.set(-studL * 0.35, axisY, 0);
      roller.castShadow = true;
      group.add(roller);
      const stud = new THREE.Mesh(new THREE.CylinderGeometry(studR, studR, studL, 28), steelMat);
      stud.rotation.z = Math.PI / 2;
      stud.position.set(rollerW * 0.55 - studL * 0.1, axisY, 0);
      stud.castShadow = true;
      group.add(stud);
      for (let i = 0; i < 6; i++) {
        const thr = new THREE.Mesh(new THREE.TorusGeometry(studR * 1.03, studR * 0.06, 8, 20).rotateY(Math.PI / 2), housingMat);
        thr.position.set(rollerW * 0.25 + i * (studL * 0.11), axisY, 0);
        group.add(thr);
      }
    } else {
      // Default: Deep Groove Ball Bearing
      const raceThick = radialW * 0.26;
      const ballR = Math.min(radialW * 0.26, h * 0.34);

      const outerPts = [
        new THREE.Vector2(rOut, 0),
        new THREE.Vector2(rOut, h),
        new THREE.Vector2(rOut - raceThick, h),
        new THREE.Vector2(rOut - raceThick, h * 0.65),
        new THREE.Vector2(rOut - raceThick * 0.65, h * 0.5),
        new THREE.Vector2(rOut - raceThick, h * 0.35),
        new THREE.Vector2(rOut - raceThick, 0),
        new THREE.Vector2(rOut, 0),
      ];
      const outerRace = new THREE.Mesh(new THREE.LatheGeometry(outerPts, 64), steelMat);
      outerRace.castShadow = true;
      outerRace.receiveShadow = true;
      group.add(outerRace);

      const innerPts = [
        new THREE.Vector2(rIn, 0),
        new THREE.Vector2(rIn, h),
        new THREE.Vector2(rIn + raceThick, h),
        new THREE.Vector2(rIn + raceThick, h * 0.65),
        new THREE.Vector2(rIn + raceThick * 0.65, h * 0.5),
        new THREE.Vector2(rIn + raceThick, h * 0.35),
        new THREE.Vector2(rIn + raceThick, 0),
        new THREE.Vector2(rIn, 0),
      ];
      const innerRace = new THREE.Mesh(new THREE.LatheGeometry(innerPts, 64), steelMat);
      innerRace.castShadow = true;
      innerRace.receiveShadow = true;
      group.add(innerRace);

      const ballCount = Math.max(7, Math.min(18, Math.floor((2 * Math.PI * pitchR) / (ballR * 2.55))));
      const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(ballR, 20, 16), chromeMat, ballCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < ballCount; i++) {
        const ang = (i / ballCount) * Math.PI * 2;
        dummy.position.set(Math.cos(ang) * pitchR, h / 2, Math.sin(ang) * pitchR);
        dummy.updateMatrix();
        balls.setMatrixAt(i, dummy.matrix);
      }
      balls.instanceMatrix.needsUpdate = true;
      balls.computeBoundingSphere();
      group.add(balls);

      const cage = new THREE.Mesh(new THREE.TorusGeometry(pitchR, Math.max(0.015, ballR * 0.18), 8, 64).rotateX(Math.PI / 2), brassMat);
      cage.position.y = h / 2;
      group.add(cage);
    }
  } else if (template === 'rod_seal') {
    // Hydraulic U-cup / wiper seal with dual sealing lips
    const radialW = Math.max(0.1, rOut - rIn);
    const pts = [
      new THREE.Vector2(rOut, 0),
      new THREE.Vector2(rOut, h * 0.86),
      new THREE.Vector2(rOut - radialW * 0.18, h),
      new THREE.Vector2(rOut - radialW * 0.34, h * 0.38),
      new THREE.Vector2(rIn + radialW * 0.34, h * 0.38),
      new THREE.Vector2(rIn + radialW * 0.16, h),
      new THREE.Vector2(rIn, h * 0.72),
      new THREE.Vector2(rIn + radialW * 0.12, 0),
      new THREE.Vector2(rOut, 0),
    ];
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42, metalness: 0.15 }));
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    const backup = new THREE.Mesh(
      new THREE.RingGeometry(rIn + radialW * 0.08, rOut - radialW * 0.08, 48).rotateX(-Math.PI / 2),
      rubberMat,
    );
    backup.position.y = 0.01;
    group.add(backup);
  } else if (template === 'bushing') {
    // Bronze / DU sleeve bushing with chamfered ends
    const radialW = Math.max(0.08, rOut - rIn);
    const ch = Math.min(radialW * 0.2, h * 0.08);
    const pts = [
      new THREE.Vector2(rIn + ch, 0),
      new THREE.Vector2(rOut - ch, 0),
      new THREE.Vector2(rOut, ch),
      new THREE.Vector2(rOut, h - ch),
      new THREE.Vector2(rOut - ch, h),
      new THREE.Vector2(rIn + ch, h),
      new THREE.Vector2(rIn, h - ch),
      new THREE.Vector2(rIn, ch),
      new THREE.Vector2(rIn + ch, 0),
    ];
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), brassMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    const innerLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(rIn + 0.008, rIn + 0.008, h * 0.94, 48, 1, true),
      lipRubberMat,
    );
    innerLiner.position.y = h / 2;
    group.add(innerLiner);
  } else if (template === 'belt') {
    // Closed V-Belt / Timing Belt loop showing trapezoidal cross-section
    const beltLoopR = 1.35;
    const wVis = Math.max(0.28, Math.min(0.65, safeOd / 28));
    const hVis = Math.max(0.18, Math.min(0.42, safeW / 28));
    const shape = new THREE.Shape();
    shape.moveTo(-wVis * 0.5, hVis * 0.5);
    shape.lineTo(wVis * 0.5, hVis * 0.5);
    shape.lineTo(wVis * 0.3, -hVis * 0.5);
    shape.lineTo(-wVis * 0.3, -hVis * 0.5);
    shape.closePath();

    const curvePts: THREE.Vector3[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const rx = beltLoopR * 1.25;
      const rz = beltLoopR * 0.62;
      curvePts.push(new THREE.Vector3(Math.cos(a) * rx, hVis * 0.5 + 0.04, Math.sin(a) * rz));
    }
    const loopCurve = new THREE.CatmullRomCurve3(curvePts, true);
    const ext = new THREE.ExtrudeGeometry(shape, {
      steps: 72,
      bevelEnabled: false,
      extrudePath: loopCurve,
    });
    const mesh = new THREE.Mesh(ext, rubberMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    const cordRing = new THREE.Mesh(
      new THREE.TorusGeometry(beltLoopR * 0.9, 0.02, 8, 64),
      accentMat,
    );
    cordRing.scale.set(1.38, 0.68, 1);
    cordRing.rotation.x = Math.PI / 2;
    cordRing.position.y = hVis * 0.65;
    group.add(cordRing);
  } else if (template === 'snap_ring') {
    // Open C-shaped circlip with lug ears
    const thick = Math.max(0.08, Math.min(0.28, h));
    const shape = new THREE.Shape();
    const gap = 0.24;
    shape.absarc(0, 0, rOut, gap, Math.PI * 2 - gap, false);
    shape.absarc(0, 0, rIn, Math.PI * 2 - gap, gap, true);
    shape.closePath();
    const ext = new THREE.ExtrudeGeometry(shape, {
      depth: thick,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    ext.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ext, steelMat);
    ring.castShadow = true;
    ring.receiveShadow = true;
    group.add(ring);

    // Lug eyes near the gap
    const eyeR = Math.max(0.08, (rOut - rIn) * 0.48);
    [-1, 1].forEach((side) => {
      const ang = side * (gap + 0.14);
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(eyeR, eyeR, thick * 1.05, 18), steelMat);
      lug.position.set(Math.cos(ang) * (rOut + eyeR * 0.35), thick / 2, -Math.sin(ang) * (rOut + eyeR * 0.35));
      group.add(lug);
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(eyeR * 0.42, eyeR * 0.42, thick * 1.15, 14), rubberMat);
      hole.position.copy(lug.position);
      group.add(hole);
    });
  } else if (template === 'spring') {
    // Helical coil spring
    const coilR = Math.max(0.28, Math.min(1.15, (rIn + rOut) / 2));
    const wireR = Math.max(0.04, Math.min(0.14, coilR * 0.13));
    const len = Math.max(1.2, Math.min(3.2, coilR * 2.8));
    const turns = 7.5;
    const pts: THREE.Vector3[] = [];
    const steps = 140;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = t * turns * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * coilR, wireR + t * len, Math.sin(a) * coilR));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 160, wireR, 12, false);
    const mesh = new THREE.Mesh(tube, chromeMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  } else if (template === 'fastener') {
    // Hex bolt built coaxially along X-axis so the hex head faces are perpendicular to the thread axis
    const shankR = Math.max(0.2, Math.min(0.45, (safeId / 2) * (2.6 / Math.max(safeW, safeId * 3, 18))));
    const shankL = Math.max(1.5, Math.min(2.8, safeW * (2.4 / Math.max(safeW, 25))));
    const headR = shankR * 1.75;
    const headH = shankR * 1.25;
    const axisY = headR + 0.05;
    const startX = -(headH + shankL) / 2;

    const head = new THREE.Mesh(new THREE.CylinderGeometry(headR, headR, headH, 6), steelMat);
    head.rotation.z = Math.PI / 2; // Align cylinder/hex axis coaxially with shank (X-axis)
    head.position.set(startX + headH / 2, axisY, 0);
    head.castShadow = true;
    head.receiveShadow = true;
    group.add(head);

    const shank = new THREE.Mesh(new THREE.CylinderGeometry(shankR, shankR, shankL, 32), chromeMat);
    shank.rotation.z = Math.PI / 2;
    shank.position.set(startX + headH + shankL / 2, axisY, 0);
    shank.castShadow = true;
    shank.receiveShadow = true;
    group.add(shank);

    for (let i = 0; i < 8; i++) {
      const tRing = new THREE.Mesh(new THREE.TorusGeometry(shankR * 1.02, shankR * 0.055, 8, 24), steelMat);
      tRing.rotation.y = Math.PI / 2;
      tRing.position.set(startX + headH + shankL * (0.36 + i * 0.08), axisY, 0);
      group.add(tRing);
    }
  } else if (template === 'pin') {
    // Cylindrical dowel pin with subtle chamfered ends lying horizontally
    const maxDim = Math.max(safeId, safeW, 10);
    const pinR = Math.max(0.22, Math.min(0.55, (safeId / 2) * (3.2 / maxDim)));
    const pinL = Math.max(1.6, Math.min(3.0, safeW * (2.6 / maxDim)));
    const axisY = pinR + 0.06;

    const body = new THREE.Mesh(new THREE.CylinderGeometry(pinR, pinR, pinL * 0.88, 32), chromeMat);
    body.rotation.z = Math.PI / 2;
    body.position.set(0, axisY, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const capL = new THREE.Mesh(new THREE.CylinderGeometry(pinR * 0.78, pinR, pinL * 0.06, 32), steelMat);
    capL.rotation.z = Math.PI / 2;
    capL.position.set(-pinL * 0.47, axisY, 0);
    group.add(capL);

    const capR = new THREE.Mesh(new THREE.CylinderGeometry(pinR, pinR * 0.78, pinL * 0.06, 32), steelMat);
    capR.rotation.z = Math.PI / 2;
    capR.position.set(pinL * 0.47, axisY, 0);
    group.add(capR);
  } else if (template === 'box_filter') {
    // Rectangular framed box / pleated filter or carbon brush block
    const maxDim = Math.max(safeId, safeOd, safeW, 1);
    const bx = Math.max(0.6, (safeOd / maxDim) * 2.8);
    const bz = Math.max(0.6, (safeId / maxDim) * 2.8);
    const by = Math.max(0.32, (safeW / maxDim) * 2.2);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.72 });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85, metalness: 0.04 });
    const outer = new THREE.Mesh(new THREE.BoxGeometry(bx, by, bz), frameMat);
    outer.position.y = by / 2;
    outer.castShadow = true;
    outer.receiveShadow = true;
    group.add(outer);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(bx * 0.88, by * 1.03, bz * 0.88), coreMat);
    inner.position.y = by / 2;
    group.add(inner);
    const pleats = 8;
    for (let i = 0; i < pleats; i++) {
      const x = -bx * 0.38 + (i / (pleats - 1)) * (bx * 0.76);
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(bx * 0.04, by * 1.06, bz * 0.84), accentMat);
      ridge.position.set(x, by / 2, 0);
      group.add(ridge);
    }
  } else if (template === 'heater') {
    // Cartridge heater cylinder with braided lead wires
    const len = 2.8;
    const rad = Math.max(0.18, Math.min(0.45, safeId / 30));
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 32), chromeMat);
    tube.rotation.z = Math.PI / 2;
    tube.position.y = rad + 0.05;
    tube.castShadow = true;
    group.add(tube);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.02, rad * 1.02, 0.22, 32), brassMat);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(-len / 2 + 0.11, rad + 0.05, 0);
    group.add(cap);
    [-0.08, 0.08].forEach((zOff, idx) => {
      const leadCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-len / 2, rad + 0.05, zOff),
        new THREE.Vector3(-len / 2 - 0.5, rad + 0.12, zOff * 1.4),
        new THREE.Vector3(-len / 2 - 0.9, rad - 0.05, zOff * 2.1),
      ]);
      const lead = new THREE.Mesh(
        new THREE.TubeGeometry(leadCurve, 16, 0.035, 8, false),
        new THREE.MeshStandardMaterial({ color: idx === 0 ? 0xdc2626 : 0x1e293b, roughness: 0.7 }),
      );
      group.add(lead);
    });
  } else if (template === 'disc') {
    // Thin grinding / cutting wheel disc with steel arbor ring
    const discH = Math.max(0.06, Math.min(0.26, h));
    const shape = new THREE.Shape();
    shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const ext = new THREE.ExtrudeGeometry(shape, { depth: discH, bevelEnabled: false });
    ext.rotateX(-Math.PI / 2);
    const wheel = new THREE.Mesh(ext, new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92, metalness: 0.1 }));
    wheel.castShadow = true;
    wheel.receiveShadow = true;
    group.add(wheel);
    const arbor = new THREE.Mesh(new THREE.RingGeometry(rIn, rIn + (rOut - rIn) * 0.16, 40).rotateX(-Math.PI / 2), steelMat);
    arbor.position.y = discH + 0.005;
    group.add(arbor);
  } else if (template === 'cable') {
    // Cutaway multi-core insulated cable
    const len = 2.6;
    const jacketR = 0.65;
    const cores = Math.max(1, Math.min(5, Math.round(safeW)));
    const jacket = new THREE.Mesh(new THREE.CylinderGeometry(jacketR, jacketR, len * 0.72, 36), rubberMat);
    jacket.rotation.z = Math.PI / 2;
    jacket.position.set(-len * 0.14, jacketR + 0.02, 0);
    jacket.castShadow = true;
    group.add(jacket);
    const coreColors = [0x2563eb, 0x92400e, 0xeab308, 0x475569, 0x16a34a];
    for (let i = 0; i < cores; i++) {
      const ang = (i / cores) * Math.PI * 2;
      const dist = cores === 1 ? 0 : jacketR * 0.42;
      const cr = cores === 1 ? jacketR * 0.55 : jacketR * 0.25;
      const ins = new THREE.Mesh(
        new THREE.CylinderGeometry(cr, cr, len * 0.28, 20),
        new THREE.MeshStandardMaterial({ color: coreColors[i % coreColors.length], roughness: 0.55 }),
      );
      ins.rotation.z = Math.PI / 2;
      ins.position.set(len * 0.28, jacketR + 0.02 + Math.sin(ang) * dist, Math.cos(ang) * dist);
      group.add(ins);
      const cu = new THREE.Mesh(new THREE.CylinderGeometry(cr * 0.55, cr * 0.55, len * 0.14, 16), brassMat);
      cu.rotation.z = Math.PI / 2;
      cu.position.set(len * 0.46, jacketR + 0.02 + Math.sin(ang) * dist, Math.cos(ang) * dist);
      group.add(cu);
    }
  } else {
    // Generic custom hollow cylinder ring
    const shape = new THREE.Shape();
    shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const ext = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
    ext.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(ext, accentMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  return group;
}

export const Part3DViewer: React.FC<Part3DViewerProps> = ({
  template,
  bearingVariant = 'deep_groove',
  idMm,
  odMm,
  widthMm,
  isDark,
  scaleValue = null,
  scaleLabel = 'Auto',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const stateRef = useRef<{
    scene?: THREE.Scene;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    partGroup?: THREE.Group;
    requestRender?: () => void;
    bgColor?: THREE.Color;
  }>({});

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    setWebglError(null);

    const width = Math.max(200, mount.clientWidth);
    const height = Math.max(220, mount.clientHeight);

    const scene = new THREE.Scene();
    const bgHex = isDark ? 0x0f172a : 0xf1f5f9;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 9, 20);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(3.2, 2.5, 4.1);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(
        'Pratinjau 3D tidak tersedia pada browser atau perangkat ini (WebGL nonaktif). Gunakan tampilan skema 2D.',
      );
      return;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglError(
        'Koneksi grafis 3D terputus sementara. Tutup lalu buka kembali mode 3D, atau gunakan skema 2D.',
      );
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    // Balanced warm key + cool hemi fill + subtle rim light
    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
    keyLight.position.set(4, 6, 4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const hemi = new THREE.HemisphereLight(0xc7dcff, 0x334155, 1.0);
    scene.add(hemi);

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.9);
    rim.position.set(-4, 2, -4);
    scene.add(rim);

    // Ground disc for contact shadow grounding
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(6, 48),
      new THREE.MeshStandardMaterial({
        color: isDark ? 0x1e293b : 0xe2e8f0,
        roughness: 0.9,
        metalness: 0.05,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(6, 12, 0x64748b, 0x94a3b8);
    grid.position.y = -0.015;
    (grid.material as THREE.Material).opacity = 0.25;
    (grid.material as THREE.Material).transparent = true;
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.35, 0);
    controls.minDistance = 0.8;
    controls.maxDistance = 30;
    controls.update();

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    controls.addEventListener('change', requestRender);

    const initialGroup = buildPartGroup(template, idMm, odMm, widthMm, scaleValue, bearingVariant);
    scene.add(initialGroup);

    stateRef.current = { scene, camera, controls, partGroup: initialGroup, requestRender };
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    const ro = new ResizeObserver(() => {
      if (!mount || disposed) return;
      const w = Math.max(200, mount.clientWidth);
      const h = Math.max(220, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(mount);

    return () => {
      disposed = true;
      ro.disconnect();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.dispose();
      if (stateRef.current.partGroup) {
        stateRef.current.partGroup.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.geometry.dispose();
            if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
            else m.material.dispose();
          }
        });
      }
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false);
      envTarget.dispose();
      scene.environment = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
      stateRef.current = {};
    };
  }, [isDark]);

  // Update 3D geometry live when dimensions, part type, or scale ratio change
  useEffect(() => {
    const { scene, camera, controls, partGroup, requestRender } = stateRef.current;
    if (!scene || !requestRender) return;
    if (partGroup) {
      scene.remove(partGroup);
      partGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
    }
    const nextGroup = buildPartGroup(template, idMm, odMm, widthMm, scaleValue, bearingVariant);
    scene.add(nextGroup);
    stateRef.current.partGroup = nextGroup;
    // Reset camera framing when user picks Auto Fit so it cleanly fills the viewport
    if (!scaleValue && camera && controls) {
      camera.position.set(3.2, 2.5, 4.1);
      controls.target.set(0, 0.35, 0);
      controls.update();
    }
    requestRender();
  }, [template, bearingVariant, idMm, odMm, widthMm, scaleValue]);

  return (
    <div className="relative h-64 w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 sm:h-72">
      <div ref={mountRef} className="h-full w-full" />
      {webglError ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100/95 p-4 text-center dark:bg-slate-900/95">
          <p className="max-w-xs text-xs font-medium text-slate-700 dark:text-slate-200">
            {webglError}
          </p>
        </div>
      ) : (
        <>
          <div className="pointer-events-none absolute left-2 top-2 rounded bg-slate-900/75 px-2 py-0.5 font-mono text-[10px] font-medium text-white">
            Skala: {scaleLabel} · OD {odMm} mm
          </div>
          <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-slate-900/75 px-2 py-0.5 text-[10px] font-medium text-white">
            Seret untuk putar · Scroll/pinch untuk zoom (3D Offline)
          </div>
        </>
      )}
    </div>
  );
};
