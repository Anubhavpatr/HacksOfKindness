import type { CoordinationDetail } from "@/features/coordination/contracts";
export function coordinationProgress(detail: CoordinationDetail) {
  const accepted = detail.tasks.filter(task => task.status === "accepted").length;
  const blocked = detail.tasks.some(task => task.status === "declined");
  return { accepted, blocked, ready: !blocked && accepted === 3 && detail.status === "ready" };
}
export function canRespond(status: string, stale: boolean, busy: boolean, uncertain: boolean) {
  return status === "pending" && !stale && !busy && !uncertain;
}
