import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/app/lib/prisma';

// GET /api/events - List events for active configuration
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const configId = searchParams.get('configId');
    const eventType = searchParams.get('eventType');
    const limit = parseInt(searchParams.get('limit') || '100');
    const offset = parseInt(searchParams.get('offset') || '0');
    const since = searchParams.get('since'); // ISO timestamp for polling

    // Build query filters
    const where: any = {};

    if (configId) {
      where.configurationId = configId;
    } else {
      // Get active configuration
      const activeConfig = await prisma.configuration.findFirst({
        where: { isActive: true },
        select: { id: true },
      });

      if (activeConfig) {
        where.configurationId = activeConfig.id;
      }
    }

    if (eventType) {
      where.eventType = eventType;
    }

    if (since) {
      where.timestamp = {
        gt: new Date(since),
      };
    }

    const [events, total] = await Promise.all([
      prisma.simulationEvent.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.simulationEvent.count({ where }),
    ]);

    return NextResponse.json({
      events,
      total,
      limit,
      offset,
    });
  } catch (error) {
    console.error('Failed to fetch events:', error);
    return NextResponse.json(
      { error: 'Failed to fetch events' },
      { status: 500 }
    );
  }
}

// POST /api/events - Record new event
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { eventType, simTime, payload, decision, configurationId } = body;

    if (!eventType) {
      return NextResponse.json(
        { error: 'eventType is required' },
        { status: 400 }
      );
    }

    // Get configuration ID - use provided or get active config
    let configId = configurationId;
    if (!configId) {
      const activeConfig = await prisma.configuration.findFirst({
        where: { isActive: true },
        select: { id: true },
      });

      if (!activeConfig) {
        return NextResponse.json(
          { error: 'No active configuration found' },
          { status: 400 }
        );
      }
      configId = activeConfig.id;
    }

    const event = await prisma.simulationEvent.create({
      data: {
        eventType,
        simTime: simTime || 0,
        payload: payload || {},
        decision: decision || null,
        configurationId: configId,
      },
    });

    return NextResponse.json(event, { status: 201 });
  } catch (error) {
    console.error('Failed to create event:', error);
    return NextResponse.json(
      { error: 'Failed to create event' },
      { status: 500 }
    );
  }
}

// DELETE /api/events - Clear events for configuration
export async function DELETE(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const configId = searchParams.get('configId');

    let targetConfigId = configId;

    if (!targetConfigId) {
      // Get active configuration
      const activeConfig = await prisma.configuration.findFirst({
        where: { isActive: true },
        select: { id: true },
      });

      if (activeConfig) {
        targetConfigId = activeConfig.id;
      }
    }

    if (!targetConfigId) {
      return NextResponse.json(
        { error: 'No configuration specified or active' },
        { status: 400 }
      );
    }

    const result = await prisma.simulationEvent.deleteMany({
      where: { configurationId: targetConfigId },
    });

    return NextResponse.json({
      success: true,
      deleted: result.count,
    });
  } catch (error) {
    console.error('Failed to delete events:', error);
    return NextResponse.json(
      { error: 'Failed to delete events' },
      { status: 500 }
    );
  }
}
