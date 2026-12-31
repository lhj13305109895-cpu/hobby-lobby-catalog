import * as THREE from "three";

export const TURNTABLE_VIDEO_SIZE = 1080;
export const TURNTABLE_VIDEO_FPS = 30;
export const TURNTABLE_VIDEO_DURATION_MS = 8000;

const VIDEO_TYPES = [
  "video/mp4;codecs=avc1.420028",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

// The recording uses the exact current viewing distance, angle and camera
// zoom. Only the output aspect is square; never auto-fit/zoom out a turn.
export function createVideoCamera(camera: THREE.PerspectiveCamera) {
  const videoCamera = camera.clone();
  videoCamera.aspect = 1;
  videoCamera.updateProjectionMatrix();
  videoCamera.updateMatrixWorld(true);
  return videoCamera;
}

export function videoFileExtension(type: string) {
  return type.toLowerCase().includes("mp4") ? "mp4" : "webm";
}

export function turntableAngle(fraction: number) {
  return Math.max(0, Math.min(1, fraction)) * Math.PI * 2;
}

// For rows and sets, use the same individual body-axis pivots as the Studio's
// direction controls. Single products retain their normal camera orbit in the
// editor; apply a temporary rigid transform around their body axis for video.
export function createTurntableMotion(
  model: THREE.Object3D,
  pivots: THREE.Object3D[],
  bodySurface?: THREE.Object3D,
) {
  const up = new THREE.Vector3(0, 1, 0);
  const turn = new THREE.Quaternion();
  const targets = pivots.length ? pivots : [model];
  model.updateWorldMatrix(true, true);
  let body: THREE.Object3D | undefined;
  model.traverse(object => {
    if (!body && object instanceof THREE.Mesh && object.name.startsWith("BODY_PRINT")) body = object;
  });
  body ??= bodySurface;
  const states = targets.map(object => {
    const position = object.position.clone();
    const quaternion = object.quaternion.clone();
    const axis = position.clone();
    if (!pivots.length) {
      const center = new THREE.Box3().setFromObject(body ?? model).getCenter(new THREE.Vector3());
      if (object.parent) object.parent.worldToLocal(center);
      axis.set(center.x, position.y, center.z);
    }
    return { object, position, quaternion, axis };
  });
  return {
    setFraction(fraction: number) {
      turn.setFromAxisAngle(up, turntableAngle(fraction));
      for (const { object, position, quaternion, axis } of states) {
        object.position.copy(position).sub(axis).applyQuaternion(turn).add(axis);
        object.quaternion.copy(quaternion).premultiply(turn);
      }
      model.updateWorldMatrix(true, true);
    },
    restore() {
      for (const { object, position, quaternion } of states) {
        object.position.copy(position);
        object.quaternion.copy(quaternion);
      }
      model.updateWorldMatrix(true, true);
    },
  };
}

export async function recordTurntableCanvas(
  canvas: HTMLCanvasElement,
  renderFrame: (fraction: number) => void,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<Blob> {
  if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") {
    throw new Error("当前浏览器不支持视频导出，请使用最新版 Chrome、Edge 或 Safari。");
  }
  if (signal.aborted) throw new DOMException("已取消", "AbortError");
  if (document.hidden) throw new Error("请保持试样台页面在前台再导出视频。");
  renderFrame(0);
  const stream = canvas.captureStream(TURNTABLE_VIDEO_FPS);
  let recorder: MediaRecorder | undefined;
  try {
    // Prefer MP4/H.264 for phones and messaging apps. Try the browser's actual
    // supported encoders rather than relying on its user agent.
    for (const mimeType of VIDEO_TYPES) {
      if (typeof MediaRecorder.isTypeSupported === "function" && !MediaRecorder.isTypeSupported(mimeType)) continue;
      try {
        recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
        break;
      } catch { /* Try the next supported container/encoder. */ }
    }
    if (!recorder) recorder = new MediaRecorder(stream, { videoBitsPerSecond: 8_000_000 });
    const activeRecorder = recorder;
    return await new Promise<Blob>((resolve, reject) => {
      const chunks: Blob[] = [];
      let animation = 0;
      let stopTimer = 0;
      let watchdog = 0;
      let settled = false;
      let completedTurn = false;
      let lastPercent = -1;
      let lastRender = -Infinity;
      const clear = () => {
        cancelAnimationFrame(animation);
        window.clearTimeout(stopTimer);
        window.clearTimeout(watchdog);
        signal.removeEventListener("abort", abort);
        document.removeEventListener("visibilitychange", visibilityChanged);
        activeRecorder.ondataavailable = null;
        activeRecorder.onstop = null;
        activeRecorder.onerror = null;
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        clear();
        try { if (activeRecorder.state !== "inactive") activeRecorder.stop(); } catch { /* already stopped */ }
        reject(error);
      };
      const abort = () => fail(new DOMException("已取消", "AbortError"));
      const visibilityChanged = () => {
        if (document.hidden) fail(new Error("录制中断，请保持试样台页面在前台重试。"));
      };
      activeRecorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      activeRecorder.onerror = () => fail(new Error("浏览器视频编码失败，请重试或更换浏览器。"));
      activeRecorder.onstop = () => {
        if (settled) return;
        if (!completedTurn) { fail(new Error("视频录制提前结束，请重试。")); return; }
        const type = chunks[0]?.type || activeRecorder.mimeType || "video/webm";
        const blob = new Blob(chunks, { type });
        if (!blob.size) { fail(new Error("未生成视频，请重试。")); return; }
        settled = true;
        clear();
        resolve(blob);
      };
      signal.addEventListener("abort", abort, { once: true });
      document.addEventListener("visibilitychange", visibilityChanged);
      const start = performance.now();
      const tick = (now: number) => {
        if (settled) return;
        try {
          const fraction = Math.max(0, Math.min(1, (now - start) / TURNTABLE_VIDEO_DURATION_MS));
          // captureStream limits capture to 30 fps; skip extra renders on
          // high-refresh screens while keeping the full turn time-based.
          if (now - lastRender >= 1000 / TURNTABLE_VIDEO_FPS - 3 || fraction >= 1) {
            renderFrame(fraction);
            lastRender = now;
          }
          const percent = Math.floor(fraction * 100);
          if (percent !== lastPercent) {
            lastPercent = percent;
            onProgress(percent);
          }
          if (fraction < 1) animation = requestAnimationFrame(tick);
          else {
            completedTurn = true;
            stopTimer = window.setTimeout(() => {
              try { activeRecorder.stop(); } catch (error) { fail(error); }
            }, 50);
          }
        } catch (error) { fail(error); }
      };
      try {
        if (signal.aborted) { abort(); return; }
        activeRecorder.start();
        // Render again after start so the first recorded frame is the start angle.
        renderFrame(0);
        onProgress(0);
        animation = requestAnimationFrame(tick);
        watchdog = window.setTimeout(() => fail(new Error("视频导出超时，请重试。")), TURNTABLE_VIDEO_DURATION_MS + 15000);
      } catch (error) { fail(error); }
    });
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
}
