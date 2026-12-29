import { ProfileForm } from "@/components/admin/profile-form";
import { requireAdminUser } from "@/lib/admin-auth";

export default async function AdminNewProfilePage() {
  await requireAdminUser();
  return <ProfileForm mode="create" />;
}
