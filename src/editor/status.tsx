"use client";

import { createContext, use, useCallback, useState, type ReactNode } from "react";
import { useSaves, type Saving } from "@/workspace/saving";

// The editor's one save status (M4 spec, "The editor"): every piece the host changes is saved as
// they make it, and the top bar says how the last save went, "Saving…", "Saved", or what went
// wrong, with Try again, which sends that save again. The details' sheets open from here too, so
// that Publish can open the one whose piece is missing, and the Arrange sheet at one section's row,
// so that a placeholder on the invitation opens its own (M8 ticket 28).

type SheetName = "poster" | "title" | "theme" | "effect" | "arrange" | "note" | "links" | "when" | "where" | "about" | "schedule" | "more";

type EditorState = Saving & {
  sheet: SheetName | null;
  // Opening or closing a sheet closes any row open in Arrange.
  openSheet: (name: SheetName | null) => void;
  // The row open in the Arrange sheet, by its section's key: `openSection` opens the sheet at it,
  // and `setOpenRow` opens or closes one from inside the sheet.
  openRow: string | null;
  openSection: (key: string) => void;
  setOpenRow: (key: string | null) => void;
  // A Note's or Links' own sheet (M8 ticket 29), opened by its section's key, which `openRow`
  // holds meanwhile: from Arrange, closing it goes back to Arrange at that row; from the
  // invitation, back to the invitation.
  editSection: (key: string, fromArrange: boolean) => void;
  closeSection: () => void;
};

const EditorContext = createContext<EditorState | null>(null);

export function useEditor(): EditorState {
  const state = use(EditorContext);
  if (!state) throw new Error("useEditor outside an EditorProvider");
  return state;
}

// `sheet` is the sheet open when the editor opens, as the Overview's way to the date poll asks; none
// unless one is named.
export function EditorProvider({ sheet: opened = null, children }: { sheet?: SheetName | null; children: ReactNode }) {
  // Only the latest save's outcome is shown here; Arrange, whose changes stand alone, says so of one
  // that was not saved even when a later one was (the Sections part's review, finding 4).
  const saving = useSaves();
  const [sheet, setSheet] = useState<SheetName | null>(opened);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const openSheet = useCallback((name: SheetName | null) => {
    setSheet(name);
    setOpenRow(null);
  }, []);
  const openSection = useCallback((key: string) => {
    setSheet("arrange");
    setOpenRow(key);
  }, []);
  const [backToArrange, setBackToArrange] = useState(false);
  const editSection = useCallback((key: string, fromArrange: boolean) => {
    setSheet(key.startsWith("links:") ? "links" : "note");
    setOpenRow(key);
    setBackToArrange(fromArrange);
  }, []);
  const closeSection = useCallback(() => {
    setSheet(backToArrange ? "arrange" : null);
    if (!backToArrange) setOpenRow(null);
  }, [backToArrange]);
  return <EditorContext value={{ ...saving, sheet, openSheet, openRow, openSection, setOpenRow, editSection, closeSection }}>{children}</EditorContext>;
}

// The editor is optional around the invitation: the guest page has none.
export function useOptionalEditor(): EditorState | null {
  return use(EditorContext);
}
