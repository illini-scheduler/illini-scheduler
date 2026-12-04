"use client";
import { useEffect } from "react";
import { forgetRetired } from "@/lib/privacy";

/** Deletes what the site no longer keeps (lib/privacy.ts RETIRED), once per page load. Shows nothing. */
export default function ForgetRetired() {
  useEffect(forgetRetired, []);
  return null;
}
