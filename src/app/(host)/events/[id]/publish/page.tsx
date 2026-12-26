import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { requireHost } from "@/auth/session";
import { findHostEvent } from "@/events/repository";
import { can } from "@/hosts/role";
import { ClientMessages } from "@/locale/client-messages";
import { kindOf } from "@/workspace/kinds";
import { Panel } from "@/workspace/panel";
import { eventPage } from "@/workspace/paths";
import { loadSettings, MeansForGuests, SettingsParts } from "@/workspace/settings/parts";
import { ManageHeading, ManageIntro } from "../manage-heading";
import { KindPicker } from "./kind-picker";
import { PublishForm } from "./publish-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Workspace.publish");
  return { title: t("title") };
}

// Setting a draft up as it is published (event workspace spec, "Setting up and publishing"): the
// closest of three kinds of event, the four settings parts folded, and what it all means for guests
// beside Publish. A new event is already an open party, so one press passes it. Only a draft has it.
export default async function PublishPage({ params }: PageProps<"/events/[id]/publish">) {
  const [host, { id }, t] = await Promise.all([requireHost(), params, getTranslations("Workspace")]);
  const event = await findHostEvent(host.id, id);
  if (!event || !can(event.role, "publish")) notFound();
  if (event.state !== "draft") redirect(eventPage(id));
  const loaded = await loadSettings(event);
  const { mail } = loaded.facts;

  return (
    <>
      <ManageIntro heading={<ManageHeading>{t("publish.heading", { title: event.title || t("frame.untitled") })}</ManageHeading>}>
        <p className="text-muted-foreground">{t("publish.intro")}</p>
      </ManageIntro>
      <ClientMessages namespaces={["Workspace.kinds", "Editor"]}>
        <KindPicker eventId={id} picked={kindOf(event, mail)} mail={mail} />
      </ClientMessages>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <SettingsParts event={event} loaded={loaded} />
        <Panel id="means" heading={t("settings.means")} className="lg:sticky lg:top-4">
          <MeansForGuests facts={loaded.facts} />
          <ClientMessages namespaces={["Workspace.publish"]}>
            <PublishForm eventId={id} />
          </ClientMessages>
          <p className="text-sm text-muted-foreground">{t("publish.after")}</p>
        </Panel>
      </div>
    </>
  );
}
