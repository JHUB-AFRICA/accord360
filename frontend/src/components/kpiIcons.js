import { CheckCircle2, ClipboardCheck, FileSignature, FolderOpen, Gavel, Hourglass } from "lucide-react";

// KPIs from /dashboard carry a semantic `icon` key; map it once so the same
// number shows the same icon on every dashboard.
const ICONS = { agreements: FolderOpen, pending: ClipboardCheck, complete: CheckCircle2, risk: Hourglass, legal: Gavel, signing: FileSignature };

export function kpiIcon(item) {
  if (/approved by legal/i.test(item.label || "")) return FileSignature;
  return ICONS[item.icon] || ClipboardCheck;
}
