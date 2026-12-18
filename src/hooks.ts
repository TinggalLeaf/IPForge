import { useEffect, useState, type RefObject } from 'react';

/** 跟随系统的“减少动态效果”设置 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/** 等宽字体加载完成后才绘制三维文字，避免先用回退字体渲染 */
export function useFontsReady(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const done = () => {
      if (!cancelled) setReady(true);
    };
    if (!document.fonts) {
      done();
      return;
    }
    Promise.all([
      document.fonts.load("400 16px 'JetBrains Mono'"),
      document.fonts.load("700 16px 'JetBrains Mono'"),
    ]).then(done, done);
    return () => {
      cancelled = true;
    };
  }, []);

  return ready;
}

/** 元素的内容区尺寸，随窗口和面板变化更新 */
export function useElementSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}

/** three.js 需要 WebGL2 */
export function useWebGLSupport(): boolean {
  const [supported] = useState(() => {
    try {
      return document.createElement('canvas').getContext('webgl2') !== null;
    } catch {
      return false;
    }
  });
  return supported;
}
