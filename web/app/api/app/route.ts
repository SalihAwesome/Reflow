import { googleClientId } from '../../../lib/accounts/google';
import { demoSignInEnabled, passwordResetOrigin } from '../../../lib/accounts/server';
import { answerGet } from '../../../lib/app-api/route';
import { androidVersion } from '../../../lib/app-api/version';

// Read at every request, so that a changed setting counts without a new build.
export const dynamic = 'force-dynamic';

export function GET() {
  return answerGet(async () => ({
    android: androidVersion, demo: demoSignInEnabled(), passwordReset: passwordResetOrigin() !== null, google: googleClientId(),
  }), 'no-session');
}
