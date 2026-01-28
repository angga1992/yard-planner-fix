// lib/simulation_engine.ts
import { SimulationSnapshot, Truck, TruckCommand, Container, Vessel, QuayCrane, RTGCraneState, Yard, VesselBay, lerp } from './types';

type EventCallback = (message: string, type: 'info' | 'loading' | 'unloading' | 'moving', simTime: number) => void;

// Plan from API
interface PlanAction {
  plan_id: string;
  action: string;
  container: {
    id: string;
    variant: string;
    type: string;
  };
  destination: {
    yardId: string;
    bay: number;
    row: number;
    tier: number;
  };
  priority: number;
}

// Scheduled Event
interface ScheduledEvent {
  id: string;
  time: number; // simulation time in seconds
  type: 'TRUCK_SPAWN' | 'CRANE_START' | 'CONTAINER_MOVE' | 'TRUCK_DEPART';
  data: any;
  completed: boolean;
}

// Job types for trucks
type TruckJobType = 'DISCHARGE' | 'DELIVERY';

interface TruckJob {
  type: TruckJobType;
  planId: string;
  container: any;
  destination: {
    line: string;
    offset: number;
    yardId: string;
    bay: number;
    row: number;
  };
  state: string;
  timer: number;
  turnProgress?: number;
  turnStart?: { x: number; z: number };
}

export class SimulationEngine {
  private masterData: any;
  private trucks: Truck[] = [];
  private commands: TruckCommand[] = [];
  private containers: Record<string, Container> = {};

  // Simulation Time
  private simTime: number = 0; // in seconds
  private simStartTime: number = 8 * 3600; // Start at 08:00:00
  private lastRealTime: number = 0;

  // Settings
  private speedMultiplier: number = 1;
  private isPaused: boolean = true; // Start paused

  // Plan-based scheduling
  private planQueue: PlanAction[] = [];
  private scheduledEvents: ScheduledEvent[] = [];
  private currentPlanIndex: number = 0;
  private eventIdCounter: number = 0;

  // Truck counters
  private dischargeTruckCounter: number = 0;
  private deliveryTruckCounter: number = 0;

  // API tracking & Status
  private apiCallCounter: number = 0;
  private isInitialized: boolean = false;
  
  // SEQUENTIAL API TRACKING (NEW)
  private maxConcurrentTrucks: number = 1; // Konfigurasi: 1 truk per waktu
  private completedJobs: number = 0;
  private totalPlansToFetch: number = 20; // Target total job
  private isRequesting: boolean = false;  // Mencegah double fetch

  // Event callback
  private eventCallback: EventCallback | null = null;

  constructor() {}

  setEventCallback(callback: EventCallback) {
    this.eventCallback = callback;
  }

  private logEvent(message: string, type: 'info' | 'loading' | 'unloading' | 'moving') {
    if (this.eventCallback) {
      this.eventCallback(message, type, this.simTime + this.simStartTime);
    }
  }

  // Format simulation time
  getSimulationTime(): string {
    const totalSeconds = Math.floor(this.simTime + this.simStartTime);
    const hours = Math.floor(totalSeconds / 3600) % 24;
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }

  getSimulationTimeSeconds(): number {
    return this.simTime;
  }

  // Get next scheduled event
  getNextEvent(): ScheduledEvent | null {
    const pending = this.scheduledEvents.filter(e => !e.completed);
    if (pending.length === 0) return null;
    return pending.reduce((a, b) => a.time < b.time ? a : b);
  }

  // Skip to next event
  skipToNextEvent(): void {
    const nextEvent = this.getNextEvent();
    if (nextEvent) {
      this.simTime = nextEvent.time - 0.1; // Jump to just before the event
    }
  }

  // Get event queue status
  getEventQueueStatus(): { total: number; pending: number; completed: number } {
    const total = this.scheduledEvents.length;
    const completed = this.scheduledEvents.filter(e => e.completed).length;
    return { total, pending: total - completed, completed };
  }

