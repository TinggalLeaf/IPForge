import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { LayerId } from '../data/types';
import type { SceneView } from '../view';
import { createGridTexture } from './labels';
import {
  EncapView,
  IndexView,
  StairsView,
  StreamView,
  StructureView,
  encapBounds,
  indexBounds,
  stairsBounds,
  streamBounds,
  structureBounds,
  type Bounds,
  type ViewProps,
} from './views';

const NO_RAYCAST = () => null;
const GRID_SIZE = 64;
const FIT_DURATION = 0.75;

/** 各视图的默认观察方向：方位角与仰角（度） */
const DEFAULT_ANGLES: Record<SceneView, [number, number]> = {
  struct: [24, 52],
  stairs: [32, 24],
  stream: [58, 36],
  encap: [46, 40],
  index: [0, 64],
};

function defaultDirection(view: SceneView): THREE.Vector3 {
  const [azimuth, elevation] = DEFAULT_ANGLES[view];
  const az = THREE.MathUtils.degToRad(azimuth);
  const el = THREE.MathUtils.degToRad(elevation);
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
}

/** 让包围盒的 8 个角都落在视锥内所需的相机距离 */
function fitDistance(bounds: Bounds, camera: THREE.PerspectiveCamera, dir: THREE.Vector3): number {
  const forward = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const tanH = tanV * camera.aspect;
  const corner = new THREE.Vector3();
  let distance = 0;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        corner.set((sx * bounds.size[0]) / 2, (sy * bounds.size[1]) / 2, (sz * bounds.size[2]) / 2);
        const depth = corner.dot(forward);
        distance = Math.max(
          distance,
          Math.abs(corner.dot(right)) / tanH - depth,
          Math.abs(corner.dot(up)) / tanV - depth,
        );
      }
    }
  }
  return distance * 1.04;
}

interface CameraRigProps {
  bounds: Bounds;
  view: SceneView;
  resetNonce: number;
  reducedMotion: boolean;
}

/** 轨道控制器与自动取景：内容变化时平滑移动到能看全的位置 */
function CameraRig({ bounds, view, resetNonce, reducedMotion }: CameraRigProps) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<OrbitControls | null>(null);
  const userMoved = useRef(false);
  const motion = useRef<{
    fromTarget: THREE.Vector3;
    fromPosition: THREE.Vector3;
    toTarget: THREE.Vector3;
    toPosition: THREE.Vector3;
    t: number;
  } | null>(null);

  useEffect(() => {
    const instance = new OrbitControls(camera, gl.domElement);
    instance.enableDamping = true;
    instance.dampingFactor = 0.1;
    instance.rotateSpeed = 0.7;
    instance.zoomSpeed = 0.9;
    instance.panSpeed = 0.7;
    instance.minDistance = 3;
    instance.maxDistance = 220;
    instance.maxPolarAngle = Math.PI / 2 - 0.03;
    // 触屏设备：单指纵向滑动交给页面滚动，横向拖动旋转，双指手势缩放相机
    if (window.matchMedia('(pointer: coarse)').matches) {
      instance.enableZoom = true;
      instance.zoomSpeed = 0.7;
      gl.domElement.style.touchAction = 'pan-y';
    }
    const onStart = () => {
      userMoved.current = true;
      motion.current = null;
    };
    const onChange = () => invalidate();
    instance.addEventListener('start', onStart);
    instance.addEventListener('change', onChange);
    controls.current = instance;
    return () => {
      instance.removeEventListener('start', onStart);
      instance.removeEventListener('change', onChange);
      instance.dispose();
      controls.current = null;
    };
  }, [camera, gl, invalidate]);

  // 切换视图或双击复位时回到默认视角；只换报文时保留用户的观察角度
  const lastView = useRef(view);
  const lastReset = useRef(resetNonce);
  useEffect(() => {
    if (lastView.current !== view || lastReset.current !== resetNonce) {
      lastView.current = view;
      lastReset.current = resetNonce;
      userMoved.current = false;
    }
  }, [view, resetNonce]);

  useEffect(() => {
    const instance = controls.current;
    if (!instance) return;
    const dir = userMoved.current
      ? camera.position.clone().sub(instance.target).normalize()
      : defaultDirection(view);
    const target = new THREE.Vector3(...bounds.center);
    const position = target.clone().addScaledVector(dir, fitDistance(bounds, camera, dir));
    if (reducedMotion) {
      motion.current = null;
      instance.target.copy(target);
      camera.position.copy(position);
      instance.update();
    } else {
      motion.current = {
        fromTarget: instance.target.clone(),
        fromPosition: camera.position.clone(),
        toTarget: target,
        toPosition: position,
        t: 0,
      };
    }
    invalidate();
  }, [bounds, view, resetNonce, reducedMotion, camera, size, invalidate]);

  useFrame((_, delta) => {
    const instance = controls.current;
    if (!instance) return;
    const m = motion.current;
    if (m) {
      m.t = Math.min(1, m.t + Math.min(delta, 0.05) / FIT_DURATION);
      const k = 1 - (1 - m.t) ** 3;
      instance.target.lerpVectors(m.fromTarget, m.toTarget, k);
      camera.position.lerpVectors(m.fromPosition, m.toPosition, k);
      if (m.t >= 1) motion.current = null;
      // 取景动画期间每帧都要下一帧
      invalidate();
    }
    instance.update();
  });

  return null;
}

