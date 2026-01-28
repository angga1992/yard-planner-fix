/**
 * Configuration Converter
 * Converts between database models and master_data.json format
 */

import type { Yard, QuayCrane, Vessel, PathLine, PathCurve, Container } from '@prisma/client';

// Database configuration type (from Prisma)
interface DbConfiguration {
  id: string;
  name: string;
  description: string | null;
  terminalWidth: number;
  terminalHeight: number;
  createdAt: Date;
  updatedAt: Date;
  isActive: boolean;
  yards: Yard[];
  quayCranes: QuayCrane[];
  vessels: Vessel[];
  pathLines: PathLine[];
  pathCurves: PathCurve[];
  containers: Container[];
}

// master_data.json format types
interface MasterDataYard {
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
    spreaderState: string;
    heldContainerId: string | null;
    operationPhase: string;
  };
  visible: boolean;
}

interface MasterDataQuayCrane {
  id: string;
  position: { x: number; z: number };
  trolleyPosition: number;
  hoistHeight: number;
  spreaderState: string;
  heldContainerId: string | null;
  operationPhase: string;
}

interface MasterDataVessel {
  id: string;
  name: string;
  position: { x: number; z: number };
  dimensions: { width: number; height: number };
  color: string;
  containerBays: { bay: number; row: number; tier: number; containerId: string | null }[];
}

interface MasterDataPathLine {
  id: string;
  start: { x: number; z: number };
  end: { x: number; z: number };
  visible: boolean;
}

interface MasterDataPathCurve {
  id: string;
  fromLineId: string;
  toLineId: string;
  controlPoint: { x: number; z: number };
}

interface MasterData {
  terminal_config: {
    width: number;
    height: number;
  };
  vessels: MasterDataVessel[];
  quayCranes: MasterDataQuayCrane[];
  yards: Record<string, MasterDataYard>;
  pathLines: MasterDataPathLine[];
  pathCurves: MasterDataPathCurve[];
}

interface YardInventoryItem {
  id: string;
  yardId: string;
  bay: number;
  row: number;
  tier: number;
  variant: string;
}

/**
 * Convert database configuration to master_data.json format
 */
export function convertDbToMasterData(config: DbConfiguration): MasterData {
  // Convert yards to object format
  const yardsObj: Record<string, MasterDataYard> = {};
  config.yards.forEach((yard) => {
    yardsObj[yard.yardId] = {
      id: yard.yardId,
      name: yard.name,
      basePosition: [yard.basePositionX, yard.basePositionZ],
      config: {
        bayCount: yard.bayCount,
        rowCount: yard.rowCount,
        tierCount: yard.tierCount,
        laneSide: yard.laneSide,
      },
      craneState: {
        railPositionX: 50,
        trolleyPositionZ: 50,
        spreaderPositionY: 100,
        spreaderState: 'open',
        heldContainerId: null,
        operationPhase: 'idle',
      },
      visible: yard.visible,
    };
  });

  // Convert quay cranes
  const quayCranes: MasterDataQuayCrane[] = config.quayCranes.map((qc) => ({
    id: qc.craneId,
    position: { x: qc.positionX, z: qc.positionZ },
    trolleyPosition: 50,
    hoistHeight: 100,
    spreaderState: 'open',
    heldContainerId: null,
    operationPhase: 'idle',
  }));

  // Convert vessels
  const vessels: MasterDataVessel[] = config.vessels.map((v) => ({
    id: v.vesselId,
    name: v.name,
    position: { x: v.positionX, z: v.positionZ },
    dimensions: { width: v.width, height: v.height },
    color: v.color,
    containerBays: (v.containerBays as any[]) || [],
  }));

  // Convert path lines
  const pathLines: MasterDataPathLine[] = config.pathLines.map((pl) => ({
    id: pl.lineId,
    start: { x: pl.startX, z: pl.startZ },
    end: { x: pl.endX, z: pl.endZ },
    visible: pl.visible,
  }));

  // Convert path curves
  const pathCurves: MasterDataPathCurve[] = config.pathCurves.map((pc) => ({
    id: pc.curveId,
    fromLineId: pc.fromLineId,
    toLineId: pc.toLineId,
    controlPoint: { x: pc.controlPointX, z: pc.controlPointZ },
  }));

  return {
    terminal_config: {
      width: config.terminalWidth,
      height: config.terminalHeight,
    },
    vessels,
    quayCranes,
    yards: yardsObj,
    pathLines,
    pathCurves,
  };
}

/**
 * Convert database containers to yard_inventory.json format
 */
export function convertDbToInventory(containers: Container[]): YardInventoryItem[] {
  return containers
    .filter((c) => c.yardId) // Only yard containers
    .map((c) => ({
      id: c.containerId,
      yardId: c.yardId,
      bay: c.bay,
      row: c.row,
      tier: c.tier,
      variant: c.variant,
    }));
}

/**
 * Convert master_data.json format to database-compatible format
 */
export function convertMasterDataToDb(masterData: MasterData, configId: string) {
  const yards = Object.values(masterData.yards).map((yard) => ({
    yardId: yard.id,
    name: yard.name,
    basePositionX: yard.basePosition[0],
    basePositionZ: yard.basePosition[1],
    bayCount: yard.config.bayCount,
    rowCount: yard.config.rowCount,
    tierCount: yard.config.tierCount,
    laneSide: yard.config.laneSide,
    visible: yard.visible,
    configurationId: configId,
  }));

  const quayCranes = masterData.quayCranes.map((qc) => ({
    craneId: qc.id,
    positionX: qc.position.x,
    positionZ: qc.position.z,
    configurationId: configId,
  }));

  const vessels = masterData.vessels.map((v) => ({
    vesselId: v.id,
    name: v.name,
    positionX: v.position.x,
    positionZ: v.position.z,
    width: v.dimensions.width,
    height: v.dimensions.height,
    color: v.color,
    containerBays: v.containerBays,
    configurationId: configId,
  }));

  const pathLines = masterData.pathLines.map((pl) => ({
    lineId: pl.id,
    startX: pl.start.x,
    startZ: pl.start.z,
    endX: pl.end.x,
    endZ: pl.end.z,
    visible: pl.visible,
    configurationId: configId,
  }));

  const pathCurves = masterData.pathCurves.map((pc) => ({
    curveId: pc.id,
    fromLineId: pc.fromLineId,
    toLineId: pc.toLineId,
    controlPointX: pc.controlPoint.x,
    controlPointZ: pc.controlPoint.z,
    configurationId: configId,
  }));

  return {
    yards,
    quayCranes,
    vessels,
    pathLines,
    pathCurves,
  };
}

/**
 * Convert inventory format to database containers
 */
export function convertInventoryToDb(inventory: YardInventoryItem[], configId: string) {
  return inventory.map((item) => ({
    containerId: item.id,
    yardId: item.yardId,
    bay: item.bay,
    row: item.row,
    tier: item.tier,
    variant: item.variant,
    configurationId: configId,
  }));
}
