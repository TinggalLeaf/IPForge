import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LAYER_BY_ID } from '../data/layers';
import type { FieldDef, PacketDef } from '../data/types';
import type { BlockStyle, Unit } from '../view';
import {
  buildBoxes,
  disposeBoxGeometry,
  TRIANGLES_PER_BOX,
  VERTICES_PER_BOX,
  type BoxGeometry,
  type BoxSpec,
} from './geometry';
import { createLabelTexture, createTagTexture, getHatchTexture } from './labels';
import { edgeGain, layerColor } from './palette';

const NO_RAYCAST = () => null;

/** 面片着色强度：近黑底上叠一层很淡的层色 */
const FACE_GAIN = 0.045;
const DIM_FACE = 0.3;
const DIM_EDGE = 0.15;
const EDGE_WIDTH = 1.5;
const LABEL_LIFT = 0.004;
/** 标签文字用近白色，光晕沿用层色；亮度压在 bloom 阈值以下，文字才不会糊成亮块 */
const LABEL_FILL = '#e6e6e6';
/** 悬停、选中和整块悬停时在面片底色上叠加的层色强度 */
const HOVER_TINT = 0.16;
const SELECTED_TINT = 0.1;
const SELECTED_PULSE = 0.06;
const PACKET_TINT = 0.08;
const GLASS_OPACITY = 0.45;

/** 一个字段块：位置、尺寸和渲染标记。行布局与比特流布局都把它交给 Slab 渲染。 */
export interface SlabBox {
  /** 字段索引 */
  field: number;
  /** 是否承载字段主标签 */
  label: boolean;
  variable: boolean;
  folded: boolean;
  unknown: boolean;
  /** 折叠显示时的倍数 */
  factor?: number;
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
  d: number;
}

export interface SlabProps {
  packet: PacketDef;
  boxes: SlabBox[];
  position?: [number, number, number];
  scale?: number;
  /** 降低亮度，用于当前报文之外的层 */
  dimmed?: boolean;
  style?: BlockStyle;
  /** 显示字段标签 */
  showLabels?: boolean;
  unit: Unit;
  fontsReady: boolean;
  reducedMotion: boolean;
  hoverField?: number | null;
  selectedField?: number | null;
  /** 整块高亮（悬停时），用于大全与封装视图中的非焦点报文 */
  hoverAll?: boolean;
  onHoverField?: (index: number | null) => void;
  onSelectField?: (index: number) => void;
  /** 整块可点击时触发 */
  onSelectPacket?: () => void;
  /** 指针进入或离开报文块 */
  onHoverChange?: (hovering: boolean) => void;
}

function subLabel(field: FieldDef, box: SlabBox, unit: Unit): string {
  if (box.unknown) return '?';
  if (box.variable) return 'VARIABLE';
  const bytes = unit === 'byte' && field.bits % 8 === 0;
  const amount = bytes ? `${field.bits / 8} BYTE` : `${field.bits} BIT`;
  return box.folded && box.factor ? `${amount} ×${box.factor}` : amount;
}

interface OutlineProps {
  packet: PacketDef;
  boxes: SlabBox[];
  indices: number[];
  kind: 'hover' | 'selected';
}

/**
 * 悬停或选中字段时叠加的加粗边线。
 * 字段块本身不移动：命中检测用的就是底块，抬升会让看到的块和实际命中的字段对不上。
 */
