import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/app/lib/prisma';

// GET /api/configs - List all configurations
export async function GET() {
  try {
    const configurations = await prisma.configuration.findMany({
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: {
          select: {
            yards: true,
            quayCranes: true,
            vessels: true,
            pathLines: true,
            containers: true,
          },
        },
      },
    });

    return NextResponse.json(configurations);
  } catch (error) {
    console.error('Failed to fetch configurations:', error);
    return NextResponse.json(
      { error: 'Failed to fetch configurations' },
      { status: 500 }
    );
  }
}

// POST /api/configs - Create new configuration
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { name, description, terminalWidth, terminalHeight } = body;

    if (!name) {
      return NextResponse.json(
        { error: 'Name is required' },
        { status: 400 }
      );
    }

    const configuration = await prisma.configuration.create({
      data: {
        name,
        description: description || null,
        terminalWidth: terminalWidth || 1200,
        terminalHeight: terminalHeight || 600,
      },
    });

    return NextResponse.json(configuration, { status: 201 });
  } catch (error) {
    console.error('Failed to create configuration:', error);
    return NextResponse.json(
      { error: 'Failed to create configuration' },
      { status: 500 }
    );
  }
}
