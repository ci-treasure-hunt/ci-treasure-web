import { NextResponse, type NextRequest } from "next/server";

import { requireAdminRequestUser } from "@/lib/admin-api";
import { ProfileSaveError, saveProfile } from "@/lib/profile-save";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminRequestUser(request);
    const { id } = await params;
    return NextResponse.json({ profile: await saveProfile(await request.json(), id) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update profile." },
      { status: error instanceof ProfileSaveError ? 400 : 500 },
    );
  }
}
