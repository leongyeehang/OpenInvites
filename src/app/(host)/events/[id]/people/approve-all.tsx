"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { FormOutcome } from "@/components/form-outcome";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { approveAllAction } from "@/rsvps/actions";

// "Approve all" (event workspace spec, "People"), over the replies to approve while more than one
// waits: asked first, saying who may land on the waitlist and, where `mail` says any is sent, who is
// emailed. What it did stays said where the button was.
export function ApproveAll({ eventId, waiting, capacity, mail }: { eventId: string; waiting: number; capacity: number | null; mail: boolean }) {
  const t = useTranslations("Workspace.people");
  const [open, setOpen] = useState(false);
  const [state, approve, approving] = useActionState(async () => {
    const result = await approveAllAction(eventId);
    setOpen(false);
    return result;
  }, undefined);
  return (
    <div className="flex flex-col items-start gap-2">
      {waiting > 1 && (
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogTrigger asChild>
            <Button disabled={approving}>{t("approveAll", { count: waiting })}</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <form action={approve}>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("approveAllTitle", { count: waiting })}</AlertDialogTitle>
                <AlertDialogDescription>
                  {capacity === null ? t("approveAllText") : t("approveAllCapacity", { capacity })}
                  {mail && ` ${t("approveAllMail")}`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="pt-4">
                <AlertDialogCancel type="button">{t("notNow")}</AlertDialogCancel>
                {/* Not AlertDialogAction, which closes the dialog as it is pressed: without its closing
                    animation, for a host who asked for less motion, the form would be gone unsent. */}
                <Button type="submit" disabled={approving}>
                  {t("approveAllConfirm")}
                </Button>
              </AlertDialogFooter>
            </form>
          </AlertDialogContent>
        </AlertDialog>
      )}
      <FormOutcome state={state} />
    </div>
  );
}