/** 地面全息网格 */
function FloorGrid() {
  const texture = useMemo(() => createGridTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[0, -0.006, 0]} rotation-x={-Math.PI / 2} raycast={NO_RAYCAST} renderOrder={-1}>
      <planeGeometry args={[GRID_SIZE, GRID_SIZE]} />
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        toneMapped={false}
        opacity={0.5}
      />
    </mesh>
  );
}

function PointerCursor({ hovering }: { hovering: boolean }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.domElement.style.cursor = hovering ? 'pointer' : 'grab';
  }, [gl, hovering]);
  return null;
}

export interface SceneProps extends ViewProps {
  view: SceneView;
  /** 双击画布时递增，触发相机复位 */
  resetNonce: number;
  hovering: boolean;
  onHoverChange: (hovering: boolean) => void;
  /** 大全视图当前显示的层和页 */
  indexLayer: LayerId;
  indexPage: number;
}

export function Scene({
  view,
  resetNonce,
  hovering,
  onHoverChange,
  indexLayer,
  indexPage,
  ...viewProps
}: SceneProps) {
  const { packet } = viewProps;
  const bounds = useMemo(() => {
    switch (view) {
      case 'struct':
        return structureBounds(packet);
      case 'stairs':
        return stairsBounds(packet);
      case 'stream':
        return streamBounds(packet);
      case 'encap':
        return encapBounds(packet);
      default:
        return indexBounds();
    }
  }, [view, packet]);

  return (
    <Canvas
      flat
      dpr={[1, 2]}
      // 按需渲染：只有相机、悬停、选中在变化时才出帧，静止时不占显卡
      frameloop="demand"
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
      camera={{ fov: 36, near: 0.1, far: 500, position: [9, 13, 13] }}
    >
      <color attach="background" args={['#0a0a0f']} />
      <CameraRig
        bounds={bounds}
        view={view}
        resetNonce={resetNonce}
        reducedMotion={viewProps.reducedMotion}
      />
      <FloorGrid />
      {view === 'struct' && <StructureView {...viewProps} onHoverChange={onHoverChange} />}
      {view === 'stairs' && <StairsView {...viewProps} onHoverChange={onHoverChange} />}
      {view === 'stream' && <StreamView {...viewProps} onHoverChange={onHoverChange} />}
      {view === 'encap' && <EncapView {...viewProps} onHoverChange={onHoverChange} />}
      {view === 'index' && (
        <IndexView
          {...viewProps}
          onHoverChange={onHoverChange}
          layer={indexLayer}
          page={indexPage}
        />
      )}
      <PointerCursor hovering={hovering} />
      <EffectComposer multisampling={4}>
        {/* 阈值 0.85：只有边线（亮度 > 1）发光，标签文字与面片保持锐利 */}
        <Bloom mipmapBlur intensity={0.6} luminanceThreshold={0.85} luminanceSmoothing={0.1} radius={0.35} />
      </EffectComposer>
    </Canvas>
  );
}
