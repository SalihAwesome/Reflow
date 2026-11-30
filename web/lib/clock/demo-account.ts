import 'server-only';

import { signInToDemo } from './server';

const demoEmails = {
  patient: 'patient@reflow.test',
  pharmacist: 'pharmacist@reflow.test',
  caregiver: 'caregiver@reflow.test',
};

export function demoSignInEnabled() {
  return Boolean(process.env.REFLOW_DEMO_PASSWORD);
}

export async function signInWithDemoAccount(role: keyof typeof demoEmails) {
  const password = process.env.REFLOW_DEMO_PASSWORD;
  if (!password) return null;
  const form = new FormData();
  form.set('email', demoEmails[role]);
  form.set('password', password);
  return signInToDemo(form, role);
}
