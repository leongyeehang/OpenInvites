"use client";

import { useId, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import type { EventSettings } from "@/events/form";

// What the forms of an event's settings are made of (workspace/settings/forms.tsx, album/settings-forms.tsx).

// What the event has for a form's own fields, for the form to know when something else changed them.
export const storedOf = (settings: EventSettings, fields: (keyof EventSettings)[], more?: unknown) => JSON.stringify([fields.map((field) => settings[field]), more]);

// A box to tick, with its hint.
export function Tick({ name, value, label, hint, defaultChecked }: { name: string; value?: string; label: string; hint?: ReactNode; defaultChecked: boolean }) {
  const id = useId();
  return (
    <Field orientation="horizontal">
      <Checkbox id={id} name={name} value={value} defaultChecked={defaultChecked} aria-describedby={hint ? `${id}-hint` : undefined} />
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      </FieldContent>
    </Field>
  );
}

// One of a few, all of them in sight, pressed anywhere on its line, which is what the focus rings. It is named by its label alone, so
// that a screen reader says the hint once, as its description.
export function Choice({ name, value, label, hint, ...input }: { name: string; value: string; label: string; hint?: string; checked?: boolean; defaultChecked?: boolean; onChange?: () => void }) {
  const id = useId();
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-theme-glass-border px-3.5 py-2.5 has-checked:border-primary has-checked:bg-secondary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--theme-focus-ring)">
      <input type="radio" name={name} value={value} aria-labelledby={id} aria-describedby={hint ? `${id}-hint` : undefined} className="mt-1 size-4 shrink-0 accent-primary outline-none!" {...input} />
      <span className="min-w-0 text-sm">
        <span id={id} className="block font-medium">
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="block text-muted-foreground">
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}
