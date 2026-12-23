import { RefreshCw } from "lucide-react";
import { isRenewing } from "../lib/renewal.js";

// Marks an agreement that is being renewed, so it is never mistaken for a
// new one in a queue or list.
export default function RenewalTag({ record }) {
  if (!isRenewing(record)) return null;
  return <span className="renewal-tag"><RefreshCw size={11} /> Renewal {record.renewal_round}</span>;
}
