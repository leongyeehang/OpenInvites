import { notFound } from "next/navigation";
import { NextResponse } from "next/server";
import { baseUrl } from "@/instance/env";
import { HOST_INVITATION_COOKIE, hostInvitationCookieOptions } from "@/instance/host-invitation-token";
import { hasAccounts } from "@/instance/repository";
import { isSetupToken } from "@/instance/setup-link";

// The setup link (instance/setup-link.ts). Its token rides in the cookie a host invitation's does,
// so that the first account can be made by email, Google or GitHub alike. Once there is an account
// it is not found.
export async function GET(_request: Request, context: RouteContext<"/setup/[token]">) {
  const { token } = await context.params;
  if (!isSetupToken(token) || (await hasAccounts())) notFound();

  const response = NextResponse.redirect(new URL("/sign-up", baseUrl()));
  response.cookies.set(HOST_INVITATION_COOKIE, token, hostInvitationCookieOptions());
  return response;
}
