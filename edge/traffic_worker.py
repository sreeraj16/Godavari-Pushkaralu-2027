"""
SANGAM Edge Traffic CV Worker (CPU-first)
- YOLOv8n vehicle detection (COCO classes: car=2, motorcycle=3, bus=5, truck=7) + ByteTrack
- EMA vehicle count smoothing + rule-based congestion level
- Speed estimation ONLY when px_per_meter calibration exists; otherwise reports relative_flow_uncalibrated
- Never infers road closure from low speed alone.
"""
from datetime import datetime, timezone
import os
from typing import Any, Dict, List, Optional
import uuid

try:
    import cv2  # type: ignore
except Exception:
    cv2 = None

try:
    from ultralytics import YOLO  # type: ignore
except Exception:
    YOLO = None

VEHICLE_CLASSES = [2, 3, 5, 7]


def classify_congestion(smoothed_vehicles: float) -> str:
    if smoothed_vehicles >= 80:
        return "gridlock"
    if smoothed_vehicles >= 50:
        return "high"
    if smoothed_vehicles >= 25:
        return "moderate"
    return "low"


class TrafficVideoWorker:
    def __init__(
        self,
        model_path: str = "yolov8n.pt",
        device: Optional[str] = None,
        sample_rate: Optional[int] = None,
        imgsz: Optional[int] = None,
        ema_alpha: float = 0.35,
    ):
        self.device = device or os.getenv("MODEL_DEVICE", "cpu")
        self.sample_rate = sample_rate or int(os.getenv("FRAME_SAMPLE_RATE", "2"))
        self.imgsz = imgsz or int(os.getenv("INFERENCE_RESOLUTION", "640"))
        self.ema_alpha = ema_alpha
        self.model = None
        self.model_error: Optional[str] = None

        if YOLO is None:
            self.model_error = "ultralytics package not installed"
        else:
            try:
                self.model = YOLO(model_path)
            except Exception as exc:
                self.model_error = f"model load failed: {exc}"

    def process_video(
        self,
        video_source: str,
        road_id: str = "road-01",
        ghat_id: str = "Pushkar Ghat",
        px_per_meter: Optional[float] = None,
        max_frames: int = 60,
    ) -> Dict[str, Any]:
        if self.model is None or cv2 is None:
            return {
                "ok": False,
                "status": "model unavailable",
                "reason": self.model_error or "OpenCV unavailable",
                "events": [],
            }

        cap = cv2.VideoCapture(video_source)
        if not cap.isOpened():
            return {"ok": False, "status": "video_open_failed", "events": []}

        ema_vehicles = 0.0
        frame_idx = 0
        events: List[Dict[str, Any]] = []
        correlation_id = str(uuid.uuid4())

        try:
            while frame_idx < max_frames:
                ret, frame = cap.read()
                if not ret:
                    break
                frame_idx += 1
                if frame_idx % max(1, self.sample_rate) != 0:
                    continue

                results = self.model.track(
                    frame,
                    persist=True,
                    tracker="bytetrack.yaml",
                    classes=VEHICLE_CLASSES,
                    imgsz=self.imgsz,
                    device=self.device,
                    verbose=False,
                )
                count = 0
                if results and len(results) > 0 and results[0].boxes is not None:
                    count = len(results[0].boxes)

                ema_vehicles = count if ema_vehicles == 0 else (self.ema_alpha * count + (1 - self.ema_alpha) * ema_vehicles)
                congestion = classify_congestion(ema_vehicles)

                events.append(
                    {
                        "event_id": str(uuid.uuid4()),
                        "event_type": "traffic.detected",
                        "source": "video_file",
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                        "ghat_id": ghat_id,
                        "severity": "high" if congestion == "gridlock" else "medium" if congestion == "high" else "low",
                        "status": "new",
                        "correlation_id": correlation_id,
                        "schema_version": 1,
                        "payload": {
                            "road_id": road_id,
                            "vehicle_count": int(round(ema_vehicles)),
                            "calibrated": bool(px_per_meter and px_per_meter > 0),
                            "avg_speed_est": None,  # Populated only with homography/track calibration
                            "speed_unit": "kmph_calibrated" if (px_per_meter and px_per_meter > 0) else "relative_flow_uncalibrated",
                            "congestion_level": congestion,
                            "model_ref": f"yolov8n-traffic-{self.device}",
                            "device_id": "edge-laptop-01",
                        },
                    }
                )
        finally:
            cap.release()

        return {"ok": True, "status": "completed", "frames_read": frame_idx, "events": events}
