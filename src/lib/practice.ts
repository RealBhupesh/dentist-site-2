import data from '../data/practice.json' with { type: 'json' };

export type Service = (typeof data.services)[number];
export type Person = (typeof data.team)[number] & { photo?: string };

export const practice = data;
export const services = data.services as Service[];
export const team = data.team as Person[];
export const serviceBySlug = (slug?: string | null) => services.find((s) => s.slug === slug);
export const personById = (id?: string | null) => team.find((p) => p.id === id);
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
