import type { Metadata } from "next";
import StatusView from "@/components/StatusView";
import { getMeta, getStatus } from "@/lib/data";
import { dataNotice } from "@/lib/status";

export const metadata: Metadata = { title: "Status", description: "Whether Illini Scheduler, its course data and its API are working, and what went wrong lately." };

export default function StatusPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-2xl font-bold text-heading">Status</h1>
      <div className="mt-4">
        <StatusView initial={getStatus()} notice={dataNotice(getMeta())} />
      </div>
    </div>
  );
}