function FieldOutline({ packet, boxes, indices, kind }: OutlineProps) {
  const color = layerColor(packet.layer);

  const built = useMemo(() => {
    const specs = indices.map((index) => {
      const box = boxes[index];
      return { cx: box.cx, cy: box.cy, cz: box.cz, w: box.w, h: box.h, d: box.d, r: color.r, g: color.g, b: color.b };
    });
    const edge = edgeGain(packet.layer);
    return buildBoxes(specs, { face: 0, edge: edge * (kind === 'hover' ? 1.25 : 1.15) });
  }, [packet.layer, boxes, indices, color, kind]);
  useEffect(() => () => disposeBoxGeometry(built), [built]);

  const edgeMaterial = useMemo(
    () =>
      new LineMaterial({
        vertexColors: true,
        linewidth: kind === 'hover' ? 2.6 : 2.4,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    [kind],
  );
  useEffect(() => () => edgeMaterial.dispose(), [edgeMaterial]);

  const line = useMemo(() => {
    const object = new LineSegments2(built.edges, edgeMaterial);
    object.raycast = NO_RAYCAST;
    return object;
  }, [built, edgeMaterial]);

  return <primitive object={line} />;
}

interface LabelsProps {
  packet: PacketDef;
  boxes: SlabBox[];
  unit: Unit;
}

/** 字段块顶面的文字标签 */
function FieldLabels({ packet, boxes, unit }: LabelsProps) {
  const cssColor = LAYER_BY_ID[packet.layer].color;

  const labels = useMemo(
    () =>
      boxes.map((box) => {
        const field = packet.fields[box.field];
        const alpha = field.group === 'PHY' ? 0.55 : 1;
        const made = box.label
          ? createLabelTexture({
              text: field.short ?? field.name,
              sub: subLabel(field, box, unit),
              w: box.w,
              d: box.d,
              color: cssColor,
              fill: LABEL_FILL,
              alpha,
            })
          : createLabelTexture({
              text: '...',
              w: box.w,
              d: box.d,
              color: cssColor,
              fill: LABEL_FILL,
              alpha: alpha * 0.5,
            });
        if (!made) return null;
        return {
          texture: made.texture,
          x: box.cx,
          y: box.cy + box.h / 2 + LABEL_LIFT,
          z: box.cz,
          w: made.w,
          d: box.d,
        };
      }),
    [packet, boxes, unit, cssColor],
  );

  useEffect(
    () => () => {
      for (const label of labels) label?.texture.dispose();
    },
    [labels],
  );

  return (
    <>
      {labels.map((label, i) =>
        label ? (
          <mesh
            key={i}
            position={[label.x, label.y, label.z]}
            rotation-x={-Math.PI / 2}
            raycast={NO_RAYCAST}
            renderOrder={5}
          >
            <planeGeometry args={[label.w, label.d]} />
            <meshBasicMaterial
              map={label.texture}
              transparent
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        ) : null,
      )}
    </>
  );
}

export interface NameTagProps {
  text: string;
  sub?: string;
  color: string;
  position: [number, number, number];
  w?: number;
  d?: number;
  active?: boolean;
}

/** 始终朝向相机的报文名称牌 */
export function NameTag({ text, sub, color, position, w = 4.4, d = 1.1, active = false }: NameTagProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const texture = useMemo(
    () => createTagTexture({ text, sub, w, d, color, active }),
    [text, sub, w, d, color, active],
  );
  useEffect(() => () => texture?.dispose(), [texture]);

  useFrame(({ camera }) => {
    mesh.current?.quaternion.copy(camera.quaternion);
  });

  if (!texture) return null;
  return (
    <mesh ref={mesh} position={position} raycast={NO_RAYCAST} renderOrder={8}>
      <planeGeometry args={[w, d]} />
      <meshBasicMaterial
        map={texture}
        transparent
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

/**
 * 一组字段块的三维渲染：合并面片、发光边线、顶面标签，以及悬停和选中时的加亮。
 * 整组只占几次绘制调用；悬停命中通过面片索引反查字段。
 */
export function Slab(props: SlabProps) {
  const {
    packet,
    boxes,
    position = [0, 0, 0],
    scale = 1,
    dimmed = false,
    style = 'solid',
    showLabels = false,
    unit,
    fontsReady,
    reducedMotion,
    hoverField = null,
    selectedField = null,
    hoverAll = false,
    onHoverField,
    onSelectField,
    onSelectPacket,
    onHoverChange,
  } = props;

  const color = layerColor(packet.layer);
  const invalidate = useThree((state) => state.invalidate);
  const [hovered, setHovered] = useState(false);

  const built = useMemo(() => {
    const solid: BoxSpec[] = [];
    const hatched: BoxSpec[] = [];
    const solidBoxes: number[] = [];
    const hatchedBoxes: number[] = [];
    boxes.forEach((box, index) => {
      const spec: BoxSpec = {
        cx: box.cx,
        cy: box.cy,
        cz: box.cz,
        w: box.w,
        h: box.h,
        d: box.d,
        r: color.r,
        g: color.g,
        b: color.b,
      };
      if (box.variable || box.folded || box.unknown) {
        hatched.push(spec);
        hatchedBoxes.push(index);
      } else {
        solid.push(spec);
        solidBoxes.push(index);
      }
    });
    const gain = {
      face: FACE_GAIN * (dimmed ? DIM_FACE : 1),
      edge: edgeGain(packet.layer) * (dimmed ? DIM_EDGE : 1),
    };
    return {
      solid: solid.length ? buildBoxes(solid, gain) : null,
      hatched: hatched.length ? buildBoxes(hatched, gain) : null,
      solidBoxes,
      hatchedBoxes,
    };
  }, [boxes, color, dimmed, packet.layer]);

  useEffect(
    () => () => {
      if (built.solid) disposeBoxGeometry(built.solid);
      if (built.hatched) disposeBoxGeometry(built.hatched);
    },
    [built],
  );

  const materials = useMemo(() => {
    const glass = style === 'glass';
    const face = { vertexColors: true, transparent: glass, opacity: GLASS_OPACITY, depthWrite: !glass };
    return {
      solid: new THREE.MeshBasicMaterial(face),
      hatched: new THREE.MeshBasicMaterial({ ...face, map: getHatchTexture() }),
      edges: new LineMaterial({
        vertexColors: true,
        linewidth: EDGE_WIDTH,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    };
  }, [style]);
  useEffect(
    () => () => {
      materials.solid.dispose();
      materials.hatched.dispose();
      materials.edges.dispose();
    },
    [materials],
  );

  const lines = useMemo(() => {
    const make = (geometry: BoxGeometry | null) => {
      if (!geometry) return null;
      const object = new LineSegments2(geometry.edges, materials.edges);
      object.raycast = NO_RAYCAST;
      return object;
    };
    return { solid: make(built.solid), hatched: make(built.hatched) };
  }, [built, materials]);

  // 记下每个网格的顶点底色，悬停和选中时在对应字段的顶点上叠加层色
  const tint = useMemo(() => {
    const prepare = (geometry: BoxGeometry | null, indices: number[]) => {
      if (!geometry) return null;
      const attribute = geometry.faces.getAttribute('color') as THREE.BufferAttribute;
      return { attribute, base: (attribute.array as Float32Array).slice(), indices };
    };
    return {
      solid: prepare(built.solid, built.solidBoxes),
      hatched: prepare(built.hatched, built.hatchedBoxes),
    };
  }, [built]);

  const paint = useCallback(
    (hover: number | null, selected: number | null, wholePacket: boolean, pulse: number) => {
      for (const mesh of [tint.solid, tint.hatched]) {
        if (!mesh) continue;
        const array = mesh.attribute.array as Float32Array;
        array.set(mesh.base);
        mesh.indices.forEach((boxIndex, meshBox) => {
          let extra = 0;
          if (wholePacket) {
            extra = PACKET_TINT;
          } else {
            const field = boxes[boxIndex].field;
            if (field === selected) extra = SELECTED_TINT + SELECTED_PULSE * pulse;
            else if (field === hover) extra = HOVER_TINT;
          }
          if (extra === 0) return;
          const start = meshBox * VERTICES_PER_BOX;
          for (let v = start; v < start + VERTICES_PER_BOX; v += 1) {
            array[v * 3] += color.r * extra;
            array[v * 3 + 1] += color.g * extra;
            array[v * 3 + 2] += color.b * extra;
          }
        });
        mesh.attribute.needsUpdate = true;
      }
    },
    [tint, boxes, color],
  );

  const wholeHover = hoverAll && hovered;
  useEffect(() => {
    paint(hoverField, selectedField, wholeHover, 0);
    // 按需渲染：改完顶点色要主动要一帧
    invalidate();
  }, [paint, hoverField, selectedField, wholeHover, invalidate]);

  useFrame((state) => {
    if (selectedField === null || reducedMotion) return;
    paint(hoverField, selectedField, false, Math.sin(state.clock.elapsedTime * 3.2));
    invalidate();
  });

  const indicesOf = useCallback(
    (field: number | null) =>
      field === null ? [] : boxes.flatMap((box, index) => (box.field === field ? [index] : [])),
    [boxes],
  );
  const hoverBoxes = useMemo(() => indicesOf(hoverField), [indicesOf, hoverField]);
  const selectedBoxes = useMemo(() => indicesOf(selectedField), [indicesOf, selectedField]);

  const fieldAt = (event: ThreeEvent<PointerEvent | MouseEvent>): number | null => {
    const faceIndex = event.faceIndex;
    if (faceIndex == null) return null;
    const kind = event.object.userData.kind as 'solid' | 'hatched' | undefined;
    const list = kind === 'hatched' ? built.hatchedBoxes : built.solidBoxes;
    const boxIndex = list[Math.floor(faceIndex / TRIANGLES_PER_BOX)];
    return boxIndex === undefined ? null : boxes[boxIndex].field;
  };

  const handleMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    setHovered(true);
    onHoverChange?.(true);
    if (onHoverField) onHoverField(fieldAt(event));
  };

  const handleOut = () => {
    setHovered(false);
    onHoverChange?.(false);
    onHoverField?.(null);
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (onSelectField) {
      const field = fieldAt(event);
      if (field !== null) onSelectField(field);
    } else {
      onSelectPacket?.();
    }
  };

  // 线框样式不画面片，但面片仍参与命中检测
  const facesVisible = style !== 'wire';

  return (
    <group
      position={position}
      scale={scale}
      onPointerMove={handleMove}
      onPointerOut={handleOut}
      onClick={handleClick}
    >
      {built.solid && (
        <mesh
          geometry={built.solid.faces}
          material={materials.solid}
          visible={facesVisible}
          userData={{ kind: 'solid' }}
        />
      )}
      {built.hatched && (
        <mesh
          geometry={built.hatched.faces}
          material={materials.hatched}
          visible={facesVisible}
          userData={{ kind: 'hatched' }}
        />
      )}
      {lines.solid && <primitive object={lines.solid} />}
      {lines.hatched && <primitive object={lines.hatched} />}

      {hoverBoxes.length > 0 && (
        <FieldOutline packet={packet} boxes={boxes} indices={hoverBoxes} kind="hover" />
      )}
      {selectedBoxes.length > 0 && selectedField !== hoverField && (
        <FieldOutline packet={packet} boxes={boxes} indices={selectedBoxes} kind="selected" />
      )}

      {showLabels && fontsReady && <FieldLabels packet={packet} boxes={boxes} unit={unit} />}
    </group>
  );
}
