import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RotateCcw, Eye, Video, Compass } from 'lucide-react';
import type { BallEvent, MatchScorecard } from '../types';

type CameraPreset = 'broadcast' | 'orbit' | 'aerial';

interface Stadium3DProps {
  match: MatchScorecard;
  latestBall: BallEvent | null;
}

const TEAM_COLORS: Record<string, number> = {
  IND: 0x1d4ed8,
  INDW: 0x2563eb,
  AUS: 0xeab308,
  AUSW: 0xfacc15,
  ENG: 0xdc2626,
  SA: 0x15803d,
  PAK: 0x16a34a,
  NZ: 0x27272a,
  SL: 0x1e40af,
  BAN: 0x047857,
  MI: 0x0284c7,
  CSK: 0xf59e0b,
  WI: 0x7f1d1d,
};

function createFieldTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  // Base deep lush turf
  ctx.fillStyle = '#0f5c35';
  ctx.fillRect(0, 0, size, size);

  // Concentric mowed rings
  const rings = 12;
  for (let i = rings; i >= 1; i--) {
    ctx.beginPath();
    ctx.arc(c, c, (i / rings) * (c - 12), 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#11683c' : '#0d5330';
    ctx.fill();
  }

  // Subtle radial mow sheen
  ctx.save();
  ctx.translate(c, c);
  for (let i = 0; i < 24; i++) {
    ctx.rotate(Math.PI / 12);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(-20, 0, 40, c);
  }
  ctx.restore();

  // 30-yard inner fielding circle (dashed white)
  ctx.save();
  ctx.strokeStyle = 'rgba(240, 253, 244, 0.72)';
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 14]);
  ctx.beginPath();
  ctx.arc(c, c, c * 0.46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Boundary inner line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(c, c, c - 26, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createPitchTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c9b086';
  ctx.fillRect(0, 0, w, h);

  // Wear patches near good length & creases
  const grad1 = ctx.createRadialGradient(w / 2, h * 0.22, 10, w / 2, h * 0.22, 95);
  grad1.addColorStop(0, 'rgba(130, 95, 58, 0.45)');
  grad1.addColorStop(1, 'rgba(130, 95, 58, 0)');
  ctx.fillStyle = grad1;
  ctx.fillRect(0, 0, w, h);

  const grad2 = ctx.createRadialGradient(w / 2, h * 0.78, 10, w / 2, h * 0.78, 95);
  grad2.addColorStop(0, 'rgba(130, 95, 58, 0.45)');
  grad2.addColorStop(1, 'rgba(130, 95, 58, 0)');
  ctx.fillStyle = grad2;
  ctx.fillRect(0, 0, w, h);

  // White creases
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  // Top (bowler) end
  ctx.beginPath();
  ctx.moveTo(20, 120);
  ctx.lineTo(w - 20, 120);
  ctx.moveTo(35, 80);
  ctx.lineTo(w - 35, 80);
  ctx.moveTo(35, 80);
  ctx.lineTo(35, 165);
  ctx.moveTo(w - 35, 80);
  ctx.lineTo(w - 35, 165);
  // Bottom (striker) end
  ctx.moveTo(20, h - 120);
  ctx.lineTo(w - 20, h - 120);
  ctx.moveTo(35, h - 80);
  ctx.lineTo(w - 35, h - 80);
  ctx.moveTo(35, h - 80);
  ctx.lineTo(35, h - 165);
  ctx.moveTo(w - 35, h - 80);
  ctx.lineTo(w - 35, h - 165);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPlayerFigure(color: number, isBatter: boolean): THREE.Group {
  const g = new THREE.Group();
  const jerseyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.6 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: isBatter ? color : 0x0f172a, roughness: 0.35, metalness: 0.25 });

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.18, 0.16, 1.1, 10);
  const leftLeg = new THREE.Mesh(legGeo, isBatter ? padMat : jerseyMat);
  leftLeg.position.set(-0.22, 0.55, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, isBatter ? padMat : jerseyMat);
  rightLeg.position.set(0.22, 0.55, 0);
  rightLeg.castShadow = true;

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.05, 0.42), jerseyMat);
  torso.position.set(0, 1.6, 0);
  torso.castShadow = true;

  // Head / Helmet
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), helmetMat);
  head.position.set(0, 2.42, 0);
  head.castShadow = true;

  g.add(leftLeg, rightLeg, torso, head);

  if (isBatter) {
    const bat = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.15, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xe6c79c, roughness: 0.5 })
    );
    bat.position.set(0.42, 0.95, 0.28);
    bat.rotation.z = -0.35;
    bat.rotation.x = 0.25;
    bat.castShadow = true;
    g.add(bat);
  }

  return g;
}

