"use client";

import type {
  FaceLandmarker as FaceLandmarkerT,
  HandLandmarker as HandLandmarkerT,
  PoseLandmarker as PoseLandmarkerT,
  NormalizedLandmark,
} from "@mediapipe/tasks-vision";

/**
 * 카메라 영상에서 얼굴·상체·손을 추적해 프레임마다 태도 특징을 뽑는다.
 * 모든 처리는 브라우저 안에서 일어나고, 영상은 어디로도 보내지 않는다.
 * (모델 파일과 wasm 런타임만 CDN에서 내려받는다)
 */

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const MODELS = {
  face: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
  pose: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  hand: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
};

export type FrameSample = {
  /** 세션 기준 시각(ms) */
  t: number;
  face: boolean;
  /** 고개 좌우·상하 각도(도) */
  yaw: number;
  pitch: number;
  /** 눈동자 좌우·상하 벗어남 (0~1) */
  eyeH: number;
  eyeV: number;
  smile: number;
  tension: number;
  /** 얼굴 상자 (정규화 좌표) */
  faceX: number;
  faceY: number;
  faceW: number;
  /** 어깨선 기울기(도), 어깨 중심 */
  pose: boolean;
  tilt: number;
  shoulderX: number;
  shoulderY: number;
  shoulderW: number;
  hands: number;
  /** 손목 이동량 (정규화 좌표/프레임) */
  handMove: number;
  faceTouch: boolean;
};

type Landmarkers = {
  face: FaceLandmarkerT;
  pose: PoseLandmarkerT;
  hand: HandLandmarkerT;
};

let loading: Promise<Landmarkers> | null = null;

export function loadLandmarkers(): Promise<Landmarkers> {
  if (loading) return loading;
  loading = (async () => {
    const { FilesetResolver, FaceLandmarker, PoseLandmarker, HandLandmarker } = await import(
      "@mediapipe/tasks-vision"
    );
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    const make = async <T,>(fn: (delegate: "GPU" | "CPU") => Promise<T>): Promise<T> => {
      try {
        return await fn("GPU");
      } catch {
        return fn("CPU");
      }
    };
    const [face, pose, hand] = await Promise.all([
      make((delegate) =>
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODELS.face, delegate },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        }),
      ),
      make((delegate) =>
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODELS.pose, delegate },
          runningMode: "VIDEO",
          numPoses: 1,
        }),
      ),
      make((delegate) =>
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODELS.hand, delegate },
          runningMode: "VIDEO",
          numHands: 2,
        }),
      ),
    ]);
    return { face, pose, hand };
  })();
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

const RAD = 180 / Math.PI;

function blend(map: Map<string, number>, name: string): number {
  return map.get(name) ?? 0;
}

export class VisionTracker {
  private raf: number | null = null;
  private lastRun = 0;
  private tick = 0;
  private lastTs = 0;
  private t0 = 0;
  private recording = false;
  private lastPose = { pose: false, tilt: 0, shoulderX: 0.5, shoulderY: 0.5, shoulderW: 0 };
  private lastHands: { hands: number; wrists: NormalizedLandmark[]; all: NormalizedLandmark[][] } = {
    hands: 0,
    wrists: [],
    all: [],
  };
  private prevWrists: NormalizedLandmark[] = [];
  samples: FrameSample[] = [];
  latest: FrameSample | null = null;
  /** 프레임 간격(ms). 저사양 기기에서는 늘린다 */
  interval = 100;

  constructor(
    private video: HTMLVideoElement,
    private lm: Landmarkers,
  ) {}

  start() {
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      const now = performance.now();
      if (now - this.lastRun < this.interval) return;
      if (this.video.readyState < 2 || this.video.videoWidth === 0) return;
      const spent = performance.now();
      this.lastRun = now;
      this.process(now);
      // 처리 시간이 길면 간격을 늘려 화면 끊김을 막는다
      const cost = performance.now() - spent;
      if (cost > this.interval * 0.6) this.interval = Math.min(400, this.interval + 50);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
  }

  begin(t0 = performance.now()) {
    this.t0 = t0;
    this.samples = [];
    this.recording = true;
  }

  end(): FrameSample[] {
    this.recording = false;
    return this.samples;
  }

