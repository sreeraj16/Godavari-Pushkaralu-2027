"""
SANGAM Edge CV Service (FastAPI) — Runs locally on edge laptop (never deployed to Vercel).
"""
from typing import Optional

from fastapi import FastAPI
from pydantic import BaseModel

from buffer import BoundedEventBuffer, post_events_with_buffer
from traffic_worker import TrafficVideoWorker
from worker import CrowdVideoWorker

app = FastAPI(title="SANGAM Edge CV Service", version="1.0.0")
buffer = BoundedEventBuffer()
crowd_worker = CrowdVideoWorker()
traffic_worker = TrafficVideoWorker()


class CrowdProcessRequest(BaseModel):
    video_source: str
    zone_id: str = "zone-pushkar"
    ghat_id: str = "Pushkar Ghat"
    capacity_estimate: int = 3500
    area_sqm: Optional[float] = 1800.0
    max_frames: int = 60


class TrafficProcessRequest(BaseModel):
    video_source: str
    road_id: str = "road-01"
    ghat_id: str = "Pushkar Ghat"
    px_per_meter: Optional[float] = None
    max_frames: int = 60


@app.get("/health")
def health():
    return {
        "ok": True,
        "crowd_model": crowd_worker.status(),
        "buffer_depth": buffer.count(),
    }


@app.post("/crowd/process-video")
def process_crowd_video(req: CrowdProcessRequest):
    out = crowd_worker.process_video(
        video_source=req.video_source,
        zone_id=req.zone_id,
        ghat_id=req.ghat_id,
        capacity_estimate=req.capacity_estimate,
        area_sqm=req.area_sqm,
        max_frames=req.max_frames,
    )
    if not out.get("ok"):
        return out
    sync_res = post_events_with_buffer(out["events"], buffer)
    return {**out, "sync": sync_res}


@app.post("/traffic/process-video")
def process_traffic_video(req: TrafficProcessRequest):
    out = traffic_worker.process_video(
        video_source=req.video_source,
        road_id=req.road_id,
        ghat_id=req.ghat_id,
        px_per_meter=req.px_per_meter,
        max_frames=req.max_frames,
    )
    if not out.get("ok"):
        return out
    sync_res = post_events_with_buffer(out["events"], buffer)
    return {**out, "sync": sync_res}


@app.post("/buffer/flush")
def flush_buffer():
    return post_events_with_buffer([], buffer)
