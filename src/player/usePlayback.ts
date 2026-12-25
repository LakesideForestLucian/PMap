import { useCallback, useEffect, useState } from 'react';
import type { Path } from '../model/types';

export const AUTO_PLAY_INTERVAL = 2500;

export interface Playback {
  path: Path | undefined;
  /** null 表示「整条路径高亮」，数字表示逐步播放到第几步（从 0 开始）。 */
  stepIndex: number | null;
  isPlaying: boolean;
  selectPath: (pathId: string | null) => void;
  showWholePath: () => void;
  goToStep: (stepIndex: number) => void;
  next: () => void;
  previous: () => void;
  togglePlay: () => void;
}

/** 路径选择和播放进度。切换视角、缩放、开关面板都不经过这里，所以不会清空进度。 */
export function usePlayback(paths: Path[]): Playback {
  const [pathId, setPathId] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const path = paths.find((p) => p.id === pathId);
  const lastStep = (path?.steps.length ?? 0) - 1;

  const selectPath = useCallback((id: string | null) => {
    setPathId(id);
    setStepIndex(null);
    setIsPlaying(false);
  }, []);

  const next = useCallback(() => {
    if (lastStep < 0) return;
    setStepIndex((current) => (current === null ? 0 : Math.min(current + 1, lastStep)));
  }, [lastStep]);

  const previous = useCallback(() => {
    setStepIndex((current) => (current === null ? null : Math.max(current - 1, 0)));
  }, []);

  const togglePlay = useCallback(() => {
    if (lastStep < 0) return;
    if (!isPlaying) setStepIndex((current) => (current === null || current >= lastStep ? 0 : current));
    setIsPlaying(!isPlaying);
  }, [isPlaying, lastStep]);

  useEffect(() => {
    if (!isPlaying) return;
    if (stepIndex !== null && stepIndex >= lastStep) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(next, AUTO_PLAY_INTERVAL);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stepIndex, lastStep, next]);

  useEffect(() => {
    if (!path) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'ArrowRight') next();
      if (event.key === 'ArrowLeft') previous();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [path, next, previous]);

  return {
    path,
    stepIndex,
    isPlaying,
    selectPath,
    showWholePath: () => {
      setIsPlaying(false);
      setStepIndex(null);
    },
    goToStep: (index) => {
      setIsPlaying(false);
      setStepIndex(Math.max(0, Math.min(index, lastStep)));
    },
    next,
    previous,
    togglePlay,
  };
}
