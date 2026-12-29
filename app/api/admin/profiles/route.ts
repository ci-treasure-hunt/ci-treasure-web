import { NextResponse, type NextRequest } from "next/server";

import { requireAdminRequestUser } from "@/lib/admin-api";
import { createEmptyProfileFormData } from "@/lib/admin-profiles";
import { ProfileSaveError, saveProfile } from "@/lib/profile-save";

// Two callers: the full form at /admin/profiles/new sends every field; the event form's
// "Create" button sends only a name and `kind`, and gets a public profile with that one role.
export async function POST(request: NextRequest) {
  try {
    await requireAdminRequestUser(request);
    const payload = await request.json();
    const quickAdd = payload.kind === "organizer" || payload.kind === "teacher";
    const profile = await saveProfile(
      quickAdd
        ? {
            ...createEmptyProfileFormData(),
            name: String(payload.name ?? ""),
            isOrganizer: payload.kind === "organizer",
            isTeacher: payload.kind === "teacher",
            discipline: [],
          }
        : payload,
      null,
    );
    return NextResponse.json({ profile });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create profile." },
      { status: error instanceof ProfileSaveError ? 400 : 500 },
    );
  }
}
