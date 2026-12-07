import { useEffect, useState } from "react";
import { getAuthConfig } from "./backend";

// Self-service sign-up is a demo-only backend feature. Hide sign-up links
// unless the backend explicitly reports it as enabled.
export default function useSignupEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    getAuthConfig().then((config) => active && setEnabled(Boolean(config?.demo_signup_enabled))).catch(() => {});
    return () => { active = false; };
  }, []);
  return enabled;
}