  private process(now: number) {
    // detectForVideo는 단조 증가하는 타임스탬프가 필요
    const ts = Math.max(now, this.lastTs + 1);
    this.lastTs = ts;
    this.tick += 1;

    if (this.tick % 2 === 0) {
      const pr = this.lm.pose.detectForVideo(this.video, ts);
      const p = pr.landmarks[0];
      if (p && (p[11]?.visibility ?? 1) > 0.5 && (p[12]?.visibility ?? 1) > 0.5) {
        const l = p[11];
        const r = p[12];
        this.lastPose = {
          pose: true,
          tilt: Math.atan2(l.y - r.y, l.x - r.x) * RAD,
          shoulderX: (l.x + r.x) / 2,
          shoulderY: (l.y + r.y) / 2,
          shoulderW: Math.hypot(l.x - r.x, l.y - r.y),
        };
      } else {
        this.lastPose = { ...this.lastPose, pose: false };
      }
    } else {
      const hr = this.lm.hand.detectForVideo(this.video, ts);
      this.lastHands = {
        hands: hr.landmarks.length,
        wrists: hr.landmarks.map((h) => h[0]),
        all: hr.landmarks,
      };
    }

    const fr = this.lm.face.detectForVideo(this.video, ts);
    const face = fr.faceLandmarks[0];
    let sample: FrameSample;
    const hands = this.lastHands;
    let handMove = 0;
    if (hands.wrists.length && this.prevWrists.length) {
      handMove = Math.max(
        ...hands.wrists.map((w) =>
          Math.min(...this.prevWrists.map((p) => Math.hypot(w.x - p.x, w.y - p.y))),
        ),
      );
    }
    this.prevWrists = hands.wrists;

    if (face) {
      let minX = 1;
      let minY = 1;
      let maxX = 0;
      let maxY = 0;
      for (const p of face) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const map = new Map<string, number>();
      for (const c of fr.faceBlendshapes[0]?.categories ?? []) map.set(c.categoryName, c.score);
      const m = fr.facialTransformationMatrixes[0]?.data;
      // 열 우선 4x4 행렬에서 회전 각도 추출
      const yaw = m ? Math.asin(Math.max(-1, Math.min(1, -m[2]))) * RAD : 0;
      const pitch = m ? Math.atan2(m[6], m[10]) * RAD : 0;
      const eyeH = Math.max(
        Math.abs(blend(map, "eyeLookOutLeft") - blend(map, "eyeLookInLeft")),
        Math.abs(blend(map, "eyeLookOutRight") - blend(map, "eyeLookInRight")),
      );
      const eyeV = Math.max(
        (blend(map, "eyeLookDownLeft") + blend(map, "eyeLookDownRight")) / 2,
        (blend(map, "eyeLookUpLeft") + blend(map, "eyeLookUpRight")) / 2,
      );
      const smile = (blend(map, "mouthSmileLeft") + blend(map, "mouthSmileRight")) / 2;
      const tension =
        (blend(map, "browDownLeft") +
          blend(map, "browDownRight") +
          blend(map, "mouthPressLeft") +
          blend(map, "mouthPressRight") +
          blend(map, "mouthFrownLeft") +
          blend(map, "mouthFrownRight")) /
        6;
      // 손가락 끝이 얼굴 상자 안(조금 넓게)에 들어오면 얼굴 만지기
      const padX = (maxX - minX) * 0.1;
      const padY = (maxY - minY) * 0.1;
      const faceTouch = hands.all.some((h) =>
        [4, 8, 12, 16, 20].some((i) => {
          const p = h[i];
          return (
            p &&
            p.x > minX - padX &&
            p.x < maxX + padX &&
            p.y > minY - padY &&
            p.y < maxY + padY
          );
        }),
      );
      sample = {
        t: now - this.t0,
        face: true,
        yaw,
        pitch,
        eyeH,
        eyeV,
        smile,
        tension,
        faceX: (minX + maxX) / 2,
        faceY: (minY + maxY) / 2,
        faceW: maxX - minX,
        ...this.lastPose,
        hands: hands.hands,
        handMove,
        faceTouch,
      };
    } else {
      sample = {
        t: now - this.t0,
        face: false,
        yaw: 0,
        pitch: 0,
        eyeH: 0,
        eyeV: 0,
        smile: 0,
        tension: 0,
        faceX: 0,
        faceY: 0,
        faceW: 0,
        ...this.lastPose,
        hands: hands.hands,
        handMove,
        faceTouch: false,
      };
    }
    this.latest = sample;
    if (this.recording) this.samples.push(sample);
  }
}

/** 화면 밝기 0~255 (조명 점검용) */
export function measureBrightness(video: HTMLVideoElement): number {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 24;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx || video.videoWidth === 0) return 0;
  ctx.drawImage(video, 0, 0, 32, 24);
  const d = ctx.getImageData(0, 0, 32, 24).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return sum / (d.length / 4);
}
