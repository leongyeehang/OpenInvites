import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { nextPath } from "@/auth/next-path";
import { passkeysAvailable } from "@/auth/passkeys";
import { baseUrl } from "@/instance/env";
import { getSession } from "@/auth/session";
import { enabledSocialProviders } from "@/auth/providers";
import { isMailConfigured } from "@/mail/config";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientMessages } from "@/locale/client-messages";
import { SocialSignIn } from "../social-sign-in";
import { SignInLinkForm } from "./sign-in-link-form";
import { PasskeySignIn } from "./passkey-sign-in";
import { SignInForm } from "./sign-in-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth.signIn");
  return { title: t("title") };
}

const REFUSALS = ["SETUP_LINK_REQUIRED", "HOST_INVITATION_REQUIRED", "HOST_INVITATION_UNUSABLE", "TOO_MANY_REQUESTS"] as const;

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const [t, params] = await Promise.all([getTranslations("Auth.signIn"), searchParams]);
  // Where signing in leads: back to the page that sent the visitor here (a co-host link), or the
  // dashboard.
  const next = nextPath(params.next);
  if (await getSession()) redirect(next);
  // A Google or GitHub sign-up the registration mode refused, or a click the rate limits refused,
  // comes back with its code as `error`.
  const refusal = REFUSALS.find((code) => code === params.error);
  const notice = params.passwordChanged
    ? t("passwordChanged")
    : params.accountDeleted
      ? t("accountDeleted")
      : params.linkError
        ? t("linkExpired")
        : params.socialError
          ? t(refusal ?? "socialError")
          : undefined;
  return (
    <>
      {notice && (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>
            <h1>{t("title")}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ClientMessages namespaces={["Auth.signIn"]}>
            <SignInForm next={next} />
            {passkeysAvailable(baseUrl()) && <PasskeySignIn next={next} />}
          </ClientMessages>
          <SocialSignIn providers={enabledSocialProviders()} namespace="Auth.signIn" next={next} />
          {isMailConfigured() && (
            <ClientMessages namespaces={["Auth.signIn"]}>
              <SignInLinkForm next={next} />
            </ClientMessages>
          )}
        </CardContent>
        <CardFooter className="flex-col items-start gap-2 text-sm text-muted-foreground">
          <Link href="/forgot-password" className="text-foreground underline underline-offset-4">
            {t("forgotPassword")}
          </Link>
          <p>
            {t("noAccount")}{" "}
            <Link href="/sign-up" className="text-foreground underline underline-offset-4">
              {t("signUp")}
            </Link>
          </p>
        </CardFooter>
      </Card>
    </>
  );
}
