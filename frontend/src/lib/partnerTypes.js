// The one partner type that also says which industry it is in.
export const INDUSTRY_PARTNER_TYPE = "Industry / Private Sector";

export const isIndustry = (type) => type === INDUSTRY_PARTNER_TYPE;

export function partnerTypeLabel(type, domain) {
  return isIndustry(type) && domain ? `Industry · ${domain}` : type || "Unclassified";
}
