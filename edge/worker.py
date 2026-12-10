"""
SANGAM Edge Crowd Intelligence Worker (CPU-first)
- OpenCV video/RTSP ingestion + configurable frame sampling & inference resolution
- YOLOv8n pretrained person detection + ByteTrack tracking
- Zone polygon point-in-polygon counting
- Farneback optical flow for crowd movement direction & magnitude
- EMA smoothing & configurable risk rules
- Honesty rule: returns "model unavailable" if YOLO/OpenCV cannot run; never fabricates counts.
"""
from datetime import datetime, timezone
import os
from typing import Any, Dict, List, Optional, Tuple
import uuid

import numpy as np

try:
    import cv2  # type: ignore
except Exception:
    cv2 = None

try:
    from ultralytics import YOLO  # type: ignore
except Exception:
    YOLO = None


def point_in_polygon(x: float, y: float, polygon: List[Tuple[float, float]]) -> bool:
    if not polygon:
        return True
    inside = False
    n = len(polygon)
    p1x, p1y = polygon[0]
    for i in range(1, n + 1):
        p2x, p2y = polygon[i % n]
        if min(p1y, p2y) < y <= max(p1y, p2y) and x <= max(p1x, p2x):
            if p1y != p2y:
                xints = (y - p1y) * (p2x - p1x) / (p2y - p1y) + p1x
            else:
                xints = p1x
            if p1x == p2x or x <= xints:
                inside = not inside
        p1x, p1y = p2x, p2y
    return inside


def compute_optical_flow_summary(prev_gray: Any, curr_gray: Any) -> Tuple[str, float]:
    if cv2 is None or prev_gray is None or curr_gray is None:
        return "stationary", 0.0
    flow = cv2.calcOpticalFlowFarneback(
        prev_gray, curr_gray, None, 0.5, 3, 15, 3, 5, 1.2, 0
    )
    mag, ang = cv2.cartToPolar(flow[..., 0], flow[..., 1])
    mean_mag = float(np.mean(mag))
    if mean_mag < 0.35:
        return "stationary", round(mean_mag, 3)
    mean_ang_deg = float(np.degrees(np.mean(ang))) % 360.0
    if 45 <= mean_ang_deg < 135:
        direction = "southbound"
    elif 135 <= mean_ang_deg < 225:
        direction = "westbound"
    elif 225 <= mean_ang_deg < 315:
        direction = "northbound"
    else:
        direction = "eastbound"
    return direction, round(mean_mag, 3)


def evaluate_crowd_risk(
    smoothed_count: float,
    capacity_estimate: int,
    area_sqm: Optional[float] = None,
) -> Dict[str, Any]:
    if area_sqm and area_sqm > 0:
        density_value = round(smoothed_count / area_sqm, 3)
        density_unit = "per_sqm"
        uncalibrated = False
    else:
        density_value = round(smoothed_count / max(1, capacity_estimate), 3)
        density_unit = "relative"
        uncalibrated = True

    cap_ratio = smoothed_count / max(1, capacity_estimate)
    if cap_ratio >= 0.9 or (not uncalibrated and density_value >= 2.0):
        risk_level = "critical"
    elif cap_ratio >= 0.7 or (not uncalibrated and density_value >= 1.2):
        risk_level = "high"
    elif cap_ratio >= 0.4:
        risk_level = "moderate"
    else:
        risk_level = "low"

    return {
        "density_value": density_value,
        "density_unit": density_unit,
        "uncalibrated": uncalibrated,
        "risk_level": risk_level,
    }


class CrowdVideoWorker:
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

    def status(self) -> Dict[str, Any]:
        return {
            "available": self.model is not None and cv2 is not None,
            "status": "ready" if (self.model is not None and cv2 is not None) else "model unavailable",
            "reason": self.model_error or ("opencv unavailable" if cv2 is None else None),
            "device": self.device,
            "imgsz": self.imgsz,
            "sample_rate": self.sample_rate,
        }

    def process_video(
        self,
        video_source: str,
        zone_id: str = "zone-pushkar",
        ghat_id: str = "Pushkar Ghat",
        capacity_estimate: int = 3500,
        area_sqm: Optional[float] = 1800.0,
        polygon_px: Optional[List[Tuple[float, float]]] = None,
        source_kind: str = "video_file",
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

        ema_count = 0.0
        prev_gray = None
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

                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                flow_dir, flow_mag = compute_optical_flow_summary(prev_gray, gray)
                prev_gray = gray

                results = self.model.track(
                    frame,
                    persist=True,
                    tracker="bytetrack.yaml",
                    classes=[0],  # COCO person
                    imgsz=self.imgsz,
                    device=self.device,
                    verbose=False,
                )
                count_in_zone = 0
                if results and len(results) > 0 and results[0].boxes is not None:
                    boxes = results[0].boxes.xyxy.cpu().numpy()
                    for x1, y1, x2, y2 in boxes:
                        cx = float((x1 + x2) / 2.0)
                        cy = float((y1 + y2) / 2.0)
                        if point_in_polygon(cx, cy, polygon_px or []):
                            count_in_zone += 1

                ema_count = count_in_zone if ema_count == 0 else (self.ema_alpha * count_in_zone + (1 - self.ema_alpha) * ema_count)
                risk = evaluate_crowd_risk(ema_count, capacity_estimate, area_sqm)
                severity = "critical" if risk["risk_level"] == "critical" else "high" if risk["risk_level"] == "high" else "medium" if risk["risk_level"] == "moderate" else "low"

                events.append(
                    {
                        "event_id": str(uuid.uuid4()),
                        "event_type": "crowd.detected",
                        "source": source_kind,
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                        "ghat_id": ghat_id,
                        "zone_id": zone_id,
                        "severity": severity,
                        "status": "new",
                        "correlation_id": correlation_id,
                        "schema_version": 1,
                        "payload": {
                            "people_count": int(round(ema_count)),
                            "raw_count": count_in_zone,
                            "density_value": risk["density_value"],
                            "density_unit": risk["density_unit"],
                            "uncalibrated": risk["uncalibrated"],
                            "risk_level": risk["risk_level"],
                            "flow_direction": flow_dir,
                            "flow_magnitude": flow_mag,
                            "model_ref": f"yolov8n-{self.device}",
                            "device_id": "edge-laptop-01",
                        },
                    }
                )
        finally:
            cap.release()

        return {"ok": True, "status": "completed", "frames_read": frame_idx, "events": events}
