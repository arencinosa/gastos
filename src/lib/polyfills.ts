import { getRandomValues } from 'expo-crypto';

// El cifrado usa crypto.getRandomValues; Hermes (Android/iOS) no siempre lo trae.
const g = globalThis as { crypto?: { getRandomValues?: unknown } };
if (!g.crypto) g.crypto = {};
if (typeof g.crypto.getRandomValues !== 'function') g.crypto.getRandomValues = getRandomValues;
