import type { BankAccount, BankInstitution } from './types';

export interface InstitutionInfo {
  id: BankInstitution;
  name: string;
  currency: string;
  /** Tipo de cuenta más habitual al añadirla. */
  kind: BankAccount['kind'];
}

/** Bancos y tarjetas previstos en la fase 5. Cualquier otro banco entra como "Otro". */
export const INSTITUTIONS: InstitutionInfo[] = [
  { id: 'rbc', name: 'RBC', currency: 'CAD', kind: 'bank' },
  { id: 'bnc', name: 'BNC', currency: 'CAD', kind: 'bank' },
  { id: 'mbna', name: 'MBNA', currency: 'CAD', kind: 'credit' },
  { id: 'cibc', name: 'CIBC', currency: 'CAD', kind: 'bank' },
  { id: 'desjardins', name: 'Desjardins', currency: 'CAD', kind: 'bank' },
  { id: 'scotiabank', name: 'Scotiabank', currency: 'CAD', kind: 'bank' },
  { id: 'wealthsimple', name: 'Wealthsimple', currency: 'CAD', kind: 'credit' },
  { id: 'rbc_us', name: 'RBC Bank (US)', currency: 'USD', kind: 'bank' },
  { id: 'other', name: 'Otro', currency: 'CAD', kind: 'bank' },
];

export function institution(id: BankInstitution): InstitutionInfo {
  return INSTITUTIONS.find((i) => i.id === id) ?? INSTITUTIONS[INSTITUTIONS.length - 1];
}
