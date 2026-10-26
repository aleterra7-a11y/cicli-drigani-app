export interface CarrierInfo {
  name: string;
  url: string;
  fallbackUrl?: string;
  isUrl: boolean;
  detectedCode: string | null;
  carrierKey: string;
}

export const CARRIERS = [
  { key: 'gls', name: 'GLS', placeholder: 'Codice o Link GLS' },
  { key: 'brt', name: 'BRT (Bartolini)', placeholder: 'Codice o Link BRT' },
  { key: 'poste_sda', name: 'Poste Italiane / SDA', placeholder: 'Codice SDA/Poste' },
  { key: 'ups', name: 'UPS', placeholder: 'Codice UPS' },
  { key: 'dhl', name: 'DHL', placeholder: 'Codice DHL' },
  { key: 'tnt', name: 'TNT', placeholder: 'Codice TNT' },
  { key: 'fedex', name: 'FedEx', placeholder: 'Codice FedEx' },
  { key: 'seventeen', name: '17track (Universale)', placeholder: 'Spedizione Internazionale / Altro' },
];

export function generateCarrierUrl(code: string, carrierKey: string): string {
  const cleanCode = code.trim().replace(/\s+/g, '');
  switch (carrierKey) {
    case 'gls':
      return `https://www.gls-italy.com/it/servizi-per-destinatari/ricerca-spedizione?numeroSpedizione=${cleanCode}`;
    case 'brt':
      return `https://www.brt.it/it/tracking?tracking_number=${cleanCode}`;
    case 'poste_sda':
      return `https://www.poste.it/cerca/index.html#/risultati-spedizioni?idSpedizione=${cleanCode}`;
    case 'ups':
      return `https://www.ups.com/track?tracknum=${cleanCode}&loc=it_IT`;
    case 'dhl':
      return `https://www.dhl.com/it-it/home/tracking/tracking-express.html?submit=1&tracking-id=${cleanCode}`;
    case 'tnt':
      return `https://www.tnt.it/tracking/tracking_id.html?tracking_id=${cleanCode}`;
    case 'fedex':
      return `https://www.fedex.com/apps/fedextrack/?tracknumbers=${cleanCode}&locale=it_IT`;
    case 'seventeen':
    default:
      return `https://t.17track.net/it#nums=${cleanCode}`;
  }
}

export function detectCarrier(input: string): CarrierInfo {
  const trimmed = input.trim();
  if (!trimmed) {
    return { name: "Non Specificato", url: "", isUrl: false, detectedCode: null, carrierKey: "" };
  }

  // Check if input is a valid URL
  const isHttpUrl = /^(https?:\/\/)/i.test(trimmed);
  const looksLikeDomainUrl = /^([a-z0-9]+(-[a-z0-9]+)*\.)+[a-z]{2,}/i.test(trimmed);
  const isUrl = isHttpUrl || looksLikeDomainUrl;

  const url = isHttpUrl ? trimmed : `https://${trimmed}`;

  if (isUrl) {
    const lowercaseUrl = trimmed.toLowerCase();
    let detected: CarrierInfo;
    if (lowercaseUrl.includes('gls')) {
      detected = { name: "GLS", url, isUrl: true, detectedCode: null, carrierKey: "gls" };
    } else if (lowercaseUrl.includes('brt') || lowercaseUrl.includes('bartolini')) {
      detected = { name: "BRT (Bartolini)", url, isUrl: true, detectedCode: null, carrierKey: "brt" };
    } else if (lowercaseUrl.includes('poste') || lowercaseUrl.includes('sda.it')) {
      detected = { name: "Poste Italiane / SDA", url, isUrl: true, detectedCode: null, carrierKey: "poste_sda" };
    } else if (lowercaseUrl.includes('ups')) {
      detected = { name: "UPS", url, isUrl: true, detectedCode: null, carrierKey: "ups" };
    } else if (lowercaseUrl.includes('dhl')) {
      detected = { name: "DHL", url, isUrl: true, detectedCode: null, carrierKey: "dhl" };
    } else if (lowercaseUrl.includes('tnt')) {
      detected = { name: "TNT", url, isUrl: true, detectedCode: null, carrierKey: "tnt" };
    } else if (lowercaseUrl.includes('fedex')) {
      detected = { name: "FedEx", url, isUrl: true, detectedCode: null, carrierKey: "fedex" };
    } else if (lowercaseUrl.includes('17track')) {
      detected = { name: "17track", url, isUrl: true, detectedCode: null, carrierKey: "seventeen" };
    } else {
      detected = { name: "Link Esterno", url, isUrl: true, detectedCode: null, carrierKey: "external" };
    }
    return detected;
  }

  // It's a plain code string
  const code = trimmed.replace(/\s+/g, '');
  let detected: CarrierInfo;

  if (/^1Z[A-Z0-9]{16}$/i.test(code)) {
    detected = { name: "UPS", url: generateCarrierUrl(code, 'ups'), isUrl: false, detectedCode: code, carrierKey: "ups" };
  } else if (/^[0-9]{10}$/.test(code)) {
    detected = { name: "DHL", url: generateCarrierUrl(code, 'dhl'), isUrl: false, detectedCode: code, carrierKey: "dhl" };
  } else if (/^[0-9]{12}$/.test(code) || /^[0-9]{15}$/.test(code)) {
    detected = { name: "FedEx", url: generateCarrierUrl(code, 'fedex'), isUrl: false, detectedCode: code, carrierKey: "fedex" };
  } else if (/^[0-9]{12}$/.test(code) || /^[0-9]{19}$/.test(code)) {
    detected = { name: "BRT (Bartolini)", url: generateCarrierUrl(code, 'brt'), isUrl: false, detectedCode: code, carrierKey: "brt" };
  } else if (/^(W[A-Z0-9]{10}|[0-9]{9}|[0-9]{11})$/i.test(code)) {
    detected = { name: "GLS", url: generateCarrierUrl(code, 'gls'), isUrl: false, detectedCode: code, carrierKey: "gls" };
  } else if (/^(3S|5P|RR|EE)[A-Z0-9]+/i.test(code) || /^[0-9]{13}$/.test(code)) {
    detected = { name: "Poste Italiane / SDA", url: generateCarrierUrl(code, 'poste_sda'), isUrl: false, detectedCode: code, carrierKey: "poste_sda" };
  } else if (/^[0-9]{9}$/.test(code)) {
    detected = { name: "TNT", url: generateCarrierUrl(code, 'tnt'), isUrl: false, detectedCode: code, carrierKey: "tnt" };
  } else {
    detected = {
      name: "17track (Universale)",
      url: generateCarrierUrl(code, 'seventeen'),
      isUrl: false,
      detectedCode: code,
      carrierKey: "seventeen"
    };
  }

  // Add 17track fallback for any specific carrier identified using a code
  if (detected.carrierKey !== 'seventeen' && detected.carrierKey !== 'external' && code) {
    detected.fallbackUrl = generateCarrierUrl(code, 'seventeen');
  }

  return detected;
}
