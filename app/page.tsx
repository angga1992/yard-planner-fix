'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { SimulationEngine } from './lib/simulation_engine';
import { SimulationSnapshot, Yard, QuayCrane, RTGCraneState, Vessel, VesselBay } from './lib/types';

interface EventLog {
  id: number;
  time: string;
  message: string;
  type: 'info' | 'loading' | 'unloading' | 'moving';
}

interface HoveredContainer {
  id: string;
  variant: string;
  x: number;
  y: number;
  location: string;
}

export default function BusyPortSimulation() {
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null);
  const [isPlaying, setIsPlaying] = useState(false); // Start paused
  const [speed, setSpeed] = useState(1);
  const [totalTrucks, setTotalTrucks] = useState(0);
  const [fps, setFps] = useState(0);
  const [simTime, setSimTime] = useState('08:00:00');
  const [eventLogs, setEventLogs] = useState<EventLog[]>([]);
  const [hoveredContainer, setHoveredContainer] = useState<HoveredContainer | null>(null);
  const [eventQueueStatus, setEventQueueStatus] = useState({ total: 0, pending: 0, completed: 0 });
  const [isInitialized, setIsInitialized] = useState(false);

  const engineRef = useRef<SimulationEngine | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const fpsCounterRef = useRef<number[]>([]);
  const eventIdRef = useRef<number>(0);
  const containerPositionsRef = useRef<Map<string, { x: number; y: number; w: number; h: number; variant: string; location: string }>>(new Map());

  // Format seconds to HH:MM:SS
  const formatTime = (totalSeconds: number): string => {
    const hours = Math.floor(totalSeconds / 3600) % 24;
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // Add event log with simulation time
  const addEventLog = useCallback((message: string, type: EventLog['type'], simTimeSeconds: number) => {
    const timeStr = formatTime(simTimeSeconds);
    setEventLogs(prev => {
      const newLog = { id: eventIdRef.current++, time: timeStr, message, type };
      const updated = [newLog, ...prev].slice(0, 50);
      return updated;
    });
  }, []);

  // Initialize simulation engine
  useEffect(() => {
    const engine = new SimulationEngine();
    engineRef.current = engine;
    engine.setEventCallback(addEventLog);
    engine.init().then(() => {
      setIsInitialized(true);
    });

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [addEventLog]);

  // Animation loop
  useEffect(() => {
    if (!isInitialized) return;

    const animate = (currentTime: number) => {
      const deltaTime = currentTime - lastFrameTimeRef.current;
      lastFrameTimeRef.current = currentTime;

      // Calculate FPS
      if (deltaTime > 0) {
        fpsCounterRef.current.push(1000 / deltaTime);
        if (fpsCounterRef.current.length > 30) fpsCounterRef.current.shift();
        const avgFps = fpsCounterRef.current.reduce((a, b) => a + b, 0) / fpsCounterRef.current.length;
        setFps(Math.round(avgFps));
      }

      // Update simulation
      if (engineRef.current) {
        const data = engineRef.current.step(deltaTime);
        setSnapshot(data);
        setTotalTrucks(data.trucks.length);
        setSimTime(engineRef.current.getSimulationTime());
        setEventQueueStatus(engineRef.current.getEventQueueStatus());
      }

      animationFrameRef.current = requestAnimationFrame(animate);
    };

    lastFrameTimeRef.current = performance.now();
    animationFrameRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isInitialized]);

  // Sync play state
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setPaused(!isPlaying);
    }
  }, [isPlaying]);

  // Sync speed
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setSpeed(speed);
    }
  }, [speed]);

  // Handle START button
  const handleStart = () => {
    setIsPlaying(true);
  };

  // Handle PAUSE button
  const handlePause = () => {
    setIsPlaying(false);
  };

  // Handle SKIP TO NEXT EVENT
  const handleSkipToNext = () => {
    if (engineRef.current) {
      engineRef.current.skipToNextEvent();
    }
  };

  // Handle mouse move for container hover
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    for (const [id, pos] of containerPositionsRef.current.entries()) {
      if (x >= pos.x && x <= pos.x + pos.w && y >= pos.y && y <= pos.y + pos.h) {
        setHoveredContainer({
          id,
          variant: pos.variant,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          location: pos.location
        });
        return;
      }
    }
    setHoveredContainer(null);
  }, []);

  const handleMouseLeave = useCallback(() => {
    setHoveredContainer(null);
  }, []);

  // Canvas rendering
  useEffect(() => {
    if (!snapshot || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    containerPositionsRef.current.clear();

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // 1. BACKGROUND
    // Ocean
    const oceanGradient = ctx.createLinearGradient(0, 0, 0, 90);
    oceanGradient.addColorStop(0, '#0891b2');
    oceanGradient.addColorStop(1, '#0e7490');
    ctx.fillStyle = oceanGradient;
    ctx.fillRect(0, 0, 1200, 90);

    // Ocean waves
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 2;
    const waveOffset = (Date.now() / 1000) % 20;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      for (let x = 0; x < 1200; x += 10) {
        const y = 30 + i * 15 + Math.sin((x + waveOffset * 50) / 30) * 3;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Wharf
    const wharfGradient = ctx.createLinearGradient(0, 90, 0, 110);
    wharfGradient.addColorStop(0, '#64748b');
    wharfGradient.addColorStop(1, '#94a3b8');
    ctx.fillStyle = wharfGradient;
    ctx.fillRect(0, 90, 1200, 20);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(0, 108, 1200, 2);

    // Yard
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 110, 1200, 490);

    // Grid
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < 1200; x += 50) {
      ctx.moveTo(x, 110);
      ctx.lineTo(x, 600);
    }
    for (let y = 110; y < 600; y += 50) {
      ctx.moveTo(0, y);
      ctx.lineTo(1200, y);
    }
    ctx.stroke();

    // 2. VESSELS
    snapshot.vessels?.forEach(ship => {
      ctx.save();
      ctx.translate(ship.position.x, ship.position.z);

      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
      ctx.beginPath();
      ctx.moveTo(2, 2);
      ctx.lineTo(ship.dimensions.width - 48, 2);
      ctx.lineTo(ship.dimensions.width + 2, ship.dimensions.height / 2 + 2);
      ctx.lineTo(ship.dimensions.width - 48, ship.dimensions.height + 2);
      ctx.lineTo(2, ship.dimensions.height + 2);
      ctx.fill();

      // Hull
      const hullGradient = ctx.createLinearGradient(0, 0, 0, ship.dimensions.height);
      hullGradient.addColorStop(0, ship.color);
      hullGradient.addColorStop(1, adjustBrightness(ship.color, -20));
      ctx.fillStyle = hullGradient;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(ship.dimensions.width - 50, 0);
      ctx.lineTo(ship.dimensions.width, ship.dimensions.height / 2);
      ctx.lineTo(ship.dimensions.width - 50, ship.dimensions.height);
      ctx.lineTo(0, ship.dimensions.height);
      ctx.fill();

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Deck details
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(10, 10, ship.dimensions.width - 70, 8);
      ctx.fillRect(10, ship.dimensions.height - 18, ship.dimensions.width - 70, 8);

      // Ship name
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(15, 22, 120, 26);
      ctx.fillStyle = 'white';
      ctx.font = 'bold 16px Arial';
      ctx.fillText(ship.name, 20, 40);

      // Container bays on vessel
      if (ship.containerBays) {
        ship.containerBays.forEach((bay: VesselBay) => {
          if (bay.containerId && snapshot.containers[bay.containerId]) {
            const container = snapshot.containers[bay.containerId];
            if (container.animationState?.isInTransit) return;

            const bx = 30 + bay.bay * 20;
            const by = 16 + bay.row * 14 - bay.tier * 5;
            const cw = 18;
            const ch = 12;
            const color = container.variant === 'red' ? '#ef4444' :
              container.variant === 'blue' ? '#3b82f6' : '#f97316';

            containerPositionsRef.current.set(bay.containerId, {
              x: ship.position.x + bx,
              y: ship.position.z + by,
              w: cw,
              h: ch,
              variant: container.variant,
              location: `Vessel ${ship.name} Bay:${bay.bay} Row:${bay.row} Tier:${bay.tier}`
            });

            ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
            ctx.fillRect(bx + 1, by + 1, cw, ch);

            const contGradient = ctx.createLinearGradient(bx, by, bx + cw, by + ch);
            contGradient.addColorStop(0, color);
            contGradient.addColorStop(1, adjustBrightness(color, -30));
            ctx.fillStyle = contGradient;
            ctx.fillRect(bx, by, cw, ch);

            ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
            ctx.lineWidth = 0.5;
            ctx.strokeRect(bx, by, cw, ch);

            ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
            ctx.fillRect(bx, by, cw, 2);

            ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
            ctx.font = 'bold 6px Arial';
            ctx.fillText(bay.containerId.slice(-3), bx + 2, by + ch - 2);
          }
        });
      }

      ctx.restore();
    });

    // 3. ROADS
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    snapshot.pathLines?.forEach(l => {
      ctx.beginPath();
      ctx.moveTo(l.start.x, l.start.z);
      ctx.lineTo(l.end.x, l.end.z);
      ctx.stroke();
    });

    // Road markings
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.setLineDash([15, 15]);
    snapshot.pathLines?.forEach(l => {
      ctx.beginPath();
      ctx.moveTo(l.start.x, l.start.z);
      ctx.lineTo(l.end.x, l.end.z);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // 4. YARDS
    if (snapshot.yards) {
      Object.values(snapshot.yards).forEach((yard: Yard) => {
        const w = yard.config.bayCount * 12;
        const h = yard.config.rowCount * 10;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.1)';
        ctx.fillRect(yard.basePosition[0] + 2, yard.basePosition[1] + 2, w, h);

        const yardGradient = ctx.createLinearGradient(
          yard.basePosition[0], yard.basePosition[1],
          yard.basePosition[0], yard.basePosition[1] + h
        );
        yardGradient.addColorStop(0, '#4ade80');
        yardGradient.addColorStop(1, '#22c55e');
        ctx.fillStyle = yardGradient;
        ctx.fillRect(yard.basePosition[0], yard.basePosition[1], w, h);

        ctx.strokeStyle = '#15803d';
        ctx.lineWidth = 3;
        ctx.strokeRect(yard.basePosition[0], yard.basePosition[1], w, h);

        // Label
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        const labelText = yard.name.split(' ')[1];
        ctx.font = 'bold 20px Arial';
        const textWidth = ctx.measureText(labelText).width;
        ctx.fillRect(yard.basePosition[0] + w + 5, yard.basePosition[1] + h / 2 - 15, textWidth + 10, 30);
        ctx.fillStyle = '#15803d';
        ctx.fillText(labelText, yard.basePosition[0] + w + 10, yard.basePosition[1] + h / 2 + 5);

        // Grid
        ctx.strokeStyle = 'rgba(21, 128, 61, 0.3)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let r = 0; r <= yard.config.rowCount; r++) {
          const y = yard.basePosition[1] + r * 10;
          ctx.moveTo(yard.basePosition[0], y);
          ctx.lineTo(yard.basePosition[0] + w, y);
        }
        for (let b = 0; b <= yard.config.bayCount; b += 5) {
          const x = yard.basePosition[0] + b * 12;
          ctx.moveTo(x, yard.basePosition[1]);
          ctx.lineTo(x, yard.basePosition[1] + h);
        }
        ctx.stroke();

        // RTG Crane
        drawRTGCrane(yard, ctx, snapshot);
      });
    }

    // 5. CONTAINERS IN YARD
    if (snapshot.containers && snapshot.yards) {
      Object.values(snapshot.containers).forEach(cont => {
        if (cont.animationState?.isInTransit) return;

        if (cont.location.type === 'yard' && cont.location.yardId) {
          const yard = snapshot.yards[cont.location.yardId];
          if (yard) {
            const px = yard.basePosition[0] + (cont.location.bay! * 12);
            const py = yard.basePosition[1] + (cont.location.row! * 10);
            const cw = 11;
            const ch = 8;
            const color = cont.variant === 'red' ? '#ef4444' :
              cont.variant === 'blue' ? '#3b82f6' : '#f97316';

            containerPositionsRef.current.set(cont.id, {
              x: px + 1,
              y: py + 1,
              w: cw,
              h: ch,
              variant: cont.variant,
              location: `${yard.name} Bay:${cont.location.bay} Row:${cont.location.row} Tier:${cont.location.tier}`
            });

            ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
            ctx.fillRect(px + 2, py + 2, cw, ch);

            const contGradient = ctx.createLinearGradient(px, py, px + cw, py + ch);
            contGradient.addColorStop(0, color);
            contGradient.addColorStop(1, adjustBrightness(color, -30));
            ctx.fillStyle = contGradient;
            ctx.fillRect(px + 1, py + 1, cw, ch);

            ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
            ctx.lineWidth = 0.5;
            ctx.strokeRect(px + 1, py + 1, cw, ch);

            ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
            ctx.fillRect(px + 1, py + 1, cw, 1);
          }
        }
      });
    }

    // 6. QUAY CRANES
    snapshot.quayCranes?.forEach(qc => {
      drawQuayCrane(qc, ctx, snapshot);
    });

    // 7. TRUCKS
    snapshot.trucks?.forEach(truck => {
      ctx.save();
      const midX = (truck.frontAxle.x + truck.rearAxle.x) / 2;
      const midZ = (truck.frontAxle.z + truck.rearAxle.z) / 2;
      ctx.translate(midX, midZ);
      ctx.rotate(truck.rotation);
      ctx.scale(1.5, 1.5);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.fillRect(-7, -3, 16, 8);

      const truckGradient = ctx.createLinearGradient(-8, -4, -8, 4);
      truckGradient.addColorStop(0, '#fbbf24');
      truckGradient.addColorStop(1, '#f59e0b');
      ctx.fillStyle = truckGradient;
      ctx.fillRect(-8, -4, 16, 8);

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(4, -4, 4, 8);

      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(5, -3, 2, 2);
      ctx.fillRect(5, 1, 2, 2);

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-8, -4, 16, 8);

      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(-5, -4, 1.5, 0, Math.PI * 2);
      ctx.arc(-5, 4, 1.5, 0, Math.PI * 2);
      ctx.arc(6, -4, 1.5, 0, Math.PI * 2);
      ctx.arc(6, 4, 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.font = 'bold 5px Arial';
      ctx.fillText(truck.id, -6, 0);

      if (truck.heldContainerId && snapshot.containers[truck.heldContainerId]) {
        const c = snapshot.containers[truck.heldContainerId];
        const contColor = c.variant === 'red' ? '#ef4444' :
          c.variant === 'blue' ? '#3b82f6' : '#f97316';

        ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
        ctx.fillRect(-6, -2, 12, 6);

        const contGradient = ctx.createLinearGradient(-7, -3, -7, 3);
        contGradient.addColorStop(0, contColor);
        contGradient.addColorStop(1, adjustBrightness(contColor, -30));
        ctx.fillStyle = contGradient;
        ctx.fillRect(-7, -3, 12, 6);

        ctx.strokeStyle = 'white';
        ctx.lineWidth = 0.5;
        ctx.strokeRect(-7, -3, 12, 6);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.fillRect(-7, -3, 12, 1);

        containerPositionsRef.current.set(truck.heldContainerId, {
          x: midX - 10,
          y: midZ - 5,
          w: 20,
          h: 10,
          variant: c.variant,
          location: `Truck ${truck.id}`
        });
      }
      ctx.restore();
    });

  }, [snapshot]);

  // Draw RTG Crane
  function drawRTGCrane(yard: Yard, ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot) {
    const crane = yard.craneState as RTGCraneState;
    const h = yard.config.rowCount * 10;
    const craneX = yard.basePosition[0] + crane.railPositionX;

    // Legs shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(craneX + 2, yard.basePosition[1] - 2, 4, h + 8);
    ctx.fillRect(craneX + 13, yard.basePosition[1] - 2, 4, h + 8);

    // Left leg
    const legGradient = ctx.createLinearGradient(craneX, 0, craneX + 4, 0);
    legGradient.addColorStop(0, '#dc2626');
    legGradient.addColorStop(0.5, '#ef4444');
    legGradient.addColorStop(1, '#b91c1c');
    ctx.fillStyle = legGradient;
    ctx.fillRect(craneX, yard.basePosition[1] - 4, 4, h + 8);
    ctx.fillRect(craneX + 11, yard.basePosition[1] - 4, 4, h + 8);

    // Top beam
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(craneX - 2, yard.basePosition[1] - 10, 19, 8);

    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(craneX, yard.basePosition[1] - 9, 15, 2);

    // Trolley
    const trolleyY = yard.basePosition[1] - 4 + ((crane.trolleyPositionZ ?? 50) / 100) * h;
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(craneX + 2, trolleyY - 3, 11, 6);

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(craneX + 4, trolleyY - 2, 7, 4);

    // Cable
    const maxCableLength = 40;
    const cableLength = (1 - (crane.spreaderPositionY ?? 100) / 100) * maxCableLength;
    const spreaderY = trolleyY + 3 + cableLength;

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(craneX + 4, trolleyY + 3);
    ctx.lineTo(craneX + 4, spreaderY);
    ctx.moveTo(craneX + 11, trolleyY + 3);
    ctx.lineTo(craneX + 11, spreaderY);
    ctx.stroke();

    // Spreader
    const spreaderColor = crane.spreaderState === 'locked' ? '#22c55e' : '#64748b';
    ctx.fillStyle = spreaderColor;
    ctx.fillRect(craneX + 2, spreaderY, 11, 3);

    ctx.fillStyle = crane.spreaderState === 'locked' ? '#166534' : '#475569';
    ctx.fillRect(craneX + 3, spreaderY + 3, 2, 2);
    ctx.fillRect(craneX + 10, spreaderY + 3, 2, 2);

    // Container if held
    if (crane.heldContainerId && snapshot.containers[crane.heldContainerId]) {
      const cont = snapshot.containers[crane.heldContainerId];
      const color = cont.variant === 'red' ? '#ef4444' :
        cont.variant === 'blue' ? '#3b82f6' : '#f97316';

      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(craneX + 2, spreaderY + 6, 11, 8);

      const contGradient = ctx.createLinearGradient(craneX + 1, spreaderY + 5, craneX + 12, spreaderY + 13);
      contGradient.addColorStop(0, color);
      contGradient.addColorStop(1, adjustBrightness(color, -30));
      ctx.fillStyle = contGradient;
      ctx.fillRect(craneX + 1, spreaderY + 5, 13, 9);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(craneX + 1, spreaderY + 5, 13, 9);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.fillRect(craneX + 1, spreaderY + 5, 13, 2);

      containerPositionsRef.current.set(crane.heldContainerId, {
        x: craneX + 1,
        y: spreaderY + 5,
        w: 13,
        h: 9,
        variant: cont.variant,
        location: `RTG Crane ${yard.name}`
      });
    }

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(craneX, yard.basePosition[1] - 4, 4, h + 8);
    ctx.strokeRect(craneX + 11, yard.basePosition[1] - 4, 4, h + 8);
  }

  // Draw Quay Crane
  function drawQuayCrane(qc: QuayCrane, ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot) {
    const baseX = qc.position.x;
    const baseZ = qc.position.z;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(baseX + 2, baseZ - 8, 15, 30);

    const baseGradient = ctx.createLinearGradient(baseX, baseZ - 10, baseX + 15, baseZ + 20);
    baseGradient.addColorStop(0, '#1e40af');
    baseGradient.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = baseGradient;
    ctx.fillRect(baseX, baseZ - 10, 15, 30);

    const boomLength = 90;
    const boomStartX = baseX - 40;
    const boomY = baseZ - 35;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(boomStartX + 2, boomY + 2, boomLength, 8);

    const armGradient = ctx.createLinearGradient(boomStartX, boomY, boomStartX, boomY + 8);
    armGradient.addColorStop(0, '#f87171');
    armGradient.addColorStop(1, '#dc2626');
    ctx.fillStyle = armGradient;
    ctx.fillRect(boomStartX, boomY, boomLength, 8);

    ctx.fillStyle = '#fbbf24';
    for (let i = 0; i < boomLength; i += 15) {
      ctx.fillRect(boomStartX + i, boomY + 2, 3, 4);
    }

    const trolleyX = boomStartX + (qc.trolleyPosition / 100) * (boomLength - 12);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(trolleyX, boomY - 4, 12, 16);

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(trolleyX + 2, boomY, 8, 8);

    const maxCableLength = 60;
    const cableLength = (1 - qc.hoistHeight / 100) * maxCableLength;
    const spreaderY = boomY + 12 + cableLength;

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(trolleyX + 3, boomY + 12);
    ctx.lineTo(trolleyX + 3, spreaderY);
    ctx.moveTo(trolleyX + 9, boomY + 12);
    ctx.lineTo(trolleyX + 9, spreaderY);
    ctx.stroke();

    const spreaderColor = qc.spreaderState === 'locked' ? '#22c55e' : '#64748b';
    ctx.fillStyle = spreaderColor;
    ctx.fillRect(trolleyX - 1, spreaderY, 14, 4);

    ctx.fillStyle = qc.spreaderState === 'locked' ? '#166534' : '#475569';
    ctx.fillRect(trolleyX, spreaderY + 4, 3, 3);
    ctx.fillRect(trolleyX + 9, spreaderY + 4, 3, 3);

    if (qc.heldContainerId && snapshot.containers[qc.heldContainerId]) {
      const cont = snapshot.containers[qc.heldContainerId];
      const color = cont.variant === 'red' ? '#ef4444' :
        cont.variant === 'blue' ? '#3b82f6' : '#f97316';

      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(trolleyX, spreaderY + 8, 12, 10);

      const contGradient = ctx.createLinearGradient(trolleyX - 1, spreaderY + 7, trolleyX + 13, spreaderY + 18);
      contGradient.addColorStop(0, color);
      contGradient.addColorStop(1, adjustBrightness(color, -30));
      ctx.fillStyle = contGradient;
      ctx.fillRect(trolleyX - 1, spreaderY + 7, 14, 11);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(trolleyX - 1, spreaderY + 7, 14, 11);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.fillRect(trolleyX - 1, spreaderY + 7, 14, 2);

      containerPositionsRef.current.set(qc.heldContainerId, {
        x: trolleyX - 1,
        y: spreaderY + 7,
        w: 14,
        h: 11,
        variant: cont.variant,
        location: `Quay Crane ${qc.id}`
      });
    }

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(baseX, baseZ - 10, 15, 30);
    ctx.strokeRect(boomStartX, boomY, boomLength, 8);
  }

  function adjustBrightness(color: string, amount: number): string {
    const hex = color.replace('#', '');
    const r = Math.max(0, Math.min(255, parseInt(hex.substr(0, 2), 16) + amount));
    const g = Math.max(0, Math.min(255, parseInt(hex.substr(2, 2), 16) + amount));
    const b = Math.max(0, Math.min(255, parseInt(hex.substr(4, 2), 16) + amount));
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  }

  function getEventColor(type: EventLog['type']): string {
    switch (type) {
      case 'loading': return 'text-green-400';
      case 'unloading': return 'text-blue-400';
      case 'moving': return 'text-yellow-400';
      default: return 'text-slate-400';
    }
  }

  return (
    <div className="flex flex-col h-screen bg-gradient-to-br from-slate-100 to-slate-200 font-sans">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-800 to-slate-900 p-4 border-b border-slate-700 flex items-center justify-between shadow-lg z-10">
        <div className="flex items-center gap-4">
          <div className={`${isPlaying ? 'bg-green-500/20 border-green-500/50 text-green-400' : 'bg-orange-500/20 border-orange-500/50 text-orange-400'} border px-3 py-1 rounded-full text-xs font-bold flex items-center gap-2 backdrop-blur-sm`}>
            <div className={`w-2 h-2 rounded-full ${isPlaying ? 'bg-green-400 animate-pulse shadow-lg shadow-green-400/50' : 'bg-orange-400'}`}></div>
            {isPlaying ? 'RUNNING' : 'PAUSED'}
          </div>
        </div>

        <div className="flex items-center gap-4">
          {/* Overlay Info */}
          <div className="absolute top-4 left-4 bg-black/60 backdrop-blur-sm text-white px-4 py-2 rounded-lg text-xs font-mono">
            <div>Simulation Time: {simTime}</div>
            <div>Active Trucks: {totalTrucks}</div>
            <div>Pending Events: {eventQueueStatus.pending}</div>
          </div>
          {/* Simulation Time */}
          <div className="bg-slate-700/50 backdrop-blur-sm px-4 py-2 rounded-lg border border-slate-600">
            <div className="text-xs text-slate-400 font-semibold">SIM TIME</div>
            <div className="text-lg font-bold text-cyan-400 font-mono">{simTime}</div>
          </div>

          {/* Event Queue */}
          <div className="bg-slate-700/50 backdrop-blur-sm px-4 py-2 rounded-lg border border-slate-600">
            <div className="text-xs text-slate-400 font-semibold">EVENTS</div>
            <div className="text-lg font-bold text-white">{eventQueueStatus.completed}/{eventQueueStatus.total}</div>
          </div>

          {/* Trucks */}
          <div className="bg-slate-700/50 backdrop-blur-sm px-4 py-2 rounded-lg border border-slate-600">
            <div className="text-xs text-slate-400 font-semibold">TRUCKS</div>
            <div className="text-lg font-bold text-white">{totalTrucks}</div>
          </div>

          {/* FPS */}
          {/* <div className="bg-slate-700/50 backdrop-blur-sm px-3 py-2 rounded-lg border border-slate-600">
            <div className="text-xs text-slate-400 font-semibold">FPS</div>
            <div className="text-lg font-bold text-white">{fps}</div>
          </div> */}

          {/* Control Buttons */}
          <div className="flex gap-2">
            {!isPlaying ? (
              <button
                onClick={handleStart}
                disabled={!isInitialized}
                className={`px-6 py-2 rounded-lg text-white font-bold w-28 transition-all duration-200 shadow-lg ${isInitialized
                  ? 'bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 shadow-green-500/50'
                  : 'bg-gray-500 cursor-not-allowed'
                  }`}
              >
                START
              </button>
            ) : (
              <button
                onClick={handlePause}
                className="px-6 py-2 rounded-lg text-white font-bold w-28 transition-all duration-200 shadow-lg bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 shadow-orange-500/50"
              >
                PAUSE
              </button>
            )}
            <button
              onClick={handleSkipToNext}
              disabled={!isInitialized || eventQueueStatus.pending === 0}
              className={`px-4 py-2 rounded-lg text-white font-bold transition-all duration-200 shadow-lg ${isInitialized && eventQueueStatus.pending > 0
                ? 'bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 shadow-purple-500/50'
                : 'bg-gray-500 cursor-not-allowed'
                }`}
              title="Skip to next event"
            >
              SKIP
            </button>
          </div>

          {/* Speed Control */}
          <div className="flex flex-col w-48 bg-slate-700/50 backdrop-blur-sm p-3 rounded-lg border border-slate-600">
            <div className="flex justify-between text-xs font-bold text-slate-300 mb-2">
              <span>SPEED</span>
              <span className="text-blue-400">{speed}x</span>
            </div>
            <input
              type="range"
              min="1"
              max="20"
              step="1"
              value={speed}
              onChange={(e) => setSpeed(parseInt(e.target.value))}
              className="w-full h-2 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-blue-500"
              style={{
                background: `linear-gradient(to right, #3b82f6 0%, #3b82f6 ${(speed - 1) / 19 * 100}%, #475569 ${(speed - 1) / 19 * 100}%, #475569 100%)`
              }}
            />
            <div className="flex justify-between text-xs text-slate-500 mt-1">
              <span>1x</span>
              <span>20x</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Canvas Area */}
        <div className="flex-1 overflow-auto bg-gradient-to-br from-slate-200 to-slate-300 flex justify-center items-center p-4">
          <div className="relative shadow-2xl bg-white border-2 border-slate-400 rounded-xl overflow-hidden" style={{ width: 1200, height: 600 }}>
            <canvas
              ref={canvasRef}
              width={1200}
              height={600}
              className="block cursor-crosshair"
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
            />



            {/* Container Tooltip */}
            {hoveredContainer && (
              <div
                className="absolute bg-black/80 backdrop-blur-sm text-white px-3 py-2 rounded-lg text-xs font-mono pointer-events-none z-50 border border-slate-500"
                style={{
                  left: Math.min(hoveredContainer.x + 15, 1050),
                  top: Math.min(hoveredContainer.y + 15, 550)
                }}
              >
                <div className="font-bold text-sm mb-1">{hoveredContainer.id}</div>
                <div className="flex items-center gap-2">
                  <span>Type:</span>
                  <span
                    className="px-2 py-0.5 rounded text-white text-xs"
                    style={{
                      backgroundColor: hoveredContainer.variant === 'red' ? '#ef4444' :
                        hoveredContainer.variant === 'blue' ? '#3b82f6' : '#f97316'
                    }}
                  >
                    {hoveredContainer.variant.toUpperCase()}
                  </span>
                </div>
                <div className="text-slate-300 mt-1">{hoveredContainer.location}</div>
              </div>
            )}
          </div>
        </div>

        {/* Event Log Panel */}
        <div className="w-80 bg-slate-900 border-l border-slate-700 flex flex-col">
          <div className="p-3 border-b border-slate-700 bg-slate-800">
            <h2 className="text-white font-bold text-sm flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
              EVENT LOG
            </h2>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {eventLogs.length === 0 ? (
              <div className="text-slate-500 text-xs text-center py-4">
                {isInitialized ? 'Press START to begin simulation...' : 'Initializing...'}
              </div>
            ) : (
              eventLogs.map(log => (
                <div key={log.id} className="bg-slate-800/50 rounded px-2 py-1.5 text-xs border border-slate-700/50">
                  <div className="flex items-center gap-2">
                    <span className="text-cyan-400 font-mono">{log.time}</span>
                    <span className={`font-bold ${getEventColor(log.type)}`}>
                      {log.type.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-slate-300 mt-0.5">{log.message}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
