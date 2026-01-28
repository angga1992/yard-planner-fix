import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/app/lib/prisma';
import { convertDbToMasterData } from '@/app/lib/config-converter';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/configs/[id]/export - Export configuration as master_data.json format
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

    // Convert to master_data.json format
    const masterData = convertDbToMasterData(configuration);

    return NextResponse.json(masterData);
  } catch (error) {
    console.error('Failed to export configuration:', error);
    return NextResponse.json(
      { error: 'Failed to export configuration' },
      { status: 500 }
    );
  }
}
