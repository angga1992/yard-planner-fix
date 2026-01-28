// lib/types.ts

export interface Vector3 {
  x: number;
  y?: number;
  z: number;
}

export interface YardConfig {
  bayCount: number;
  rowCount: number;
  tierCount: number;
  laneSide: string;
}

// RTG Crane State - sesuai format plan baru
export interface RTGCraneState {
  railPositionX: number;      // Position along the bay axis
  trolleyPositionZ: number;   // Position across yard (row direction)
  spreaderPositionY: number;  // Height position (0=ground, 100=max up)
  // Alias for backward compatibility
  trolleyPositionY?: number;  // Deprecated: use trolleyPositionZ
  spreaderHeight?: number;    // Deprecated: use spreaderPositionY
  // Extended state for simulation
  spreaderState?: 'open' | 'closed' | 'locked';
  heldContainerId?: string | null;
  operationPhase?: 'idle' | 'moving_to_pickup' | 'moving_to_stack' | 'moving_to_truck' | 'lowering' | 'grabbing' | 'lifting' | 'moving_to_drop' | 'releasing' | 'returning';
  targetBay?: number;
  targetRow?: number;
  targetTruckId?: string;
}

// Yard - sesuai format plan baru
export interface Yard {
  id: string;
  name: string;
  basePosition: [number, number];
  config: YardConfig;
  craneState: RTGCraneState;
  visible: boolean;
  craneVisible?: boolean;
}

// Container Location
export interface ContainerLocation {
  type: 'yard' | 'truck' | 'vessel';
  yardId?: string;
  bay?: number;
  row?: number;
  tier?: number;
  truckId?: string;
  vesselId?: string;
  vesselBay?: number;
  vesselRow?: number;
  vesselTier?: number;
}

// Container with animation state
export interface Container {
  id: string;
  variant: string;
  location: ContainerLocation;
  visible: boolean;
  animationState?: {
    isInTransit: boolean;
    craneId?: string;
    craneType?: 'rtg' | 'quay';
    visualPosition?: { x: number; y: number; z: number };
  };
}

// Path Line - sesuai format plan baru
export interface PathLine {
  id: string;
  start: { x: number; z: number };
  end: { x: number; z: number };
  visible: boolean;
}

// Path Curve - sesuai format plan baru dengan percentage support
export interface PathCurve {
  fromLineId: string;
  toLineId: string;
  fromOffset: number;
  fromIsPercentage: boolean;
  toOffset: number;
  toIsPercentage: boolean;
  visible: boolean;
  // Legacy support
  controlPoint?: { x: number; z: number };
}

// Truck - sesuai format plan baru
export interface Truck {
  id: string;
  name: string;
  lineId: string;
  offset: number;
  isPercentage: boolean;
  visible: boolean;
  rearAxle: { x: number; y?: number; z: number };
  frontAxle: { x: number; y?: number; z: number };
  rotation: number;
  heldContainerId: string | null;
}

// Truck Command - sesuai format plan baru
export interface TruckCommand {
  id: string;
  truckId: string;
  targetLineId: string;
  targetOffset: number;
  isPercentage: boolean;
}

// Crane Command - sesuai format plan baru
export interface CraneCommand {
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

// Vessel Bay for container storage
export interface VesselBay {
  bay: number;
  row: number;
  tier: number;
  containerId: string | null;
}

// Vessel
export interface Vessel {
  id: string;
  name: string;
  position: { x: number; z: number };
  dimensions: { width: number; height: number };
  color: string;
  containerBays?: VesselBay[];
}

// Quay Crane
export interface QuayCrane {
  id: string;
  position: { x: number; z: number };
  trolleyPosition: number;    // 0=vessel side, 100=truck side
  hoistHeight: number;        // 0=down, 100=up
  spreaderState: 'open' | 'closed' | 'locked';
  heldContainerId: string | null;
  operationPhase: 'idle' | 'to_vessel' | 'lowering_vessel' | 'grabbing' | 'lifting' | 'to_truck' | 'lowering_truck' | 'releasing' | 'returning';
  targetTruckId?: string;
  targetVesselBay?: { bay: number; row: number; tier: number };
}

// Simulation Snapshot - format plan dari server
export interface SimulationSnapshot {
  yards: Record<string, Yard>;
  containers: Record<string, Container>;
  craneCommands: CraneCommand[];
  pathLines: PathLine[];
  pathCurves: PathCurve[];
  trucks: Truck[];
  truckCommands: TruckCommand[];
  // Optional untuk backward compatibility
  vessels?: Vessel[];
  quayCranes?: QuayCrane[];
}

// Plan Response from server (same as SimulationSnapshot)
export type PlanResponse = SimulationSnapshot;

// Helper function type for lerp
export function lerp(start: number, end: number, t: number): number {
  return start + (end - start) * t;
}

// Helper to calculate position on path line
export function calculatePositionOnLine(
  line: PathLine,
  offset: number,
  isPercentage: boolean
): { x: number; z: number } {
  const dx = line.end.x - line.start.x;
  const dz = line.end.z - line.start.z;
  const length = Math.sqrt(dx * dx + dz * dz);

  let ratio: number;
  if (isPercentage) {
    ratio = offset / 100;
  } else {
    ratio = offset / length;
  }

  ratio = Math.max(0, Math.min(1, ratio));

  return {
    x: line.start.x + dx * ratio,
    z: line.start.z + dz * ratio
  };
}

// Helper to calculate curve point position
export function calculateCurvePosition(
  fromLine: PathLine,
  toLine: PathLine,
  curve: PathCurve,
  t: number // 0 to 1
): { x: number; z: number } {
  const fromPos = calculatePositionOnLine(fromLine, curve.fromOffset, curve.fromIsPercentage);
  const toPos = calculatePositionOnLine(toLine, curve.toOffset, curve.toIsPercentage);

  // Quadratic bezier with auto control point
  const cpX = (fromPos.x + toPos.x) / 2;
  const cpZ = (fromPos.z + toPos.z) / 2 + 20; // Offset for curve

  const invT = 1 - t;
  return {
    x: invT * invT * fromPos.x + 2 * invT * t * cpX + t * t * toPos.x,
    z: invT * invT * fromPos.z + 2 * invT * t * cpZ + t * t * toPos.z
  };
}
