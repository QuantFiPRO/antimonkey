/** ISO country codes for the cited inventories, not an assertion of coverage. */
export const ATLAS_COUNTRY_LABEL = {
  CN: "China", RU: "Russia",
  US: "United States", CA: "Canada", MX: "Mexico", AU: "Australia", BO: "Bolivia", SK: "Slovakia", OM: "Oman", TR: "Türkiye", TJ: "Tajikistan", ZA: "South Africa", BE: "Belgium", KG: "Kyrgyzstan", FR: "France",
  PE: "Peru", AR: "Argentina", SO: "Somalia", MY: "Malaysia", GT: "Guatemala", LA: "Laos", NZ: "New Zealand", IT: "Italy", AF: "Afghanistan", BR: "Brazil", DK: "Denmark", JP: "Japan", TH: "Thailand", HN: "Honduras", CL: "Chile", LC: "Saint Lucia", VE: "Venezuela", CO: "Colombia", EC: "Ecuador", JM: "Jamaica", TW: "Taiwan", VN: "Vietnam", MM: "Myanmar", NA: "Namibia", SZ: "Eswatini", ZW: "Zimbabwe", GR: "Greece", KZ: "Kazakhstan", AM: "Armenia", NI: "Nicaragua", KH: "Cambodia", MZ: "Mozambique", CY: "Cyprus", IR: "Iran", DZ: "Algeria", CZ: "Czechia", MA: "Morocco", BA: "Bosnia and Herzegovina", IQ: "Iraq", GB: "United Kingdom", IN: "India", ID: "Indonesia", SD: "Sudan", EG: "Egypt", BW: "Botswana",
  ES: "Spain", PT: "Portugal", AT: "Austria", SE: "Sweden", FI: "Finland", CH: "Switzerland", NO: "Norway", SI: "Slovenia", RS: "Serbia", MK: "North Macedonia", IE: "Ireland", LU: "Luxembourg", GL: "Greenland", GE: "Georgia", PK: "Pakistan",
} as const;
export type AtlasCountry = keyof typeof ATLAS_COUNTRY_LABEL;
