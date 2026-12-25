import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type { Path } from '../model/types';
import type { Playback } from './usePlayback';

export function PlayerBar({ paths, playback }: { paths: Path[]; playback: Playback }) {
  const { path, stepIndex, isPlaying } = playback;
  const stepCount = path?.steps.length ?? 0;
  return (
    <div className="pm-player" role="group" aria-label="讲解播放">
      <div className="pm-player-row">
        <select
          aria-label="讲解路径"
          value={path?.id ?? ''}
          onChange={(event) => playback.selectPath(event.target.value || null)}
        >
          <option value="">选择讲解路径…</option>
          {paths.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {path && (
          <>
            <button aria-pressed={stepIndex === null} onClick={playback.showWholePath}>
              整条路径
            </button>
            <button aria-label="上一步" onClick={playback.previous} disabled={stepIndex === null || stepIndex === 0}>
              <ChevronLeft size={16} />
            </button>
            <span className="pm-step-value" aria-live="polite">
              {stepIndex === null ? `共 ${stepCount} 步` : `第 ${stepIndex + 1} / ${stepCount} 步`}
            </span>
            <button aria-label="下一步" onClick={playback.next} disabled={stepIndex === stepCount - 1}>
              <ChevronRight size={16} />
            </button>
            <button aria-label={isPlaying ? '暂停' : '自动播放'} onClick={playback.togglePlay}>
              {isPlaying ? <Pause size={16} /> : <Play size={16} />}
            </button>
          </>
        )}
      </div>
      {path && (
        <div className="pm-player-detail">
          {path.story && <p className="pm-story">{path.story}</p>}
          <ol className="pm-step-dots" aria-label="步骤">
            {path.steps.map((step, index) => (
              <li key={step.id}>
                <button
                  aria-label={`跳到第 ${index + 1} 步`}
                  aria-current={index === stepIndex ? 'step' : undefined}
                  data-walked={stepIndex !== null && index < stepIndex}
                  onClick={() => playback.goToStep(index)}
                />
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