function buildStumps(zPos: number): {
  group: THREE.Group;
  pieces: Array<{ mesh: THREE.Mesh; homePos: THREE.Vector3; homeRot: THREE.Euler; vel: THREE.Vector3; angVel: THREE.Vector3 }>;
} {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.55, emissive: 0x3b2c0a, emissiveIntensity: 0.15 });
  const bailMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, emissive: 0xef4444, emissiveIntensity: 0.2 });

  const pieces: Array<{ mesh: THREE.Mesh; homePos: THREE.Vector3; homeRot: THREE.Euler; vel: THREE.Vector3; angVel: THREE.Vector3 }> = [];
  const xs = [-0.28, 0, 0.28];
  xs.forEach((x, idx) => {
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 1.05, 8), woodMat);
    const homePos = new THREE.Vector3(x, 0.525, zPos);
    stump.position.copy(homePos);
    stump.castShadow = true;
    group.add(stump);
    pieces.push({
      mesh: stump,
      homePos: homePos.clone(),
      homeRot: stump.rotation.clone(),
      vel: new THREE.Vector3((idx - 1) * 3.8, 3.8 + idx * 0.6, 5.5 + idx),
      angVel: new THREE.Vector3(6 + idx, 3, (idx - 1) * 7),
    });
  });

  [-0.14, 0.14].forEach((x, idx) => {
    const bail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.26, 6), bailMat);
    const homePos = new THREE.Vector3(x, 1.07, zPos);
    bail.position.copy(homePos);
    bail.rotation.z = Math.PI / 2;
    group.add(bail);
    pieces.push({
      mesh: bail,
      homePos: homePos.clone(),
      homeRot: bail.rotation.clone(),
      vel: new THREE.Vector3((idx === 0 ? -1 : 1) * 4.5, 6.2, 6.5),
      angVel: new THREE.Vector3(10, 9, -8),
    });
  });

  return { group, pieces };
}

