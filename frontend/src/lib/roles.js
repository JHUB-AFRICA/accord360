// REBUILD_BRIEF.md Section 2.1 names this role "researcher" (exact string
// value). Renamed from the legacy "researcher" key in Phase 1.
export const ROLE_CONFIG = {
  researcher: {
    label: "Researcher",
    workspace: "Researcher Workspace",
    home: "/researcher",
    shortDescription: "Initiate collaborations, respond to corrections and track assigned partnerships.",
    scope: "own"
  },
  linkages_admin: {
    label: "Linkages Admin",
    workspace: "Linkages Admin Workspace",
    home: "/linkages/admin",
    shortDescription: "Classify submissions, coordinate corrections and prepare Director decisions.",
    scope: "all"
  },
  director_linkages: {
    label: "Director of Linkages",
    workspace: "Linkages Director Workspace",
    home: "/linkages/director",
    shortDescription: "Make the final Linkages decision before an agreement reaches Legal.",
    scope: "all"
  },
  legal: {
    label: "Legal Reviewer",
    workspace: "Legal Review Workspace",
    home: "/legal",
    shortDescription: "Review clauses, return amendments and approve legally complete drafts.",
    scope: "assigned"
  },
  me: {
    label: "M&E Officer",
    workspace: "Monitoring & Evaluation Workspace",
    home: "/monitoring",
    shortDescription: "Keep every agreement record, watch expiry dates and archive what ends.",
    scope: "active"
  },
  dvc_rpe: {
    label: "DVC RPE",
    workspace: "Executive Overview",
    home: "/executive",
    shortDescription: "A read-only view of the University's partnership agreements.",
    scope: "all"
  }
};

export const ALL_ROLES = Object.keys(ROLE_CONFIG);
// All login roles are internal now that the external `partner` login role has
// been removed; kept as a separate export so call sites don't need to change.
export const INTERNAL_ROLES = ALL_ROLES;

export function roleConfig(role) {
  return ROLE_CONFIG[role] || {
    label: role || "User",
    workspace: "Accord360 Workspace",
    home: "/",
    shortDescription: "Role-based institutional workspace.",
    scope: "none"
  };
}

export function roleHome(role) {
  return roleConfig(role).home;
}

export function canCreateAgreement(role) {
  return role === "researcher";
}

export function canViewAllAgreements(role) {
  return ["linkages_admin", "director_linkages"].includes(role);
}