  async init() {
    try {
      // 1. Load Master Data (Peta)
      const resMaster = await fetch('/master_data.json');
      this.masterData = await resMaster.json();

      // 2. Load Inventory Data (Posisi Container Asli)
      const resInv = await fetch('/yard_inventory.json');
      const inventoryData = await resInv.json();

      // 3. Masukkan ke dalam State Simulasi
      inventoryData.forEach((item: any) => {
        this.containers[item.id] = {
          id: item.id,
          variant: item.variant,
          visible: true,
          location: {
            type: "yard",
            yardId: item.yardId,
            bay: item.bay,
            row: item.row,
            tier: item.tier
          }
        };
      });

      // 4. Initialize vessel containers
      if (this.masterData.vessels) {
        this.masterData.vessels.forEach((vessel: Vessel) => {
          if (vessel.containerBays) {
            vessel.containerBays.forEach((bay: VesselBay) => {
              if (bay.containerId) {
                this.containers[bay.containerId] = {
                  id: bay.containerId,
                  variant: ['red', 'blue', 'orange'][Math.floor(Math.random() * 3)],
                  visible: true,
                  location: {
                    type: 'vessel',
                    vesselId: vessel.id,
                    vesselBay: bay.bay,
                    vesselRow: bay.row,
                    vesselTier: bay.tier
                  }
                };
              }
            });
          }
        });
      }

      // 5. Initialize RTG crane states
      if (this.masterData.yards) {
        Object.values(this.masterData.yards).forEach((yard: any) => {
          if (yard.craneState) {
            yard.craneState.operationPhase = yard.craneState.operationPhase || 'idle';
            yard.craneState.spreaderState = yard.craneState.spreaderState || 'open';
            yard.craneState.spreaderPositionY = yard.craneState.spreaderPositionY ?? 100;
            yard.craneState.trolleyPositionZ = yard.craneState.trolleyPositionZ ?? 50;
          }
        });
      }

      // 6. Initialize Quay crane states
      if (this.masterData.quayCranes) {
        this.masterData.quayCranes.forEach((qc: QuayCrane) => {
          qc.operationPhase = qc.operationPhase || 'idle';
          qc.spreaderState = qc.spreaderState || 'open';
          qc.trolleyPosition = qc.trolleyPosition ?? 50;
          qc.hoistHeight = qc.hoistHeight ?? 100;
        });
      }

      // 7. Initialize Sequential Flow (MODIFIED)
      // Tidak lagi fetch 20 sekaligus di awal, tapi start flow.
      this.isInitialized = true;
      this.logEvent('Simulation ready - Starting Sequential API Flow', 'info');
      
      // Trigger fetch pertama
      this.checkAndFetchNextPlan();

    } catch (e) {
      console.error("Failed to load data", e);
    }
  }

  // --- SEQUENTIAL FETCH LOGIC (NEW) ---

  // Check condition and fetch if allowed
  checkAndFetchNextPlan(): void {
    // 1. Check limit total job
    if (this.completedJobs + this.trucks.length >= this.totalPlansToFetch) {
       if (this.trucks.length === 0 && this.completedJobs >= this.totalPlansToFetch) {
           this.logEvent('All jobs completed.', 'info');
       }
       return;
    }

    // 2. Check concurrency (Sequensial = 1 truck at a time)
    if (this.trucks.length < this.maxConcurrentTrucks && !this.isRequesting) {
        this.fetchSinglePlan();
    }
  }

