import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/app/lib/prisma';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/configs/[id]/activate - Set configuration as active
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;

    // Check if configuration exists
    const configuration = await prisma.configuration.findUnique({
      where: { id },
    });

    if (!configuration) {
      return NextResponse.json(
        { error: 'Configuration not found' },
        { status: 404 }
      );
    }

    // Deactivate all configurations and activate the selected one
    await prisma.$transaction([
      prisma.configuration.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      }),
      prisma.configuration.update({
        where: { id },
        data: { isActive: true },
      }),
    ]);

    // Fetch the updated configuration
    const activeConfig = await prisma.configuration.findUnique({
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

    return NextResponse.json({
      success: true,
      configuration: activeConfig,
    });
  } catch (error) {
    console.error('Failed to activate configuration:', error);
    return NextResponse.json(
      { error: 'Failed to activate configuration' },
      { status: 500 }
    );
  }
}
