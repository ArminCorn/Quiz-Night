// The TV stage is always 1920×1080 and is scaled to fit
// (16:9, with a night-blue border if the window has a different aspect ratio).

export const STAGE_W = 1920;
export const STAGE_H = 1080;

export function fitStage(stage) {
  function fit() {
    const scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
    stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
  }
  window.addEventListener('resize', fit);
  fit();
}
