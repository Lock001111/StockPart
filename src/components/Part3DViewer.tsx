import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { DimTemplate } from '../types';

interface Part3DViewerProps {
  template: DimTemplate;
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
    const raceThick = radialW * 0.26;
    const ballR = Math.min(radialW * 0.26, h * 0.34);

    // Outer race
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

    // Inner race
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

    // Balls using InstancedMesh per Three.js skill directives
    const ballCount = Math.max(7, Math.min(18, Math.floor((2 * Math.PI * pitchR) / (ballR * 2.55))));
    const ballGeo = new THREE.SphereGeometry(ballR, 20, 16);
    const balls = new THREE.InstancedMesh(ballGeo, chromeMat, ballCount);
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

    // Brass cage ring
    const cageGeo = new THREE.TorusGeometry(pitchR, Math.max(0.015, ballR * 0.18), 8, 64);
    cageGeo.rotateX(Math.PI / 2);
    const cage = new THREE.Mesh(cageGeo, brassMat);
    cage.position.y = h / 2;
    group.add(cage);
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
  idMm,
  odMm,
  widthMm,
  isDark,
  scaleValue = null,
  scaleLabel = 'Auto',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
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

    const width = Math.max(200, mount.clientWidth);
    const height = Math.max(220, mount.clientHeight);

    const scene = new THREE.Scene();
    const bgHex = isDark ? 0x0f172a : 0xf1f5f9;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 9, 20);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(3.2, 2.5, 4.1);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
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

    const initialGroup = buildPartGroup(template, idMm, odMm, widthMm, scaleValue);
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
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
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
    const nextGroup = buildPartGroup(template, idMm, odMm, widthMm, scaleValue);
    scene.add(nextGroup);
    stateRef.current.partGroup = nextGroup;
    // Reset camera framing when user picks Auto Fit so it cleanly fills the viewport
    if (!scaleValue && camera && controls) {
      camera.position.set(3.2, 2.5, 4.1);
      controls.target.set(0, 0.35, 0);
      controls.update();
    }
    requestRender();
  }, [template, idMm, odMm, widthMm, scaleValue]);

  return (
    <div className="relative h-64 w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 sm:h-72">
      <div ref={mountRef} className="h-full w-full" />
      <div className="pointer-events-none absolute left-2 top-2 rounded bg-slate-900/75 px-2 py-0.5 font-mono text-[10px] font-medium text-white">
        Skala: {scaleLabel} · OD {odMm} mm
      </div>
      <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-slate-900/75 px-2 py-0.5 text-[10px] font-medium text-white">
        Seret untuk putar · Scroll/pinch untuk zoom (3D Offline)
      </div>
    </div>
  );
};