export function Stadium3D({ match, latestBall }: Stadium3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [preset, setPreset] = useState<CameraPreset>('broadcast');
  const [webglError, setWebglError] = useState(false);
  const [activeShotLabel, setActiveShotLabel] = useState<string>('Ready for next delivery');

  const presetRef = useRef<CameraPreset>('broadcast');
  presetRef.current = preset;

  const triggerBallRef = useRef<((ball: BallEvent) => void) | null>(null);
  const lastAnimatedSeqRef = useRef<number>(-1);
  const teamColorsRef = useRef({ bat: 0x1d4ed8, bowl: 0xeab308 });

  useEffect(() => {
    const batColor = TEAM_COLORS[match.battingTeam] || 0x1d4ed8;
    const bowlColor = TEAM_COLORS[match.bowlingTeam] || 0xeab308;
    teamColorsRef.current = { bat: batColor, bowl: bowlColor };
  }, [match.battingTeam, match.bowlingTeam]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 340;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040d0a);
    scene.fog = new THREE.FogExp2(0x05110d, 0.0085);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 260);
    camera.position.set(14, 15, 28);

    // Lighting — lush night stadium ambience + warm floodlights
    const hemiLight = new THREE.HemisphereLight(0x86efac, 0x052e16, 0.72);
    scene.add(hemiLight);

    const mainDir = new THREE.DirectionalLight(0xfffbeb, 1.35);
    mainDir.position.set(22, 38, 18);
    mainDir.castShadow = true;
    mainDir.shadow.mapSize.set(1024, 1024);
    mainDir.shadow.camera.near = 5;
    mainDir.shadow.camera.far = 110;
    const sd = 42;
    mainDir.shadow.camera.left = -sd;
    mainDir.shadow.camera.right = sd;
    mainDir.shadow.camera.top = sd;
    mainDir.shadow.camera.bottom = -sd;
    scene.add(mainDir);

    const rimLight = new THREE.PointLight(0x38bdf8, 60, 120, 1.5);
    rimLight.position.set(-30, 22, -26);
    scene.add(rimLight);

    // Ground surrounding stadium
    const outerGround = new THREE.Mesh(
      new THREE.CircleGeometry(130, 48),
      new THREE.MeshStandardMaterial({ color: 0x040c09, roughness: 1 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.15;
    scene.add(outerGround);

    // Outfield turf
    const fieldTex = createFieldTexture();
    const field = new THREE.Mesh(
      new THREE.CircleGeometry(38, 64),
      new THREE.MeshStandardMaterial({ map: fieldTex, roughness: 0.88, metalness: 0.02 })
    );
    field.rotation.x = -Math.PI / 2;
    field.receiveShadow = true;
    scene.add(field);

    // White boundary rope
    const rope = new THREE.Mesh(
      new THREE.TorusGeometry(36.2, 0.22, 8, 96),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x10b981, emissiveIntensity: 0.2 })
    );
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.14;
    scene.add(rope);

    // Stadium bowl stands (3 glowing tiers)
    const tierConfigs = [
      { r: 41.5, h: 4.5, y: 2.1, color: 0x0e211a },
      { r: 46.5, h: 5.5, y: 5.8, color: 0x0b1914 },
      { r: 51.5, h: 6.2, y: 10.2, color: 0x091310 },
    ];
    tierConfigs.forEach((tc, idx) => {
      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(tc.r + 3.2, tc.r, tc.h, 64, 1, true),
        new THREE.MeshStandardMaterial({
          color: tc.color,
          side: THREE.DoubleSide,
          roughness: 0.9,
        })
      );
      stand.position.y = tc.y;
      scene.add(stand);

      // LED ribbon strip
      const ledColor = idx === 0 ? 0x10b981 : idx === 1 ? 0x0ea5e9 : 0xf59e0b;
      const led = new THREE.Mesh(
        new THREE.TorusGeometry(tc.r + 0.1, 0.14, 6, 72),
        new THREE.MeshBasicMaterial({ color: ledColor })
      );
      led.rotation.x = Math.PI / 2;
      led.position.y = tc.y - tc.h * 0.45;
      scene.add(led);
    });

    // Stadium roof halo
    const roof = new THREE.Mesh(
      new THREE.TorusGeometry(54, 1.3, 10, 72),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.4, metalness: 0.65 })
    );
    roof.rotation.x = Math.PI / 2;
    roof.position.y = 14.2;
    scene.add(roof);

    // 4 Floodlight Towers
    const towerAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    towerAngles.forEach((ang) => {
      const tx = Math.cos(ang) * 53;
      const tz = Math.sin(ang) * 53;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 28, 10), poleMat);
      pole.position.set(tx, 14, tz);
      scene.add(pole);

      const bank = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.2, 0.8), glowMat);
      bank.position.set(tx, 27.5, tz);
      bank.lookAt(0, 0, 0);
      scene.add(bank);

      const floodLight = new THREE.PointLight(0xfef3c7, 85, 95, 1.4);
      floodLight.position.set(tx * 0.88, 25, tz * 0.88);
      scene.add(floodLight);
    });

    // 22-yard cricket pitch
    const pitchTex = createPitchTexture();
    const pitch = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.08, 21.5),
      new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.92 })
    );
    pitch.position.y = 0.02;
    pitch.receiveShadow = true;
    scene.add(pitch);

    // Stumps at both ends
    const bowlerStumps = buildStumps(-9.2);
    const strikerStumps = buildStumps(9.2);
    scene.add(bowlerStumps.group, strikerStumps.group);

    // Minimalist 3D Players
    const batter = buildPlayerFigure(teamColorsRef.current.bat, true);
    batter.position.set(0.55, 0, 8.2);
    batter.rotation.y = Math.PI;
    scene.add(batter);

    const bowler = buildPlayerFigure(teamColorsRef.current.bowl, false);
    bowler.position.set(-0.75, 0, -10.8);
    scene.add(bowler);

    const nonStriker = buildPlayerFigure(teamColorsRef.current.bat, true);
    nonStriker.position.set(1.1, 0, -8.3);
    scene.add(nonStriker);

    // Cricket Ball
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 16, 16),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.15,
      })
    );
    ballMesh.castShadow = true;
    ballMesh.position.set(-0.6, 1.9, -10.2);
    scene.add(ballMesh);

    // Trajectory trail line
    const trailMax = 64;
    const trailPositions = new Float32Array(trailMax * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    const trailMat = new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9 });
    const trailLine = new THREE.Line(trailGeo, trailMat);
    scene.add(trailLine);

    // Impact ring shockwave
    const ringGeo = new THREE.RingGeometry(0.6, 1.25, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.22;
    scene.add(ringMesh);

    // Celebration particles (for SIX / FOUR / WICKET)
    const particleCount = 60;
    const pPositions = new Float32Array(particleCount * 3);
    const pVelocities: THREE.Vector3[] = [];
    for (let i = 0; i < particleCount; i++) pVelocities.push(new THREE.Vector3());
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xfbbf24, size: 0.55, transparent: true, opacity: 0 });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // Animation State
    let animStart = 0;
    let animating = false;
    let activeOutcome: 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'wide' = 'dot';
    let shotAngle = 0.3;
    let stumpHit = false;
    let stumpHitTime = 0;
    let trailCount = 0;
    let burstActive = false;
    let burstStart = 0;

    function resetStumps() {
      stumpHit = false;
      strikerStumps.pieces.forEach((p) => {
        p.mesh.position.copy(p.homePos);
        p.mesh.rotation.copy(p.homeRot);
      });
    }

    function launchBurst(origin: THREE.Vector3, colorHex: number) {
      burstActive = true;
      burstStart = performance.now();
      pMat.color.setHex(colorHex);
      pMat.opacity = 1;
      for (let i = 0; i < particleCount; i++) {
        pPositions[i * 3] = origin.x;
        pPositions[i * 3 + 1] = origin.y;
        pPositions[i * 3 + 2] = origin.z;
        const theta = Math.random() * Math.PI * 2;
        const speed = 4 + Math.random() * 10;
        pVelocities[i].set(Math.cos(theta) * speed, 4 + Math.random() * 11, Math.sin(theta) * speed);
      }
      pGeo.attributes.position.needsUpdate = true;
    }

    function triggerBall(ball: BallEvent) {
      resetStumps();
      trailCount = 0;
      trailPositions.fill(0);
      trailGeo.setDrawRange(0, 0);
      ringMat.opacity = 0;
      burstActive = false;
      pMat.opacity = 0;

      if (ball.isWicket) {
        activeOutcome = 'wicket';
        trailMat.color.setHex(0xef4444);
        setActiveShotLabel(`WICKET! ${ball.bowler} bowls ${ball.dismissedBatsman || ball.batsman}`);
      } else if (ball.runsBat === 6) {
        activeOutcome = 'six';
        trailMat.color.setHex(0xfbbf24);
        setActiveShotLabel(`MASSIVE SIX! ${ball.batsman} clears the ropes`);
      } else if (ball.runsBat === 4) {
        activeOutcome = 'four';
        trailMat.color.setHex(0x38bdf8);
        setActiveShotLabel(`FOUR! ${ball.batsman} crunches it to the fence`);
      } else if (ball.extraType === 'wide') {
        activeOutcome = 'wide';
        trailMat.color.setHex(0xf59e0b);
        setActiveShotLabel(`WIDE! ${ball.bowler} drifts down leg side`);
      } else if (ball.totalRuns > 0) {
        activeOutcome = 'run';
        trailMat.color.setHex(0x34d399);
        setActiveShotLabel(`${ball.label} run(s) — ${ball.batsman} works it into the gap`);
      } else {
        activeOutcome = 'dot';
        trailMat.color.setHex(0xe2e8f0);
        setActiveShotLabel(`Dot ball — tight line from ${ball.bowler}`);
      }

      // Vary shot direction deterministically per delivery seq
      const dirs = [-0.95, -0.5, 0.25, 0.72, -1.35, 1.15];
      shotAngle = dirs[ball.seq % dirs.length];
      animStart = performance.now();
      animating = true;
    }

    triggerBallRef.current = triggerBall;

    // Interactive Orbit Controls (pointer drag + wheel zoom)
    let yaw = 0.35;
    let pitchAngle = 0.44;
    let distance = 32;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      yaw -= dx * 0.008;
      pitchAngle = Math.max(0.16, Math.min(1.28, pitchAngle + dy * 0.006));
    };
    const onPointerUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      distance = Math.max(15, Math.min(62, distance + e.deltaY * 0.03));
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    // Resize observer
    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 340;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Main render loop
    let rafId = 0;
    const desiredCamPos = new THREE.Vector3();
    const lookTarget = new THREE.Vector3(0, 1.4, 2.5);

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);

      // Camera preset positioning
      if (!dragging) {
        if (presetRef.current === 'orbit') {
          yaw += 0.004;
          pitchAngle += (0.52 - pitchAngle) * 0.03;
          distance += (44 - distance) * 0.03;
        } else if (presetRef.current === 'aerial') {
          pitchAngle += (1.18 - pitchAngle) * 0.04;
          distance += (48 - distance) * 0.04;
        }
      }

      desiredCamPos.set(
        Math.sin(yaw) * Math.cos(pitchAngle) * distance,
        Math.sin(pitchAngle) * distance,
        Math.cos(yaw) * Math.cos(pitchAngle) * distance
      );
      camera.position.lerp(desiredCamPos, dragging ? 0.35 : 0.08);
      camera.lookAt(lookTarget);

      // Ball delivery + shot animation
      if (animating) {
        const elapsed = (now - animStart) / 1000;
        const deliveryEnd = 0.72;
        const shotEnd = activeOutcome === 'six' ? 2.55 : activeOutcome === 'four' ? 2.1 : 1.7;

        const pos = new THREE.Vector3();
        if (elapsed <= deliveryEnd) {
          const t = elapsed / deliveryEnd;
          if (t < 0.62) {
            const bt = t / 0.62;
            pos.set(-0.6 + 0.6 * bt, 2.1 * (1 - bt) + 0.28, -10.2 + 15.8 * bt);
          } else {
            const bt = (t - 0.62) / 0.38;
            const bounceX = activeOutcome === 'wide' ? -2.2 * bt : 0.1 * bt;
            pos.set(bounceX, 0.28 + Math.sin(bt * Math.PI * 0.7) * 0.95, 5.6 + 3.4 * bt);
          }
        } else if (elapsed <= shotEnd) {
          const st = (elapsed - deliveryEnd) / (shotEnd - deliveryEnd);
          if (activeOutcome === 'wicket') {
            if (!stumpHit) {
              stumpHit = true;
              stumpHitTime = now;
              ringMesh.position.set(0, 0.22, 9.2);
              ringMat.color.setHex(0xef4444);
              ringMat.opacity = 0.9;
              launchBurst(new THREE.Vector3(0, 1.1, 9.2), 0xef4444);
            }
            pos.set(0.5 * st, 0.9 + Math.sin(st * Math.PI) * 1.1, 9.0 + st * 4.0);
          } else if (activeOutcome === 'wide') {
            pos.set(-2.2 - st * 1.8, Math.max(0.26, 0.8 * (1 - st)), 9.0 + st * 6.5);
          } else if (activeOutcome === 'six') {
            const dist = st * 43;
            const arcY = 1.0 + Math.sin(st * Math.PI) * 19.5;
            pos.set(Math.sin(shotAngle) * dist, arcY, 8.8 - Math.cos(shotAngle) * dist);
            if (st > 0.85 && !burstActive) {
              ringMesh.position.set(Math.sin(shotAngle) * 36.2, 0.25, 8.8 - Math.cos(shotAngle) * 36.2);
              ringMat.color.setHex(0xfbbf24);
              ringMat.opacity = 0.9;
              launchBurst(pos.clone(), 0xfbbf24);
            }
          } else if (activeOutcome === 'four') {
            const dist = st * 36.5;
            const bounce = Math.abs(Math.sin(st * Math.PI * 3.5)) * (1 - st) * 1.8;
            pos.set(Math.sin(shotAngle) * dist, 0.28 + bounce, 8.8 - Math.cos(shotAngle) * dist);
            if (st > 0.92 && !burstActive) {
              ringMesh.position.set(pos.x, 0.25, pos.z);
              ringMat.color.setHex(0x38bdf8);
              ringMat.opacity = 0.92;
              launchBurst(new THREE.Vector3(pos.x, 0.8, pos.z), 0x38bdf8);
            }
          } else if (activeOutcome === 'run') {
            const dist = st * 21;
            const bounce = Math.abs(Math.sin(st * Math.PI * 2.5)) * (1 - st) * 1.2;
            pos.set(Math.sin(shotAngle) * dist, 0.28 + bounce, 8.8 - Math.cos(shotAngle) * dist);
          } else {
            const dist = st * 7;
            pos.set(Math.sin(shotAngle) * dist, 0.28 + (1 - st) * 0.4, 8.8 - Math.cos(shotAngle) * dist);
          }
        } else {
          animating = false;
          pos.copy(ballMesh.position);
        }

        ballMesh.position.copy(pos);
        if (trailCount < trailMax) {
          trailPositions[trailCount * 3] = pos.x;
          trailPositions[trailCount * 3 + 1] = pos.y;
          trailPositions[trailCount * 3 + 2] = pos.z;
          trailCount += 1;
          trailGeo.attributes.position.needsUpdate = true;
          trailGeo.setDrawRange(0, trailCount);
        }
      }

      // Flying stumps physics on WICKET
      if (stumpHit) {
        const dt = Math.min(1.6, (now - stumpHitTime) / 1000);
        strikerStumps.pieces.forEach((p) => {
          const x = p.homePos.x + p.vel.x * dt;
          const y = Math.max(0.1, p.homePos.y + p.vel.y * dt - 6.8 * dt * dt);
          const z = p.homePos.z + p.vel.z * dt;
          p.mesh.position.set(x, y, z);
          p.mesh.rotation.set(
            p.homeRot.x + p.angVel.x * dt,
            p.homeRot.y + p.angVel.y * dt,
            p.homeRot.z + p.angVel.z * dt
          );
        });
      }

      // Shockwave ring expansion
      if (ringMat.opacity > 0.01) {
        const s = 1 + (1 - ringMat.opacity) * 8;
        ringMesh.scale.set(s, s, 1);
        ringMat.opacity *= 0.94;
      }

      // Celebration fireworks particles
      if (burstActive) {
        const bt = (now - burstStart) / 1000;
        if (bt > 1.8) {
          burstActive = false;
          pMat.opacity = 0;
        } else {
          pMat.opacity = Math.max(0, 1 - bt / 1.8);
          for (let i = 0; i < particleCount; i++) {
            pPositions[i * 3] += pVelocities[i].x * 0.016;
            pPositions[i * 3 + 1] += (pVelocities[i].y - 9.8 * bt) * 0.016;
            pPositions[i * 3 + 2] += pVelocities[i].z * 0.016;
          }
          pGeo.attributes.position.needsUpdate = true;
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      fieldTex.dispose();
      pitchTex.dispose();
      renderer.dispose();
    };
  }, []);

  // Automatically animate every new live delivery in 3D!
  useEffect(() => {
    if (!latestBall) return;
    if (latestBall.seq === lastAnimatedSeqRef.current) return;
    lastAnimatedSeqRef.current = latestBall.seq;
    triggerBallRef.current?.(latestBall);
  }, [latestBall]);

  if (webglError) {
    return (
      <div className="card-block empty-state">
        <p>3D Stadium requires WebGL, which is disabled in this browser.</p>
      </div>
    );
  }

  return (
    <div className="stadium3d-stage">
      <div className="stadium3d-controls">
        <span className="stadium3d-mode-label">CAMERA</span>
        <div className="hud-cam-group" role="group" aria-label="3D camera angle">
          <button
            type="button"
            className={preset === 'broadcast' ? 'active' : ''}
            onClick={() => setPreset('broadcast')}
            title="Broadcast camera"
          >
            <Video size={13} /> Broadcast
          </button>
          <button
            type="button"
            className={preset === 'orbit' ? 'active' : ''}
            onClick={() => setPreset('orbit')}
            title="Auto-orbit stadium"
          >
            <Compass size={13} /> Orbit
          </button>
          <button
            type="button"
            className={preset === 'aerial' ? 'active' : ''}
            onClick={() => setPreset('aerial')}
            title="Aerial wagon-wheel view"
          >
            <Eye size={13} /> Aerial
          </button>
        </div>
      </div>

      <section className="stadium3d-card" aria-label="Interactive 3D cricket stadium">
        <div className="stadium3d-canvas" ref={containerRef} />

        <div className="stadium3d-hud-bottom">
          <div className="hud-shot-caption">{activeShotLabel}</div>
          <div className="hud-actions">
            <span className="hud-hint">Drag to rotate • Scroll to zoom</span>
            {latestBall && (
              <button
                type="button"
                className="hud-replay-btn"
                onClick={() => triggerBallRef.current?.(latestBall)}
              >
                <RotateCcw size={12} /> Replay Ball
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
