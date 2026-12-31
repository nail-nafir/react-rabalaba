import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePrefersReducedMotion } from "@/features/landing/hooks/use-reduced-motion";
import { useInViewPause } from "@/features/landing/hooks/use-in-view-pause";

export function Hero3DStage() {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const isInView = useInViewPause(containerRef, 0.05);

  const [webglFailed, setWebglFailed] = useState(false);

  const reducedMotionRef = useRef(reducedMotion);
  const inViewRef = useRef(isInView);
  const boopTriggerRef = useRef<(() => void) | null>(null);
  const syncLoopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
    syncLoopRef.current?.();
  }, [reducedMotion]);

  useEffect(() => {
    inViewRef.current = isInView;
    syncLoopRef.current?.();
  }, [isInView]);

  const handleBoop = useCallback(() => {
    boopTriggerRef.current?.();
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let cancelled = false;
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
        renderer.domElement.setAttribute("role", "img");
        renderer.domElement.setAttribute(
          "aria-label",
          t("landing.hero3d.canvas_label"),
        );
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        renderer.domElement.style.display = "block";

        mount.innerHTML = "";
        mount.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(
          44,
          width / height,
          0.1,
          100,
        );
        camera.position.set(0, 0.25, 9.2);

        const ambientLight = new THREE.AmbientLight(0xffffff, 1.15);
        scene.add(ambientLight);

        const keyLight = new THREE.DirectionalLight(0xffffff, 1.75);
        keyLight.position.set(5, 7, 6);
        scene.add(keyLight);

        const rimLight = new THREE.PointLight(0x863bff, 3.0, 20);
        rimLight.position.set(-5, 2, 4);
        scene.add(rimLight);

        const cluster = new THREE.Group();
        scene.add(cluster);

        const disposables: { dispose: () => void }[] = [];

        interface ToyEntry {
          mesh: import("three").Object3D;
          baseY: number;
          phase: number;
          velocity: number;
          offsetY: number;
          spinBoost: number;
        }
        const toys: ToyEntry[] = [];

        // Wide orbital rings framing the centered hero
        const ringGeo = new THREE.TorusGeometry(4.4, 0.025, 16, 96);
        const ringMat = new THREE.MeshStandardMaterial({
          color: 0x863bff,
          roughness: 0.35,
          metalness: 0.6,
          transparent: true,
          opacity: 0.38,
        });
        const orbitalRing = new THREE.Mesh(ringGeo, ringMat);
        orbitalRing.rotation.x = Math.PI * 0.44;
        orbitalRing.rotation.y = 0.16;
        cluster.add(orbitalRing);
        disposables.push(ringGeo, ringMat);

        // Two floating violet prisms on left and right flanks
        const crystalGeo = new THREE.OctahedronGeometry(0.68, 0);
        const crystalMat = new THREE.MeshStandardMaterial({
          color: 0x863bff,
          roughness: 0.2,
          metalness: 0.38,
          emissive: 0x3b1278,
          emissiveIntensity: 0.42,
        });
        disposables.push(crystalGeo, crystalMat);

        [
          { x: -4.05, y: 1.15, z: -0.45, phase: 0.2 },
          { x: 3.95, y: -1.35, z: 0.15, phase: 2.1 },
        ].forEach((spec) => {
          const prism = new THREE.Mesh(crystalGeo, crystalMat);
          prism.position.set(spec.x, spec.y, spec.z);
          cluster.add(prism);
          toys.push({
            mesh: prism,
            baseY: spec.y,
            phase: spec.phase,
            velocity: 0,
            offsetY: 0,
            spinBoost: 0,
          });
        });

        // 6 playful 3D candlesticks framing left & right edges
        const candleSpecs = [
          { x: -5.35, y: -0.95, z: 0.35, h: 1.15, bull: true },
          { x: -3.65, y: -1.55, z: -1.05, h: 0.85, bull: false },
          { x: -5.55, y: 2.15, z: -0.75, h: 0.9, bull: true },
          { x: 5.25, y: 1.2, z: 0.3, h: 1.2, bull: true },
          { x: 3.8, y: 1.85, z: -1.2, h: 0.82, bull: false },
          { x: 5.45, y: -1.25, z: -0.35, h: 0.95, bull: true },
        ];

        const bullMat = new THREE.MeshStandardMaterial({
          color: 0x10b981,
          roughness: 0.25,
          metalness: 0.18,
        });
        const bearMat = new THREE.MeshStandardMaterial({
          color: 0xf43f5e,
          roughness: 0.25,
          metalness: 0.18,
        });
        const wickMat = new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          roughness: 0.4,
          metalness: 0.5,
        });
        disposables.push(bullMat, bearMat, wickMat);

        candleSpecs.forEach((spec, idx) => {
          const group = new THREE.Group();
          const bodyGeo = new THREE.CapsuleGeometry(0.2, spec.h * 0.55, 8, 16);
          const wickGeo = new THREE.CylinderGeometry(
            0.03,
            0.03,
            spec.h * 1.45,
            8,
          );
          const bodyMesh = new THREE.Mesh(
            bodyGeo,
            spec.bull ? bullMat : bearMat,
          );
          const wickMesh = new THREE.Mesh(wickGeo, wickMat);
          group.add(wickMesh, bodyMesh);
          group.position.set(spec.x, spec.y, spec.z);
          cluster.add(group);
          disposables.push(bodyGeo, wickGeo);
          toys.push({
            mesh: group,
            baseY: spec.y,
            phase: idx * 1.1 + 0.5,
            velocity: 0,
            offsetY: 0,
            spinBoost: 0,
          });
        });

        // 4 orbiting miniature asset coins (2 amber, 2 slate) on collision-free upper/lower orbits
        const coinColors = [0xf59e0b, 0xf59e0b, 0x94a3b8, 0x94a3b8];
        const coinGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 24);
        disposables.push(coinGeo);
        const coins: {
          mesh: import("three").Mesh;
          angle: number;
          yOff: number;
          yTilt: number;
        }[] = [];

        coinColors.forEach((hex, idx) => {
          const mat = new THREE.MeshStandardMaterial({
            color: hex,
            roughness: 0.28,
            metalness: 0.5,
          });
          disposables.push(mat);
          const coin = new THREE.Mesh(coinGeo, mat);
          coin.rotation.x = Math.PI / 2;
          cluster.add(coin);
          const angle = (idx / coinColors.length) * Math.PI * 2;
          const isTop = idx % 2 === 0;
          const yOff = isTop ? 2.12 : -1.68;
          const yTilt = isTop ? 0.22 : -0.22;
          coins.push({ mesh: coin, angle, yOff, yTilt });
          toys.push({
            mesh: coin,
            baseY: yOff,
            phase: idx * 0.85,
            velocity: 0,
            offsetY: 0,
            spinBoost: 0,
          });
        });

        let targetRotY = 0;
        let targetRotX = 0;

        const triggerBoopAll = () => {
          toys.forEach((toy, idx) => {
            toy.velocity = 0.16 + (idx % 3) * 0.03;
            toy.spinBoost = 0.18;
          });
        };
        boopTriggerRef.current = triggerBoopAll;

        const onWindowPointerMove = (event: PointerEvent) => {
          const nx = event.clientX / Math.max(window.innerWidth, 1);
          const ny = event.clientY / Math.max(window.innerHeight, 1);
          targetRotY = (nx - 0.5) * 0.28;
          targetRotX = (ny - 0.5) * 0.16;
        };
        window.addEventListener("pointermove", onWindowPointerMove, {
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

        let elapsed = 0;
        let lastTime = performance.now();
        let running = false;

        const updatePositions = (dt: number, animate: boolean) => {
          if (animate) {
            elapsed += dt;
          }

          cluster.rotation.y += (targetRotY - cluster.rotation.y) * 0.05;
          cluster.rotation.x += (targetRotX - cluster.rotation.x) * 0.05;
          orbitalRing.rotation.z = elapsed * 0.18;

          toys.forEach((toy, idx) => {
            if (animate) {
              toy.velocity += -toy.offsetY * 0.12;
              toy.velocity *= 0.85;
              toy.offsetY += toy.velocity;
              toy.spinBoost *= 0.92;
            }
            const bob = animate
              ? Math.sin(elapsed * 1.4 + toy.phase) * 0.16
              : 0;
            if (idx < 8) {
              toy.mesh.position.y = toy.baseY + bob + toy.offsetY;
              toy.mesh.rotation.y +=
                (animate ? dt * (idx < 2 ? 0.45 : 0.2) : 0) + toy.spinBoost;
            }
          });

          coins.forEach((coin, idx) => {
            const toy = toys[8 + idx];
            const angle = coin.angle + (animate ? elapsed * 0.25 : 0);
            coin.mesh.position.set(
              Math.cos(angle) * 2.35,
              coin.yOff +
                Math.sin(angle) * coin.yTilt +
                (animate ? Math.sin(elapsed * 1.6 + idx) * 0.12 : 0) +
                (toy ? toy.offsetY : 0),
              Math.sin(angle) * 1.15 - 0.55,
            );
            coin.mesh.rotation.z = elapsed * 0.6 + idx;
          });
        };

        updatePositions(0, false);
        renderer.render(scene, camera);

        const tick = (now: number) => {
          const dt = Math.min((now - lastTime) / 1000, 0.05);
          lastTime = now;
          updatePositions(dt, true);
          renderer.render(scene, camera);
        };

        const syncLoop = () => {
          const shouldRun =
            inViewRef.current && !document.hidden && !reducedMotionRef.current;
          if (shouldRun && !running) {
            running = true;
            lastTime = performance.now();
            renderer.setAnimationLoop(tick);
          } else if (!shouldRun && running) {
            running = false;
            renderer.setAnimationLoop(null);
          }
        };
        syncLoopRef.current = syncLoop;
        document.addEventListener("visibilitychange", syncLoop);
        syncLoop();

        cleanupFn = () => {
          renderer.setAnimationLoop(null);
          syncLoopRef.current = null;
          boopTriggerRef.current = null;
          document.removeEventListener("visibilitychange", syncLoop);
          window.removeEventListener("pointermove", onWindowPointerMove);
          resizeObserver.disconnect();
          disposables.forEach((d) => d.dispose());
          renderer.dispose();
          if (renderer.domElement.parentNode === mount) {
            mount.removeChild(renderer.domElement);
          }
        };
      } catch {
        if (!cancelled) {
          setWebglFailed(true);
        }
      }
    }

    void initThree();

    return () => {
      cancelled = true;
      cleanupFn?.();
    };
  }, [t]);

  return (
    <>
      <div
        ref={containerRef}
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        <div
          ref={mountRef}
          className="h-full w-full"
          aria-hidden={webglFailed || undefined}
        />
      </div>

      {/* Corner control aligned strictly inside max-w-7xl container */}
      <div className="pointer-events-none absolute inset-x-0 top-22 z-20">
        <div className="mx-auto flex w-full max-w-7xl justify-end px-6">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              onClick={handleBoop}
              disabled={webglFailed}
              className="h-8 md:h-8.5 cursor-pointer gap-1.5 px-2.5 text-[10px] font-bold uppercase tracking-wider"
            >
              <Shuffle className="size-3.5" aria-hidden="true" />
              <span>{t("landing.hero3d.boop_btn")}</span>
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
