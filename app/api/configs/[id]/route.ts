import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/app/lib/prisma';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/configs/[id] - Get single configuration with all relations
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;

    const configuration = await prisma.configuration.findUnique({
      where: { id },
      include: {
        yards: true,
        quayCranes: true,
        vessels: true,
        pathLines: true,
        pathCurves: true,
        containers: true,
      },
    });

    if (!configuration) {
      return NextResponse.json(
        { error: 'Configuration not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(configuration);
  } catch (error) {
    console.error('Failed to fetch configuration:', error);
    return NextResponse.json(
      { error: 'Failed to fetch configuration' },
      { status: 500 }
    );
  }
}

// PUT /api/configs/[id] - Update configuration
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const {
      name,
      description,
      terminalWidth,
      terminalHeight,
      yards,
      quayCranes,
      vessels,
      pathLines,
      pathCurves,
      containers
    } = body;

    // Start a transaction to update configuration and related data
    const configuration = await prisma.$transaction(async (tx) => {
      // Update main configuration
      const config = await tx.configuration.update({
        where: { id },
        data: {
          ...(name && { name }),
          ...(description !== undefined && { description }),
          ...(terminalWidth && { terminalWidth }),
          ...(terminalHeight && { terminalHeight }),
        },
      });

      // Update yards if provided
      if (yards) {
        await tx.yard.deleteMany({ where: { configurationId: id } });
        if (yards.length > 0) {
          await tx.yard.createMany({
            data: yards.map((y: any) => ({
              ...y,
              configurationId: id,
              id: undefined, // Let Prisma generate new IDs
            })),
          });
        }
      }

      // Update quay cranes if provided
      if (quayCranes) {
        await tx.quayCrane.deleteMany({ where: { configurationId: id } });
        if (quayCranes.length > 0) {
          await tx.quayCrane.createMany({
            data: quayCranes.map((qc: any) => ({
              ...qc,
              configurationId: id,
              id: undefined,
            })),
          });
        }
      }

      // Update vessels if provided
      if (vessels) {
        await tx.vessel.deleteMany({ where: { configurationId: id } });
        if (vessels.length > 0) {
          await tx.vessel.createMany({
            data: vessels.map((v: any) => ({
              ...v,
              configurationId: id,
              id: undefined,
            })),
          });
        }
      }

      // Update path lines if provided
      if (pathLines) {
        await tx.pathLine.deleteMany({ where: { configurationId: id } });
        if (pathLines.length > 0) {
          await tx.pathLine.createMany({
            data: pathLines.map((pl: any) => ({
              ...pl,
              configurationId: id,
              id: undefined,
            })),
          });
        }
      }

      // Update path curves if provided
      if (pathCurves) {
        await tx.pathCurve.deleteMany({ where: { configurationId: id } });
        if (pathCurves.length > 0) {
          await tx.pathCurve.createMany({
            data: pathCurves.map((pc: any) => ({
              ...pc,
              configurationId: id,
              id: undefined,
            })),
          });
        }
      }

      // Update containers if provided
      if (containers) {
        await tx.container.deleteMany({ where: { configurationId: id } });
        if (containers.length > 0) {
          await tx.container.createMany({
            data: containers.map((c: any) => ({
              ...c,
              configurationId: id,
              id: undefined,
            })),
          });
        }
      }

      return config;
    });

    // Fetch updated configuration with relations
    const updatedConfig = await prisma.configuration.findUnique({
      where: { id },
      include: {
        yards: true,
        quayCranes: true,
        vessels: true,
        pathLines: true,
        pathCurves: true,
        containers: true,
      },
    });

    return NextResponse.json(updatedConfig);
  } catch (error) {
    console.error('Failed to update configuration:', error);
    return NextResponse.json(
      { error: 'Failed to update configuration' },
      { status: 500 }
    );
  }
}

// DELETE /api/configs/[id] - Delete configuration
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;

    // Check if configuration exists
    const existing = await prisma.configuration.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Configuration not found' },
        { status: 404 }
      );
    }

    // Delete configuration (cascade will delete related records)
    await prisma.configuration.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete configuration:', error);
    return NextResponse.json(
      { error: 'Failed to delete configuration' },
      { status: 500 }
    );
  }
}
