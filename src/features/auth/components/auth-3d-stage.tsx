import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "@/features/landing/hooks/use-reduced-motion";

const COLORS = {
  primaryDark: 0x8b5cf6,
  primaryLight: 0x7c3aed,
  lavender: 0xc4b5fd,
  emerald: 0x10b981,
  rose: 0xf43f5e,
  amber: 0xf59e0b,
  slateDark: 0x94a3b8,
  slateLight: 0x64748b,
} as const;

/** Full-screen transparent Three.js WebGL background for /login and /register.
 *  Sculpts translucent/wireframe 3D geometry, tilted orbital rings, and outer
 *  depth particles cleanly around the centered login-03 card. */
export function Auth3DStage() {
  const mountRef = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const reducedMotionRef = useRef(reducedMotion);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let cancelled = false;
    let rafId = 0;
    let cleanupFn: (() => void) | null = null;

    async function initThree() {
      try {
        const THREE = await import("three");
        if (cancelled || !mount) return;

        const width = Math.max(mount.clientWidth, 320);
        const height = Math.max(mount.clientHeight, 320);

        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        renderer.setClearColor(0x000000, 0);
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        renderer.domElement.style.display = "block";

        mount.innerHTML = "";
        mount.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
        camera.position.set(0, 0, 9.5);

        const ambientLight = new THREE.AmbientLight(0xffffff, 1.1);
        const keyLight = new THREE.DirectionalLight(0xffffff, 1.65);
        keyLight.position.set(5, 7, 6);
        const violetRim = new THREE.PointLight(COLORS.primaryDark, 3.0, 22);
        violetRim.position.set(-5, 2.5, 4);
        const emeraldFill = new THREE.PointLight(COLORS.emerald, 1.8, 20);
        emeraldFill.position.set(5, -2.5, 3.5);
        scene.add(ambientLight, keyLight, violetRim, emeraldFill);

        const rig = new THREE.Group();
        scene.add(rig);

        const disposables: { dispose: () => void }[] = [];

        // Twin wide tilted orbital rings framing the centered login-03 card
        const outerRingGeo = new THREE.TorusGeometry(5.1, 0.016, 14, 96);
        const outerRingMat = new THREE.MeshBasicMaterial({
          color: COLORS.slateDark,
          transparent: true,
          opacity: 0.34,
        });
        const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
        outerRing.rotation.set(1.18, 0.22, 0);
        rig.add(outerRing);

        const innerRingGeo = new THREE.TorusGeometry(4.45, 0.012, 12, 96);
        const innerRingMat = new THREE.MeshBasicMaterial({
          color: COLORS.primaryDark,
          transparent: true,
          opacity: 0.28,
        });
        const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
        innerRing.rotation.set(1.32, -0.26, 0.4);
        rig.add(innerRing);
        disposables.push(outerRingGeo, outerRingMat, innerRingGeo, innerRingMat);

        interface FloatingPiece {
          mesh: import("three").Object3D;
          baseY: number;
          phase: number;
          rotX: number;
          rotY: number;
          bobAmp: number;
        }
        const pieces: FloatingPiece[] = [];

        // Shared translucent violet crystal material + wireframe edge material
        const crystalFillMat = new THREE.MeshStandardMaterial({
          color: COLORS.primaryDark,
          emissive: 0x3b1278,
          emissiveIntensity: 0.4,
          roughness: 0.22,
          metalness: 0.42,
          transparent: true,
          opacity: 0.48,
        });
        const crystalEdgeMat = new THREE.LineBasicMaterial({
          color: COLORS.lavender,
          transparent: true,
          opacity: 0.82,
        });
        const emeraldMat = new THREE.MeshStandardMaterial({
          color: COLORS.emerald,
          emissive: COLORS.emerald,
          emissiveIntensity: 0.28,
          roughness: 0.26,
          metalness: 0.38,
        });
        const roseMat = new THREE.MeshStandardMaterial({
          color: COLORS.rose,
          emissive: COLORS.rose,
          emissiveIntensity: 0.28,
          roughness: 0.26,
          metalness: 0.38,
        });
        const amberMat = new THREE.MeshStandardMaterial({
          color: COLORS.amber,
          emissive: COLORS.amber,
          emissiveIntensity: 0.26,
          roughness: 0.28,
          metalness: 0.48,
        });
        const slateMat = new THREE.MeshStandardMaterial({
          color: COLORS.slateDark,
          roughness: 0.32,
          metalness: 0.52,
        });
        disposables.push(
          crystalFillMat,
          crystalEdgeMat,
          emeraldMat,
          roseMat,
          amberMat,
          slateMat,
        );

        // Left flank: faceted violet octahedron crystal
        const leftCrystalGeo = new THREE.OctahedronGeometry(0.78, 0);
        const leftCrystalEdgeGeo = new THREE.EdgesGeometry(leftCrystalGeo);
        const leftCrystal = new THREE.Group();
        leftCrystal.add(
          new THREE.Mesh(leftCrystalGeo, crystalFillMat),
          new THREE.LineSegments(leftCrystalEdgeGeo, crystalEdgeMat),
        );
        leftCrystal.position.set(-4.45, 0.95, -0.4);
        rig.add(leftCrystal);
        disposables.push(leftCrystalGeo, leftCrystalEdgeGeo);
        pieces.push({
          mesh: leftCrystal,
          baseY: 0.95,
          phase: 0.2,
          rotX: 0.22,
          rotY: 0.42,
          bobAmp: 0.16,
        });

        // Left flank: metallic emerald icosahedron
        const leftOrbGeo = new THREE.IcosahedronGeometry(0.34, 0);
        const leftOrb = new THREE.Mesh(leftOrbGeo, emeraldMat);
        leftOrb.position.set(-3.55, -1.55, 0.35);
        rig.add(leftOrb);
        disposables.push(leftOrbGeo);
        pieces.push({
          mesh: leftOrb,
          baseY: -1.55,
          phase: 1.5,
          rotX: 0.34,
          rotY: 0.5,
          bobAmp: 0.14,
        });

        // Left flank: tilted amber torus ring
        const leftTorusGeo = new THREE.TorusGeometry(0.42, 0.075, 16, 48);
        const leftTorus = new THREE.Mesh(leftTorusGeo, amberMat);
        leftTorus.position.set(-5.15, -0.75, -1.25);
        leftTorus.rotation.set(0.65, 0.4, 0);
        rig.add(leftTorus);
        disposables.push(leftTorusGeo);
        pieces.push({
          mesh: leftTorus,
          baseY: -0.75,
          phase: 2.8,
          rotX: 0.28,
          rotY: -0.36,
          bobAmp: 0.15,
        });

        // Right flank: faceted violet icosahedron core
        const rightCrystalGeo = new THREE.IcosahedronGeometry(0.74, 0);
        const rightCrystalEdgeGeo = new THREE.EdgesGeometry(rightCrystalGeo);
        const rightCrystal = new THREE.Group();
        rightCrystal.add(
          new THREE.Mesh(rightCrystalGeo, crystalFillMat),
          new THREE.LineSegments(rightCrystalEdgeGeo, crystalEdgeMat),
        );
        rightCrystal.position.set(4.5, -0.85, -0.35);
        rig.add(rightCrystal);
        disposables.push(rightCrystalGeo, rightCrystalEdgeGeo);
        pieces.push({
          mesh: rightCrystal,
          baseY: -0.85,
          phase: 1.1,
          rotX: -0.2,
          rotY: -0.38,
          bobAmp: 0.16,
        });

        // Right flank: metallic rose octahedron
        const rightOrbGeo = new THREE.OctahedronGeometry(0.34, 0);
        const rightOrb = new THREE.Mesh(rightOrbGeo, roseMat);
        rightOrb.position.set(3.65, 1.6, 0.25);
        rig.add(rightOrb);
        disposables.push(rightOrbGeo);
        pieces.push({
          mesh: rightOrb,
          baseY: 1.6,
          phase: 2.3,
          rotX: -0.32,
          rotY: 0.48,
          bobAmp: 0.14,
        });

        // Right flank: tilted slate torus ring
        const rightTorusGeo = new THREE.TorusGeometry(0.44, 0.075, 16, 48);
        const rightTorus = new THREE.Mesh(rightTorusGeo, slateMat);
        rightTorus.position.set(5.1, 0.85, -1.2);
        rightTorus.rotation.set(0.55, -0.5, 0);
        rig.add(rightTorus);
        disposables.push(rightTorusGeo);
        pieces.push({
          mesh: rightTorus,
          baseY: 0.85,
          phase: 3.7,
          rotX: -0.25,
          rotY: 0.34,
          bobAmp: 0.15,
        });

        // Outer 3D ambient dust particles avoiding the center login-03 card corridor
        const particleCount = 84;
        const positions = new Float32Array(particleCount * 3);
        const colorArray = new Float32Array(particleCount * 3);
        const paletteHex = [
          COLORS.slateDark,
          COLORS.lavender,
          COLORS.emerald,
          COLORS.amber,
        ];
        const tmpColor = new THREE.Color();

        let written = 0;
        let seed = 17;
        const nextRand = () => {
          seed = (seed * 16807) % 2147483647;
          return (seed - 1) / 2147483646;
        };

        while (written < particleCount) {
          const x = (nextRand() * 2 - 1) * 7.6;
          const y = (nextRand() * 2 - 1) * 4.4;
          const z = -4.5 + nextRand() * 5.7;
          if (Math.abs(x) < 2.2 && Math.abs(y) < 2.2) continue;

          positions[written * 3] = x;
          positions[written * 3 + 1] = y;
          positions[written * 3 + 2] = z;

          tmpColor.setHex(paletteHex[written % paletteHex.length]);
          colorArray[written * 3] = tmpColor.r;
          colorArray[written * 3 + 1] = tmpColor.g;
          colorArray[written * 3 + 2] = tmpColor.b;
          written += 1;
        }

        const dustGeo = new THREE.BufferGeometry();
        dustGeo.setAttribute(
          "position",
          new THREE.BufferAttribute(positions, 3),
        );
        dustGeo.setAttribute("color", new THREE.BufferAttribute(colorArray, 3));
        const dustMat = new THREE.PointsMaterial({
          size: 0.065,
          vertexColors: true,
          transparent: true,
          opacity: 0.65,
        });
        const dust = new THREE.Points(dustGeo, dustMat);
        rig.add(dust);
        disposables.push(dustGeo, dustMat);

        const applyTheme = () => {
          const isDark = document.documentElement.classList.contains("dark");
          const slateHex = isDark ? COLORS.slateDark : COLORS.slateLight;
          const primaryHex = isDark ? COLORS.primaryDark : COLORS.primaryLight;

          outerRingMat.color.setHex(slateHex);
          outerRingMat.opacity = isDark ? 0.34 : 0.42;
          innerRingMat.color.setHex(primaryHex);
          innerRingMat.opacity = isDark ? 0.28 : 0.34;
          crystalFillMat.color.setHex(primaryHex);
          crystalFillMat.opacity = isDark ? 0.48 : 0.36;
          crystalEdgeMat.color.setHex(
            isDark ? COLORS.lavender : COLORS.primaryLight,
          );
          slateMat.color.setHex(slateHex);
          dustMat.opacity = isDark ? 0.65 : 0.55;
        };
        applyTheme();

        const themeObserver = new MutationObserver(() => {
          applyTheme();
          if (reducedMotionRef.current) {
            renderer.render(scene, camera);
          }
        });
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["class"],
        });

        let targetRotY = 0;
        let targetRotX = 0;

        const onPointerMove = (event: PointerEvent) => {
          const nx = event.clientX / Math.max(window.innerWidth, 1);
          const ny = event.clientY / Math.max(window.innerHeight, 1);
          targetRotY = (nx - 0.5) * 0.32;
          targetRotX = (ny - 0.5) * 0.2;
        };
        window.addEventListener("pointermove", onPointerMove, {
          passive: true,
        });

        const resizeObserver = new ResizeObserver(() => {
          if (!mount) return;
          const nextW = Math.max(mount.clientWidth, 280);
          const nextH = Math.max(mount.clientHeight, 280);
          camera.aspect = nextW / nextH;
          camera.updateProjectionMatrix();
          renderer.setSize(nextW, nextH);
          renderer.render(scene, camera);
        });
        resizeObserver.observe(mount);

        let isVisible = !document.hidden;
        const onVisibilityChange = () => {
          isVisible = !document.hidden;
        };
        document.addEventListener("visibilitychange", onVisibilityChange);

        let elapsed = 0;
        let lastTime = performance.now();

        const stepScene = (dt: number, animate: boolean) => {
          if (animate) {
            elapsed += dt;
          }
          rig.rotation.y += (targetRotY - rig.rotation.y) * 0.05;
          rig.rotation.x += (targetRotX - rig.rotation.x) * 0.05;

          outerRing.rotation.z = elapsed * 0.14;
          innerRing.rotation.z = 0.4 - elapsed * 0.18;
          dust.rotation.y = elapsed * 0.04;

          for (const piece of pieces) {
            const bob = animate
              ? Math.sin(elapsed * 1.15 + piece.phase) * piece.bobAmp
              : 0;
            piece.mesh.position.y = piece.baseY + bob;
            if (animate) {
              piece.mesh.rotation.x += dt * piece.rotX;
              piece.mesh.rotation.y += dt * piece.rotY;
            }
          }
        };

        stepScene(0, false);
        renderer.render(scene, camera);

        const tick = (now: number) => {
          rafId = requestAnimationFrame(tick);
          const dt = Math.min((now - lastTime) / 1000, 0.05);
          lastTime = now;
          if (!isVisible || reducedMotionRef.current) return;

          stepScene(dt, true);
          renderer.render(scene, camera);
        };
        rafId = requestAnimationFrame(tick);

        cleanupFn = () => {
          cancelAnimationFrame(rafId);
          window.removeEventListener("pointermove", onPointerMove);
          document.removeEventListener("visibilitychange", onVisibilityChange);
          themeObserver.disconnect();
          resizeObserver.disconnect();
          disposables.forEach((d) => d.dispose());
          renderer.dispose();
          if (renderer.domElement.parentNode === mount) {
            mount.removeChild(renderer.domElement);
          }
        };
      } catch {
        // Fallback silently to AuthLayout's clean bg-muted backdrop when WebGL is unavailable.
      }
    }

    void initThree();

    return () => {
      cancelled = true;
      cleanupFn?.();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    />
  );
}
