// Country flag emoji mapping
const COUNTRY_FLAGS: Record<string, string> = {
  'usa': '🇺🇸', 'us': '🇺🇸', 'united states': '🇺🇸', 'americas': '🌎',
  'canada': '🇨🇦', 'canada/usa': '🇨🇦',
  'australia': '🇦🇺', 'australia/usa': '🇦🇺',
  'china': '🇨🇳',
  'uk': '🇬🇧', 'united kingdom': '🇬🇧',
  'germany': '🇩🇪',
  'france': '🇫🇷',
  'japan': '🇯🇵',
  'brazil': '🇧🇷',
  'india': '🇮🇳',
  'south africa': '🇿🇦',
  'mexico': '🇲🇽',
  'chile': '🇨🇱',
  'peru': '🇵🇪',
  'argentina': '🇦🇷',
  'russia': '🇷🇺',
  'spain': '🇪🇸',
  'italy': '🇮🇹',
  'poland': '🇵🇱',
  'sweden': '🇸🇪',
  'norway': '🇳🇴',
  'finland': '🇫🇮',
  'bolivia': '🇧🇴',
  'congo': '🇨🇩',
  'zimbabwe': '🇿🇼',
  'tanzania': '🇹🇿',
  'morocco': '🇲🇦',
  'turkey': '🇹🇷',
  'kazakhstan': '🇰🇿',
  'mongolia': '🇲🇳',
  'indonesia': '🇮🇩',
  'philippines': '🇵🇭',
  'vietnam': '🇻🇳',
  'thailand': '🇹🇭',
  'new zealand': '🇳🇿',
  'papua new guinea': '🇵🇬',
  'switzerland': '🇨🇭',
  'singapore': '🇸🇬',
  'netherlands': '🇳🇱'
};

// Country ISO code mapping
const COUNTRY_ISO: Record<string, string> = {
  'usa': 'US', 'us': 'US', 'united states': 'US',
  'canada': 'CA',
  'australia': 'AU',
  'netherlands': 'NL',
  'switzerland': 'CH',
  'singapore': 'SG',
  'china': 'CN',
  'uk': 'GB', 'united kingdom': 'GB',
  'germany': 'DE',
  'france': 'FR',
  'japan': 'JP',
  'brazil': 'BR',
  'india': 'IN',
  'south africa': 'ZA',
  'mexico': 'MX',
  'chile': 'CL',
  'peru': 'PE',
  'argentina': 'AR',
  'russia': 'RU',
  'spain': 'ES',
  'italy': 'IT',
  'poland': 'PL',
  'sweden': 'SE',
  'norway': 'NO',
  'finland': 'FI',
  'bolivia': 'BO',
  'congo': 'CD',
  'zimbabwe': 'ZW',
  'tanzania': 'TZ',
  'morocco': 'MA',
  'turkey': 'TR',
  'kazakhstan': 'KZ',
  'mongolia': 'MN',
  'indonesia': 'ID',
  'philippines': 'PH',
  'vietnam': 'VN',
  'thailand': 'TH',
  'new zealand': 'NZ',
  'papua new guinea': 'PG'
};

// Helper function to get country flag emoji
export function getCountryFlag(country: string | null | undefined): string {
  if (!country) return '🌍';
  const key = country.toLowerCase().trim();
  return COUNTRY_FLAGS[key] || '🌍';
}

// Helper function to get country ISO code
export function getCountryISO(country: string | null | undefined): string {
  if (!country) return 'XX';
  const key = country.toLowerCase().trim();
  return COUNTRY_ISO[key] || country.substring(0, 2).toUpperCase();
}
