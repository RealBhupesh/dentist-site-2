import type { Contact } from './store.ts';

export type Errors = Partial<Record<'name' | 'phone' | 'email' | 'patient', string>>;

/** Checks the patient's details. Phone numbers are stored as ten digits so the same person is recognised however they type it. */
export function readContact(form: FormData): { values: Record<keyof Contact, string>; errors: Errors; contact?: Contact } {
  const text = (k: string) => String(form.get(k) ?? '').replace(/\s+/g, ' ').trim();
  const values = { name: text('name'), phone: text('phone'), email: text('email'), patient: text('patient') };
  const errors: Errors = {};
  const digits = values.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (!values.name) errors.name = 'Enter your full name';
  else if (values.name.length > 80) errors.name = 'Use 80 characters or fewer for your name';
  if (!values.phone) errors.phone = 'Enter your phone number';
  else if (digits.length !== 10 || /[^\d\s().+-]/.test(values.phone)) errors.phone = 'Enter a 10-digit phone number, like 973 555 0142';
  if (values.email && (values.email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))) errors.email = 'Enter an email address like name@example.com, or leave it blank';
  if (values.patient !== 'new' && values.patient !== 'existing') errors.patient = 'Choose whether you’ve been here before';
  if (Object.keys(errors).length) return { values, errors };
  return { values, errors, contact: { name: values.name, phone: digits, email: values.email, patient: values.patient as Contact['patient'] } };
}
export const fmtPhone = (d: string) => `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
