// app/api/get_action/route.ts
import { NextResponse } from 'next/server';

// Type definitions for the plan format
export interface PlanResponse {
  yards: Record<string, YardPlan>;
  containers: Record<string, ContainerPlan>;
  craneCommands: CraneCommandPlan[];
  pathLines: PathLinePlan[];
  pathCurves: PathCurvePlan[];
  trucks: TruckPlan[];
  truckCommands: TruckCommandPlan[];
}

export interface YardPlan {
  id: string;
  name: string;
  basePosition: [number, number];
  config: {
    bayCount: number;
    rowCount: number;
    tierCount: number;
    laneSide: string;
  };
  craneState: {
    railPositionX: number;
    trolleyPositionZ: number;
    spreaderPositionY: number;
  };
  visible: boolean;
  craneVisible: boolean;
}

export interface ContainerPlan {
  id: string;
  variant: string;
  location: {
    type: 'yard' | 'truck' | 'vessel';
    yardId?: string;
    bay?: number;
    row?: number;
    tier?: number;
    truckId?: string;
  };
  visible: boolean;
}

export interface CraneCommandPlan {
  id: string;
  yardId: string;
  type: 'LOAD' | 'UNLOAD';
  fromBay?: number;
  fromRow?: number;
  toTruckId?: string;
  toBay?: number;
  toRow?: number;
  toTier?: number;
  containerId?: string;
}

export interface PathLinePlan {
  id: string;
  start: { x: number; z: number };
  end: { x: number; z: number };
  visible: boolean;
}

export interface PathCurvePlan {
  fromLineId: string;
  toLineId: string;
  fromOffset: number;
  fromIsPercentage: boolean;
  toOffset: number;
  toIsPercentage: boolean;
  visible: boolean;
}

export interface TruckPlan {
  id: string;
  name: string;
  lineId: string;
  offset: number;
  isPercentage: boolean;
  visible: boolean;
  rearAxle: { x: number; y: number; z: number };
  frontAxle: { x: number; y: number; z: number };
  rotation: number;
  heldContainerId: string | null;
}

export interface TruckCommandPlan {
  id: string;
  truckId: string;
  targetLineId: string;
  targetOffset: number;
  isPercentage: boolean;
}

const PYTHON_SERVER_URL = 'http://127.0.0.1:8000';

// Counter for fallback mode
let fallbackCounter = 0;

// Generate fallback action when server is offline
function generateFallbackAction() {
  fallbackCounter++;
  const yards = ['yard_A', 'yard_B1', 'yard_C', 'yard_D'];
  const variants = ['orange', 'blue', 'red'];
  const yardId = yards[Math.floor(Math.random() * yards.length)];
  const variant = variants[Math.floor(Math.random() * variants.length)];

  return {
    action_id: fallbackCounter,
    plan: {
      plan_id: `fallback_${fallbackCounter}`,
      action: 'DISCHARGE'
    },
    container: {
      id: `FB-${String(fallbackCounter).padStart(3, '0')}`,
      variant: variant,
      type: variant === 'blue' ? 'reefer' : variant === 'red' ? 'hazard' : 'dry'
    },
    destination: {
      yardId: yardId,
      bay: Math.floor(Math.random() * 50),
      row: Math.floor(Math.random() * 4),
      tier: 0
    },
    remaining_plans: 20 - (fallbackCounter % 20)
  };
}

// Default fallback plan when server is offline
const FALLBACK_PLAN: PlanResponse = {
  yards: {
    "yard_offline": {
      id: "yard_offline",
      name: "Yard Offline",
      basePosition: [0, 0],
      config: {
        bayCount: 9,
        rowCount: 4,
        tierCount: 4,
        laneSide: "right"
      },
      craneState: {
        railPositionX: 0,
        trolleyPositionZ: 0,
        spreaderPositionY: 0
      },
      visible: true,
      craneVisible: true
    }
  },
  containers: {},
  craneCommands: [],
  pathLines: [
    {
      id: "line_default",
      start: { x: 100, z: 0 },
      end: { x: -100, z: 0 },
      visible: true
    }
  ],
  pathCurves: [],
  trucks: [],
  truckCommands: []
};

export async function POST(request: Request) {
  const body = await request.json();

  try {
    const res = await fetch(`${PYTHON_SERVER_URL}/get_action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000) // 5 second timeout
    });

    if (!res.ok) throw new Error("Python Server Error");
    const data = await res.json();
    console.log('Received action from Python server:', data);
    console.log(`[API] Action #${data.action_id}: ${data.container?.id} -> ${data.destination?.yardId}`);
    return NextResponse.json(data);

  } catch (error) {
    console.error('Python server offline, using fallback action');
    // Return fallback action when Python server is offline
    const fallbackAction = generateFallbackAction();
    console.log(`[FALLBACK] Action #${fallbackAction.action_id}: ${fallbackAction.container?.id} -> ${fallbackAction.destination?.yardId}`);
    return NextResponse.json(fallbackAction);
  }
}

export async function GET() {
  try {
    const res = await fetch(`${PYTHON_SERVER_URL}/get_plan`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' }
    });

    if (!res.ok) throw new Error("Python Server Error");
    const data: PlanResponse = await res.json();
    return NextResponse.json(data);

  } catch (error) {
    console.error('Python server error, returning fallback:', error);
    return NextResponse.json(FALLBACK_PLAN);
  }
}