  // Fetch exactly ONE plan
  async fetchSinglePlan(): Promise<void> {
    if (this.isRequesting) return;
    this.isRequesting = true;

    try {
        this.apiCallCounter++;
        const currentId = this.apiCallCounter;
        this.logEvent(`Fetching next job (#${currentId})...`, 'loading');

        const res = await fetch('/api/get_action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ truck_id: `seq_${currentId}` })
        });
        const data = await res.json();

        if (data.container && data.destination) {
            const plan: PlanAction = {
                plan_id: data.plan?.plan_id || `plan_${currentId}`,
                action: data.plan?.action || 'DISCHARGE',
                container: data.container,
                destination: data.destination,
                priority: 1
            };

            // Langsung spawn truk (Realtime injection)
            this.spawnTruckFromPlan(plan);
            this.planQueue.push(plan); // Optional: keep history
        } else {
            this.logEvent(`API returned empty plan #${currentId}`, 'info');
        }

    } catch (e) {
        console.error("API Error", e);
        this.logEvent('API Fetch Failed', 'info');
    } finally {
        this.isRequesting = false;
        // Check again immediately (in case maxConcurrent > 1)
        this.checkAndFetchNextPlan();
    }
  }

  // Schedule an event (Masih digunakan untuk event internal jika perlu)
  scheduleEvent(event: ScheduledEvent): void {
    this.scheduledEvents.push(event);
    this.scheduledEvents.sort((a, b) => a.time - b.time);
  }

  setSpeed(multiplier: number) { this.speedMultiplier = multiplier; }
  setPaused(paused: boolean) { this.isPaused = paused; }
  getPaused(): boolean { return this.isPaused; }

  // Map yard ID to road line
  getYardRoadLine(yardId: string): { line: string; offset: number } {
    switch (yardId) {
      case 'yard_A': return { line: 'road_A_top', offset: 200 + Math.random() * 500 };
      case 'yard_B1': return { line: 'road_mid_1', offset: 200 + Math.random() * 500 };
      case 'yard_C': return { line: 'road_mid_2', offset: 200 + Math.random() * 500 };
      case 'yard_D': return { line: 'road_bottom', offset: 200 + Math.random() * 400 };
      default: return { line: 'road_A_top', offset: 300 };
    }
  }

  // Spawn truck based on plan
  spawnTruckFromPlan(plan: PlanAction): void {
    this.dischargeTruckCounter++;
    const truckId = `DT-${this.dischargeTruckCounter}`;

    const roadInfo = this.getYardRoadLine(plan.destination.yardId);

    // Create truck
    const truck: Truck = {
      id: truckId,
      name: truckId,
      lineId: 'road_quay',
      offset: 0,
      isPercentage: false,
      visible: true,
      rearAxle: { x: 100, z: 100 },
      frontAxle: { x: 108, z: 100 },
      rotation: 0,
      heldContainerId: null
    };

    // Assign job from plan
    (truck as any).jobData = {
      type: 'DISCHARGE',
      planId: plan.plan_id,
      container: {
        id: plan.container.id,
        variant: plan.container.variant
      },
      destination: {
        line: roadInfo.line,
        offset: roadInfo.offset,
        yardId: plan.destination.yardId,
        bay: plan.destination.bay,
        row: plan.destination.row
      },
      state: 'TO_QUAY',
      timer: 0
    } as TruckJob;

    this.trucks.push(truck);
    this.logEvent(`${truckId} dispatched for ${plan.container.id} -> ${plan.destination.yardId}`, 'info');
  }

  // Find truck waiting at quay
  findTruckWaitingAtQuay(): Truck | null {
    return this.trucks.find(t => {
      const job = (t as any).jobData as TruckJob;
      return job && job.type === 'DISCHARGE' && job.state === 'WAITING_LOAD' && t.lineId === 'road_quay';
    }) || null;
  }

  // Find truck waiting at yard
  findTruckWaitingAtYard(yardId: string): Truck | null {
    return this.trucks.find(t => {
      const job = (t as any).jobData as TruckJob;
      if (!job) return false;
      if (job.type === 'DISCHARGE' && job.state === 'WAITING_UNLOAD' && job.destination?.yardId === yardId) {
        return true;
      }
      return false;
    }) || null;
  }

  // Get next container from vessel
  getNextVesselContainer(): { vessel: Vessel; bay: VesselBay } | null {
    if (!this.masterData?.vessels) return null;

    for (const vessel of this.masterData.vessels) {
      if (vessel.containerBays) {
        for (const bay of vessel.containerBays) {
          if (bay.containerId) {
            const container = this.containers[bay.containerId];
            if (container && !container.animationState?.isInTransit) {
              return { vessel, bay };
            }
          }
        }
      }
    }
    return null;
  }

  // Process scheduled events (Legacy support for internal events)
  processEvents(): void {
    const currentTime = this.simTime;

    for (const event of this.scheduledEvents) {
      if (event.completed) continue;
      if (event.time > currentTime) continue;

      switch (event.type) {
        case 'TRUCK_SPAWN':
          this.spawnTruckFromPlan(event.data as PlanAction);
          break;
      }

      event.completed = true;
    }
  }

  // Update Quay Cranes
  updateQuayCranes(): void {
    if (!this.masterData?.quayCranes) return;

    this.masterData.quayCranes.forEach((qc: QuayCrane) => {
      const lerpSpeed = 0.02 * this.speedMultiplier;

      switch (qc.operationPhase) {
        case 'idle': {
          const waitingTruck = this.findTruckWaitingAtQuay();
          if (waitingTruck && Math.abs(waitingTruck.rearAxle.x - qc.position.x) < 80) {
            const vesselContainer = this.getNextVesselContainer();
            if (vesselContainer) {
              qc.operationPhase = 'to_vessel';
              qc.targetTruckId = waitingTruck.id;
              qc.targetVesselBay = {
                bay: vesselContainer.bay.bay,
                row: vesselContainer.bay.row,
                tier: vesselContainer.bay.tier
              };
            }
          }
          break;
        }

        case 'to_vessel': {
          qc.trolleyPosition = lerp(qc.trolleyPosition, 0, lerpSpeed);
          if (qc.trolleyPosition < 3) {
            qc.operationPhase = 'lowering_vessel';
          }
          break;
        }

        case 'lowering_vessel': {
          qc.hoistHeight = lerp(qc.hoistHeight, 0, lerpSpeed * 1.5);
          if (qc.hoistHeight < 3) {
            qc.operationPhase = 'grabbing';
          }
          break;
        }

        case 'grabbing': {
          qc.spreaderState = 'locked';
          if (qc.targetVesselBay && this.masterData.vessels) {
            for (const vessel of this.masterData.vessels) {
              if (vessel.containerBays) {
                const bay = vessel.containerBays.find((b: VesselBay) =>
                  b.bay === qc.targetVesselBay!.bay &&
                  b.row === qc.targetVesselBay!.row &&
                  b.tier === qc.targetVesselBay!.tier
                );
                if (bay && bay.containerId) {
                  qc.heldContainerId = bay.containerId;
                  this.logEvent(`QC grabbed ${bay.containerId} from vessel`, 'loading');
                  if (this.containers[bay.containerId]) {
                    this.containers[bay.containerId].animationState = {
                      isInTransit: true,
                      craneId: qc.id,
                      craneType: 'quay'
                    };
                  }
                  bay.containerId = null;
                  break;
                }
              }
            }
          }
          qc.operationPhase = 'lifting';
          break;
        }

        case 'lifting': {
          qc.hoistHeight = lerp(qc.hoistHeight, 100, lerpSpeed * 1.2);
          if (qc.hoistHeight > 95) {
            qc.operationPhase = 'to_truck';
          }
          break;
        }

        case 'to_truck': {
          qc.trolleyPosition = lerp(qc.trolleyPosition, 100, lerpSpeed);
          if (qc.trolleyPosition > 95) {
            qc.operationPhase = 'lowering_truck';
          }
          break;
        }

        case 'lowering_truck': {
          qc.hoistHeight = lerp(qc.hoistHeight, 30, lerpSpeed * 1.5);
          if (qc.hoistHeight < 35) {
            qc.operationPhase = 'releasing';
          }
          break;
        }

        case 'releasing': {
          qc.spreaderState = 'open';
          if (qc.heldContainerId && qc.targetTruckId) {
            const truck = this.trucks.find(t => t.id === qc.targetTruckId);
            if (truck) {
              this.logEvent(`QC loaded ${qc.heldContainerId} onto ${truck.id}`, 'loading');
              truck.heldContainerId = qc.heldContainerId;
              if (this.containers[qc.heldContainerId]) {
                this.containers[qc.heldContainerId].animationState = undefined;
                this.containers[qc.heldContainerId].location = {
                  type: 'truck',
                  truckId: truck.id
                };
              }
              const job = (truck as any).jobData;
              if (job) {
                job.state = 'TURNING_TO_YARD';
                job.turnProgress = 0;
                job.turnStart = { x: truck.rearAxle.x, z: truck.rearAxle.z };
                this.logEvent(`${truck.id} heading to ${job.destination.yardId}`, 'moving');
              }
            }
          }
          qc.heldContainerId = null;
          qc.targetTruckId = undefined;
          qc.targetVesselBay = undefined;
          qc.operationPhase = 'returning';
          break;
        }

        case 'returning': {
          qc.hoistHeight = lerp(qc.hoistHeight, 100, lerpSpeed);
          qc.trolleyPosition = lerp(qc.trolleyPosition, 50, lerpSpeed);
          if (qc.hoistHeight > 95 && Math.abs(qc.trolleyPosition - 50) < 5) {
            qc.operationPhase = 'idle';
          }
          break;
        }
      }
    });
  }

  // Update RTG Cranes
  updateRTGCranes(): void {
    if (!this.masterData?.yards) return;

    Object.values(this.masterData.yards).forEach((yard: any) => {
      const crane = yard.craneState as RTGCraneState;
      if (!crane) return;

      const lerpSpeed = 0.03 * this.speedMultiplier;

      switch (crane.operationPhase) {
        case 'idle': {
          const waitingTruck = this.findTruckWaitingAtYard(yard.id);
          if (waitingTruck) {
            const job = (waitingTruck as any).jobData;
            crane.operationPhase = 'moving_to_pickup';
            crane.targetTruckId = waitingTruck.id;
            crane.targetBay = job?.destination?.bay || 10;
            crane.targetRow = job?.destination?.row || 1;
          }
          break;
        }

        case 'moving_to_pickup': {
          const truck = this.trucks.find(t => t.id === crane.targetTruckId);
          if (truck) {
            const targetX = Math.max(0, truck.rearAxle.x - yard.basePosition[0]);
            crane.railPositionX = lerp(crane.railPositionX, targetX, lerpSpeed);
            crane.trolleyPositionZ = lerp(crane.trolleyPositionZ ?? 50, 0, lerpSpeed);

            if (Math.abs(crane.railPositionX - targetX) < 5 && (crane.trolleyPositionZ ?? 50) < 5) {
              crane.operationPhase = 'lowering';
            }
          }
          break;
        }

        case 'lowering': {
          crane.spreaderPositionY = lerp(crane.spreaderPositionY ?? 100, 0, lerpSpeed * 1.5);
          if ((crane.spreaderPositionY ?? 100) < 5) {
            crane.operationPhase = 'grabbing';
          }
          break;
        }

        case 'grabbing': {
          crane.spreaderState = 'locked';
          const truck = this.trucks.find(t => t.id === crane.targetTruckId);
          if (truck && truck.heldContainerId) {
            crane.heldContainerId = truck.heldContainerId;
            this.logEvent(`RTG picked ${truck.heldContainerId} from ${truck.id}`, 'unloading');
            if (this.containers[truck.heldContainerId]) {
              this.containers[truck.heldContainerId].animationState = {
                isInTransit: true,
                craneId: yard.id,
                craneType: 'rtg'
              };
            }
            truck.heldContainerId = null;
          }
          crane.operationPhase = 'lifting';
          break;
        }

        case 'lifting': {
          crane.spreaderPositionY = lerp(crane.spreaderPositionY ?? 0, 100, lerpSpeed * 1.2);
          if ((crane.spreaderPositionY ?? 0) > 95) {
            crane.operationPhase = 'moving_to_drop';
          }
          break;
        }

        case 'moving_to_drop': {
          const targetX = (crane.targetBay || 0) * 12;
          const targetZ = ((crane.targetRow || 0) / yard.config.rowCount) * 100;

          crane.railPositionX = lerp(crane.railPositionX, targetX, lerpSpeed);
          crane.trolleyPositionZ = lerp(crane.trolleyPositionZ ?? 50, targetZ, lerpSpeed);

          if (Math.abs(crane.railPositionX - targetX) < 5 && Math.abs((crane.trolleyPositionZ ?? 50) - targetZ) < 5) {
            crane.spreaderPositionY = lerp(crane.spreaderPositionY ?? 100, 20, lerpSpeed);
            if ((crane.spreaderPositionY ?? 100) < 25) {
              crane.operationPhase = 'releasing';
            }
          }
          break;
        }

        case 'releasing': {
          crane.spreaderState = 'open';
          if (crane.heldContainerId) {
            this.logEvent(`RTG stacked ${crane.heldContainerId} at Bay:${crane.targetBay}`, 'unloading');
            if (this.containers[crane.heldContainerId]) {
              this.containers[crane.heldContainerId].animationState = undefined;
              this.containers[crane.heldContainerId].location = {
                type: 'yard',
                yardId: yard.id,
                bay: crane.targetBay || 0,
                row: crane.targetRow || 0,
                tier: 0
              };
            }
            const truck = this.trucks.find(t => t.id === crane.targetTruckId);
            if (truck) {
              const job = (truck as any).jobData;
              if (job) {
                job.state = 'EXITING';
                this.logEvent(`${truck.id} completed, exiting`, 'moving');
              }
            }
          }
          crane.heldContainerId = null;
          crane.targetTruckId = undefined;
          crane.operationPhase = 'returning';
          break;
        }

        case 'returning': {
          crane.spreaderPositionY = lerp(crane.spreaderPositionY ?? 0, 100, lerpSpeed);
          if ((crane.spreaderPositionY ?? 0) > 95) {
            crane.operationPhase = 'idle';
          }
          break;
        }
      }
    });
  }

  // Calculate turn position (bezier curve)
  calculateTurnPosition(t: Truck, job: TruckJob): void {
    const targetLine = this.masterData?.pathLines.find((l: any) => l.id === job.destination.line);
    if (!targetLine || !job.turnStart) return;

    const startX = job.turnStart.x;
    const startZ = job.turnStart.z;
    const endX = 150;
    const endZ = targetLine.start.z;

    // Control point for smooth curve
    const cpX = startX;
    const cpZ = (startZ + endZ) / 2;

    const prog = job.turnProgress || 0;
    const invProg = 1 - prog;

    // Quadratic bezier
    const cx = invProg * invProg * startX + 2 * invProg * prog * cpX + prog * prog * endX;
    const cz = invProg * invProg * startZ + 2 * invProg * prog * cpZ + prog * prog * endZ;

    // Rotation from derivative
    const dx = 2 * invProg * (cpX - startX) + 2 * prog * (endX - cpX);
    const dz = 2 * invProg * (cpZ - startZ) + 2 * prog * (endZ - cpZ);

    t.rearAxle = { x: cx, z: cz };
    t.frontAxle = { x: cx + 8 * Math.cos(Math.atan2(dz, dx)), z: cz + 8 * Math.sin(Math.atan2(dz, dx)) };
    t.rotation = Math.atan2(dz, dx);
  }

  // Update truck positions
  updateTrucks(): void {
    const previousTruckCount = this.trucks.length;

    // 1. Remove completed trucks (MODIFIED for Sequential Trigger)
    this.trucks = this.trucks.filter(t => {
      const job = (t as any).jobData as TruckJob;
      // Filter out trucks that have finished AND are off-screen
      if (job?.state === 'EXITING' && t.offset > 1100) {
        return false;
      }
      return t.offset < 1200;
    });

    // 2. Detect Job Finish & Trigger Next
    const currentTruckCount = this.trucks.length;
    if (currentTruckCount < previousTruckCount) {
        const finishedCount = previousTruckCount - currentTruckCount;
        this.completedJobs += finishedCount;
        this.logEvent(`Job Completed. Progress: ${this.completedJobs}/${this.totalPlansToFetch}`, 'info');
        
        // --- TRIGGER NEXT PLAN ---
        this.checkAndFetchNextPlan();
    }

    // 3. Update active trucks
    this.trucks.forEach(t => {
      const job = (t as any).jobData as TruckJob;
      if (!job) return;

      const moveSpeed = 2.5 * this.speedMultiplier;

      // DISCHARGE STATE MACHINE
      if (job.type === 'DISCHARGE') {
        switch (job.state) {
          case 'TO_QUAY':
            if (t.offset < 180) {
              t.offset += moveSpeed;
            } else {
              job.state = 'WAITING_LOAD';
              job.timer = 0;
            }
            break;

          case 'WAITING_LOAD':
            job.timer += this.speedMultiplier;
            if (job.timer > 800) { // Increased timeout slightly
              job.state = 'EXITING'; // Timeout
            }
            break;

          case 'TURNING_TO_YARD':
            job.turnProgress = (job.turnProgress || 0) + 0.02 * this.speedMultiplier;
            if (job.turnProgress >= 1) {
              t.lineId = job.destination.line;
              t.offset = 150;
              job.state = 'TO_YARD';
              job.turnStart = undefined;
            } else {
              this.calculateTurnPosition(t, job);
              return; // Skip normal position update
            }
            break;

          case 'TO_YARD':
            if (t.offset < job.destination.offset) {
              t.offset += moveSpeed;
            } else {
              job.state = 'WAITING_UNLOAD';
              job.timer = 0;
            }
            break;

          case 'WAITING_UNLOAD':
            job.timer += this.speedMultiplier;
            if (job.timer > 800) {
              if (t.heldContainerId) delete this.containers[t.heldContainerId];
              t.heldContainerId = null;
              job.state = 'EXITING';
            }
            break;

          case 'EXITING':
            t.offset += moveSpeed * 1.5;
            break;
        }
      }

      // Update visual position from line (skip if turning)
      if (!job.state.includes('TURNING')) {
        const line = this.masterData?.pathLines.find((l: any) => l.id === t.lineId);
        if (line) {
          const dx = line.end.x - line.start.x;
          const dz = line.end.z - line.start.z;
          const len = Math.sqrt(dx * dx + dz * dz);
          const ratio = Math.min(Math.max(t.offset / len, 0), 1);

          const cx = line.start.x + dx * ratio;
          const cz = line.start.z + dz * ratio;

          t.rearAxle = { x: cx, z: cz };
          t.frontAxle = { x: cx + 8, z: cz };
          t.rotation = Math.atan2(dz, dx);
        }
      }
    });
  }

  step(deltaTime: number = 16): SimulationSnapshot {
    if (!this.isPaused) {
      // Update simulation time (deltaTime is in ms, convert to seconds scaled by speed)
      this.simTime += (deltaTime / 1000) * this.speedMultiplier;

      // Process scheduled events
      this.processEvents();

      // Update trucks
      this.updateTrucks();

      // Update cranes
      this.updateQuayCranes();
      this.updateRTGCranes();
    }

    return this.generateSnapshot();
  }

  generateSnapshot(): SimulationSnapshot {
    if (!this.masterData) {
      return {
        yards: {},
        containers: {},
        pathLines: [],
        pathCurves: [],
        trucks: [],
        truckCommands: [],
        craneCommands: [],
        vessels: [],
        quayCranes: []
      };
    }
    return {
      yards: this.masterData.yards,
      containers: this.containers,
      pathLines: this.masterData.pathLines,
      pathCurves: this.masterData.pathCurves,
      trucks: this.trucks,
      truckCommands: this.commands,
      craneCommands: [],
      vessels: this.masterData.vessels,
      quayCranes: this.masterData.quayCranes
    };
  }
}