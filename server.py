# server.py
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
import random
import uuid
import time

app = FastAPI()

app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)

def generate_id(prefix: str = "") -> str:
    """Generate unique ID with timestamp"""
    return f"{prefix}{int(time.time() * 1000)}_{uuid.uuid4().hex[:5]}"

# Master yards configuration (matches master_data.json)
YARD_CONFIG = {
    "yard_A": {
        "id": "yard_A",
        "name": "BLOCK A (Exchange)",
        "basePosition": [150, 130],
        "config": {"bayCount": 60, "rowCount": 4, "tierCount": 1, "laneSide": "top"}
    },
    "yard_B1": {
        "id": "yard_B1",
        "name": "BLOCK B1 (Storage)",
        "basePosition": [150, 220],
        "config": {"bayCount": 60, "rowCount": 6, "tierCount": 5, "laneSide": "right"}
    },
    "yard_C": {
        "id": "yard_C",
        "name": "BLOCK C (Reefer)",
        "basePosition": [150, 320],
        "config": {"bayCount": 60, "rowCount": 4, "tierCount": 3, "laneSide": "right"}
    },
    "yard_D": {
        "id": "yard_D",
        "name": "BLOCK D (Gate)",
        "basePosition": [150, 410],
        "config": {"bayCount": 60, "rowCount": 4, "tierCount": 1, "laneSide": "bottom"}
    }
}

# Path lines (matches master_data.json)
PATH_LINES = [
    {"id": "road_quay", "start": {"x": 100, "z": 100}, "end": {"x": 1100, "z": 100}, "visible": True},
    {"id": "road_A_top", "start": {"x": 100, "z": 120}, "end": {"x": 1100, "z": 120}, "visible": True},
    {"id": "road_mid_1", "start": {"x": 100, "z": 200}, "end": {"x": 1100, "z": 200}, "visible": True},
    {"id": "road_mid_2", "start": {"x": 100, "z": 300}, "end": {"x": 1100, "z": 300}, "visible": True},
    {"id": "road_mid_3", "start": {"x": 100, "z": 390}, "end": {"x": 1100, "z": 390}, "visible": True},
    {"id": "road_bottom", "start": {"x": 100, "z": 480}, "end": {"x": 1100, "z": 480}, "visible": True}
]

# Pre-generated 20 plans queue
plan_queue: List[Dict[str, Any]] = []
plan_index = 0
action_counter = 0

def generate_single_plan(index: int) -> Dict[str, Any]:
    """Generate a single action plan"""
    # Select container type based on distribution
    rand = random.random()
    if rand < 0.6:
        cont_type = "dry"
        variant = "orange"
    elif rand < 0.85:
        cont_type = "reefer"
        variant = "blue"
    else:
        cont_type = "hazard"
        variant = "red"

    # Select yard based on container type
    if cont_type == "reefer":
        target_yard_id = "yard_C"  # Reefer yard
    elif cont_type == "hazard":
        target_yard_id = "yard_B1"  # Storage yard for hazard
    else:
        # Distribute dry containers
        yards = ["yard_A", "yard_B1", "yard_D"]
        target_yard_id = random.choice(yards)

    yard_config = YARD_CONFIG[target_yard_id]

    # Generate position in yard
    bay = random.randint(0, yard_config["config"]["bayCount"] - 1)
    row = random.randint(0, yard_config["config"]["rowCount"] - 1)
    tier = random.randint(0, min(2, yard_config["config"]["tierCount"] - 1))

    container_id = f"PLAN-{index+1:03d}"

    return {
        "plan_id": f"plan_{index+1:03d}",
        "action": "DISCHARGE",  # or DELIVERY
        "container": {
            "id": container_id,
            "variant": variant,
            "type": cont_type
        },
        "destination": {
            "yardId": target_yard_id,
            "bay": bay,
            "row": row,
            "tier": tier
        },
        "priority": random.randint(1, 5),
        "timestamp": int(time.time() * 1000)
    }

def initialize_plans():
    """Initialize 20 plans at startup"""
    global plan_queue
    plan_queue = []
    for i in range(20):
        plan_queue.append(generate_single_plan(i))
    print(f"[INIT] Generated {len(plan_queue)} plans")
    for p in plan_queue:
        print(f"  - {p['plan_id']}: {p['container']['id']} ({p['container']['variant']}) -> {p['destination']['yardId']}")

# Initialize on startup
initialize_plans()

class RequestPayload(BaseModel):
    truck_id: Optional[str] = None
    request_type: Optional[str] = "get_action"

@app.get("/plans")
async def get_all_plans():
    """Get all 20 plans"""
    return {
        "total": len(plan_queue),
        "plans": plan_queue
    }

@app.get("/plan/{plan_id}")
async def get_single_plan(plan_id: str):
    """Get a specific plan by ID"""
    for p in plan_queue:
        if p["plan_id"] == plan_id:
            return p
    return {"error": "Plan not found"}

@app.post("/get_action")
async def get_action(payload: RequestPayload):
    """
    Get next action from queue.
    Returns the next plan from the 20-plan queue.
    """
    global plan_index, action_counter
    action_counter += 1

    if plan_index >= len(plan_queue):
        # Regenerate plans when exhausted
        initialize_plans()
        plan_index = 0

    current_plan = plan_queue[plan_index]
    plan_index += 1

    # Log action
    print(f"[ACTION #{action_counter}] Truck {payload.truck_id or 'auto'} -> {current_plan['container']['id']} ({current_plan['container']['variant']}) -> {current_plan['destination']['yardId']} Bay:{current_plan['destination']['bay']}")

    # Return in simulation-compatible format
    return {
        "action_id": action_counter,
        "plan": current_plan,
        "container": current_plan["container"],
        "destination": current_plan["destination"],
        "remaining_plans": len(plan_queue) - plan_index
    }

@app.get("/get_plan")
async def get_plan():
    """Get current simulation state/plan overview"""
    return {
        "total_plans": len(plan_queue),
        "current_index": plan_index,
        "remaining": len(plan_queue) - plan_index,
        "action_count": action_counter,
        "plans": plan_queue
    }

@app.post("/reset")
async def reset():
    """Reset and regenerate all plans"""
    global plan_index, action_counter
    plan_index = 0
    action_counter = 0
    initialize_plans()
    return {
        "status": "ok",
        "message": "Plans regenerated",
        "total_plans": len(plan_queue)
    }

@app.get("/status")
async def status():
    """Get server status"""
    return {
        "status": "online",
        "total_plans": len(plan_queue),
        "plans_served": plan_index,
        "total_actions": action_counter
    }

# Legacy endpoint for backward compatibility
@app.post("/predict_destination")
async def predict_destination(payload: RequestPayload):
    """Legacy endpoint - redirects to get_action"""
    return await get_action(payload)

# Jalankan: python -m uvicorn server:app --reload --port 8000
