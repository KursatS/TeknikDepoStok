// Sitedeki her adresin (sayfa, dosyalar, /api) önünde durur
import { girisDenetle } from '../giris.mjs';
export const config = { path: '/*' };
export default async (req) => (await girisDenetle(req, Netlify.env.get('GIRIS_KULLANICI'), Netlify.env.get('GIRIS_SIFRE'))) || undefined;
