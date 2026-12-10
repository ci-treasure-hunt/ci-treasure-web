"use server";

import { redirect } from "next/navigation";
import { allowedClientLabel } from "@/lib/oauth-clients";
import { createClient } from "@/lib/supabase/server";

// I-141 Stage B0: approve or deny an OAuth sign-in request from the consent page. Re-reads the
// request and re-checks the redirect target here, since a server action can be called directly.
export async function decideAuthorization(formData: FormData) {
  const authorizationId = String(formData.get("authorization_id") ?? "");
  const approve = formData.get("decision") === "approve";
  if (!authorizationId) redirect("/");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/auth?next=${encodeURIComponent(`/oauth/consent?authorization_id=${authorizationId}`)}`);

  const { data: details, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error || !details) {
    redirect(`/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`);
  }
  if ("redirect_uri" in details && approve && !allowedClientLabel(details.redirect_uri)) {
    redirect(`/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`);
  }

  const { data, error: decideError } = approve
    ? await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
  if (decideError || !data?.redirect_url) {
    redirect(`/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}&failed=1`);
  }
  redirect(data.redirect_url);
}
