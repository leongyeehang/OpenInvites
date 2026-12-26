"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { PEOPLE_HEADING, PERSON_HEADING } from "./guest-panel";

// The keyboard's place as a person is opened and closed. The panel is the page drawn again at
// another address, which moves no focus by itself: opening somebody puts it on their name, and
// closing them puts it back on their row, or on the page's heading when the row is not on the page.
export function PanelFocus() {
  const person = useSearchParams().get("person");
  const before = useRef(person);
  useEffect(() => {
    if (before.current === person) return;
    const target = person ? document.getElementById(PERSON_HEADING) : (document.getElementById(`person-${before.current}`) ?? document.getElementById(PEOPLE_HEADING));
    before.current = person;
    target?.focus();
  }, [person]);
  return null;
}
