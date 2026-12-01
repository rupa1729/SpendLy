/**
 * Built-in Indian bank SMS sender catalog and pure sender matching helpers.
 * Handles Indian DLT header formats like `JD-HDFCBK`, `AX-SBIINB-S`, `VM-ICICIB`.
 */

export interface BankCatalogEntry {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly senderIds: readonly string[];
  readonly bodyKeywords: readonly string[];
  readonly appPackages: readonly string[];
}

export const INDIAN_BANKS: readonly BankCatalogEntry[] = [
  {
    id: 'sbi',
    name: 'State Bank of India',
    shortName: 'SBI',
    senderIds: ['SBIINB', 'SBIPSG', 'ATMSBI', 'SBISMS', 'CBSSBI', 'SBIPAY', 'SBIUPI', 'SBICRD'],
    bodyKeywords: ['sbi', 'state bank'],
    appPackages: ['com.sbi.upi', 'com.sbi.lotusintouch'],
  },
  {
    id: 'hdfc',
    name: 'HDFC Bank',
    shortName: 'HDFC',
    senderIds: ['HDFCBK', 'HDFCCC', 'HDFCBN', 'HDFC'],
    bodyKeywords: ['hdfc', 'hdfc bank'],
    appPackages: ['com.snapwork.hdfc'],
  },
  {
    id: 'icici',
    name: 'ICICI Bank',
    shortName: 'ICICI',
    senderIds: ['ICICIB', 'ICICIC', 'ICICIS', 'ICICI'],
    bodyKeywords: ['icici', 'icici bank'],
    appPackages: ['com.csam.icici.bank.imobile'],
  },
  {
    id: 'axis',
    name: 'Axis Bank',
    shortName: 'Axis',
    senderIds: ['AXISBK', 'AXISBNK', 'AXISPG', 'AXISCC', 'AXIS'],
    bodyKeywords: ['axis bank', 'axis'],
    appPackages: ['com.axis.mobile'],
  },
  {
    id: 'kotak',
    name: 'Kotak Mahindra Bank',
    shortName: 'Kotak',
    senderIds: ['KOTAKB', 'KMBLBK', 'KMBL', 'KOTAK'],
    bodyKeywords: ['kotak', 'kotak bank'],
    appPackages: ['com.msf.kbank.mobile'],
  },
  {
    id: 'idfc',
    name: 'IDFC FIRST Bank',
    shortName: 'IDFC FIRST',
    senderIds: ['IDFCFB', 'IDFCBK', 'IDFC'],
    bodyKeywords: ['idfc', 'idfc first'],
    appPackages: ['com.idfcfirstbank.optimus'],
  },
  {
    id: 'pnb',
    name: 'Punjab National Bank',
    shortName: 'PNB',
    senderIds: ['PNBSMS', 'PNBBNK', 'PNB'],
    bodyKeywords: ['pnb', 'punjab national'],
    appPackages: ['com.Version1'],
  },
  {
    id: 'bob',
    name: 'Bank of Baroda',
    shortName: 'BoB',
    senderIds: ['BOBTXN', 'BOBSMS', 'BARODA', 'BOB'],
    bodyKeywords: ['bank of baroda', 'bob'],
    appPackages: ['com.bankofbaroda.mconnect'],
  },
  {
    id: 'canara',
    name: 'Canara Bank',
    shortName: 'Canara',
    senderIds: ['CANBNK', 'CANARA'],
    bodyKeywords: ['canara', 'canara bank'],
    appPackages: ['com.canarabank.mobility'],
  },
  {
    id: 'yes',
    name: 'Yes Bank',
    shortName: 'Yes Bank',
    senderIds: ['YESBNK', 'YESBK', 'YESCRD'],
    bodyKeywords: ['yes bank'],
    appPackages: ['in.irisbyyes.app'],
  },
  {
    id: 'indusind',
    name: 'IndusInd Bank',
    shortName: 'IndusInd',
    senderIds: ['INDUSB', 'INDUS'],
    bodyKeywords: ['indusind'],
    appPackages: ['com.fss.indus'],
  },
  {
    id: 'federal',
    name: 'Federal Bank',
    shortName: 'Federal',
    senderIds: ['FEDBNK', 'FEDRL', 'FEDMOB'],
    bodyKeywords: ['federal bank'],
    appPackages: ['com.fedmobile'],
  },
  {
    id: 'union',
    name: 'Union Bank of India',
    shortName: 'Union Bank',
    senderIds: ['UNIONB', 'UBOI'],
    bodyKeywords: ['union bank'],
    appPackages: ['com.infrasofttech.mahaunion'],
  },
] as const;

export function findBankPreset(bankId: string): BankCatalogEntry | undefined {
  const clean = bankId.trim().toLowerCase();
  return INDIAN_BANKS.find((b) => b.id === clean);
}

/**
 * Normalizes an Indian DLT SMS sender address like `JD-HDFCBK-S` or `AX-SBIINB`
 * into its core uppercase sender token (`HDFCBK`, `SBIINB`).
 */
export function normalizeSmsSender(address: string): string {
  const upper = address.trim().toUpperCase();
  if (!upper) return '';
  // Strip optional 2-letter operator/circle prefix (e.g., AD-, VM-, JD-, AX-)
  const withoutPrefix = upper.replace(/^[A-Z0-9]{2}-/, '');
  // Strip optional TRAI DLT category suffix (-S service, -T transactional, -P promo, -G govt)
  return withoutPrefix.replace(/-[STPG]$/, '');
}

/**
 * Returns true if an SMS (address + body) belongs to the given bank profile.
 */
export function matchesBankSms(
  bank: Pick<BankCatalogEntry, 'id' | 'senderIds' | 'bodyKeywords'>,
  address: string,
  body: string
): boolean {
  const normalizedAddr = normalizeSmsSender(address);
  const rawAddrUpper = address.trim().toUpperCase();

  for (const sender of bank.senderIds) {
    const token = sender.trim().toUpperCase();
    if (!token) continue;
    if (
      normalizedAddr === token ||
      normalizedAddr.includes(token) ||
      rawAddrUpper.includes(token)
    ) {
      return true;
    }
  }

  const lowerBody = body.toLowerCase();
  for (const kw of bank.bodyKeywords) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lowerBody)) {
      return true;
    }
  }

  return false;
}

/**
 * Returns all native filter keywords (sender IDs + body keywords) to pass
 * to the Android SMS cursor pre-filter for a given bank.
 */
export function getBankQueryKeywords(
  bank: Pick<BankCatalogEntry, 'senderIds' | 'bodyKeywords'>
): string[] {
  const set = new Set<string>();
  for (const s of bank.senderIds) {
    if (s.trim()) set.add(s.trim().toLowerCase());
  }
  for (const k of bank.bodyKeywords) {
    if (k.trim()) set.add(k.trim().toLowerCase());
  }
  return Array.from(set);
}
